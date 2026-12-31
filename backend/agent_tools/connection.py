# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""How the app is connected: the sync settings, the backend's heartbeat, the one connection derivation (to Multica) and
the integration status (to Kiro Crew: bell, Bot wake-up, Bot Dashboard, Bot list)."""
from __future__ import annotations

import json
from typing import Any

from bridge import FEEDBACK_ON, Store, feedback_on
from multica_client import InputError, is_loopback_url

from .common import _age_s, _now_iso

HEARTBEAT_KEY = "backend_heartbeat"
HEARTBEAT_STALE_S = 30
SIDE_PATH_ERROR_KEY = "bot_records_error"  # kv: the side path's newest internal error {at, step, error}; None after a clean pass
STALE_SYNC_S = 300  # a sync older than this (or two missed passes, whichever is longer) is stale
SYNC_INTERVALS = (10, 30, 60, 300)  # user-selectable, seconds (local setting, never written to Multica)
DEFAULT_SYNC_INTERVAL_S = 30


def sync_interval(store: Store) -> int:
    value = (store.kv_get("settings") or {}).get("sync_interval_s")
    return value if isinstance(value, int) and not isinstance(value, bool) and value in SYNC_INTERVALS else DEFAULT_SYNC_INTERVAL_S


def set_sync_interval(store: Store, value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value not in SYNC_INTERVALS:
        raise InputError("invalid_sync_interval", f"sync_interval_s must be one of {list(SYNC_INTERVALS)}")
    settings = store.kv_get("settings") or {}
    store.kv_set("settings", {**settings, "sync_interval_s": value})
    return value


def feedback_rounds(store: Store) -> int:
    """The setting as every reader gets it: 0 (off) or FEEDBACK_ON (on, no limit on the rounds)."""
    return FEEDBACK_ON if feedback_on(store) else 0


def set_feedback_rounds(store: Store, value: Any) -> int:
    """0.4.10: "continue with feedback", 0 = off, 1 to FEEDBACK_ON = on (an older page still sends a number of rounds; it
    limits nothing). Local only, never written to Multica."""
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= FEEDBACK_ON:
        raise InputError("invalid_feedback_rounds", f"feedback_rounds must be 0 (off) or 1 to {FEEDBACK_ON} (on)")
    settings = store.kv_get("settings") or {}
    store.kv_set("settings", {**settings, "feedback_rounds": FEEDBACK_ON if value else 0})
    return feedback_rounds(store)


def stale_after_s(interval_s: int) -> int:
    """A sync counts as stale only after two missed passes, so a 300 s interval does not flip the board to stale."""
    return max(STALE_SYNC_S, 2 * interval_s + 60)


def settings_view(store: Store) -> dict[str, Any]:
    return {"sync_interval_s": sync_interval(store), "allowed_sync_intervals_s": list(SYNC_INTERVALS),
            "default_sync_interval_s": DEFAULT_SYNC_INTERVAL_S,
            "feedback_rounds": feedback_rounds(store), "default_feedback_rounds": FEEDBACK_ON,
            "max_feedback_rounds": FEEDBACK_ON}  # the last two only for a page from before "no limit" (its 0-10 list)


def heartbeat(store: Store) -> None:
    store.kv_set(HEARTBEAT_KEY, {"at": _now_iso()})


def backend_alive(store: Store) -> bool:
    age = _age_s((store.kv_get(HEARTBEAT_KEY) or {}).get("at"))
    return age is not None and age <= HEARTBEAT_STALE_S


def web_url_of(meta: dict[str, Any]) -> str | None:
    """The Multica web address links open: the one the user set, else the API address (one-origin deployments)."""
    return meta.get("web_url") or meta.get("multica_url")


def web_url_hint(meta: dict[str, Any]) -> bool:
    """True when links probably open the wrong page: no separate web address (or the same as the API) and the API is a
    loopback port-forward. Self-hosted web and API then usually sit on different ports (web 3000); a public https
    one-origin deployment (the from-zero guide's public mode) has the two equal on purpose and gets no hint."""
    api = meta.get("multica_url") or ""
    return bool(api) and (meta.get("web_url") or api) == api and is_loopback_url(api)


def connection_view(store: Store, *, pat_present: bool | None = None) -> dict[str, Any]:
    """The one connection derivation (0.4.4, K-5): the App page, the MCP tools and the Bot side path all read this, so they
    never disagree. pat_present: the backend says whether it can load the PAT; the MCP process never loads it (None) and
    judges from the backend's last sync alone. Fail closed: anything but a fresh successful sync hides Multica-derived
    data, and a sync without a time counts as stale."""
    try:  # connection.json holds the address, workspace and display name only; the PAT is a different file and never read here
        meta = json.loads((store.path.parent / "connection.json").read_bytes()[:16 * 1024])
    except (OSError, ValueError):
        meta = {}
    meta = meta if isinstance(meta, dict) else {}
    last_sync = store.kv_get("last_sync") or {}
    interval = sync_interval(store)
    age = _age_s(last_sync.get("at"))
    if not meta:
        status, reason = "not_connected", "not_configured"
    elif pat_present is False:
        status, reason = "not_connected", "pat_unavailable"  # memory mode after a restart, or the token file is gone
    elif not last_sync:
        status, reason = "not_available", "no_sync_yet"
    elif not last_sync.get("ok"):
        error = last_sync.get("error") or "sync_failed"
        status, reason = ("not_connected" if error == "not_connected" else "not_available"), error
    elif age is None or age > stale_after_s(interval):
        status, reason = "not_available", "sync_stale"
    else:
        status, reason = "connected", ""
    return {"status": status, "reason": reason, "last_sync_at": last_sync.get("at"), "backend_running": backend_alive(store),
            "sync_interval_s": interval, "next_sync_at": (store.kv_get("next_sync") or {}).get("at"),
            "feedback_rounds": feedback_rounds(store),  # 0.4.10, a local setting: 0 off, else on
            "multica_url": meta.get("multica_url"), "workspace_id": meta.get("workspace_id"),
            "workspace_slug": (store.kv_get("workspace_meta") or {}).get("slug"), "me_name": meta.get("me_name"),
            "me_id": meta.get("me_id"), "web_url": web_url_of(meta), "web_url_saved": meta.get("web_url") or None,
            "web_url_hint": web_url_hint(meta), "storage": meta.get("storage")}


def board_connection(raw: dict[str, Any]) -> dict[str, Any]:
    """The board's connection: connection_view() without what only the backend uses (me_id, backend_running). 0.4.7: web_url
    is the web address the user saved (None = not set, links use multica_url; not a secret) and web_url_hint says the links
    probably open the server, so the page shows it, lets the user change it and warns."""
    status, reason = raw.get("status") or "not_available", raw.get("reason") or ""
    truth = "live" if status == "connected" else ("unavailable" if reason == "not_configured" else "local_record")
    return {"status": status, "reason": reason or None, "truth": truth, "workspace_id": raw.get("workspace_id"),
            "workspace_slug": raw.get("workspace_slug"),
            "me_name": raw.get("me_name"), "me_known": bool(raw.get("me_id")),  # false: agents[].mine is null until the backfill
            "multica_url": raw.get("multica_url"), "web_url": raw.get("web_url_saved"), "web_url_hint": bool(raw.get("web_url_hint")),
            "last_sync_at": raw.get("last_sync_at"),
            "sync_interval_s": raw.get("sync_interval_s"), "allowed_sync_intervals_s": list(SYNC_INTERVALS),
            "next_sync_at": raw.get("next_sync_at"),
            "feedback_rounds": raw.get("feedback_rounds", FEEDBACK_ON), "max_feedback_rounds": FEEDBACK_ON,
            "storage": raw.get("storage") if raw.get("storage") in ("file", "memory") else None}


#: First-run guide (UX_REDESIGN_0.4.md section 16): what the owner approves once on the app's detail page.
INTEGRATIONS = (("notifications", "notifications.channels"), ("bot_wake", "permissions.bots: wake + /api/members"),
                ("bot_dashboard", "/api/member-records/*"), ("crew_bots", "permissions.bots: read + /api/members"))
APPROVE_AT = "/apps/detail/agent-space-multica"


def integrations_view(stored: dict[str, Any], last_error: dict[str, Any] | None = None) -> dict[str, Any]:
    """{approve_at, items{name: {status, at, permission}}, last_error}; status is ok | not_approved | bot_not_selected |
    rate_limited | error | unknown (nothing attempted yet) | unavailable (no verified gateway origin).
    last_error (0.4.4, F-3): the side path's newest internal error {at, step, error} (kv bot_records_error), cleared by the
    next pass that runs every step cleanly; None when there is none."""
    gateway = (stored.get("gateway") or {}).get("status")
    items = {name: {"status": "unavailable" if gateway == "unavailable" else (stored.get(name) or {}).get("status") or "unknown",
                    "at": (stored.get(name) or {}).get("at"), "permission": permission} for name, permission in INTEGRATIONS}
    error = {key: (last_error or {}).get(key) for key in ("at", "step", "error")} if (last_error or {}).get("error") else None
    return {"approve_at": APPROVE_AT, "items": items, "last_error": error}
