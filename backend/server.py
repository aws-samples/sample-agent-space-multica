# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""agent-space-multica backend: loopback-only, proxy-authenticated, stateless (state in SQLite)."""
from __future__ import annotations

import json
import os
import re
import shutil
import signal
import sys
import threading
import time
import urllib.parse
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from kiro_crew.apps.proxy_auth import (  # noqa: E402
    PROXY_NONCE_HEADER,
    PROXY_V2_HEADER,
    ProxyPrincipalReplayCache,
    verify_proxy_request_v2,
)

import agent_tools  # noqa: E402
import attachments  # noqa: E402
import credentials  # noqa: E402
import runtime  # noqa: E402
import bot_records  # noqa: E402
from multica_client import ID_PATTERN, InputError, MulticaClient, MulticaError, NotFound, normalize_base_url  # noqa: E402
from web_login import WebLogin, page_language  # noqa: E402

MAX_REQUEST_BYTES = 64 * 1024
MAX_RESPONSE_BYTES = 4 * 1024 * 1024
DATA_DIR = runtime.data_dir()
BRIDGE = runtime.open_bridge(DATA_DIR)
HOLDER = f"backend-{os.getpid()}"
_REPLAY_CACHE = ProxyPrincipalReplayCache(max_entries=4096)
_WAKE = threading.Event()
_TASK_ROUTE = re.compile(rf"^/api/tasks/({ID_PATTERN})/(cancel|rerun)$")
#: 0.5.1: the words of the feedback that started a run, read from Multica on request (never stored); GET only
_FEEDBACK_TEXT_ROUTE = re.compile(rf"^/api/tasks/({ID_PATTERN})/feedback$")
_ARTIFACT_ROUTE = re.compile(rf"^/api/artifacts/({ID_PATTERN})/([^/?#]{{1,800}})$")
STAGE_ROUTE = "/api/files/stage"  # attachments phase 1: POST ?name=<file name>, body = the file's bytes
WEB_LOGIN = WebLogin(DATA_DIR, on_success=_WAKE.set)
BOT_RECORDS = bot_records.BotRecords()


def connection_view() -> dict[str, Any]:
    """agent_tools.connection_view (the one derivation the MCP tools use too), plus whether the backend can load the PAT."""
    connection = credentials.load_connection(DATA_DIR) or {}
    pat = bool(connection) and bool(credentials.load_pat(DATA_DIR, connection.get("storage", "file")))
    return agent_tools.connection_view(BRIDGE.store, pat_present=pat)


def connect(body: dict[str, Any]) -> dict[str, Any]:
    url = normalize_base_url(str(body.get("multica_url") or ""))
    workspace_id = str(body.get("workspace_id") or "").strip()
    pat = str(body.get("pat") or "").strip()
    storage = str(body.get("storage") or "file")
    if not re.fullmatch(ID_PATTERN, workspace_id):
        raise InputError("invalid_workspace_id", "workspace_id is required")
    if not pat or len(pat) > 512 or any(ch.isspace() for ch in pat):
        raise InputError("invalid_pat", "paste one personal access token")
    if storage not in credentials.STORAGE_MODES:
        raise InputError("invalid_storage", "storage must be file or memory")
    me = MulticaClient(url, pat, workspace_id).me()  # self-check before anything is saved
    credentials.save(DATA_DIR, multica_url=url, workspace_id=workspace_id, pat=pat, storage=storage, me_name=str(me.get("name") or ""), me_id=str(me.get("id") or ""),
                     web_url=normalize_base_url(str(body.get("web_url") or "")) if str(body.get("web_url") or "").strip() else "")
    _WAKE.set()
    return {"connected": True, "me_name": me.get("name"), "storage": storage}


def set_web_url(body: dict[str, Any]) -> dict[str, Any]:
    """POST /api/connection/web_url (0.4.7): the Multica web address links open, changed without reconnecting or signing in
    again. Same check as at connect (normalize_base_url); empty = use the API address. Links use it from the next read."""
    raw = str(body.get("web_url") or "").strip()
    web_url = normalize_base_url(raw) if raw else ""
    if not credentials.set_web_url(DATA_DIR, web_url):
        raise MulticaError("not_connected")
    view = connection_view()
    return {"web_url": view.get("web_url_saved"), "web_url_hint": view.get("web_url_hint")}  # board.connection's shape: None = not set


def require_client() -> MulticaClient:
    client = runtime.client_for(DATA_DIR)
    if client is None:
        raise MulticaError("not_connected")
    return client


def board() -> dict[str, Any]:
    """The 0.4 task board: status codes, result, needs_you. Same derivation as the MCP tools (agent_tools.board)."""
    view = connection_view()
    snapshot = BRIDGE.snapshot(include_multica=view["status"] == "connected")
    catalog = agent_tools.directory_from_cache(BRIDGE.store, view, snapshot["launches"])
    integrations = agent_tools.integrations_view(BRIDGE.store.kv_get("integrations") or {}, BRIDGE.store.kv_get(bot_records.ERROR_KEY))
    return {**agent_tools.board(snapshot, view, catalog, integrations, BRIDGE.store.kv_get("crew_bots")), "observed_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}


def page_opened(locale: str) -> None:
    """0.6.0: the App page reads the board. Its language is kept for the bell, and a Bot list refused before the owner
    approved "read" is asked for again on the next pass (bot_records.refresh_crew_bots)."""
    if locale:
        bot_records.remember_locale(BRIDGE.store, page_language(locale))
    if (BRIDGE.store.kv_get("crew_bots") or {}).get("error") in bot_records.CREW_BOTS_NOT_APPROVED and not BRIDGE.store.kv_get(bot_records.CREW_BOTS_WANTED_KEY):
        BRIDGE.store.kv_set(bot_records.CREW_BOTS_WANTED_KEY, True)


def agents() -> dict[str, Any]:
    """Live agents and runtimes in the board's agents[] / runtimes[] shape, plus Multica-native links (no create call)."""
    client = require_client()
    view = connection_view()
    runtimes = {item.get("id"): item for item in client.runtimes() if isinstance(item.get("id"), str)}
    catalog = agent_tools.directory(client.agents()[:200], runtimes, me_id=view.get("me_id"), web_url=view.get("web_url"),
                                    slug=(BRIDGE.store.kv_get("workspace_meta") or {}).get("slug"),
                                    launches=BRIDGE.snapshot(include_multica=view["status"] == "connected")["launches"])
    return {**catalog, "source": "multica", "observed_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}


def sync_pass(reason: str) -> None:
    """One loop pass. 0.4.3 (C-3): the Multica sync and the Kiro Crew side path (Bot Dashboard, bell, wake-up) are tried
    apart, so a side-path failure is recorded on its own and never marks the sync failed (which hid the whole board)."""
    try:
        runtime.sync_once(BRIDGE, DATA_DIR, HOLDER, reason)
    except Exception as exc:  # keep the loop alive; the error is visible in last_sync
        BRIDGE.store.kv_set("last_sync", {"ok": False, "error": f"internal_{type(exc).__name__}", "at": None})
    try:
        attachments.cleanup(BRIDGE.store)  # attachments phase 1: staged files past their 24 hours
    except Exception as exc:  # noqa: BLE001 - never stops the loop
        bot_records.record_error(BRIDGE.store, "staged_cleanup", exc)
    side_path()


def side_path() -> None:
    """BOT_RECORDS.run after a sync pass or a Bot request. 0.4.4 (U-9): both callers record a failure the same way."""
    try:
        BOT_RECORDS.run(BRIDGE)
    except Exception as exc:  # noqa: BLE001 - the side path never stops the loop nor hides the board
        bot_records.record_error(BRIDGE.store, "run", exc)


def sync_loop() -> None:
    reason = "startup"  # first pass = full pull of every unfinished issue
    while True:
        sync_pass(reason)
        reason = "poll"
        interval = agent_tools.sync_interval(BRIDGE.store)  # read every pass, so POST /api/settings applies at once
        BRIDGE.store.kv_set("next_sync", {"at": datetime.fromtimestamp(time.time() + interval, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")})
        _WAKE.wait(interval)
        _WAKE.clear()


def error_response(exc: Exception) -> tuple[int, dict[str, Any]]:
    """One error mapping for HTTP callers and queued Bot requests."""
    if isinstance(exc, LookupError):
        # Every 4xx carries a machine code the UI translates; detail stays English, for diagnosis only.
        return 404, {"error": getattr(exc, "code", "not_found"), "detail": str(exc)[:200]}
    if isinstance(exc, (ValueError, json.JSONDecodeError)):
        return 400, {"error": getattr(exc, "code", "invalid_body" if isinstance(exc, json.JSONDecodeError) else "invalid_request"), "detail": str(exc)[:200]}
    if isinstance(exc, MulticaError):
        return (409 if exc.code == "not_connected" else 502), {"error": exc.code, "http_status": exc.status, "detail": exc.detail, "source": "multica"}
    return 500, {"error": f"internal_{type(exc).__name__}"}


#: 0.4.3 (C-4): every route that changes a task or the connection needs user_confirmed=true in its body, from the page and from
#: a queued Bot request alike, and leaves an audit row naming the caller. A Bot's user_confirmed is still the Bot's own claim.
_CONSENT_ROUTES = {"/api/launch": "launch", "/api/dismiss": "dismiss", "/api/resumptions/ack": "ack", "/api/connection/disconnect": "disconnect",
                   "/api/connection/web_url": "set_web_url", "/api/feedback": "feedback"}


def _consent(op: str, body: dict[str, Any], queued: bool) -> str:
    if body.get("user_confirmed") is not True:
        raise InputError("user_confirmation_required", f"{op} needs user_confirmed=true: the user's explicit yes")
    return f"via=bot requester={str(body.get('requester') or '')[:120]}" if queued else "via=page"


def _audit_consent(op: str, caller: str, correlation_id: str | None, task_id: str | None = None) -> None:
    with BRIDGE.store.tx() as db:
        BRIDGE.store.audit(db, f"user_confirmed:{op}", correlation_id, task_id, caller)


def _feedback_text_logged(task_id: str) -> dict[str, Any]:
    """GET /api/tasks/<id>/feedback, plus one backend.log line whenever the words could not be read (0.5.4, LIVE-52): the
    reason code and the first 8 characters of the task id only. Never the words, the comment, a token or Multica's detail."""
    try:
        out = BRIDGE.feedback_text(require_client(), task_id)
    except Exception as exc:
        print(f"feedback_text task={task_id[:8]} reason={getattr(exc, 'code', None) or type(exc).__name__}", flush=True)
        raise
    if out.get("reason"):
        print(f"feedback_text task={task_id[:8]} reason={out['reason']}", flush=True)
    return out


def route(method: str, target: str, body: dict[str, Any], *, queued: bool = False) -> dict[str, Any]:
    """queued=True: a Bot's MCP request (perform_queued); otherwise the App page's own HTTP call."""
    task_match = _TASK_ROUTE.fullmatch(target) if method == "POST" else None
    op = _CONSENT_ROUTES.get(target) if method == "POST" else None
    op = op or (task_match.group(2) if task_match else None)
    caller = _consent(op, body, queued) if op else ""
    if method == "GET" and target == "/api/settings":
        return agent_tools.settings_view(BRIDGE.store)
    path, _, query = target.partition("?")
    if method == "GET" and path == "/api/board":
        page_opened(urllib.parse.parse_qs(query).get("locale", [""])[0])
        return board()
    if method == "GET" and target == "/api/agents":
        return agents()
    feedback_text = _FEEDBACK_TEXT_ROUTE.fullmatch(target) if method == "GET" else None
    if feedback_text:
        return _feedback_text_logged(feedback_text.group(1))
    if method == "GET" and target == "/api/login/status":
        return WEB_LOGIN.status()  # never carries the JWT or the PAT
    if method != "POST":
        raise LookupError("not found")
    if target == "/api/login/start":
        return WEB_LOGIN.start(multica_url=str(body.get("multica_url") or ""), app_url=str(body.get("app_url") or ""),
                               workspace_id=str(body.get("workspace_id") or ""), storage=str(body.get("storage") or "file"),
                               locale=str(body.get("locale") or "en"))
    if target == "/api/login/cancel":
        WEB_LOGIN.cancel()
        return WEB_LOGIN.status()
    if target == "/api/connection":
        return connect(body)
    if target == "/api/connection/web_url":
        result = set_web_url(body)
        _audit_consent("set_web_url", caller, None)
        return result
    if target == "/api/connection/disconnect":
        credentials.clear(DATA_DIR)
        _audit_consent("disconnect", caller, None)
        return {"connected": False}
    if target == "/api/sync":
        return runtime.sync_once(BRIDGE, DATA_DIR, HOLDER, "manual")
    if target == "/api/launch":
        result = BRIDGE.launch(require_client(), idempotency_key=str(body.get("idempotency_key") or ""),
                               local_step_id=str(body.get("local_step_id") or ""), title=str(body.get("title") or ""),
                               description=str(body.get("description") or ""), agent_id=str(body.get("agent_id") or ""),
                               parent_ref=str(body.get("parent_ref") or ""), flow_title=str(body.get("flow_title") or ""),
                               stage_ids=body.get("stage_ids"), stage_owner=_stage_owner(queued))
        _WAKE.set()
        if result.get("correlation_id"):
            _audit_consent("launch", caller, result["correlation_id"])
            if not queued and not result.get("duplicate"):
                agent_tools.set_app_launch(BRIDGE.store, result["correlation_id"])  # tasks[].launched_by.via = "app"
            result = {**result, "ref": result["correlation_id"], "link": agent_tools.task_link(result["correlation_id"])}
        return result
    if target == "/api/settings":
        # local only; never written to Multica. A body with only feedback_rounds leaves the sync interval as it is.
        if "feedback_rounds" in body:
            agent_tools.set_feedback_rounds(BRIDGE.store, body.get("feedback_rounds"))
        if "sync_interval_s" in body or "feedback_rounds" not in body:
            agent_tools.set_sync_interval(BRIDGE.store, body.get("sync_interval_s"))
        _WAKE.set()  # the loop re-reads the interval right away
        return agent_tools.settings_view(BRIDGE.store)
    if target == "/api/feedback":
        result = feedback(body, queued)
        _audit_consent("feedback", caller, result["ref"], result["final_task_id"])
        _WAKE.set()  # follow the next round right away
        return result
    if target == "/api/dismiss":
        result = dismiss(body)
        _audit_consent("dismiss", caller, result["ref"])
        return result
    if target == "/api/resumptions/ack":
        correlation_id, final_task_id = str(body.get("correlation_id") or ""), str(body.get("final_task_id") or "")
        result = BRIDGE.ack_resumption(correlation_id, final_task_id, str(body.get("local_ref") or ""), by_bot=queued)
        _audit_consent("ack", caller, correlation_id, final_task_id)
        if not queued and not result["already_acked"]:
            _WAKE.set()  # 0.4.4 (U-3): the side path wakes the Bot that handed it off, so its step continues once
        return result
    if task_match:
        client = require_client()
        task_id = task_match.group(1)
        result = BRIDGE.cancel(client, task_id) if task_match.group(2) == "cancel" else BRIDGE.rerun(client, task_id)
        _audit_consent(task_match.group(2), caller, None, task_id)
        _WAKE.set()
        return result
    raise LookupError("not found")


def dismiss(body: dict[str, Any]) -> dict[str, Any]:
    """「不再处理」 for a failed task, 「放弃（不接回）」 for a result waiting for confirmation (0.4.3): one local mark, never
    written to Multica. user_confirmed is checked by route()."""
    ref = str(body.get("ref") or "")
    view = connection_view()
    entry = agent_tools.find(BRIDGE.snapshot(include_multica=view["status"] == "connected"), correlation_id=ref)
    if entry is None:
        raise NotFound("unknown_task", "unknown task (not part of a launch made by this app)")
    code, reason = agent_tools.status_of(entry)
    if code not in ("failed", "needs_confirm") and (code, reason) != ("running", "feedback_waiting"):
        # 0.4.10 (#43 recheck B-2): also "feedback sent, the next round has not started" (running · feedback_waiting)
        raise InputError("not_dismissable", "only a failed task, a result waiting for confirmation, or feedback still waiting for its round can be let go")
    return BRIDGE.dismiss(ref)


def feedback(body: dict[str, Any], queued: bool = False) -> dict[str, Any]:
    """「提意见继续」 (0.4.10): the user's own words to the step's assigned agent, as a top-level comment posted with the user's
    PAT (the same client and token as every other write). user_confirmed is checked by route(). Only a result waiting for
    confirmation, or a failure not let go, takes feedback (agent_tools.feedback_target); the round must be the one the card
    shows, so a stale page never continues from an older round."""
    ref = str(body.get("ref") or "")
    view = connection_view()
    entry = agent_tools.find(BRIDGE.snapshot(include_multica=view["status"] == "connected"), correlation_id=ref)
    if entry is None:
        raise NotFound("unknown_task", "unknown task (not part of a launch made by this app)")
    final, why = agent_tools.feedback_target(entry, agent_tools.status_of(entry)[0])
    if not final:
        raise InputError(why or "feedback_not_now", "this task cannot take feedback now")
    asked = str(body.get("final_task_id") or "")
    if asked and asked != final:
        raise InputError("feedback_stale", "the task moved on since the page was read; read it again")
    name = next((a.get("name") or "" for a in board()["agents"] if a.get("id") == entry["agent_id"]), "")
    text = body.get("text")
    result = BRIDGE.feedback(require_client(), ref, final, text if isinstance(text, str) else "", agent_name=name,
                             enabled=agent_tools.feedback_rounds(BRIDGE.store) > 0, stage_ids=body.get("stage_ids"),
                             stage_owner=_stage_owner(queued))
    return {**result, "ref": ref, "final_task_id": final}


def _stage_owner(queued: bool) -> str:
    """Attachments phase 1: the page uses only files the page staged, a Bot's request only files a Bot staged."""
    return "bot:" if queued else "page"


def stage_file(query: str, raw: bytes) -> dict[str, Any]:
    """POST /api/files/stage?name=<file name> (attachments phase 1): the raw bytes of one file, kept in the app data
    directory until a hand-off or feedback the user confirms takes it. Nothing goes to Multica here, so it needs no
    user_confirmed. Answers {stage_id, name, size, sha256}: never a path, a token or a Multica address."""
    names = urllib.parse.parse_qs(query).get("name") or [""]
    return attachments.stage(BRIDGE.store, names[0], [raw], owner="page")


def perform_queued(method: str, target: str, body: dict[str, Any]) -> tuple[bool, dict[str, Any]]:
    """A Bot's MCP request runs through the same route() as the page (agent_tools.OPS limits which)."""
    try:
        return True, route(method, target, body, queued=True)
    except Exception as exc:
        status, error = error_response(exc)
        return False, {**error, "status": status}


def _record_owner(correlation_id: str, args: dict[str, Any]) -> None:
    agent_tools.set_owner(BRIDGE.store, correlation_id, str(args.get("bot_slug") or ""), str(args.get("session_label") or ""))


def request_pass() -> None:
    """Run the queued Bot requests, then the side path once if any ran."""
    if agent_tools.drain(BRIDGE.store, perform_queued, on_launch=_record_owner):
        side_path()


def request_loop() -> None:
    beat = 0.0
    while True:
        try:
            if time.time() - beat >= 10:
                agent_tools.heartbeat(BRIDGE.store)
                beat = time.time()
            request_pass()
        except Exception as exc:  # noqa: BLE001 - keep the loop alive; each request row carries its own outcome
            bot_records.record_error(BRIDGE.store, "request_loop", exc)  # 0.4.4 (U-9): no longer silent
        time.sleep(1)  # nosemgrep: arbitrary-sleep -- the request loop polls once a second on purpose


class Handler(BaseHTTPRequestHandler):
    server_version = "AgentSpaceMultica/0.7.0"
    sys_version = ""

    def log_message(self, _format: str, *_args: object) -> None:
        return  # request logs could carry identifiers; nothing is logged

    def _send(self, status: int, body: dict[str, Any]) -> None:
        encoded = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        if len(encoded) > MAX_RESPONSE_BYTES:
            status, encoded = 503, b'{"error":"response_too_large"}'
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(encoded)

    def _read_body(self, limit: int = MAX_REQUEST_BYTES, too_large: str = "request_too_large") -> bytes | None:
        if self.headers.get("Transfer-Encoding"):
            self._send(400, {"error": "transfer_encoding_unsupported"})
            return None
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send(400, {"error": "invalid_request_length"})
            return None
        if length < 0 or length > limit:
            self._send(413, {"error": too_large})
            return None
        return self.rfile.read(length) if length else b""

    def _dispatch(self) -> None:
        target = self.path
        if self.command == "GET" and target == "/health":
            self._send(200, {"ok": True})
            return
        path, _, query = target.partition("?")
        staging = self.command == "POST" and path == STAGE_ROUTE
        # attachments phase 1: the one route with a larger body, the raw bytes of one file. shortcut: read whole (at most
        # 20 MiB) because the gateway's signature covers the body's sha256 and must be checked before anything is kept;
        # the gateway itself holds the same body in memory. Stream to disk with a running hash if the cap ever grows.
        raw = self._read_body(attachments.MAX_FILE_BYTES, "attachment_too_large") if staging else self._read_body()
        if raw is None:
            return
        if not verify_proxy_request_v2(self.headers.get(PROXY_V2_HEADER, ""), self.headers.get(PROXY_NONCE_HEADER, ""),
                                       method=self.command, target=target, body=raw, replay_cache=_REPLAY_CACHE):
            self._send(401, {"error": "proxy_auth_required"})
            return
        artifact = _ARTIFACT_ROUTE.fullmatch(target) if self.command == "GET" else None
        try:
            if staging:
                self._send(200, stage_file(query, raw))
                return
            if artifact:
                self._send_file(BRIDGE.artifact_file(artifact.group(1), urllib.parse.unquote(artifact.group(2))))
                return
            body = json.loads(raw) if raw else {}
            if not isinstance(body, dict):
                raise InputError("invalid_body", "JSON body must be an object")
            self._send(200, route(self.command, target, body))
        except Exception as exc:
            self._send(*error_response(exc))

    def _send_file(self, path: Path) -> None:
        """GET /api/artifacts/<task_id>/<name> (0.4.1, read-only): a file this app downloaded and verified. Always a
        download of opaque bytes (octet-stream, attachment, sandbox CSP), so an agent's HTML or SVG never runs in the app."""
        with path.open("rb") as handle:
            size = os.fstat(handle.fileno()).st_size
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(size))
            self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{urllib.parse.quote(path.name, safe='')}")
            self.send_header("Content-Security-Policy", "sandbox; default-src 'none'")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            shutil.copyfileobj(handle, self.wfile, 64 * 1024)

    do_GET = _dispatch
    do_POST = _dispatch
    do_PUT = _dispatch
    do_PATCH = _dispatch
    do_DELETE = _dispatch


def startup_cleanup() -> None:
    """0.4.10 (#43 recheck suggestion 6): nothing a stopped backend left half-done about feedback is run late or kept."""
    agent_tools.expire_leftover_feedback(BRIDGE.store)
    BRIDGE.clear_pending_feedback()


def main() -> None:
    try:
        port = int(os.environ.get("PORT", ""))
    except ValueError as exc:
        raise RuntimeError("PORT must be a valid TCP port") from exc
    if not 1 <= port <= 65535:
        raise RuntimeError("PORT must be a valid TCP port")
    if not os.environ.get("KIROCREW_PROXY_SECRET"):
        raise RuntimeError("KIROCREW_PROXY_SECRET is required")
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.daemon_threads = True
    startup_cleanup()
    threading.Thread(target=sync_loop, name="multica-sync", daemon=True).start()
    threading.Thread(target=request_loop, name="bot-requests", daemon=True).start()

    def stop(_signum: int, _frame: object) -> None:
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    print("agent-space-multica backend ready on loopback", flush=True)
    try:
        server.serve_forever(poll_interval=0.2)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
