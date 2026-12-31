# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""0.4.3 (REVIEW_0.4.2 C-7): the HTTP Handler itself, on a real ThreadingHTTPServer bound to 127.0.0.1 on a free port.

The gateway's proxy signature check is replaced by a controllable double (the real one lives in Kiro Crew), so these tests
cover what server.py owns: health without auth, 401 before any route runs, the 64 KiB body cap, the Transfer-Encoding
refusal, the JSON body check, the consent refusal over HTTP, and the artifact download (headers, bytes, no path escape)."""
from __future__ import annotations

import http.client
import json
import shutil
import sys
import threading
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_mcp import McpHarness  # noqa: E402

GOOD = "signed-by-the-gateway"


class HttpHarness(McpHarness):
    """The real Handler on a loopback port, with the signature check replaced; no tests of its own (test_attachments
    reuses it)."""

    def setUp(self) -> None:
        super().setUp()
        self.seen: list[dict] = []
        self._verify = self.server.verify_proxy_request_v2

        def verify(header, nonce, *, method, target, body, replay_cache):
            self.seen.append({"method": method, "target": target, "body": body})
            return header == GOOD

        self.server.verify_proxy_request_v2 = verify
        self.httpd = self.server.ThreadingHTTPServer(("127.0.0.1", 0), self.server.Handler)
        self.httpd.daemon_threads = True
        threading.Thread(target=self.httpd.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True).start()

    def tearDown(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
        self.server.verify_proxy_request_v2 = self._verify
        super().tearDown()

    def request(self, method: str, path: str, body: bytes | None = None, headers: dict | None = None, signed: bool = True):
        conn = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1], timeout=5)
        headers = dict(headers or {})
        if signed:
            headers[self.server.PROXY_V2_HEADER] = GOOD
        conn.request(method, path, body=body, headers=headers)
        response = conn.getresponse()
        data = response.read()
        conn.close()
        return response, data


class HttpHandler(HttpHarness):
    def test_binds_loopback_only(self):
        self.assertEqual(self.httpd.server_address[0], "127.0.0.1")

    def test_health_needs_no_auth_and_everything_else_does(self):
        response, data = self.request("GET", "/health", signed=False)
        self.assertEqual((response.status, json.loads(data)), (200, {"ok": True}))
        response, data = self.request("GET", "/api/board", signed=False)
        self.assertEqual((response.status, json.loads(data)["error"]), (401, "proxy_auth_required"))
        response, data = self.request("POST", "/api/tasks/abc/cancel", b'{"user_confirmed": true}', signed=False)
        self.assertEqual(response.status, 401)
        self.assertFalse([c for c in self.fake.calls if c[0] != "GET"])  # refused before any route ran
        self.assertEqual(self.seen[-1], {"method": "POST", "target": "/api/tasks/abc/cancel", "body": b'{"user_confirmed": true}'})

    def test_signed_board_read_and_response_headers(self):
        response, data = self.request("GET", "/api/board")
        self.assertEqual(response.status, 200)
        self.assertEqual((response.getheader("Cache-Control"), response.getheader("X-Content-Type-Options")), ("no-store", "nosniff"))
        self.assertIn("tasks", json.loads(data))
        self.assertTrue(response.getheader("Server").startswith("AgentSpaceMultica/0.7.0"))

    def test_body_limits_and_shape(self):
        response, data = self.request("POST", "/api/launch", b"x" * (self.server.MAX_REQUEST_BYTES + 1))
        self.assertEqual((response.status, json.loads(data)["error"]), (413, "request_too_large"))
        response, data = self.request("POST", "/api/launch", b"{}", headers={"Transfer-Encoding": "chunked"})
        self.assertEqual((response.status, json.loads(data)["error"]), (400, "transfer_encoding_unsupported"))
        response, data = self.request("POST", "/api/launch", b"[1, 2]")
        self.assertEqual((response.status, json.loads(data)["error"]), (400, "invalid_body"))
        response, data = self.request("POST", "/api/launch", b"{not json")
        self.assertEqual((response.status, json.loads(data)["error"]), (400, "invalid_body"))
        response, data = self.request("GET", "/api/nope")
        self.assertEqual(response.status, 404)

    def test_write_without_consent_is_refused_over_http(self):
        response, data = self.request("POST", "/api/tasks/abc/rerun", b"{}")
        self.assertEqual((response.status, json.loads(data)["error"]), (400, "user_confirmation_required"))
        self.assertFalse([c for c in self.fake.calls if c[0] != "GET"])

    def test_artifact_download_streams_a_verified_file_only(self):
        task_id = "0000000a-0000-4000-8000-00000000000a"
        folder = self.server.BRIDGE.artifacts_root / task_id
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "deck.pptx").write_bytes(b"PK\x03\x04deck")
        with self.store.tx() as db:
            db.execute("INSERT INTO artifacts(task_id,name,correlation_id,status,local_path,updated_at) VALUES(?,?,?,?,?,?)",
                       (task_id, "deck.pptx", "c-1", "downloaded", str(folder / "deck.pptx"), time.time()))
        try:
            response, data = self.request("GET", f"/api/artifacts/{task_id}/deck.pptx")
            self.assertEqual((response.status, data), (200, b"PK\x03\x04deck"))
            self.assertEqual(response.getheader("Content-Type"), "application/octet-stream")
            self.assertEqual(response.getheader("Content-Disposition"), "attachment; filename*=UTF-8''deck.pptx")
            self.assertEqual(response.getheader("Content-Security-Policy"), "sandbox; default-src 'none'")
            for path in (f"/api/artifacts/{task_id}/..%2Fbridge.sqlite3", f"/api/artifacts/{task_id}/other.pptx", "/api/artifacts/x/deck.pptx"):
                response, _ = self.request("GET", path)
                self.assertEqual(response.status, 404, path)
            response, _ = self.request("GET", f"/api/artifacts/{task_id}/deck.pptx", signed=False)
            self.assertEqual(response.status, 401)
        finally:
            shutil.rmtree(folder, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
