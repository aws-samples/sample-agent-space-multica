# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Push each Bot's Agent Space task digest onto that Bot's Dashboard (App Kit "Member records").

POST {KIROCREW_GATEWAY_ORIGIN}/api/member-records/{slug} with the app token; the gateway
stores it under ``agent_space_multica__tasks`` in the Bot's ``custom`` fold, which a page
binds as ``latest.agent_space_multica__tasks.data.<key>``. Needs the manifest grant
``permissions.api: ["/api/member-records/*"]`` approved by the owner; until then every push
is refused 403 and only the outcome is recorded (kv ``bot_records``). Nothing here ever
raises into the sync loop (0.4.3: each step of ``run`` is tried on its own; failures go to kv ``bot_records_error``), and no Multica credential is involved.
0.4.4 (F-3 / U-9): that error is shown under "Integrations" (integrations_view.last_error) and cleared by the next clean pass.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
import urllib.error
import urllib.request
from typing import Any, Callable
from urllib.parse import quote, urlsplit

import agent_tools
from bridge import Bridge

Http = Callable[[str, str, dict[str, str], bytes | None], tuple[int, bytes]]
RESEND_UNCHANGED_S = 600  # refresh an unchanged value so the page never marks it stale
MAX_AGE_S = 1800
MAX_PUSHES_PER_PASS = 10  # gateway quota is 30 records a minute per app
CREW_BOTS_REFRESH_S = 300
# GET /api/members refused because the owner has not approved yet: 404 when permissions.bots "read" is not granted (the
# host's members_access gate answers an app 404, never 403, and writes a denied SEL row), 403 when the /api/members
# path itself is still held back. Either way, wait for the App page instead of asking every pass.
CREW_BOTS_NOT_APPROVED = frozenset({403, 404})
RETRY_AFTER_FAILURE_S = 300  # e.g. a 403 while the owner has not approved the grant yet
NOTIFY_CHANNEL = "needs-you"  # declared in app.json notifications.channels
WAKE_CODES = frozenset({"needs_confirm", "stalled", "failed"})  # UX_REDESIGN_0.4.md section 16
WAKE_NOT_ALLOWED_RETRY_S = 3600  # 404: the owner has not ticked this Bot for the app (yet)
ERROR_KEY = agent_tools.SIDE_PATH_ERROR_KEY
CREW_BOTS_WANTED_KEY = "crew_bots_wanted"  # 0.6.0: set by GET /api/board after a 403, so the list is asked for again
UI_LOCALE_KEY = "ui_locale"  # 0.6.0: the App page's language, reported on GET /api/board?locale=
#: Host-rendered text must be words, not codes. The bell has no locale hook for an app, so each note goes out in the
#: language the App page last reported. shortcut: English until the page has been opened once; upgrade when the host
#: gives an app backend the dashboard language.
NOTE_BODY = {
    "confirm_result": {"zh-CN": "待你确认：结论已回，看过后确认接回，或交新任务、放弃（不接回）",
                       "en": "Needs your confirmation: the result is back; pick it up, hand off a new task, or drop it"},
    "decide_stalled": {"zh-CN": "失联：运行时不在线，等你决定等待、取消或重跑", "en": "Stalled: the runtime is offline; wait, cancel or rerun"},
    "decide_failed": {"zh-CN": "失败：看原因后决定重跑、交新任务或不再处理",
                      "en": "Failed: check the reason, then rerun, hand off a new task, or let it go"},
    "reconnect": {"zh-CN": "连不上 Multica：检查连接或重新登录", "en": "Multica is unreachable: check the connection or sign in again"},
    "setup": {"zh-CN": "尚未配置：打开 Agent Space，填写 Multica 地址并登录", "en": "Not set up yet: open Agent Space, enter your Multica address and sign in"},
}


def note_kind(item: dict[str, Any]) -> str:
    """A connection that was never set up is not "unreachable" (0.6.0, App store review)."""
    return "setup" if item["kind"] == "reconnect" and item["reason_code"] == "not_configured" else item["kind"]


def remember_locale(store: Any, language: str) -> None:
    """Written only when it changes, since the page polls the board."""
    if store.kv_get(UI_LOCALE_KEY) != language:
        store.kv_set(UI_LOCALE_KEY, language)


def _urllib_http(method: str, url: str, headers: dict[str, str], body: bytes | None) -> tuple[int, bytes]:
    if urlsplit(url).scheme not in ("http", "https"):  # 0.5.3: the gateway origin only; never file:// or a custom scheme
        raise ValueError("bot records: only http(s) URLs are allowed")
    request = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=10) as response:  # noqa: S310 - loopback gateway origin only  # nosec B310 -- scheme checked above  # nosemgrep: dynamic-urllib-use-detected
            return response.status, response.read(64 * 1024)
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read(64 * 1024)


def _json_object(raw: bytes | None) -> dict[str, Any]:
    try:
        body = json.loads(raw or b"{}")
    except ValueError:
        return {}
    return body if isinstance(body, dict) else {}


def _summary(statuses: Any) -> str | None:
    """One status per integration for the first-run guide; None when nothing was attempted this pass."""
    values = list(statuses)
    if not values:
        return None
    if any(v in (200, 202) for v in values):
        return "ok"
    if 403 in values:
        return "not_approved"  # the owner has not approved the permission on the app's detail page yet
    if 404 in values:
        return "bot_not_selected"  # wake: the owner has not ticked this Bot under "Bots this app can reach"
    if 429 in values:
        return "rate_limited"
    return "error"


def record_error(store: Any, step: str, exc: BaseException) -> None:
    """The type only, never the message: an exception text could carry a URL or a token."""
    store.kv_set(ERROR_KEY, {"at": agent_tools._now_iso(), "step": step, "error": f"internal_{type(exc).__name__}"})


def remember(store: Any, updates: dict[str, str | None]) -> None:
    """Sticky last-known status per integration (kv "integrations"), read by GET /api/board."""
    current = store.kv_get("integrations") or {}
    changed = False
    for name, status in updates.items():
        if status is not None and (current.get(name) or {}).get("status") != status:
            current[name] = {"status": status, "at": agent_tools._now_iso()}
            changed = True
    if changed:
        store.kv_set("integrations", current)


View = Callable[[], tuple[dict[str, Any], dict[str, Any], dict[str, Any]]]


def pass_view(bridge: Bridge) -> View:
    """(connection, snapshot, catalog), read on first use and then reused: one board read per side-path pass (0.4.5, K-8)."""
    cache: list[tuple[dict[str, Any], dict[str, Any], dict[str, Any]]] = []

    def read() -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
        if not cache:
            connection = agent_tools.connection_view(bridge.store)
            snapshot = bridge.snapshot(include_multica=connection["status"] == "connected")
            cache.append((connection, snapshot, agent_tools.directory_from_cache(bridge.store, connection, snapshot["launches"])))
        return cache[0]
    return read


class BotRecords:
    def __init__(self, env: dict[str, str] | None = None, http: Http | None = None, clock: Callable[[], float] = time.time) -> None:
        env = dict(os.environ if env is None else env)
        self.app = env.get("KIROCREW_APP_NAME") or "agent-space-multica"
        self.secret = env.get("KIROCREW_PROXY_SECRET") or ""
        origin = env.get("KIROCREW_GATEWAY_ORIGIN") or ""
        proof = env.get("KIROCREW_GATEWAY_ORIGIN_PROOF") or ""
        expected = hmac.new(self.secret.encode(), origin.encode(), hashlib.sha256).hexdigest() if self.secret and origin else ""
        # Only a gateway holding our secret can have planted this origin (api-reference, origin proof).
        self.origin = origin if expected and hmac.compare_digest(expected, proof) else ""
        self.http = http or _urllib_http
        self.clock = clock
        self._token = ""
        self._token_expires = 0.0
        self._sent: dict[str, tuple[str, float]] = {}
        self._retry_at: dict[str, float] = {}

    @property
    def enabled(self) -> bool:
        return bool(self.origin)

    def _cookie(self) -> str:
        if not self._token or self.clock() >= self._token_expires:
            status, raw = self.http("POST", f"{self.origin}/api/apps/{quote(self.app)}/token", {"X-App-Secret": self.secret}, b"")
            if status != 200:
                raise RuntimeError(f"token_exchange_{status}")
            body = _json_object(raw)
            self._token = str(body.get("token") or "")
            self._token_expires = self.clock() + max(30, int(body.get("expires_in") or 300) - 30)
            if not self._token:
                raise RuntimeError("token_exchange_empty")
        return f"mc_token_{urlsplit(self.origin).port}={self._token}"

    def _post(self, path: str, payload: dict[str, Any]) -> int | str:
        try:
            status, _ = self.http("POST", f"{self.origin}{path}", {"Content-Type": "application/json", "Cookie": self._cookie()},
                                  json.dumps(payload).encode())
            if status in (401, 403):
                self._token = ""
            return status
        except Exception as exc:  # noqa: BLE001 - follow-ups must never stop the reflow
            return f"error_{type(exc).__name__}"

    def run(self, bridge: Bridge) -> None:
        """Everything the backend tells Kiro Crew after a reflow or a queued request: dashboard, bell, Bot wake-up."""
        if not self.enabled:
            remember(bridge.store, {"gateway": "unavailable"})
            return
        clean = True
        view = pass_view(bridge)  # 0.4.5 (K-8): the dashboard push and the follow-up share one board read per pass
        for name, step in (("push_all", lambda: self.push_all(bridge, view)), ("follow_up", lambda: self.follow_up(bridge, view)),
                           ("refresh_crew_bots", lambda: self.refresh_crew_bots(bridge))):
            try:  # 0.4.3 (C-3): one failing step neither stops the others nor reaches the sync loop
                step()
            except Exception as exc:  # noqa: BLE001
                clean = False
                record_error(bridge.store, name, exc)
        if clean and bridge.store.kv_get(ERROR_KEY):
            bridge.store.kv_set(ERROR_KEY, None)  # 0.4.4 (F-3): a clean pass clears the error the page shows

    def follow_up(self, bridge: Bridge, view: View | None = None) -> dict[str, Any]:
        """UX_REDESIGN_0.4.md section 16: a new needs_you item rings the bell once (deep link to the task), and a task
        entering needs_confirm / stalled / failed wakes the Bot that launched it once, with the task ref only.
        0.4.4: "once" is per entry into that state, so a rerun that ends in the same state wakes again (U-2); and a result
        the user confirmed on the App page wakes the Bot once so it continues its own step (U-3, bot_pickup pending)."""
        if not self.enabled:
            return {"enabled": False}
        store = bridge.store
        connection, snapshot, catalog = (view or pass_view(bridge))()
        board = agent_tools.board(snapshot, connection, catalog)
        owner_map = agent_tools.owners(store)
        notified: dict[str, float] = store.kv_get("notified") or {}
        woken: dict[str, float] = store.kv_get("woken") or {}
        outcome: dict[str, Any] = {"notified": {}, "woken": {}}
        current = set()
        language = "zh-CN" if store.kv_get(UI_LOCALE_KEY) == "zh-CN" else "en"
        for item in board["needs_you"]:
            key = f"{item['task_ref'] or 'connection'}:{item['kind']}:{item['reason_code'] if item['kind'] == 'reconnect' else ''}"
            current.add(key)
            if key in notified:
                continue
            link = agent_tools.task_link(item["task_ref"]) if item["task_ref"] else agent_tools.APP_ROUTE
            status = self._post("/api/notifications/push", {"channel": NOTIFY_CHANNEL, "title": item["title"] or "Agent Space",
                                                            "body": NOTE_BODY[note_kind(item)][language], "url": link, "group_key": key[:120]})
            outcome["notified"][key] = status
            if status == 200:
                notified[key] = self.clock()
        cards = {card["ref"]: card for card in board["tasks"]}
        wake_now = set()
        for ref, slug in owner_map.items():
            card = cards.get(ref)
            if not card:
                continue
            pickup = card.get("bot_pickup") or {}
            # the key names the attempt the state is about, so a rerun's new result (or failure) is a new entry
            if card["status_code"] in WAKE_CODES:
                key = f"{ref}:{card['status_code']}:{card['result']['raw_ref']['task_id'] or ''}"
            elif pickup.get("state") == "pending":
                key = f"{ref}:confirmed_on_page:{pickup['final_task_id']}"
            else:
                continue
            wake_now.add(key)
            legacy = f"{ref}:{card['status_code']}"  # a 0.4.3 key: that Bot was already woken for this state
            if key not in woken and legacy in woken:
                woken[key] = woken[legacy]
            if self.clock() < woken.get(key, 0):
                continue
            status = self._post(f"/api/members/{quote(slug)}/wake", {"ref": ref})
            outcome["woken"][key] = status
            if status in (200, 202):
                woken[key] = float("inf")
            elif status == 404:
                woken[key] = self.clock() + WAKE_NOT_ALLOWED_RETRY_S
            else:
                woken[key] = self.clock() + RETRY_AFTER_FAILURE_S
        # forget resolved items so a task that needs the user again rings again, and wakes its Bot again (0.4.4, U-2)
        notified = {key: at for key, at in notified.items() if key in current}
        store.kv_set("notified", notified)
        store.kv_set("woken", {key: (at if at != float("inf") else 1e18) for key, at in woken.items() if key in wake_now})
        store.kv_set("follow_up", {"at": agent_tools._now_iso(), **outcome})
        remember(store, {"notifications": _summary(outcome["notified"].values()), "bot_wake": _summary(outcome["woken"].values())})
        return outcome

    def refresh_crew_bots(self, bridge: Bridge) -> str | int:
        """GET /api/members (permissions.bots "read"): the Bots the owner ticked for this app, cached for the board.
        0.6.0: after a refusal ("read" not approved yet: 404, or 403 for a held-back path) it waits for the App page to
        open instead of asking every 5 minutes, since each refusal is a line in the security log; approving happens next
        to that page."""
        cached = bridge.store.kv_get("crew_bots") or {}
        if self.clock() - float(cached.get("fetched") or 0) < CREW_BOTS_REFRESH_S:
            return "fresh"
        if cached.get("error") in CREW_BOTS_NOT_APPROVED:
            if not bridge.store.kv_get(CREW_BOTS_WANTED_KEY):
                return "waiting_for_approval"
            bridge.store.kv_set(CREW_BOTS_WANTED_KEY, None)
        try:
            status, raw = self.http("GET", f"{self.origin}/api/members", {"Cookie": self._cookie()}, None)
        except Exception as exc:  # noqa: BLE001 - never stops the reflow
            status, raw = f"error_{type(exc).__name__}", b""
        body = _json_object(raw) if status == 200 else {}
        if status == 200 and not body:
            status = "error_invalid_json"  # C-3: a 200 that is not a JSON object (a proxy page) is a failure, not a crash
        if status == 200:
            bots = [{"id": str(b.get("id") or "")[:64], "name": str(b.get("name") or "")[:120], "status": b.get("status")}
                    for b in (body.get("data") or []) if isinstance(b, dict)][:50]
            bridge.store.kv_set("crew_bots", {"fetched": self.clock(), "bots": bots})
        else:
            bridge.store.kv_set("crew_bots", {"fetched": self.clock(), "bots": cached.get("bots") or [], "error": status})
        remember(bridge.store, {"crew_bots": _summary([status])})
        return status

    def push_all(self, bridge: Bridge, view: View | None = None) -> dict[str, Any]:
        """One pass: for every Bot that owns a launch, send its digest when it changed (or is old)."""
        if not self.enabled:
            return {"enabled": False, "reason": "no_verified_gateway_origin"}
        owner_map = agent_tools.owners(bridge.store)
        if not owner_map:
            return {"enabled": True, "pushed": 0}
        conn, snapshot, catalog = (view or pass_view(bridge))()
        connection = conn["status"]
        outcome: dict[str, Any] = {"enabled": True, "pushed": 0, "results": {}}
        for slug in sorted(set(owner_map.values()))[:MAX_PUSHES_PER_PASS]:
            data = agent_tools.bot_record(snapshot, owner_map, slug, connection, catalog)
            digest = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
            last = self._sent.get(slug)
            if last and last[0] == digest and self.clock() - last[1] < RESEND_UNCHANGED_S:
                continue
            if self.clock() < self._retry_at.get(slug, 0):
                continue
            try:
                body = json.dumps({"type": agent_tools.RECORD_TYPE, "data": data, "max_age_s": MAX_AGE_S}).encode()
                status, _ = self.http("POST", f"{self.origin}/api/member-records/{quote(slug)}",
                                      {"Content-Type": "application/json", "Cookie": self._cookie()}, body)
                if status in (401, 403):
                    self._token = ""  # re-exchange next time; a 403 is also "grant not approved yet"
            except Exception as exc:  # noqa: BLE001 - a Dashboard push must never stop the reflow
                status = f"error_{type(exc).__name__}"
            outcome["results"][slug] = status
            if status == 200:
                self._sent[slug] = (digest, self.clock())
                self._retry_at.pop(slug, None)
                outcome["pushed"] += 1
            else:
                self._retry_at[slug] = self.clock() + RETRY_AFTER_FAILURE_S
        bridge.store.kv_set("bot_records", {"at": agent_tools._now_iso(), **outcome})
        remember(bridge.store, {"bot_dashboard": _summary(outcome["results"].values())})
        return outcome
