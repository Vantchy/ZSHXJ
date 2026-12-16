"""电路工坊正式关卡：主支线归属与「任务书」完全一致。

依据 public/quest-book-display.js 的 OPTIONAL_IDS：
- taosi-nand-first  → ch1_cmos_nand (与非门) → 支线
- yin-cla           → ch1_yin_cla4   (四位超前进位加法器) → 支线
其余 17 道正式电路为剧情主线。任务定义的 prerequisites 负责剧情
推进，不应被误当成工坊关卡的树形布局或阻断独立工坊主线。

主线从非门起向上；与非门与主线「非门」同层、同期开启，位于左侧，
两者以独立的横向灰/金连线相接但互不阻断解锁。
超前进位加法器从四位行波加法器右侧展开；
任务书尚无其他电路支线时，不虚构额外分叉。
本目录不删除正式关卡、已有账号成绩或剧情任务。
"""

from backend import level_content as content

VOLUMES = (
    ("transistors", "第一卷·丑时旧学舍", "旧学舍夜制与非", (
        "ch1_cmos_nand",
    )),
    ("logic-gates", "第二卷·阳城行军六事", "依次制作六种基础门电路", (
        "ch1_army_not", "ch1_army_and", "ch1_army_or",
        "ch1_army_nor", "ch1_army_xor", "ch1_army_xnor",
    )),
    ("combinational", "第三卷·寅时表决与选择", "表决与多路选择", (
        "ch1_yin_majority", "ch1_yin_mux2", "ch1_yin_mux4",
    )),
    ("arithmetic", "第四卷·寅时加法与进位", "从半加器到八位加法器", (
        "ch1_yin_halfadder", "ch1_yin_fulladder", "ch1_yin_ripple4",
        "ch1_yin_cla4", "ch1_yin_eightbit",
    )),
    ("sequential", "第五卷·卯时状态与存储", "锁存、触发与寄存", (
        "ch1_mao_rs", "ch1_mao_d_latch", "ch1_mao_edge_dff",
        "ch1_mao_register4",
    )),
)

# Source of truth for route classification:
# public/quest-book-display.js → OPTIONAL_IDS = {taosi-nand-first, yin-cla}
# "side" is for *optional task-board circuits*, not for every quest whose
# backend type happens to be 'side'.
DISPLAY_ORDER = [level_id for _, _, _, levels in VOLUMES for level_id in levels]
OPTIONAL_BRANCHES = {
    # 与非门本身是最早可玩的独立支线：与主线「非门」同时开放、
    # 在「非门」正左方同一层；不要求先通过「非门」。
    "ch1_cmos_nand": (None, "side-left"),
    "ch1_yin_cla4": ("ch1_yin_ripple4", "side-right"),
}
MAIN_ORDER = [level_id for level_id in DISPLAY_ORDER if level_id not in OPTIONAL_BRANCHES]

# A visual connection is NOT a grade/unlock prerequisite.
# NAND and NOT are independently open at the start, but their two cards
# need a physical horizontal conductor to explain they belong together.
# Future independent side quests can use this same display-only contract.
VISUAL_ONLY_LINKS = {
    "ch1_cmos_nand": ("ch1_army_not",),
}

GRAPH = {
    level_id: {
        "parentIds": [MAIN_ORDER[index - 1]] if index else [],
        "routeRole": "main",
    }
    for index, level_id in enumerate(MAIN_ORDER)
}
for level_id, (parent, direction) in OPTIONAL_BRANCHES.items():
    GRAPH[level_id] = {
        "parentIds": [parent] if parent else [],
        "routeRole": direction,
    }


def ordered_level_ids(con):
    published = {row["level_id"] for row in con.execute(
        "SELECT DISTINCT level_id FROM circuit_level_snapshots")}
    return [level_id for level_id in DISPLAY_ORDER if level_id in published]

def completed_level_ids(con, user_id):
    return {row["level_id"] for row in con.execute(
        """SELECT DISTINCT ca.level_id FROM circuit_level_attempts ca
           JOIN scores s ON s.id=ca.score_id AND s.user_id=ca.user_id
           WHERE ca.user_id=? AND s.completed=1""", (user_id,))}

def _parents(level_id):
    return GRAPH.get(level_id, {}).get("parentIds", [])

def _role(level_id):
    return GRAPH.get(level_id, {}).get("routeRole", "main")

def _is_unlocked(level_id, ordered, completed):
    if level_id not in ordered:
        return False
    parents = [parent for parent in _parents(level_id) if parent in ordered]
    return level_id in completed or all(parent in completed for parent in parents)

def level_ready(con, user_id, level_id):
    return _is_unlocked(level_id, ordered_level_ids(con),
                        completed_level_ids(con, user_id))

def catalog(con, user_id):
    ordered = ordered_level_ids(con)
    completed = completed_level_ids(con, user_id)
    volumes = []
    for volume_id, title, subtitle, level_ids in VOLUMES:
        levels = []
        for level_id in level_ids:
            if level_id not in ordered:
                continue
            spec = content.level_for(con, user_id, level_id, enroll=False)
            levels.append({
                "id": level_id, "chapterId": spec["chapterId"],
                "title": spec["title"], "description": spec.get("description", ""),
                "levelVersion": spec["version"], "layer": spec["layer"],
                # Controls which grades are needed to open the lesson.
                "parentIds": [parent for parent in _parents(level_id) if parent in ordered],
                # Controls rendered lines only. This field must NEVER be
                # used as an unlock prerequisite, especially for the
                # independent first side lesson ("与非门").
                "visualParentIds": [
                    parent for parent in VISUAL_ONLY_LINKS.get(
                        level_id, tuple(_parents(level_id)))
                    if parent in ordered
                ],
                "routeRole": _role(level_id),
                "completed": level_id in completed,
                "unlocked": _is_unlocked(level_id, ordered, completed),
            })
        if levels:
            volumes.append({"id": volume_id, "title": title,
                            "subtitle": subtitle, "levels": levels})
    return {
        "volumes": volumes,
        "completedCount": sum(level_id in completed for level_id in ordered),
        "totalCount": len(ordered),
        # When a main lesson and an optional side lesson are available,
        # guide the default focus along the story mainline, not sideways.
        "nextLevelId": next((level_id for level_id in MAIN_ORDER
                             if level_id in ordered
                             and _is_unlocked(level_id, ordered, completed)
                             and level_id not in completed), None)
            or next((level_id for level_id in ordered
                     if _is_unlocked(level_id, ordered, completed)
                     and level_id not in completed), None),
    }
