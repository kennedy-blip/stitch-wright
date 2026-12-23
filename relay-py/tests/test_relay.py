import http.client
import json
import os
import sqlite3
import sys
import tempfile
import threading
import unittest
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from stitchwright_relay.server import Settings, makeServer

TOKEN = "relay-test-token-0123456789-abcdefghijkl"
ORIGIN = "https://studio.example"
WORKSPACE = "11111111-2222-4333-8444-555555555555"
OUTCOME = {"tests": 0, "passed": 0, "failed": 0}


def tearDownModule():
    target = os.environ.get("STITCHWRIGHT_RELAY_REPORT")
    if target:
        Path(target).write_text(json.dumps(OUTCOME, indent=2) + "\n", encoding="ascii")


class RelayCase(unittest.TestCase):
    def run(self, result=None):
        result = result if result is not None else self.defaultTestResult()
        before = len(result.failures) + len(result.errors)
        super().run(result)
        failed = len(result.failures) + len(result.errors) > before
        OUTCOME["tests"] += 1
        OUTCOME["failed" if failed else "passed"] += 1
        return result

    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.database = os.path.join(self.folder.name, "relay.db")
        self.server = makeServer(Settings(TOKEN, self.database, [ORIGIN]))
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)
        self.folder.cleanup()

    def send(self, method, path, body=None, headers=None, token=TOKEN, workspace=WORKSPACE):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        sent = {"Content-Type": "application/json"}
        if token:
            sent["Authorization"] = "Bearer " + token
        if workspace:
            sent["X-Stitchwright-Workspace"] = workspace
        sent.update(headers or {})
        data = body if isinstance(body, (bytes, type(None))) else json.dumps(body).encode("utf-8")
        connection.request(method, path, data, sent)
        response = connection.getresponse()
        text = response.read()
        connection.close()
        return response.status, json.loads(text) if text else None, response.headers

    def path(self, resource="charts", ident=WORKSPACE, query=""):
        return "/v1/" + resource + "/" + ident + "/operations" + query

    def operation(self, payload="cipher"):
        return {"operationId": str(uuid.uuid4()), "kind": "put", "payload": payload}

    def test_health_needs_no_token(self):
        status, body, _ = self.send("GET", "/health", token=None, workspace=None)
        self.assertEqual((status, body), (200, {"status": "ok"}))

    def test_startup_refuses_bad_settings(self):
        for environment in ({}, {"STITCHWRIGHT_RELAY_TOKEN": "short", "STITCHWRIGHT_RELAY_DB": "x"}, {"STITCHWRIGHT_RELAY_TOKEN": TOKEN}):
            with self.assertRaises(ValueError):
                Settings.fromEnvironment(environment)
        with self.assertRaises(ValueError):
            Settings(TOKEN, "x", ["*"])

    def test_auth_failures(self):
        for token in (None, "wrong" * 10, TOKEN + "x"):
            self.assertEqual(self.send("GET", self.path(), token=token)[0], 401)
            self.assertEqual(self.send("POST", self.path(), self.operation(), token=token)[0], 401)
        self.assertEqual(self.send("GET", self.path(), headers={"Authorization": TOKEN})[0], 401)

    def test_store_then_duplicate(self):
        operation = self.operation()
        status, body, _ = self.send("POST", self.path(), operation)
        self.assertEqual((status, body["accepted"], body["result"]), (201, True, "stored"))
        status, body, _ = self.send("POST", self.path(), operation)
        self.assertEqual((status, body["accepted"], body["result"]), (200, True, "duplicate"))
        self.assertEqual(len(self.send("GET", self.path())[1]["operations"]), 1)

    def test_batch_reports_each_operation(self):
        first, second = self.operation(), self.operation()
        self.send("POST", self.path(), first)
        status, body, _ = self.send("POST", self.path(), {"operations": [first, second]})
        self.assertEqual(status, 201)
        self.assertEqual([entry["result"] for entry in body["results"]], ["duplicate", "stored"])
        self.assertEqual(self.send("POST", self.path(), {"operations": [self.operation() for _ in range(501)]})[0], 413)

    def test_cursor_paging_and_limit_clamp(self):
        self.send("POST", self.path(), {"operations": [self.operation(str(n)) for n in range(230)]})
        self.assertEqual(len(self.send("GET", self.path())[1]["operations"]), 100)
        self.assertEqual(len(self.send("GET", self.path(query="?limit=9999"))[1]["operations"]), 230)
        self.assertEqual(len(self.send("GET", self.path(query="?limit=0"))[1]["operations"]), 1)
        seen, cursor = [], 0
        while True:
            page = self.send("GET", self.path(query="?after=" + str(cursor) + "&limit=90"))[1]
            if not page["operations"]:
                break
            seen += [entry["payload"] for entry in page["operations"]]
            cursor = page["nextCursor"]
        self.assertEqual(seen, [str(n) for n in range(230)])
        self.assertEqual(self.send("GET", self.path(query="?after=x"))[0], 400)
        self.assertEqual(self.send("GET", self.path(query="?after=-1"))[0], 400)

    def test_streams_are_separate(self):
        self.send("POST", self.path("charts"), self.operation())
        self.assertEqual(self.send("GET", self.path("yarn"))[1]["operations"], [])
        other = str(uuid.uuid4())
        self.assertEqual(self.send("GET", self.path("charts"), workspace=other)[1]["operations"], [])

    def test_oversize(self):
        self.assertEqual(self.send("POST", self.path(), self.operation("x" * (256 * 1024)))[0], 201)
        self.assertEqual(self.send("POST", self.path(), self.operation("x" * (256 * 1024 + 1)))[0], 413)
        headers = {"Content-Length": str(8 * 1024 * 1024 + 1)}
        self.assertEqual(self.send("POST", self.path(), b"{}", headers=headers)[0], 413)

    def test_injection_shaped_ids(self):
        for ident in ("1%27%20OR%20%271%27=%271", "x';DROP%20TABLE%20operations;--", "A" * 36, "../" + "a" * 33):
            self.assertEqual(self.send("GET", self.path(ident=ident))[0], 400)
        self.assertEqual(self.send("GET", self.path(), workspace="' OR 1=1 --")[0], 400)
        self.assertEqual(self.send("GET", self.path("operations"))[0], 400)
        payload = "'); DROP TABLE operations; --"
        self.assertEqual(self.send("POST", self.path(), self.operation(payload))[0], 201)
        self.assertEqual(self.send("GET", self.path())[1]["operations"][0]["payload"], payload)

    def test_malformed_bodies(self):
        bad = [
            b"{",
            b"\xff\xfe",
            [],
            {"operations": []},
            {"operations": [1]},
            {**self.operation(), "operationId": "ABC"},
            {**self.operation(), "operationId": str(uuid.uuid4()).upper()},
            {**self.operation(), "kind": "merge"},
            {**self.operation(), "payload": {"plain": True}},
        ]
        for body in bad:
            self.assertEqual(self.send("POST", self.path(), body)[0], 400, body)

    def test_rejected_batch_stores_nothing(self):
        self.send("POST", self.path(), {"operations": [self.operation(), {"operationId": "bad"}]})
        self.assertEqual(self.send("GET", self.path())[1]["operations"], [])

    def test_wrong_method(self):
        for method in ("PUT", "DELETE", "PATCH"):
            self.assertEqual(self.send(method, self.path())[0], 405)
        self.assertEqual(self.send("POST", "/health", {})[0], 405)

    def test_cors_allow_and_deny(self):
        status, _, headers = self.send("OPTIONS", self.path(), headers={"Origin": ORIGIN}, token=None)
        self.assertEqual((status, headers["Access-Control-Allow-Origin"], headers["Vary"]), (204, ORIGIN, "Origin"))
        self.assertIn("Authorization", headers["Access-Control-Allow-Headers"])
        status, _, headers = self.send("OPTIONS", self.path(), headers={"Origin": "https://evil.example"}, token=None)
        self.assertEqual((status, headers["Access-Control-Allow-Origin"], headers["Vary"]), (403, None, "Origin"))
        self.assertEqual(self.send("GET", self.path(), headers={"Origin": ORIGIN})[2]["Access-Control-Allow-Origin"], ORIGIN)
        self.assertIsNone(self.send("GET", self.path(), headers={"Origin": "https://evil.example"})[2]["Access-Control-Allow-Origin"])

    def test_database_uses_wal(self):
        connection = sqlite3.connect(self.database)
        self.assertEqual(connection.execute("PRAGMA journal_mode").fetchone()[0], "wal")
        connection.close()


if __name__ == "__main__":
    unittest.main()
