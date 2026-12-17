"""Exercise the shop through the student HTTP API and real SQLite transactions."""
import json
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from backend import database as db
from backend.server import create_server


class ShopTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.path = Path(tmp.name) / "shop-test.sqlite3"
        service = create_server("127.0.0.1", 0, cls.path)
        cls.addClassCleanup(service.server_close)
        worker = threading.Thread(target=service.serve_forever, daemon=True)
        worker.start()
        cls.addClassCleanup(worker.join)
        cls.addClassCleanup(service.shutdown)
        cls.url = f"http://127.0.0.1:{service.server_port}"
        cls.tokens = {}
        for role in ("student", "teacher", "admin"):
            username = f"shop_test_{role}"
            account = db.create_user(
                cls.path, username, "Temporary-test-password", username,
                role="student" if role == "student" else "teacher",
                is_admin=role == "admin",
            )
            cls.tokens[role] = db.login(cls.path, username, "Temporary-test-password")["token"]
            if role == "student":
                cls.user_id = account["id"]

    def setUp(self):
        with closing(db.connect(self.path)) as con, con:
            con.execute("DELETE FROM game_rewards WHERE user_id=?", (self.user_id,))
            con.execute("DELETE FROM game_wallets WHERE user_id=?", (self.user_id,))

    def request(self, path, body=None, role="student"):
        headers = {"Authorization": f"Bearer {self.tokens[role]}"}
        payload = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            payload = json.dumps(body).encode()
        req = Request(self.url + path, data=payload, headers=headers)
        try:
            response = urlopen(req, timeout=5)
        except HTTPError as error:
            response = error
        with response:
            return response.status, json.load(response)

    def fund(self):
        self.assertTrue(db.award_level_reward(self.path, self.user_id, "ch1", "ch1_cmos_not"))

    def buy(self, item_id="bronze-tally", **extra):
        return self.request("/api/shop/purchase", {"itemId": item_id, **extra})

    def test_catalog_and_initial_balance(self):
        status, state = self.request("/api/shop")
        self.assertEqual(status, 200)
        self.assertEqual((state["balance"], state["inventory"]), (0, {}))
        self.assertEqual(len(state["items"]), 5)
        self.assertEqual(len({item["id"] for item in state["items"]}), 5)
        for item in state["items"]:
            self.assertEqual(item["chapterId"], "ch1")
            self.assertIs(type(item["price"]), int)
            self.assertGreater(item["price"], 0)
            self.assertFalse(item["owned"])

    def test_purchase_uses_catalog_price_and_updates_inventory(self):
        self.fund()
        status, purchase = self.buy(price=1, balance=9999, alreadyOwned=True)
        self.assertEqual(status, 200)
        self.assertFalse(purchase["alreadyOwned"])
        self.assertEqual(purchase["balance"], 20)
        self.assertEqual(purchase["item"]["price"], 10)
        self.assertEqual(purchase["inventory"]["ch1"][0]["id"], "bronze-tally")
        _, profile = self.request("/api/game/profile")
        self.assertEqual(profile["inventory"], purchase["inventory"])
        self.assertEqual(profile["balance"], 20)
        ledger = next(row for row in profile["rewards"] if row["key"] == "shop:bronze-tally")
        self.assertEqual(ledger["amount"], -10)
        _, state = self.request("/api/shop")
        self.assertTrue(next(item for item in state["items"] if item["id"] == "bronze-tally")["owned"])

    def test_repeat_purchase_is_idempotent_even_after_other_spending(self):
        self.fund()
        self.assertEqual(self.buy()[0], 200)
        self.assertEqual(self.buy("oracle-bone-rubbing")[0], 200)
        status, repeat = self.buy()
        self.assertEqual(status, 200)
        self.assertTrue(repeat["alreadyOwned"])
        self.assertEqual(repeat["balance"], 0)
        self.assertEqual(len(repeat["inventory"]["ch1"]), 2)

    def test_insufficient_balance_rolls_back_wallet_and_inventory(self):
        for has_wallet in (False, True):
            with self.subTest(has_wallet=has_wallet):
                if has_wallet:
                    self.fund()
                before = db.game_profile(self.path, self.user_id)
                status, reply = self.buy("pottery-kiln-lamp")
                self.assertEqual(status, 400)
                self.assertEqual(reply["code"], "INSUFFICIENT_BALANCE")
                self.assertEqual(db.game_profile(self.path, self.user_id), before)

    def test_unknown_and_non_string_item_ids(self):
        for item_id in ("missing-item", ["bronze-tally"], None):
            with self.subTest(item_id=item_id):
                status, reply = self.buy(item_id)
                self.assertEqual(status, 404)
                self.assertEqual(reply["code"], "SHOP_ITEM_NOT_FOUND")

    def test_teacher_and_admin_are_forbidden(self):
        for role in ("teacher", "admin"):
            for path, body in (("/api/shop", None),
                               ("/api/shop/purchase", {"itemId": "bronze-tally"})):
                with self.subTest(role=role, path=path):
                    self.assertEqual(self.request(path, body=body, role=role)[0], 403)

    def test_concurrent_retries_only_debit_once(self):
        self.fund()
        with ThreadPoolExecutor(max_workers=2) as pool:
            replies = list(pool.map(lambda _: self.buy(), range(2)))
        self.assertEqual([status for status, _ in replies], [200, 200])
        self.assertEqual(sorted(reply["alreadyOwned"] for _, reply in replies), [False, True])
        profile = db.game_profile(self.path, self.user_id)
        self.assertEqual(profile["balance"], 20)
        self.assertEqual(len(profile["inventory"]["ch1"]), 1)
