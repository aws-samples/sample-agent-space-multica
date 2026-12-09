# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Output files an agent hands back (0.4.1, docs/agent-space-multica/ARTIFACT_FLOW_RESEARCH.md section 5.1).

The agent attaches files to its own result comment (`multica issue comment add <issue> --content-file result.md
--attachment <file>`) and declares each one in ATTEMPT-RESULT schema 2 as files[{name, sha256, size}]. The app:

1. plans: matches every declared file to one attachment on a comment whose source_task_id is this task, uploaded by
   an agent (uploader_type) that is this task's agent (uploader_id); anything that does not match is rejected with a
   reason_code and never downloaded;
2. fetches: streams the bytes read-only (MulticaClient.download_attachment) into <data dir>/artifacts/<task_id>/,
   renaming the .part file only after size and sha256 both equal the declaration.

Downloaded files are untrusted data: nothing here opens, parses or executes them.
"""
from __future__ import annotations

import os
import re
import time
import unicodedata
import uuid
from pathlib import Path
from typing import Any

from multica_client import ID_PATTERN, MAX_DOWNLOAD_BYTES, DownloadRejected, MulticaClient, MulticaError

TASK_ID_RE = re.compile(rf"^{ID_PATTERN}$")
MAX_NAME = 200
MAX_TRANSIENT_ATTEMPTS = 5
STALE_PART_S = 3600


def safe_name(name: Any) -> str | None:
    """The basename to store a file under, or None when the name carries a path (refused, never cleaned into one)."""
    if not isinstance(name, str) or not name or "/" in name or "\\" in name or name in (".", ".."):
        return None
    cleaned = "".join("_" if unicodedata.category(ch) in ("Cc", "Cf") or ch in '<>:"|?*' else ch for ch in name)
    cleaned = cleaned.strip().strip(".") or "file"  # no hidden file, no trailing-dot name
    if len(cleaned) > MAX_NAME:
        stem, ext = os.path.splitext(cleaned)
        cleaned = stem[:MAX_NAME - len(ext[:20])] + ext[:20]
    return cleaned


def unique_path(directory: Path, name: str) -> Path:
    """`deck.pptx`, then `deck-2.pptx`, `deck-3.pptx` ... for a name already taken in this task's folder."""
    candidate = directory / name
    stem, ext = os.path.splitext(name)
    index = 2
    while candidate.exists():
        candidate = directory / f"{stem}-{index}{ext}"
        index += 1
    return candidate


def _refusal(source_task_id: Any, attachment: dict[str, Any], task_id: str, agent_id: str) -> str | None:
    if source_task_id != task_id:
        return "attachment_wrong_task"
    if attachment.get("uploader_type") != "agent":
        return "uploader_not_agent"
    if attachment.get("uploader_id") != agent_id:
        return "uploader_mismatch"
    return None


def plan(files: list[dict[str, Any]], comments: Any, task_id: str, agent_id: str) -> list[dict[str, Any]]:
    """One row per declared file (pending or rejected), plus a rejected row per undeclared attachment of this task."""
    candidates: list[tuple[Any, dict[str, Any]]] = []
    for comment in comments if isinstance(comments, list) else []:
        if isinstance(comment, dict):
            for attachment in comment.get("attachments") or []:
                if isinstance(attachment, dict) and isinstance(attachment.get("id"), str):
                    candidates.append((comment.get("source_task_id"), attachment))
    rows: list[dict[str, Any]] = []
    for item in files:
        row = {"name": item["name"], "size": item["size"], "sha256": item["sha256"], "attachment_id": None,
               "status": "rejected", "reason_code": None}
        same = [(source, a) for source, a in candidates if a.get("filename") == item["name"]]
        accepted = [a for source, a in same if _refusal(source, a, task_id, agent_id) is None]
        if safe_name(item["name"]) is None:
            row["reason_code"] = "name_has_path"
        elif item["size"] > MAX_DOWNLOAD_BYTES:
            row["reason_code"] = "too_large"
        elif accepted:
            attachment = accepted[-1]  # newest: an agent that re-ran `comment add` uploads the file again
            row["attachment_id"] = attachment["id"][:64]
            size_bytes = attachment.get("size_bytes")
            if isinstance(size_bytes, int) and size_bytes != item["size"]:
                row["reason_code"] = "size_mismatch"
            else:
                row["status"] = "pending"
        elif same:
            row["attachment_id"] = str(same[-1][1]["id"])[:64]
            row["reason_code"] = _refusal(same[-1][0], same[-1][1], task_id, agent_id)
        else:
            row["reason_code"] = "attachment_missing"
        rows.append(row)
    declared = {item["name"] for item in files}
    for source, attachment in candidates:
        name = str(attachment.get("filename") or "")[:255]
        if source == task_id and name not in declared and name not in {r["name"] for r in rows}:
            size = attachment.get("size_bytes")
            rows.append({"name": name, "size": size if isinstance(size, int) else None, "sha256": None,
                         "attachment_id": attachment["id"][:64], "status": "rejected", "reason_code": "attachment_not_declared"})
    return rows


def _sweep_parts(directory: Path) -> None:
    for part in directory.glob(".*.part"):
        try:
            if time.time() - part.stat().st_mtime > STALE_PART_S:
                part.unlink()
        except OSError:
            pass


def fetch(client: MulticaClient, row: dict[str, Any], root: Path) -> dict[str, Any]:
    """Download one pending row. Returns the fields to store: {status, reason_code, local_path, transient}."""
    name = safe_name(row["name"])
    if name is None:
        return {"status": "rejected", "reason_code": "name_has_path", "local_path": None, "transient": False}
    if not TASK_ID_RE.fullmatch(row["task_id"] or ""):
        return {"status": "rejected", "reason_code": "invalid_task_id", "local_path": None, "transient": False}
    directory = root / row["task_id"]
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    _sweep_parts(directory)
    part = directory / f".{uuid.uuid4().hex}.part"
    try:
        got = client.download_attachment(row["attachment_id"], part)
    except DownloadRejected as exc:
        return {"status": "pending" if exc.transient else "rejected", "reason_code": exc.reason_code, "local_path": None,
                "transient": exc.transient}
    except MulticaError as exc:  # invalid_id, or unreachable before the first byte
        transient = exc.code == "multica_rest_unreachable"
        return {"status": "pending" if transient else "rejected", "reason_code": exc.code, "local_path": None, "transient": transient}
    reason = "size_mismatch" if got["size"] != row["size"] else "sha256_mismatch" if got["sha256"] != row["sha256"] else None
    if reason:
        part.unlink(missing_ok=True)
        return {"status": "rejected", "reason_code": reason, "local_path": None, "transient": False}
    final = unique_path(directory, name)
    os.replace(part, final)
    return {"status": "downloaded", "reason_code": None, "local_path": str(final), "transient": False}
