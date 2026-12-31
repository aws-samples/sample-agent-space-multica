# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""The request queue between the app's MCP server and its backend, and the local records of who launched a task.

Why a queue: an app's stdio MCP server runs in the agent sandbox and gets neither the app
secret nor an app token, so it cannot call the app's own routes (App Kit api-reference,
"Backend Environment Variables"). It must not read the Multica PAT either. So the MCP
server only writes a request row here; the backend, which holds the PAT, claims the row and
runs it through the SAME route function the dashboard page uses (``server.route``), so the
write allowlist, the @mention refusal and the status-key refusal all still apply.
"""
from __future__ import annotations

import json
import re
import time
import uuid
from typing import Any, Callable

from bridge import Store
from multica_client import ID_PATTERN

from .common import SLUG_RE

#: op -> (method, route target). Only these reach the backend; login/connection routes never do.
OPS: dict[str, tuple[str, str]] = {
    "agents": ("GET", "/api/agents"),
    "launch": ("POST", "/api/launch"),
    "cancel": ("POST", "/api/tasks/{task_id}/cancel"),
    "rerun": ("POST", "/api/tasks/{task_id}/rerun"),
    "ack": ("POST", "/api/resumptions/ack"),
    "dismiss": ("POST", "/api/dismiss"),
    "feedback": ("POST", "/api/feedback"),  # 0.4.10: add_feedback
}
REQUEST_TTL_S = 120  # a request the backend did not claim in time is expired, never run late
TASK_ID_RE = re.compile(rf"^{ID_PATTERN}$")


def request_target(op: str, args: dict[str, Any]) -> tuple[str, str, dict[str, Any]]:
    """Map a queued op onto the one backend route it may reach. Raises ValueError otherwise."""
    if op not in OPS:
        raise ValueError(f"unknown op {op!r}")
    method, target = OPS[op]
    if "{task_id}" in target:
        task_id = str(args.get("task_id") or "")
        if not TASK_ID_RE.fullmatch(task_id):
            raise ValueError("task_id must be a Multica task id")
        return method, target.format(task_id=task_id), {key: args[key] for key in ("user_confirmed",) if key in args}
    body = {key: args[key] for key in ("idempotency_key", "local_step_id", "title", "description", "agent_id", "parent_ref", "flow_title",
                                       "correlation_id", "final_task_id", "local_ref", "ref", "text", "user_confirmed",
                                       "stage_ids") if key in args}  # stage_ids: attachments phase 1 (launch, feedback)
    return method, target, body


def enqueue(store: Store, op: str, args: dict[str, Any], requester: str = "") -> str:
    request_target(op, args)  # refuse an op the backend would never run before writing anything
    request_id = str(uuid.uuid4())
    with store.tx() as db:
        db.execute("INSERT INTO agent_requests(request_id,op,args,state,requester,created_at) VALUES(?,?,?,'queued',?,?)",
                   (request_id, op, json.dumps(args), requester[:200], time.time()))
    return request_id


def read_request(store: Store, request_id: str) -> dict[str, Any] | None:
    with store.tx() as db:
        row = db.execute("SELECT * FROM agent_requests WHERE request_id=?", (request_id,)).fetchone()
    if not row:
        return None
    out = dict(row)
    out["result"] = json.loads(out["result"]) if out["result"] else None
    out.pop("args", None)
    return out


def wait_request(store: Store, request_id: str, timeout_s: float, *, poll_s: float = 0.25,
                 sleep: Callable[[float], None] = time.sleep) -> dict[str, Any] | None:
    deadline = time.time() + timeout_s
    while True:
        row = read_request(store, request_id)
        if row is None or row["state"] in ("done", "error", "expired") or time.time() >= deadline:
            return row
        sleep(poll_s)


Perform = Callable[[str, str, dict[str, Any]], tuple[bool, dict[str, Any]]]


def _kept_args(op: str, raw: str) -> str:
    """What a finished request keeps of its arguments: everything but the user's feedback words (0.4.10), which are only
    ever held while the request waits to run, then posted to Multica and never kept locally."""
    if op != "feedback":
        return raw
    try:
        args = json.loads(raw)
    except ValueError:
        return "{}"
    return json.dumps({key: value for key, value in args.items() if key != "text"} if isinstance(args, dict) else {})


def expire_leftover_feedback(store: Store) -> int:
    """At backend start (#43 recheck suggestion 6): a feedback request still 'queued' or 'running' was left by a backend
    that stopped (or never claimed it); it is never run late. Mark it expired and drop the user's words."""
    with store.tx() as db:
        rows = db.execute("SELECT request_id, op, args FROM agent_requests WHERE op='feedback' AND state IN ('queued','running')").fetchall()
        for row in rows:
            db.execute("UPDATE agent_requests SET state='expired', done_at=?, args=? WHERE request_id=?",
                       (time.time(), _kept_args(row["op"], row["args"]), row["request_id"]))
    return len(rows)


def drain(store: Store, perform: Perform, *, limit: int = 10, on_launch: Callable[[str, dict[str, Any]], None] | None = None) -> int:
    """Backend side: claim queued rows oldest first, run each through ``perform``."""
    handled = 0
    for _ in range(limit):
        with store.tx() as db:
            row = db.execute("SELECT * FROM agent_requests WHERE state='queued' ORDER BY created_at LIMIT 1").fetchone()
            if not row:
                break
            if time.time() - row["created_at"] > REQUEST_TTL_S:
                db.execute("UPDATE agent_requests SET state='expired', done_at=?, args=? WHERE request_id=?",
                           (time.time(), _kept_args(row["op"], row["args"]), row["request_id"]))
                continue
            db.execute("UPDATE agent_requests SET state='running' WHERE request_id=?", (row["request_id"],))
        args = json.loads(row["args"])
        try:
            method, target, body = request_target(row["op"], args)
            # C-4: who asked, for the backend's audit. It is the MCP process's own session label: a claim, not a verified identity.
            ok, result = perform(method, target, {**body, "requester": row["requester"] or ""})
        except ValueError as exc:
            ok, result = False, {"error": "invalid_request", "detail": str(exc)[:200]}
        if ok and row["op"] == "launch" and on_launch and result.get("correlation_id"):
            on_launch(str(result["correlation_id"]), args)
        with store.tx() as db:
            db.execute("UPDATE agent_requests SET state=?, result=?, done_at=?, args=? WHERE request_id=?",
                       ("done" if ok else "error", json.dumps(result)[:16000], time.time(), _kept_args(row["op"], row["args"]), row["request_id"]))
            db.execute("DELETE FROM agent_requests WHERE done_at IS NOT NULL AND done_at < ?", (time.time() - 86400,))
        handled += 1
    return handled


# --- owners (which Bot's Dashboard shows a launch) ----------------------------------------------

def set_owner(store: Store, correlation_id: str, bot_slug: str, session_label: str = "") -> None:
    if not SLUG_RE.fullmatch(bot_slug or ""):
        return
    with store.tx() as db:
        db.execute("INSERT OR IGNORE INTO launch_owners(correlation_id,bot_slug,session_label,at) VALUES(?,?,?,?)",
                   (correlation_id, bot_slug, session_label[:200], time.time()))


def set_app_launch(store: Store, correlation_id: str) -> None:
    """A launch the App page itself handed off (POST /api/launch over HTTP, not a queued Bot request)."""
    with store.tx() as db:
        db.execute("INSERT OR IGNORE INTO app_launches(correlation_id,at) VALUES(?,?)", (correlation_id, time.time()))


def owners(store: Store) -> dict[str, str]:
    with store.tx() as db:
        return {row["correlation_id"]: row["bot_slug"] for row in db.execute("SELECT correlation_id, bot_slug FROM launch_owners")}
