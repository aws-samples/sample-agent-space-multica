# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Shared wiring for the backend process and the cron backstop: data dir, store, client."""
from __future__ import annotations

from pathlib import Path
from typing import Any

import credentials
from bridge import Bridge, Store, data_dir, now_iso  # noqa: F401 - data_dir is re-exported for server and cron_job
from multica_client import MulticaClient, MulticaError


def open_bridge(directory: Path | None = None) -> Bridge:
    directory = directory or data_dir()
    return Bridge(Store(directory / "bridge.sqlite3"))


def client_for(directory: Path) -> MulticaClient | None:
    connection = credentials.load_connection(directory)
    if not connection:
        return None
    pat = credentials.load_pat(directory, connection.get("storage", "file"))
    if not pat:
        return None
    return MulticaClient(connection["multica_url"], pat, connection.get("workspace_id", ""))


def backfill_me(client: MulticaClient, directory: Path) -> bool:
    """UX_0.4.0 section 5 item 12: a connection made before 0.4.0 has no me_id, so agents[].mine stays null. While
    connected, one read-only GET /api/me fills it in, with no new sign-in. Multica v0.11.0: /api/me returns the user id,
    the same id agents.owner_id references (BOT_INTEGRATION_0.4.0.md section 3.7)."""
    connection = credentials.load_connection(directory) or {}
    if not connection or connection.get("me_id"):
        return False
    try:
        me = client.me()
    except MulticaError as exc:
        if exc.code == "multica_rest_unreachable":
            raise
        return False  # e.g. unauthorized: the sync itself reports it
    return credentials.set_me(directory, expected=connection, me_id=me["id"], me_name=str(me.get("name") or ""))


def sync_once(bridge: Bridge, directory: Path, holder: str, reason: str, *, record_failure: bool = True) -> dict[str, Any]:
    """record_failure=False (cron): a backstop that cannot see the PAT (memory mode) or the
    network (cron sandbox) must not overwrite the backend's connection status."""
    client = client_for(directory)
    if client is None:
        status = failed_sync(bridge, "not_connected", reason)
        if record_failure:
            bridge.store.kv_set("last_sync", status)
        return status
    if not bridge.store.acquire_sync_lease(holder):
        return {"ok": True, "skipped": "another sync holds the lease"}
    try:
        backfill_me(client, directory)
        return {"ok": True, **bridge.sync(client, reason=reason)}
    except MulticaError as exc:
        # only for an unreachable Multica is detail the exception's type name (multica_client); elsewhere it can hold
        # Multica's response text, which is never recorded
        kind = exc.detail if exc.code == "multica_rest_unreachable" and isinstance(exc.detail, str) and exc.detail.isidentifier() else None
        status = failed_sync(bridge, exc.code, reason, http_status=exc.status, error_type=kind)
        if record_failure:
            bridge.store.kv_set("last_sync", status)
        return status
    finally:
        bridge.store.release_sync_lease(holder)


def failed_sync(bridge: Bridge, error: str, reason: str, *, http_status: int | None = None, error_type: str | None = None) -> dict[str, Any]:
    """0.5.4 (LIVE-52): a failed sync as kv last_sync: the error code, the exception's type name when Multica could not be
    reached (URLError, TimeoutError, ConnectionRefusedError …) and failing_since, when this run of failures began (kept from
    the previous failed record; a successful sync writes a new record without it). Only codes, a type name and times."""
    before = bridge.store.kv_get("last_sync") or {}
    at = now_iso()
    since = before.get("failing_since") if before.get("ok") is False else None
    return {"at": at, "ok": False, "error": error, "http_status": http_status, "error_type": error_type,
            "failing_since": since or at, "reason": reason}
