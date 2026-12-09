# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""PAT storage, read only by the app backend (red line S1, REQ-SEC-10).

App Kit exposes no keychain API to app backends, so v0.1 offers the two fallbacks the
spec names (design §00.4 / R17):
- ``file``: ``<data>/secrets/multica-pat``, directory 0700, file 0600 (REQ-RL-S1 fallback).
  Known limit R17: any process of the same OS user (including a local agent) can read it,
  so the spec forbids this mode on a machine that also runs a Multica daemon or
  kiro_crew_adapter agent.
- ``memory``: PAT kept only in the backend process; lost on restart (re-paste needed);
  the cron backstop cannot sync in this mode.
shortcut: no keychain; upgrade to macOS keychain once App Kit or V16 proves a backend-only entry.
"""
from __future__ import annotations

import json
import os
import stat
import threading
from pathlib import Path
from typing import Any

STORAGE_MODES = ("file", "memory")
_MEMORY: dict[str, str] = {}
_LOCK = threading.Lock()


def _secret_path(data_dir: Path) -> Path:
    return data_dir / "secrets" / "multica-pat"


def _connection_path(data_dir: Path) -> Path:
    return data_dir / "connection.json"


def _write_private(path: Path, payload: bytes) -> None:
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(path.parent, 0o700)  # nosemgrep: insecure-file-permissions -- 0o700 restricts the token directory to its owner
    tmp = path.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | getattr(os, "O_NOFOLLOW", 0), 0o600)
    try:
        os.write(fd, payload)
        os.fsync(fd)
    finally:
        os.close(fd)
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)


def save(data_dir: Path, *, multica_url: str, workspace_id: str, pat: str, storage: str, me_name: str, me_id: str = "", web_url: str = "") -> None:
    if storage not in STORAGE_MODES:
        raise ValueError("unknown storage mode")
    with _LOCK:
        if storage == "file":
            _write_private(_secret_path(data_dir), pat.encode("utf-8"))
            _MEMORY.pop("pat", None)
        else:
            _MEMORY["pat"] = pat
            try:
                _secret_path(data_dir).unlink()
            except FileNotFoundError:
                pass
        meta = {"multica_url": multica_url, "workspace_id": workspace_id, "storage": storage, "me_name": me_name[:120], "me_id": me_id[:64], "web_url": web_url[:300]}
        _write_private(_connection_path(data_dir), json.dumps(meta).encode("utf-8"))


def set_me(data_dir: Path, *, expected: dict[str, Any], me_id: str, me_name: str = "") -> bool:
    """Record the signed-in user's id on an existing connection (0.4.1 backfill for connections made before 0.4.0
    stored it). Touches connection.json only, never the PAT; does nothing if the connection changed meanwhile."""
    with _LOCK:
        current = load_connection(data_dir)
        if not current or any(current.get(key) != expected.get(key) for key in ("multica_url", "workspace_id", "storage")):
            return False
        current["me_id"] = me_id[:64]
        if not current.get("me_name") and me_name:
            current["me_name"] = me_name[:120]
        _write_private(_connection_path(data_dir), json.dumps(current).encode("utf-8"))
        return True


def set_web_url(data_dir: Path, web_url: str) -> bool:
    """0.4.7: change only the Multica web address of the current connection ("" = use the API address again). Touches
    connection.json only, never the PAT or the sign-in; False when there is no connection."""
    with _LOCK:
        current = load_connection(data_dir)
        if not current:
            return False
        current["web_url"] = web_url[:300]
        _write_private(_connection_path(data_dir), json.dumps(current).encode("utf-8"))
        return True


def load_connection(data_dir: Path) -> dict[str, Any] | None:
    try:
        raw = _connection_path(data_dir).read_bytes()
    except FileNotFoundError:
        return None
    value = json.loads(raw[:16 * 1024])
    return value if isinstance(value, dict) else None


def load_pat(data_dir: Path, storage: str) -> str | None:
    with _LOCK:
        if storage == "memory":
            return _MEMORY.get("pat")
        path = _secret_path(data_dir)
        try:
            info = path.lstat()
        except FileNotFoundError:
            return None
        if not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077:
            return None  # refuse a symlink or a group/world-readable file
        value = path.read_text("utf-8").strip()
        return value or None


def clear(data_dir: Path) -> None:
    with _LOCK:
        _MEMORY.pop("pat", None)
        for path in (_secret_path(data_dir), _connection_path(data_dir)):
            try:
                path.unlink()
            except FileNotFoundError:
                pass
