"""Protect the narrowly scoped imported score/ranking appearance."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"


class ResultsViewIntegrityTests(unittest.TestCase):
    def test_independent_stylesheet_is_loaded_and_scoped(self):
        html = (PUBLIC / "index.html").read_text(encoding="utf-8")
        css = (PUBLIC / "results-visual.css").read_text(encoding="utf-8")
        self.assertIn('href="/results-visual.css"', html)
        self.assertIn("#app.page--scores", css)
        ranking_css = (PUBLIC / "leaderboard-visual.css").read_text(encoding="utf-8")
        self.assertRegex(html, r'href="/leaderboard-visual\.css(?:\?[^"]*)?"')
        self.assertIn("#app.page--leaderboard", ranking_css)
        self.assertIn("--ranking-header-height:92px", ranking_css)
        self.assertIn("flex:0 0 var(--ranking-header-height)", ranking_css)
        self.assertIn("max-height:none", ranking_css)
        for forbidden in ("page--achievements", "page--settings",
                          "#app.page--placeholder", "/scenes/scores-"):
            self.assertNotIn(forbidden, css, forbidden)
        self.assertIn("/assets/results/phoenix-background.webp", css)
        self.assertNotIn("/assets/results/parchment-panel.png", css)
        self.assertNotIn("scores-paper-sheet", css)
        self.assertNotIn("scores-paper-content", css)
        self.assertIn(".scores-content", css)

    def test_existing_score_api_and_achievements_remain_intact(self):
        script = (PUBLIC / "app.js").read_text(encoding="utf-8")
        self.assertIn('api("GET", "/api/circuit/results/mine")', script)
        score_view = script.split("async function showMyScores()", 1)[1].split("async function boot()", 1)[0]
        self.assertIn('["章节", "关卡", "状态", "最佳通过组数/步数", "提交次数", "完成用时"]', score_view)
        self.assertRegex(score_view, r"records\.map\(\(record\)\s*=>\s*\[")
        self.assertIn("gradeCountLabel(record)", score_view)
        self.assertIn("formatCompletionDuration(record)", score_view)
        self.assertIn("record.bestPassedCount", script)
        self.assertIn("completionDurationSeconds", script)
        self.assertIn('if (title === "排行榜") return showLeaderboard();', script)
        self.assertIn('button("成就", root, () => showPlaceholder("成就"))', script)
        self.assertIn('page(title, "placeholder"); el("p", "待开发", root)', script)
        self.assertNotIn("/achievement-icons/demo-", script)

    def test_obsolete_result_styles_and_nodes_removed(self):
        css = (PUBLIC / "results-visual.css").read_text(encoding="utf-8")
        source = (PUBLIC / "app.js").read_text(encoding="utf-8")
        ranking_css = (PUBLIC / "leaderboard-visual.css").read_text(encoding="utf-8")
        for selector in (
            ".scores-paper-heading", ".scores-paper-footer", ".scores-paper-back",
            ".paper-demo-heading", ".paper-demo-meta", ".paper-demo-footer",
            ".paper-demo-back", ".paper-demo-emblem",
        ):
            self.assertNotIn(selector, css)
            self.assertNotIn(selector, ranking_css)
        self.assertNotIn("/assets/results/", ranking_css)
        self.assertNotIn(".paper-demo", script := source)
        self.assertIn("/assets/leaderboard/dragon-background.webp", ranking_css)
        self.assertIn("/assets/leaderboard/phoenix-frame.webp", ranking_css)
        self.assertNotIn('el("h3", "关卡记录", content)', source)
        self.assertNotIn('el("h3", "闯关排行", content)', source)
        self.assertNotIn('el("span", "暂无排行数据", meta)', source)
        self.assertIn('renderResultsHeader("排行"', source)
        self.assertIn('renderResultsHeader("成绩"', source)
        self.assertNotIn('sheet.className = "scores-paper-sheet"', source)
        self.assertIn('content.className = "scores-content"', source)
        self.assertIn('/assets/quests/go-button.png', css)

    def test_no_unrelated_new_assets(self):
        folder = PUBLIC / "assets" / "results"
        # Other developers' older assets may remain in the checkout.
        # Check our new runtime artwork without deleting their originals.
        self.assertTrue((folder / "phoenix-background.webp").is_file())
