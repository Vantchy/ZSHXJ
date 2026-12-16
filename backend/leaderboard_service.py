"""铸算·华夏纪排行榜：只读正式成绩，独立于关卡尝试和奖励发放。

两个且仅两个榜单：
* 全部排行：去重后的正式电路通关关卡数，降序。
* 单关排行：个人历次真实通过的同一份最佳成绩，元件升序→用时升序。

两者均使用标准竞赛名次（1, 1, 1, 4），并列不会累计附加权重。
普通运行/调试无 score_id，不会进入成绩表，也不会出现在排行榜。
"""
from contextlib import closing
import json
import math

from backend import database as db
from backend import circuit_workshop as workshop


# The select list uses human-friendly titles rather than the long official
# narrative titles; classification and publication order ALWAYS come from
# the authenticated workshop catalog (including both optional branches).
SHORT_NAMES = {
    "ch1_cmos_nand": "CMOS 与非门",
    "ch1_army_not": "非门",
    "ch1_army_and": "与门",
    "ch1_army_or": "或门",
    "ch1_army_nor": "或非门",
    "ch1_army_xor": "异或门",
    "ch1_army_xnor": "同或门",
    "ch1_yin_majority": "三人表决器",
    "ch1_yin_mux2": "二选一选择器",
    "ch1_yin_mux4": "四选一选择器",
    "ch1_yin_halfadder": "半加器",
    "ch1_yin_fulladder": "全加器",
    "ch1_yin_ripple4": "四位行波进位加法器",
    "ch1_yin_cla4": "四位超前进位加法器",
    "ch1_yin_eightbit": "八位加法器",
    "ch1_mao_rs": "RS 锁存器",
    "ch1_mao_d_latch": "门控 D 锁存器",
    "ch1_mao_edge_dff": "边沿 D 触发器",
    "ch1_mao_register4": "四位寄存器",
}


def _published(con):
    """The 19 official story circuits; only published levels are rankable.

    New volumes/lessons can be appended to workshop.VOLUMES later, so the
    ranking doesn't freeze an old 19-level total in the SQL query.
    """
    official = set(workshop.ordered_level_ids(con))
    levels = []
    for volume_id, volume_title, _subtitle, ids in workshop.VOLUMES:
        for level_id in ids:
            if level_id not in official:
                continue
            role = workshop.GRAPH.get(level_id, {}).get("routeRole", "main")
            levels.append({
                "id": level_id,
                "title": SHORT_NAMES.get(level_id, level_id),
                "volumeId": volume_id,
                "volumeTitle": volume_title,
                "isSide": role in ("side-left", "side-right"),
            })
    return levels


def _competition_ranks(rows, key):
    """Assign 1,1,3 / 1,1,1,4 ranks; stable user id is NOT a tie-break."""
    previous = None
    rank = 0
    for position, row in enumerate(rows, start=1):
        metric = key(row)
        if position == 1 or metric != previous:
            rank = position
        row["rank"] = rank
        previous = metric
    return rows


def _overall(con, allowed, viewer_id):
    """Count DISTINCT official completed lessons per active student."""
    if not allowed:
        return []
    placeholders = ",".join("?" for _ in allowed)
    records = con.execute(
        """
        SELECT u.id AS user_id,u.display_name AS display_name,
          COUNT(DISTINCT CASE WHEN s.id IS NOT NULL THEN ca.level_id END)
            AS completed_count
        FROM users u
        LEFT JOIN circuit_level_attempts ca
          ON ca.user_id=u.id AND ca.level_id IN (""" + placeholders + """)
        LEFT JOIN scores s
          ON s.id=ca.score_id AND s.user_id=ca.user_id AND s.completed=1
        WHERE u.role='student' AND u.active=1
        GROUP BY u.id
        HAVING completed_count > 0
        ORDER BY completed_count DESC,u.id ASC
        """,
        tuple(allowed),
    ).fetchall()
    rows = [
        {
            "_id": row["user_id"],
            "displayName": row["display_name"] or "未命名玩家",
            "completedCount": int(row["completed_count"]),
            "isMe": row["user_id"] == viewer_id,
        }
        for row in records
    ]
    _competition_ranks(rows, lambda item: item["completedCount"])
    for item in rows:
        del item["_id"]
    return rows


def _score_details(value):
    """Only accept server-produced fields; never treat a missing metric as 0."""
    try:
        details = json.loads(value)
    except (ValueError, TypeError, UnicodeError):
        return None
    if not isinstance(details, dict):
        return None
    count = details.get("componentCount")
    if type(count) is not int or not 0 <= count <= 1000000:
        return None
    seconds = details.get("durationSeconds")
    # The uploaded historical DB includes synthetic test passes with 0s.
    # Such time is not a measured solution and must not beat real work.
    if details.get("testAccountSeed") is True:
        seconds = None
    if (
        type(seconds) not in (int, float)
        or not math.isfinite(seconds)
        or seconds < 0
    ):
        seconds = None
    else:
        seconds = round(float(seconds), 2)
    return count, seconds


def _single_level(con, level_id, viewer_id):
    """One best REAL completed submission per student; no stitched metrics."""
    attempts = con.execute(
        """
        SELECT u.id AS user_id,u.display_name,s.id AS score_id,s.details_json
        FROM circuit_level_attempts ca
        JOIN scores s ON s.id=ca.score_id AND s.user_id=ca.user_id
        JOIN users u ON u.id=ca.user_id
        WHERE ca.level_id=? AND s.completed=1
          AND u.role='student' AND u.active=1
        ORDER BY u.id ASC,s.id ASC
        """, (level_id,),
    )
    best = {}
    for record in attempts:
        parsed = _score_details(record["details_json"])
        if parsed is None:
            continue
        component_count, seconds = parsed
        candidate = (
            component_count,
            seconds if seconds is not None else math.inf,
            record["score_id"],  # stable selection, never used to rank ties
        )
        uid = record["user_id"]
        if uid not in best or candidate < best[uid]["_candidate"]:
            best[uid] = {
                "_id": uid,
                "_candidate": candidate,
                "displayName": record["display_name"] or "未命名玩家",
                "componentCount": component_count,
                "durationSeconds": seconds,
                "isMe": uid == viewer_id,
            }
    rows = sorted(best.values(), key=lambda row: (
        row["componentCount"],
        row["durationSeconds"] if row["durationSeconds"] is not None else math.inf,
        row["_id"],  # deterministic list order only; tied ranks stay tied
    ))
    _competition_ranks(
        rows, lambda row: (row["componentCount"], row["durationSeconds"]),
    )
    for item in rows:
        del item["_id"]
        del item["_candidate"]
    return rows


def get_board(path, viewer_id, scope="overall", level_id=None):
    """Authenticate at the HTTP handler; this function makes NO DB writes."""
    if scope not in ("overall", "level"):
        raise ValueError("排行类型不正确")
    if scope == "overall" and level_id is not None:
        raise ValueError("全部排行不需要关卡编号")
    with closing(db.connect(path)) as con:
        levels = _published(con)
        level_set = {item["id"] for item in levels}
        if scope == "level":
            if not levels:
                raise ValueError("尚无可排行的正式关卡")
            selected = level_id or levels[0]["id"]
            if selected not in level_set:
                raise ValueError("关卡不在正式排行榜范围内")
            rows = _single_level(con, selected, viewer_id)
        else:
            selected = None
            rows = _overall(con, [lv["id"] for lv in levels], viewer_id)
    return {
        "scope": scope,
        "levelId": selected,
        "totalLevels": len(levels),
        "levels": levels,
        "rows": rows,
        "totalPlayers": len(rows),
    }
