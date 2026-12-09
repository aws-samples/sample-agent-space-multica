# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Web sign-in (cli_callback -> /api/tokens -> /api/me): state check, timeout, nothing stored on failure,
JWT never written, listener loopback-only and closed afterwards. No real Multica: a transport double."""
from __future__ import annotations

import json
import secrets
import socket
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

import credentials  # noqa: E402
from multica_client import InputError, MulticaClient, PAT_DAYS  # noqa: E402
from web_login import WebLogin, page_language  # noqa: E402

JWT = "eyJhbGciOiJIUzI1NiJ9.test-only-jwt.signature"
PAT = "mul_" + secrets.token_hex(12)  # fake minted PAT generated per run: no token-shaped literal in source


class FakeMultica:
    def __init__(self, token_status: int = 201, me_status: int = 200, expires_at: str | None = "2026-12-23T00:00:00Z") -> None:
        self.token_status, self.me_status, self.expires_at = token_status, me_status, expires_at
        self.calls: list[tuple[str, str, str, dict | None]] = []

    def __call__(self, method: str, url: str, headers: dict, body: bytes | None):
        path = "/" + url.split("://", 1)[1].split("/", 1)[1]
        bearer = headers.get("Authorization", "").removeprefix("Bearer ")
        self.calls.append((method, path, bearer, json.loads(body) if body else None))
        if method == "POST" and path == "/api/tokens":
            if bearer != JWT:
                return 401, b'{"error":"unauthorized"}'
            if self.token_status != 201:
                return self.token_status, b'{"error":"failed to create token"}'
            return 201, json.dumps({"id": "t1", "token": PAT, "expires_at": self.expires_at}).encode()
        if method == "GET" and path == "/api/me":
            if bearer != PAT or self.me_status != 200:
                return 401, b'{"error":"unauthorized"}'
            return 200, b'{"id":"u1","name":"demo-owner"}'
        return 404, b"{}"


def hit(url: str) -> int:
    try:
        with urllib.request.urlopen(url, timeout=5) as response:  # nosec B310 -- the test calls the local loopback callback
            return response.status
    except urllib.error.HTTPError as exc:
        return exc.code


def wait_closed(port: int, limit_s: float = 3.0) -> bool:
    deadline = time.time() + limit_s
    while time.time() < deadline:
        with socket.socket() as probe:
            probe.settimeout(0.2)
            if probe.connect_ex(("127.0.0.1", port)) != 0:
                return True
        time.sleep(0.05)
    return False


class WebLoginFlow(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.fake = FakeMultica()
        self.login = WebLogin(self.dir, client_factory=lambda url, token, ws: MulticaClient(url, token, ws, transport=self.fake), timeout_s=5)

    def tearDown(self) -> None:
        self.login.cancel()
        self.tmp.cleanup()

    def start(self, storage: str = "file", app_url: str = "http://127.0.0.1:13000", multica_url: str = "http://127.0.0.1:18080") -> tuple[dict, str, str]:
        view = self.login.start(multica_url=multica_url, app_url=app_url, workspace_id="ws-1", storage=storage)
        query = parse_qs(urlsplit(view["login_url"]).query)
        return view, query["cli_callback"][0], query["cli_state"][0]

    def assert_nothing_stored(self) -> None:
        self.assertIsNone(credentials.load_connection(self.dir))
        self.assertFalse((self.dir / "secrets" / "multica-pat").exists())
        for path in self.dir.rglob("*"):
            if path.is_file():
                self.assertNotIn(JWT, path.read_text(errors="ignore"))

    def test_login_url_matches_multica_cli_callback_contract(self):
        view, callback, state = self.start()
        self.assertTrue(view["login_url"].startswith("http://127.0.0.1:13000/login?cli_callback="))
        parts = urlsplit(callback)
        self.assertEqual((parts.scheme, parts.hostname, parts.path), ("http", "127.0.0.1", "/callback"))  # web accepts only http + loopback/RFC1918
        self.assertEqual(len(state), 32)
        _, _, other_state = self.start()
        self.assertNotEqual(state, other_state)  # fresh random state each time

    def test_success_mints_30_day_pat_checks_me_and_stores_only_the_pat(self):
        _, callback, state = self.start()
        port = urlsplit(callback).port
        self.assertEqual(hit(f"{callback}?token={JWT}&state={state}"), 200)
        status = self.login.status()
        self.assertEqual((status["status"], status["me_name"]), ("succeeded", "demo-owner"))
        self.assertNotIn(JWT, json.dumps(status)); self.assertNotIn(PAT, json.dumps(status))
        token_call = [c for c in self.fake.calls if c[1] == "/api/tokens"][0]
        self.assertEqual(token_call[2], JWT)
        self.assertEqual(token_call[3]["expires_in_days"], PAT_DAYS)
        self.assertEqual(PAT_DAYS, 30)
        self.assertIn(("GET", "/api/me", PAT, None), self.fake.calls)
        self.assertEqual(credentials.load_pat(self.dir, "file"), PAT)
        self.assertEqual(credentials.load_connection(self.dir)["multica_url"], "http://127.0.0.1:18080")
        for path in self.dir.rglob("*"):
            if path.is_file():
                self.assertNotIn(JWT, path.read_text(errors="ignore"))
        self.assertTrue(wait_closed(port), "listener must close after use")

    def test_the_web_address_is_saved_and_an_empty_one_stays_not_set(self):
        # 0.4.7: links open the saved web address; left empty, the login page used the server address, and saving that
        # would read as "set" on the connection card, so nothing is saved and links fall back on the server address.
        # (0.4.8: an empty web address is only allowed for a non-loopback server, so that case uses a public one)
        for server, app_url, saved in (("http://127.0.0.1:18080", "http://127.0.0.1:13000", "http://127.0.0.1:13000"), ("https://multica.example.com", "", "")):
            view, callback, state = self.start(app_url=app_url, multica_url=server)
            self.assertTrue(view["login_url"].startswith((app_url or server) + "/login?"))
            self.assertEqual(hit(f"{callback}?token={JWT}&state={state}"), 200)
            self.assertEqual(credentials.load_connection(self.dir)["web_url"], saved, app_url)

    def test_loopback_server_without_a_web_address_is_refused_before_listening(self):
        # 0.4.8 live finding: server http://127.0.0.1:18080 and an empty web address opened 18080/login, a 404.
        for app_url in ("", "  ", "http://127.0.0.1:18080", "http://127.0.0.1:18080/"):
            with self.assertRaises(InputError, msg=repr(app_url)) as refused:
                self.login.start(multica_url="http://127.0.0.1:18080", app_url=app_url, workspace_id="ws-1", storage="file")
            self.assertEqual(refused.exception.code, "web_url_required")
            self.assertIsNone(self.login.session)  # nothing listens, nothing opens
        with self.assertRaises(InputError) as refused:
            self.login.start(multica_url="http://localhost:8080", app_url="", workspace_id="ws-1", storage="file")
        self.assertEqual(refused.exception.code, "web_url_required")
        # a public https one-origin deployment keeps the fallback: the login page is on the server address
        view, _, _ = self.start(app_url="", multica_url="https://multica.example.com")
        self.assertTrue(view["login_url"].startswith("https://multica.example.com/login?cli_callback="))
        self.login.cancel()
        view, _, _ = self.start(app_url="http://127.0.0.1:3000")
        self.assertTrue(view["login_url"].startswith("http://127.0.0.1:3000/login?"))

    def test_state_mismatch_stores_nothing_and_closes(self):
        _, callback, _ = self.start()
        self.assertEqual(hit(f"{callback}?token={JWT}&state=forged"), 400)
        self.assertEqual(self.login.status()["error"], "state_mismatch")
        self.assertFalse([c for c in self.fake.calls if c[1] == "/api/tokens"])
        self.assert_nothing_stored()
        self.assertTrue(wait_closed(urlsplit(callback).port))

    def test_missing_token_or_wrong_path(self):
        _, callback, state = self.start()
        base = callback.rsplit("/", 1)[0]
        self.assertEqual(hit(f"{base}/other?token={JWT}&state={state}"), 404)
        self.assertEqual(self.login.status()["status"], "waiting")  # unrelated path does not end the flow
        self.assertEqual(hit(f"{callback}?state={state}"), 400)
        self.assert_nothing_stored()

    def test_timeout_stores_nothing_and_closes(self):
        self.login.timeout_s = 0.3
        _, callback, state = self.start()
        time.sleep(0.6)
        self.assertEqual(self.login.status()["error"], "timeout")
        self.assertTrue(wait_closed(urlsplit(callback).port))
        self.assert_nothing_stored()

    def test_pat_creation_failure_stores_nothing(self):
        self.fake.token_status = 500
        _, callback, state = self.start()
        self.assertEqual(hit(f"{callback}?token={JWT}&state={state}"), 502)
        self.assertEqual(self.login.status()["status"], "failed")
        self.assert_nothing_stored()

    def test_non_expiring_pat_is_refused(self):
        self.fake.expires_at = None
        _, callback, state = self.start()
        self.assertEqual(hit(f"{callback}?token={JWT}&state={state}"), 502)
        self.assertEqual(self.login.status()["error"], "token_without_expiry")
        self.assert_nothing_stored()

    def test_me_failure_stores_nothing(self):
        self.fake.me_status = 401
        _, callback, state = self.start()
        self.assertEqual(hit(f"{callback}?token={JWT}&state={state}"), 502)
        self.assert_nothing_stored()

    def test_one_shot_and_cancel(self):
        _, callback, state = self.start(storage="memory")
        self.assertEqual(hit(f"{callback}?token={JWT}&state={state}"), 200)
        self.assertEqual(credentials.load_pat(self.dir, "memory"), PAT)
        self.assertTrue(wait_closed(urlsplit(callback).port))
        credentials.clear(self.dir)
        _, callback2, _ = self.start()
        self.login.cancel()
        self.assertEqual(self.login.status()["error"], "cancelled")
        self.assertTrue(wait_closed(urlsplit(callback2).port))

    def test_rejects_bad_urls_before_listening(self):
        with self.assertRaises(InputError) as bad_url:
            self.login.start(multica_url="http://multica.example.com", app_url="", workspace_id="ws", storage="file")
        with self.assertRaises(InputError) as bad_workspace:
            self.login.start(multica_url="https://m.example", app_url="", workspace_id="", storage="file")
        self.assertEqual((bad_url.exception.code, bad_workspace.exception.code), ("invalid_multica_url", "invalid_workspace_id"))
        self.assertIsNone(self.login.session)

    def test_callback_page_follows_the_ui_locale_and_falls_back_to_english(self):
        self.assertEqual([page_language(tag) for tag in ("zh-CN", "zh", "en", "fr", "")], ["zh-CN", "zh-CN", "en", "en", "en"])
        for locale, expected in (("zh-CN", "登录成功"), ("de", "You're signed in")):
            self.fake = FakeMultica()
            view = self.login.start(multica_url="http://127.0.0.1:18080", app_url="http://127.0.0.1:13000", workspace_id="ws-1", storage="memory", locale=locale)
            query = parse_qs(urlsplit(view["login_url"]).query)
            with urllib.request.urlopen(f"{query['cli_callback'][0]}?token={JWT}&state={query['cli_state'][0]}", timeout=5) as response:  # nosec B310 -- the test calls the local loopback callback
                self.assertIn(expected, response.read().decode("utf-8"))


class LoginWindow(unittest.TestCase):
    def test_default_window_is_ten_minutes_and_copy_says_so(self):
        import web_login
        self.assertEqual(web_login.LOGIN_TIMEOUT_S, 600)
        self.assertEqual(WebLogin(Path(tempfile.mkdtemp())).timeout_s, 600)
        self.assertIn("10 minutes", web_login._PAGE_COPY["en"]["timeout"][1])
        self.assertIn("10 分钟", web_login._PAGE_COPY["zh-CN"]["timeout"][1])


if __name__ == "__main__":
    unittest.main()
