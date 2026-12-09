# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Web sign-in: the same loopback cli_callback flow `multica login` uses (Multica v0.11.0,
server/cmd/multica/cmd_auth.go runAuthLoginBrowser; web validateCliCallback in
packages/views/auth/login-page.tsx).

1. Listen on 127.0.0.1, random port, one shot, random 128-bit state, 10 min deadline (LOGIN_TIMEOUT_S).
2. The user opens <app_url>/login?cli_callback=http://127.0.0.1:<port>/callback&cli_state=<state>.
3. Multica Web redirects the browser to /callback?token=<JWT>&state=<state>.
4. state must match; JWT -> POST /api/tokens (30 d) -> GET /api/me with the PAT -> store PAT.
The JWT lives only in a local variable of the callback handler and is never written or logged.
Any failure (state mismatch, timeout, PAT or /api/me error) stores no credential at all.
The listener closes as soon as the flow ends, whatever the outcome.
"""
from __future__ import annotations

import secrets
import socket
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable
from urllib.parse import parse_qs, quote, urlsplit

import credentials
from multica_client import InputError, MulticaClient, MulticaError, is_loopback_url, normalize_base_url

LOGIN_TIMEOUT_S = 600  # 10 minutes: first-time sign-ins (account creation, SSO) timed out at 5
PAT_NAME = "Kiro Crew agent-space-multica"

_PAGE = """<!doctype html><meta charset="utf-8"><title>Agent Space Multica</title>
<body style="font:16px system-ui;margin:4rem auto;max-width:32rem;line-height:1.6">
<h1 style="font-size:1.3rem">{title}</h1><p>{body}</p></body>"""

# The callback page opens in the user's browser, outside the app UI, so it cannot be translated there.
# The UI passes its active locale to /login/start; anything not Chinese gets English.
_PAGE_COPY: dict[str, dict[str, tuple[str, str]]] = {
    "en": {
        "not_found": ("Page not found", "Go back to Kiro Crew and start the sign-in again."),
        "finished": ("This sign-in has already ended", "Go back to Kiro Crew and sign in again if you need to."),
        "timeout": ("The sign-in timed out", "Go back to Kiro Crew and sign in again. You have 10 minutes."),
        "state_mismatch": ("This sign-in could not be verified", "No credential was saved. Go back to Kiro Crew and start again."),
        "no_token": ("Sign-in did not finish", "Multica did not issue an access token, so nothing was saved. Go back to Kiro Crew and try again."),
        "save_failed": ("Sign-in did not finish", "The app could not save the token, so nothing was saved. Go back to Kiro Crew and try again."),
        "succeeded": ("You're signed in", "You can close this tab and go back to Kiro Crew."),
    },
    "zh-CN": {
        "not_found": ("找不到这个页面", "请回到 Kiro Crew 重新开始登录。"),
        "finished": ("这次登录已经结束", "回到 Kiro Crew，需要的话再点一次登录。"),
        "timeout": ("登录超时了", "回到 Kiro Crew 再点一次登录，10 分钟内完成就好。"),
        "state_mismatch": ("这次登录没有通过校验", "没有保存任何凭证。回到 Kiro Crew 重新开始登录。"),
        "no_token": ("登录没有完成", "Multica 没有发下访问令牌，这次没有保存任何凭证。回到 Kiro Crew 再试一次。"),
        "save_failed": ("登录没有完成", "App 在保存时出了问题，这次没有保存任何凭证。回到 Kiro Crew 再试一次。"),
        "succeeded": ("登录成功", "可以关掉这个页面，回到 Kiro Crew 了。"),
    },
}


def page_language(locale: str) -> str:
    return "zh-CN" if locale.strip().lower().startswith("zh") else "en"

ClientFactory = Callable[[str, str, str], MulticaClient]


class LoginSession:
    def __init__(self, manager: "WebLogin", *, multica_url: str, app_url: str, workspace_id: str, storage: str, timeout_s: float, language: str = "en") -> None:
        self.manager = manager
        self.language = language
        self.multica_url = multica_url
        self.app_url = app_url
        self.workspace_id = workspace_id
        self.storage = storage
        self.state = secrets.token_hex(16)
        self.status = "waiting"  # waiting | exchanging | succeeded | failed
        self.error: str | None = None
        self.me_name: str | None = None
        self.deadline = time.time() + timeout_s
        self._lock = threading.Lock()
        session = self

        class Callback(BaseHTTPRequestHandler):
            def log_message(self, *_args: object) -> None:
                return  # the query string carries the JWT: never log it

            def do_GET(self) -> None:  # noqa: N802
                code, key = session._handle(self.path)
                title, body = _PAGE_COPY[session.language][key]
                encoded = _PAGE.format(title=title, body=body).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Referrer-Policy", "no-referrer")
                self.send_header("Content-Length", str(len(encoded)))
                self.end_headers()
                self.wfile.write(encoded)
                if session.status in ("succeeded", "failed"):
                    threading.Thread(target=session.close, daemon=True).start()

        # Loopback only (R16): never 0.0.0.0, never a LAN address.
        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Callback)
        self._server.daemon_threads = True
        self.port = self._server.server_address[1]
        self.callback_url = f"http://127.0.0.1:{self.port}/callback"
        self.login_url = f"{app_url}/login?cli_callback={quote(self.callback_url, safe='')}&cli_state={quote(self.state, safe='')}"
        self._thread = threading.Thread(target=self._server.serve_forever, kwargs={"poll_interval": 0.2}, daemon=True)
        self._thread.start()
        self._timer = threading.Timer(timeout_s, self._expire)
        self._timer.daemon = True
        self._timer.start()

    def _finish(self, status: str, error: str | None = None) -> None:
        self.status, self.error = status, error

    def _expire(self) -> None:
        with self._lock:
            if self.status == "waiting":
                self._finish("failed", "timeout")
        self.close()

    def _handle(self, raw_path: str) -> tuple[int, str]:
        parts = urlsplit(raw_path)
        if parts.path != "/callback":
            return 404, "not_found"
        query = parse_qs(parts.query, keep_blank_values=True)
        token = (query.get("token") or [""])[0]
        state = (query.get("state") or [""])[0]
        with self._lock:
            if self.status != "waiting":
                return 409, "finished"
            if time.time() > self.deadline:
                self._finish("failed", "timeout")
                return 410, "timeout"
            if not token or not secrets.compare_digest(state, self.state):
                self._finish("failed", "state_mismatch")
                return 400, "state_mismatch"
            self.status = "exchanging"
        result = self._exchange(token)
        del token  # the JWT goes out of scope here; it was never stored
        return result

    def _exchange(self, jwt: str) -> tuple[int, str]:
        try:
            pat = self.manager.client_factory(self.multica_url, jwt, self.workspace_id).create_pat(f"{PAT_NAME} ({socket.gethostname()[:40]})")
            me = self.manager.client_factory(self.multica_url, pat, self.workspace_id).me()
            credentials.save(self.manager.data_dir, multica_url=self.multica_url, workspace_id=self.workspace_id, pat=pat,
                             storage=self.storage, me_name=str(me.get("name") or ""), me_id=str(me.get("id") or ""),
                             # 0.4.7: the web address the user gave; left empty, the login page used the server address and
                             # nothing is saved, so the connection says "not set" and links fall back on the server address
                             web_url=self.app_url if self.app_url != self.multica_url else "")
        except MulticaError as exc:
            with self._lock:
                self._finish("failed", exc.code)
            return 502, "no_token"
        except Exception as exc:  # storage error etc.: still nothing half-saved by us
            with self._lock:
                self._finish("failed", f"internal_{type(exc).__name__}")
            return 500, "save_failed"
        with self._lock:
            self.me_name = str(me.get("name") or "")
            self._finish("succeeded")
        self.manager.on_success()
        return 200, "succeeded"

    def close(self) -> None:
        self._timer.cancel()
        try:
            self._server.shutdown()
        finally:
            self._server.server_close()

    def view(self) -> dict[str, Any]:
        return {"status": self.status, "error": self.error, "me_name": self.me_name,
                "expires_at": int(self.deadline), "login_url": self.login_url if self.status == "waiting" else None}


class WebLogin:
    """One sign-in at a time; starting a new one closes the previous listener."""

    def __init__(self, data_dir: Path, *, client_factory: ClientFactory = MulticaClient, on_success: Callable[[], None] = lambda: None,
                 timeout_s: float = LOGIN_TIMEOUT_S) -> None:
        self.data_dir = data_dir
        self.client_factory = client_factory
        self.on_success = on_success
        self.timeout_s = timeout_s
        self.session: LoginSession | None = None
        self._lock = threading.Lock()

    def start(self, *, multica_url: str, app_url: str, workspace_id: str, storage: str, locale: str = "en") -> dict[str, Any]:
        import re
        server = normalize_base_url(multica_url)
        web = normalize_base_url(app_url) if app_url.strip() else server
        if web == server and is_loopback_url(server):
            # 0.4.8 (live finding): a port-forward has the web app on another port (often 3000); <server>/login is a 404.
            # A public https one-origin deployment keeps the fallback above.
            raise InputError("web_url_required", "a loopback server address needs the Multica web address (the web app's own port)")
        if not re.fullmatch(r"[0-9A-Za-z-]{1,64}", workspace_id.strip()):
            raise InputError("invalid_workspace_id", "workspace_id is required")
        if storage not in credentials.STORAGE_MODES:
            raise InputError("invalid_storage", "storage must be file or memory")
        with self._lock:
            self.cancel()
            self.session = LoginSession(self, multica_url=server, app_url=web, workspace_id=workspace_id.strip(), storage=storage, timeout_s=self.timeout_s, language=page_language(locale))
            return self.session.view()

    def status(self) -> dict[str, Any]:
        return self.session.view() if self.session else {"status": "idle", "error": None, "me_name": None, "expires_at": None, "login_url": None}

    def cancel(self) -> None:
        session = self.session
        if session and session.status == "waiting":
            session._finish("failed", "cancelled")
            session.close()
