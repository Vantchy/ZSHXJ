"""Exercise formal submissions and the real wallet in an isolated database."""
import json
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.request import Request, urlopen

from backend import database as db
from backend.server import create_server


class CircuitCoinRewardTests(unittest.TestCase):
    def test_current_submission_and_wallet(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "coins.sqlite3"
            with create_server("127.0.0.1", 0, path) as service:
                worker = threading.Thread(target=service.serve_forever, daemon=True)
                worker.start()
                try:
                    self.check_rewards(path, service.server_port)
                finally:
                    service.shutdown()
                    worker.join()

    def check_rewards(self, path, port):
        user = "coin_test_student"
        password = "Temporary-test-password"
        account = db.create_user(path, user, password, user, role="student")
        token = db.login(path, user, password)["token"]

        def request(route, body=None):
            payload = json.dumps(body).encode() if body is not None else None
            req = Request(f"http://127.0.0.1:{port}/api/{route}", payload, {
                "Authorization": f"Bearer {token}", "Content-Type": "application/json"})
            with urlopen(req, timeout=10) as response:
                return json.load(response)

        prefix = "levels/ch1_cmos_nand/"
        level = request(prefix.rstrip("/"))["level"]
        version = level["levelVersion"]
        draft = {"levelVersion": version, "graph": level["initialGraph"], "simulationState": {}}
        db.save_progress(path, account["id"], "ch1", "workshop_draft",
                         {"schemaVersion": 2, "circuitLevels": {"ch1_cmos_nand": draft}}, 0)
        perfect = json.loads((Path(__file__).parent / "circuit_fixtures/cmos_nand.json").read_text())
        partial = {"schemaVersion": 1, "components": [
            {"id": "A", "type": "input", "name": "A", "x": 0, "y": 0},
            {"id": "B", "type": "input", "name": "B", "x": 0, "y": 0},
            {"id": "G", "type": "gnd", "x": 0, "y": 0},
            {"id": "Y", "type": "output", "name": "Y", "x": 0, "y": 0}],
            "wires": [{"from": {"comp": "G", "pin": "out"}, "to": {"comp": "Y", "pin": "in"}}]}
        start = request("game/profile")["balance"]
        for graph, awarded, delta in [(partial, None, 0), (perfect, True, 30),
                                      (perfect, False, 30), (partial, None, 30)]:
            attempt = request(prefix + "attempts/start", {"levelVersion": version})
            body = {"levelVersion": version, "attemptId": attempt["attemptId"], "graph": graph}
            result = request(prefix + "submit", body)
            self.assertIs(result["submission"]["completed"], graph is perfect)
            if awarded is None:
                self.assertIsNone(result["coinReward"])
            else:
                self.assertEqual(result["coinReward"], {"amount": 30, "awarded": awarded})
                self.assertIs(result["coinReward"]["awarded"], awarded)
                replay = request(prefix + "submit", body)
                self.assertIs(replay["coinReward"]["awarded"], False)
            self.assertEqual(request("game/profile")["balance"], start + delta)
