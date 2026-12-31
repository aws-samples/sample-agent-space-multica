# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Bridge (TK-C2): launch, correlation table, per-issue reflow, terminal decision, resume-once.

All state lives in SQLite under the app data directory; the backend process is stateless
and can be killed at any point. Multica is the only source of cross-platform facts
(REQ-CP-01/02); this module stores local records plus a whitelisted cache of what it read.
"""
from __future__ import annotations

import json
import os
import re
import sqlite3
import threading
import time
import uuid
from concurrent.futures import Future
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterator

import artifacts
import attachments
import conclusion
from multica_client import (FEEDBACK_MAX_CHARS, MENTION_RE, InputError, MulticaClient, MulticaError, NotFound, feedback_mention,
                            feedback_reminder, feedback_text_problem, feedback_words, workspace_slug)

TERMINAL = frozenset({"completed", "failed", "cancelled"})
ACTIVE = frozenset({"queued", "dispatched", "running"})
RECORDED_STALE_S = 120
UPLOAD_BEAT_S = 30  # a running upload touches its hand-off this often, well inside RECORDED_STALE_S
#: a hand-off another process gave up on (create_outcome_unknown) while this one was still uploading: no issue was asked for
INTERRUPTED_BEFORE_ISSUE = "launch_interrupted_before_issue"
AGENTS_REFRESH_S = 60  # agents change rarely; one extra GET a minute while syncing
#: 0.4.4 (U-4): assigning the agent is retried on each sync, but no longer forever. After this many refusals (or this long
#: since the first one) the hand-off is failed with reason assign_<code>, so the user can hand off a new task or let it go.
#: A sync that cannot reach Multica at all is not counted.
ASSIGN_MAX_ATTEMPTS = 5
ASSIGN_GIVE_UP_S = 1800
#: The local_ref the App page writes when the user confirms there (0.4.4, U-3): a Bot that handed the task off has not
#: continued its own step yet; it claims the pick-up once (bot_pickups) after the app wakes it.
PAGE_REF_PREFIX = "manual:"
#: 0.4.5 (K-8): the board shows the newest this many launches plus every unfinished one (snapshot), and each task keeps
#: its newest MESSAGES_KEPT message summaries (older ones are deleted when new ones arrive; a card shows the last 20).
SNAPSHOT_LAUNCHES = 100
MESSAGES_KEPT = 50
#: 0.4.10 "continue with feedback": on or off, with no limit on the rounds. The setting keeps its old name and shape
#: (feedback_rounds, 0-10, from when it was a limit): 0 is off, anything else on. FEEDBACK_ON is what "on" is saved and
#: reported as: the most an older page or backend takes.
FEEDBACK_ON = 10
#: The number of runs on one issue past which the card only warns (never blocks). Multica has no cap on comment chains.
MANY_TASKS = 20
#: trigger_outcomes statuses that still lead to a run of the assigned agent (Multica v0.11.0 handler/admission.go)
FEEDBACK_RUN_OUTCOMES = frozenset({"queued", "coalesced", "deferred"})
FEEDBACK_PENDING = "pending"  # a feedbacks row reserved while the comment is being posted (#43 recheck B-1)


def feedback_on(store: "Store") -> bool:
    """Whether "continue with feedback" is on: only a saved 0 turns it off (missing, 1-10 or unreadable: on)."""
    value = (store.kv_get("settings") or {}).get("feedback_rounds")
    return isinstance(value, bool) or value != 0


#: launches.state is the HAND-OFF stage only: recorded -> issue_created -> assigned (handed to the agent) | failed. It stays
#: 'assigned' for the life of the launch on purpose (sync() reflows exactly the 'assigned' rows, and a rerun reopens one);
#: launches.run_outcome is what the assign call answered at that moment. Neither is task progress: since 0.4.2 every status
#: is derived from the tasks table (agent_tools.status_of), and neither column is shown as a status anywhere.
#: 0.4.7 (agent to agent): trigger_comment_id tells which comment started a task of the issue (another agent's @, or the
#: assignee answering one), so a collaborator's run is shown for what it is (trigger_of). Only what trigger_of reads is kept.
TASK_FIELDS = ("id", "agent_id", "runtime_id", "issue_id", "status", "attempt", "max_attempts", "failure_reason",
               "created_at", "dispatched_at", "started_at", "completed_at", "rerun_of_task_id", "kind",
               "trigger_comment_id")
SCHEMA = """
CREATE TABLE IF NOT EXISTS launches (
  correlation_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  local_step_id TEXT NOT NULL,
  title TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  state TEXT NOT NULL,
  issue_id TEXT UNIQUE,
  issue_identifier TEXT,
  run_outcome TEXT,
  error TEXT,
  closed INTEGER NOT NULL DEFAULT 0,
  decision TEXT,
  created_at REAL NOT NULL,
  updated_at REAL NOT NULL,
  parent_ref TEXT,
  flow_id TEXT,
  flow_title TEXT
);
CREATE TABLE IF NOT EXISTS tasks (
  task_id TEXT PRIMARY KEY,
  correlation_id TEXT NOT NULL,
  data TEXT NOT NULL,
  conclusion TEXT,
  observed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS local_marks (
  task_id TEXT NOT NULL,
  mark TEXT NOT NULL CHECK (mark IN ('cancel_requested', 'superseded')),
  at REAL NOT NULL,
  PRIMARY KEY (task_id, mark)
);
CREATE TABLE IF NOT EXISTS messages (
  task_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  type TEXT,
  summary TEXT,
  created_at TEXT,
  PRIMARY KEY (task_id, seq)
);
CREATE TABLE IF NOT EXISTS resumptions (
  correlation_id TEXT NOT NULL,
  final_task_id TEXT NOT NULL,
  outcome TEXT NOT NULL,
  conclusion TEXT NOT NULL,
  marked_at REAL NOT NULL,
  local_ref TEXT,
  acked_at REAL,
  PRIMARY KEY (correlation_id, final_task_id)
);
CREATE TABLE IF NOT EXISTS runtimes (
  runtime_id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  observed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at REAL NOT NULL,
  kind TEXT NOT NULL,
  correlation_id TEXT,
  task_id TEXT,
  detail TEXT,
  UNIQUE (kind, correlation_id, task_id)
);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_requests (
  request_id TEXT PRIMARY KEY,
  op TEXT NOT NULL,
  args TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('queued', 'running', 'done', 'error', 'expired')),
  result TEXT,
  requester TEXT,
  created_at REAL NOT NULL,
  done_at REAL
);
CREATE TABLE IF NOT EXISTS launch_details (
  correlation_id TEXT PRIMARY KEY,
  description TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS dismissals (
  correlation_id TEXT PRIMARY KEY,
  at REAL NOT NULL
);
-- 0.4.10: one row per round the user's feedback continued from (its result is retired: only the final round is picked
-- up). No feedback text is kept here or anywhere locally: only the comment id Multica returned, the length, the outcome.
CREATE TABLE IF NOT EXISTS feedbacks (
  correlation_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  comment_id TEXT NOT NULL,
  chars INTEGER NOT NULL,
  outcome TEXT NOT NULL,
  at REAL NOT NULL,
  PRIMARY KEY (correlation_id, task_id)
);
CREATE TABLE IF NOT EXISTS launch_owners (
  correlation_id TEXT PRIMARY KEY,
  bot_slug TEXT NOT NULL,
  session_label TEXT,
  at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS app_launches (
  correlation_id TEXT PRIMARY KEY,
  at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS artifacts (
  task_id TEXT NOT NULL,
  name TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  attachment_id TEXT,
  size INTEGER,
  sha256 TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'downloading', 'downloaded', 'rejected')),
  reason_code TEXT,
  local_path TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  claimed_at REAL,
  updated_at REAL NOT NULL,
  PRIMARY KEY (task_id, name)
);
CREATE TABLE IF NOT EXISTS bot_pickups (
  correlation_id TEXT NOT NULL,
  final_task_id TEXT NOT NULL,
  local_ref TEXT NOT NULL,
  at REAL NOT NULL,
  PRIMARY KEY (correlation_id, final_task_id)
);
CREATE TABLE IF NOT EXISTS assign_failures (
  correlation_id TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  first_at REAL NOT NULL
);
-- attachments phase 1: a file the page or a Bot staged here (attachments.py). Only its name, size and sha256 are shown;
-- path is the local copy under staged/ ('' once Multica holds the file). used_by: the launch's correlation_id, or
-- feedback:<correlation_id>:<task_id>; bound=1 once the issue or comment that names it was created.
CREATE TABLE IF NOT EXISTS staged_files (
  stage_id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  content_type TEXT NOT NULL,
  path TEXT NOT NULL,
  created_at REAL NOT NULL,
  multica_attachment_id TEXT,
  markdown_url TEXT,
  used_by TEXT,
  used_at REAL,
  bound INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS staged_files_used_by ON staged_files(used_by);
"""

#: launches.local_step_id when the caller leaves it empty (0.4.2, P1-10). "page" because the App page is the only caller that
#: does (launch_task fills bot:<slug>); the UI already reads "page" and "bot:" ids as internal and does not show them.
DEFAULT_LOCAL_STEP = "page"

#: 0.4.6 (flow): columns added to launches after 0.4.5, in order. A database made by 0.4.5 or earlier gets them once, by
#: ALTER TABLE in Store.__init__; its old launches are backfilled with flow_id = correlation_id (each its own one-step flow).
#: A flow is the app's local hand-off order only: nothing about it is written to Multica (UX_REDESIGN_0.4.md section 15.4).
FLOW_COLUMNS = (("parent_ref", "TEXT"), ("flow_id", "TEXT"), ("flow_title", "TEXT"))
FLOW_TITLE_MAX = 120


def migrate(db: sqlite3.Connection) -> None:
    """Bring an older launches table up to FLOW_COLUMNS. Run inside one write transaction, so the backend, the cron backstop
    and the MCP process opening the same file at once add each column exactly once. Idempotent."""
    have = {row[1] for row in db.execute("PRAGMA table_info(launches)")}
    for name, kind in FLOW_COLUMNS:
        if name not in have:
            db.execute(f"ALTER TABLE launches ADD COLUMN {name} {kind}")  # nosemgrep: formatted-sql-query, sqlalchemy-execute-raw-query -- column names come from the FLOW_COLUMNS constant
    db.execute("UPDATE launches SET flow_id=correlation_id WHERE flow_id IS NULL")
    db.execute("CREATE INDEX IF NOT EXISTS launches_flow ON launches(flow_id)")

#: Appended to every issue the app creates, between the user's text and the correlation tag (0.4.1). Before 0.4.1 the
#: app told the agent nothing about ATTEMPT-RESULT (only the P0 stub agent wrote it); this is now the one place it does.
#: No "@" anywhere: issue text must not carry an @mention (check_write).
#: Conductor ruling (0.4.1): at most 6 lines per language; three things only (result.md, the v2 last line, comment add
#: --attachment); no commit asked for; every value the agent can know is a runtime variable, nothing it would have to guess.
DELIVERY_NOTE = """---
交付说明（Agent Space）：不需要提交 commit。
1. 做完后在工作目录写 result.md，先写结论正文。
2. result.md 最后一行写下面这行（attempt_id 换成环境变量 $MULTICA_TASK_ID 的值；name 只写文件名；sha256 小写 hex；size 是字节数；每个不超过 100 MiB；没有文件时 files 写 []）：
   ATTEMPT-RESULT {"schema_version":2,"attempt_id":"$MULTICA_TASK_ID","files":[{"name":"<file>","sha256":"<sha256>","size":<bytes>}]}
3. 用一条评论交回，每个文件一个 --attachment：multica issue comment add <本 issue> --content-file result.md --attachment ./<file>
4. 被评论叫起的这一轮，交付评论请加 --parent <触发评论>，回复在那条评论下面。
Delivery (Agent Space): no commit needed.
1. When done, write result.md in the workdir, your summary first.
2. End result.md with the line above (attempt_id = the value of $MULTICA_TASK_ID; bare file names; lowercase sha256; size in bytes; max 100 MiB each; no files: "files":[]).
3. Hand it back in one comment, one --attachment per file: multica issue comment add <this issue> --content-file result.md --attachment ./<file>
4. A round started by a comment: add --parent <that comment> to the delivery comment, so it replies under it."""


def attachments_note(files: list[dict[str, Any]]) -> str:
    """Attachments phase 1: the section a hand-off with files puts before DELIVERY_NOTE. The runtime does not download
    issue attachments by itself, so it names each file's attachment id and the command that fetches it, then the
    markdown references that make Multica show the files on the issue page. Built by the app, never from the user's text
    (names come from attachments.safe_name: no @, no markdown brackets)."""
    if not files:
        return ""
    rows = [(f["multica_attachment_id"], f["name"], f["size"], f["sha256"]) for f in files]
    return "\n".join([
        f"附件（Agent Space）：本任务附了 {len(rows)} 个文件。运行环境不会自动下载附件：先用 `multica attachment download <附件 ID>` 把每个文件下载到工作目录，再处理。",
        *(f"- {aid} · {name} · {size} 字节 · sha256 {sha}" for aid, name, size, sha in rows),
        f"Attachments (Agent Space): {len(rows)} file(s) come with this task. Your runtime does not download them by itself: first run `multica attachment download <attachment id>` for each, into the workdir.",
        *(f"- {aid} · {name} · {size} bytes · sha256 {sha}" for aid, name, size, sha in rows),
        "",
        *(attachments.markdown_ref(f["name"], f["markdown_url"]) for f in files),
    ])


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def data_dir() -> Path:
    """The app data directory, for the backend, the cron backstop and the MCP process alike (0.4.4, K-4: one copy)."""
    explicit = os.environ.get("KIROCREW_APP_DATA_DIR")
    if explicit:
        return Path(explicit)
    home = os.environ.get("KIROCREW_HOME")
    return (Path(home) if home else Path.home() / ".kiro" / "crew") / "apps" / "agent-space-multica" / "data"


class Store:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        db = sqlite3.connect(self.path, timeout=10)
        try:
            db.executescript(SCHEMA)  # executescript manages its own transaction
        finally:
            db.close()
        with self.tx() as db:
            migrate(db)

    @contextmanager
    def tx(self) -> Iterator[sqlite3.Connection]:
        db = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        db.row_factory = sqlite3.Row
        try:
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("BEGIN IMMEDIATE")
            yield db
            db.execute("COMMIT")
        except BaseException:
            if db.in_transaction:
                db.execute("ROLLBACK")
            raise
        finally:
            db.close()

    def kv_get(self, key: str) -> Any:
        with self.tx() as db:
            row = db.execute("SELECT value FROM kv WHERE key=?", (key,)).fetchone()
        return json.loads(row["value"]) if row else None

    def kv_set(self, key: str, value: Any) -> None:
        with self.tx() as db:
            db.execute("INSERT INTO kv(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, json.dumps(value)))

    def audit(self, db: sqlite3.Connection, kind: str, correlation_id: str | None, task_id: str | None, detail: str = "") -> None:
        db.execute("INSERT OR IGNORE INTO audit(at,kind,correlation_id,task_id,detail) VALUES(?,?,?,?,?)",
                   (time.time(), kind, correlation_id, task_id, detail[:300]))

    def acquire_sync_lease(self, holder: str, ttl_s: float = 60) -> bool:
        """Cross-process guard so the backend and the cron backstop do not sync at once."""
        with self.tx() as db:
            row = db.execute("SELECT value FROM kv WHERE key='sync_lease'").fetchone()
            lease = json.loads(row["value"]) if row else None
            if lease and lease["holder"] != holder and lease["expires"] > time.time():
                return False
            db.execute("INSERT INTO kv(key,value) VALUES('sync_lease',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                       (json.dumps({"holder": holder, "expires": time.time() + ttl_s}),))
            return True

    def release_sync_lease(self, holder: str) -> None:
        with self.tx() as db:
            row = db.execute("SELECT value FROM kv WHERE key='sync_lease'").fetchone()
            if row and json.loads(row["value"])["holder"] == holder:
                db.execute("DELETE FROM kv WHERE key='sync_lease'")


# --- pure decision logic (unit-tested) ------------------------------------------------------

def _order_key(task: dict[str, Any]) -> tuple[str, str]:
    # created_at has second granularity; Multica ids are UUIDv7 (time-ordered) and break ties.
    return (str(task.get("created_at") or ""), str(task.get("id") or ""))


def feedback_trigger_of(task: dict[str, Any] | None, tasks: list[dict[str, Any]]) -> str | None:
    """0.5.1: the comment that started this run, following reruns back to the run they redo: a rerun of the round a
    feedback comment started is still that round (#50 recheck S-4)."""
    by_id = {t.get("id"): t for t in tasks}
    seen: set[str] = set()
    while task and not task.get("trigger_comment_id") and task.get("rerun_of_task_id") and task.get("id") not in seen:
        seen.add(task.get("id"))
        task = by_id.get(task["rerun_of_task_id"])
    return (task or {}).get("trigger_comment_id") or None


def _parse_time(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def comes_after(time_a: Any, id_a: Any, time_b: Any, id_b: Any) -> bool:
    """Whether A was created after B (#50 recheck S-1): the timestamps compared as times, not strings (Multica drops
    trailing zeros of the fraction, so "…00Z" and "…00.5Z" sort wrong as text). The same instant falls back to the ids,
    UUIDv7 and so time-ordered, as _order_key does. Anything unparsable is not provably after: False."""
    a, b = _parse_time(time_a), _parse_time(time_b)
    if a is None or b is None:
        return False
    if a != b:
        return a > b
    return isinstance(id_a, str) and isinstance(id_b, str) and id_a > id_b


def latest_task(tasks: list[dict[str, Any]], agent_id: str) -> dict[str, Any] | None:
    chain = [task for task in tasks if task.get("agent_id") == agent_id]
    return max(chain, key=_order_key) if chain else None


def decide_terminal(tasks: list[dict[str, Any]], agent_id: str, active_task: str) -> dict[str, Any]:
    """REQ-CP-16: the newest task of (issue, agent) is terminal AND active-task is empty
    AND the failure may not be auto-retried. Anything unproven is not terminal."""
    latest = latest_task(tasks, agent_id)
    if latest is None:
        return {"terminal": False, "reason": "no_task_yet", "task_id": None}
    status = latest.get("status")
    if status not in TERMINAL:
        return {"terminal": False, "reason": "task_active" if status in ACTIVE else "unknown_status", "task_id": latest["id"]}
    if active_task != "empty":
        return {"terminal": False, "reason": f"active_task_{active_task}", "task_id": latest["id"]}
    if status == "failed":
        attempt, maximum = latest.get("attempt"), latest.get("max_attempts")
        if not isinstance(attempt, int) or not isinstance(maximum, int) or attempt < maximum:
            # shortcut: any failure with retries left counts as possibly auto-retried. Matches the live
            # sweeper chain (max_attempts=2: runtime_offline -> retry -> runtime_reconnect_timeout,
            # w2 APP-0.2.1.md); upgrade to a failure_reason table if Multica adds non-retried reasons.
            return {"terminal": False, "reason": "may_auto_retry", "task_id": latest["id"]}
    return {"terminal": True, "reason": status, "task_id": latest["id"]}


def resume_eligibility(task: dict[str, Any], marks: set[str], resolved: dict[str, Any]) -> dict[str, Any]:
    """REQ-CP-03/17: cancelled, superseded and failed (incl. sweeper) tasks are record-only."""
    status = task.get("status")
    if "cancel_requested" in marks:
        return {"eligible": False, "reason": "completed_after_cancel" if status == "completed" else "cancelled"}
    if "superseded" in marks or task.get("superseded_by"):
        return {"eligible": False, "reason": "superseded"}
    if status == "cancelled":
        return {"eligible": False, "reason": "cancelled"}
    if status == "failed":
        return {"eligible": False, "reason": "failed_record_only"}
    if status != "completed":
        return {"eligible": False, "reason": "not_terminal"}
    if resolved.get("unstructured"):
        return {"eligible": True, "reason": "completed_without_structured_result"}
    if not resolved.get("ok"):
        return {"eligible": False, "reason": f"conclusion_{resolved.get('error', 'invalid')}"}
    return {"eligible": True, "reason": "completed_with_conclusion"}


def resumption_outcome(resolved: dict[str, Any]) -> str:
    """resumptions.outcome: what came back, named by what the parsed result really carries (0.4.6, live finding #6). Before
    it every result with an ATTEMPT-RESULT line was succeeded_sha_unverified, also a v2 line that claimed no commit (files
    only, or text only), so the outcome contradicted the card's files_verified / text_only. How much was checked stays the
    card's reason_code (agent_tools.confirm_reason). Also applied on read, so rows stored before 0.4.6 read right."""
    if resolved.get("unstructured"):
        return "succeeded_unstructured"
    record = resolved.get("record") or {}
    if record.get("commit_sha"):
        return "succeeded_sha_unverified"  # a commit was claimed; the app does not check it
    return "succeeded_with_files" if record.get("files") else "succeeded_text_only"


def whitelist_task(raw: dict[str, Any]) -> dict[str, Any]:
    task = {key: raw.get(key) for key in TASK_FIELDS}
    task["restricted"] = raw.get("result") is None and raw.get("status") == "completed"
    attribution = raw.get("attribution") if isinstance(raw.get("attribution"), dict) else {}
    task["attribution_source"] = attribution.get("source")
    evidence = attribution.get("evidence") if isinstance(attribution.get("evidence"), dict) else {}
    task["attribution_evidence"] = str(evidence.get("kind"))[:40] if evidence.get("kind") else None
    for role in ("initiator", "originator"):
        person = attribution.get(role) if isinstance(attribution.get(role), dict) else {}
        task[f"{role}_name"] = person.get("name")
    error = raw.get("error")
    task["error"] = (json.dumps(error)[:300] if not isinstance(error, str) else error[:300]) if error else None
    return task


def trigger_of(task: dict[str, Any], assignee: str, comment: dict[str, Any] | None, agent_names: dict[str, str]) -> dict[str, Any]:
    """How a task of the issue was started (0.4.7): {kind, by_agent_id, by_name}. kind is
    mention (started by a comment: an agent's @, or the assignee answering one; by = the comment's author) | reassign (the
    issue was assigned to this other agent) | wakeup (the platform woke the agent, e.g. child_done after a sub-issue closed) |
    rerun | assign (the hand-off itself) | other (another agent's run the app cannot place).
    From Multica v0.11.0 internal/attribution/attribution.go: delegation = an agent acting for the human (an @ of another
    agent, a sub-issue, a stage-completion wake-up); evidence issue_assignment = an assignment.
    shortcut: read from the v0.11.0 source and the fake Multica, not yet seen live; a kind it cannot place is "other"."""
    collaborator = task.get("agent_id") != assignee
    if task.get("rerun_of_task_id"):
        return {"kind": "rerun", "by_agent_id": None, "by_name": None}
    if task.get("trigger_comment_id"):
        author = comment or {}
        by_agent = author.get("author_id") if author.get("author_type") == "agent" else None
        # a member's comment: the run's initiator is that member (attribution direct_human)
        name = agent_names.get(by_agent or "") if by_agent else (task.get("initiator_name") if comment else None)
        return {"kind": "mention", "by_agent_id": by_agent, "by_name": name}
    if task.get("attribution_evidence") == "issue_assignment":
        return {"kind": "reassign" if collaborator else "assign", "by_agent_id": None, "by_name": None}
    if task.get("attribution_source") == "delegation":
        return {"kind": "wakeup", "by_agent_id": None, "by_name": None}
    return {"kind": "other" if collaborator else "assign", "by_agent_id": None, "by_name": None}


def message_summary(message: dict[str, Any]) -> str:
    content = message.get("content")
    text = content if isinstance(content, str) else json.dumps(content)[:200] if content is not None else ""
    text = re.sub(r"\s+", " ", text).strip()
    return text[:160] + ("…" if len(text) > 160 else "")


def _parent_row(db: sqlite3.Connection, parent_ref: str) -> dict[str, Any] | None:
    row = db.execute("SELECT correlation_id, flow_id, flow_title FROM launches WHERE correlation_id=?", (parent_ref,)).fetchone()
    if not row:
        return None
    flow_id = row["flow_id"] or row["correlation_id"]
    # flow_name: the flow's shown name, by the same rule as flow_views (the first step's flow_title that is set), so a
    # preview names the flow exactly as the board will
    named = db.execute("SELECT flow_title FROM launches WHERE flow_id=? AND flow_title IS NOT NULL AND flow_title != ''"
                       " ORDER BY created_at, rowid LIMIT 1", (flow_id,)).fetchone()
    return {"ref": row["correlation_id"], "flow_id": flow_id, "flow_title": row["flow_title"], "flow_name": named["flow_title"] if named else None}


def flow_views(rows: list[sqlite3.Row]) -> dict[str, dict[str, Any]]:
    """flow_id -> {id, title, steps[{ref, step, title, parent_ref}]}: every launch of each flow in hand-off order (created_at,
    then rowid). title is the first step's flow_title that is set, else None. A step counts in hand-off order, so a parent with
    two later steps shows them as steps 2 and 3. shortcut: no tree drawing; add one if branching flows become common."""
    flows: dict[str, dict[str, Any]] = {}
    for row in rows:
        flow = flows.setdefault(row["flow_id"] or row["correlation_id"], {"id": row["flow_id"] or row["correlation_id"], "title": None, "steps": []})
        flow["title"] = flow["title"] or row["flow_title"] or None
        flow["steps"].append({"ref": row["correlation_id"], "step": len(flow["steps"]) + 1, "title": row["title"], "parent_ref": row["parent_ref"]})
    return flows


# --- bridge operations ----------------------------------------------------------------------

@contextmanager
def _repeating(call: Callable[[], Any] | None, every_s: float) -> Iterator[None]:
    """Run call every every_s seconds on a side thread while the block runs; None: just run the block."""
    if call is None:
        yield
        return
    done = threading.Event()

    def loop() -> None:
        while not done.wait(every_s):
            try:
                call()
            except sqlite3.Error:
                pass  # a busy database: the next beat tries again
    thread = threading.Thread(target=loop, daemon=True)
    thread.start()
    try:
        yield
    finally:
        done.set()
        thread.join()


class Bridge:
    def __init__(self, store: Store) -> None:
        self.store = store
        # hand-offs this process is creating right now (uploading their files, creating the issue): the sync never calls
        # them create_outcome_unknown, however long the uploads take (#65 review B-1). A backend that stopped has none.
        self._launching: set[str] = set()
        self._comment_reads: dict[tuple[str, str], Future[list[dict[str, Any]]]] = {}  # (connection, issue id) -> the read under way (_shared_comments)
        self._comment_reads_lock = threading.Lock()

    # launch: local record first (REQ-CP-04/06/12)
    def parent_flow(self, parent_ref: str) -> dict[str, Any] | None:
        """The flow a step joins when it names parent_ref (the previous step's ref, i.e. its correlation_id), or None when
        no launch of this app has that ref."""
        with self.store.tx() as db:
            return _parent_row(db, parent_ref)

    def launch(self, client: MulticaClient, *, idempotency_key: str, title: str, description: str, agent_id: str,
               local_step_id: str = "", parent_ref: str = "", flow_title: str = "", stage_ids: Any = None,
               stage_owner: str = "page") -> dict[str, Any]:
        """stage_ids (attachments phase 1): files staged by the same kind of caller (stage_owner "page" or "bot:"). They are
        claimed with the local record, uploaded only now (the user said yes to this hand-off), then bound to the issue
        when it is created, before the agent is assigned. A failed upload or create releases them for another try; a
        file already uploaded keeps its Multica id and is not uploaded twice."""
        stage_ids = attachments.check_stage_ids(stage_ids)
        for field, value, limit in (("idempotency_key", idempotency_key, 128), ("title", title, 200), ("agent_id", agent_id, 64)):
            if not isinstance(value, str) or not value.strip() or len(value) > limit:
                raise InputError("missing_field", f"{field} is required (max {limit} chars)")
        # 0.4.2 (P1-10): optional. It is a label only (the result finds its way back by correlation_id), so an empty one gets
        # DEFAULT_LOCAL_STEP rather than NULL: the column stays NOT NULL (no migration) and the UI already reads it as internal.
        if not isinstance(local_step_id, str) or len(local_step_id) > 200:
            raise InputError("missing_field", "local_step_id is optional (max 200 chars)")
        local_step_id = local_step_id.strip() or DEFAULT_LOCAL_STEP
        if not isinstance(description, str) or len(description) > 8000:
            raise InputError("description_too_long", "description must be at most 8000 chars")
        if MENTION_RE.search(title) or MENTION_RE.search(description):
            raise InputError("mention_not_allowed", "title/description must not contain an @mention")
        # 0.4.6 (flow): both optional; left out, the launch is its own one-step flow and nothing else changes.
        if not isinstance(parent_ref, str) or len(parent_ref) > 64:
            raise InputError("invalid_parent_ref", "parent_ref is optional: the ref (correlation_id) of the previous step")
        if not isinstance(flow_title, str) or len(flow_title) > FLOW_TITLE_MAX or MENTION_RE.search(flow_title):
            raise InputError("invalid_flow_title", f"flow_title is optional (max {FLOW_TITLE_MAX} chars, no @mention)")
        parent_ref, flow_title = parent_ref.strip(), flow_title.strip()
        correlation_id = str(uuid.uuid4())
        with self.store.tx() as db:
            existing = db.execute("SELECT correlation_id, state, error FROM launches WHERE idempotency_key=?", (idempotency_key,)).fetchone()
            if existing:
                # 0.4.3 (PX-5): a repeat of a hand-off that failed says so, in the same shape as the first answer.
                error = (existing["error"] or "").removeprefix("create_issue_") or None
                return {"correlation_id": existing["correlation_id"], "duplicate": True, "state": existing["state"], "error": error}
            flow_id = correlation_id  # the rule: a first step's flow is named after itself; a later step joins its parent's
            if parent_ref:
                parent = _parent_row(db, parent_ref)
                if parent is None:
                    raise NotFound("unknown_parent_ref", "parent_ref names no task this app handed off: pass the ref launch_task or list_tasks returned for the previous step")
                flow_id, flow_title = parent["flow_id"], flow_title or parent["flow_title"] or ""
            stamp = time.time()
            db.execute("INSERT INTO launches(correlation_id,idempotency_key,local_step_id,title,agent_id,state,created_at,updated_at,"
                       "parent_ref,flow_id,flow_title) VALUES(?,?,?,?,?,'recorded',?,?,?,?,?)",
                       (correlation_id, idempotency_key, local_step_id, title, agent_id, stamp, stamp, parent_ref or None, flow_id,
                        flow_title or None))
            db.execute("INSERT INTO launch_details(correlation_id,description) VALUES(?,?)", (correlation_id, description.strip()))
            # a refusal here (unknown, used, expired, too large together) rolls the whole record back: nothing was sent
            files = attachments.claim(db, stage_ids, owner_prefix=stage_owner, used_by=correlation_id) if stage_ids else []
        self._launching.add(correlation_id)
        try:
            return self._create(client, correlation_id, title, description, agent_id, files)
        finally:
            self._launching.discard(correlation_id)

    def _keep_launching(self, correlation_id: str) -> bool:
        """Before each upload and before create_issue: touch the record, so another process's recovery (the catch-up sync
        when the backend is not the one syncing) does not find it stale, and check that none has recovered it already.
        _upload repeats it while a file is on its way, since one upload can outlast RECORDED_STALE_S on a slow link."""
        with self.store.tx() as db:
            return db.execute("UPDATE launches SET updated_at=? WHERE correlation_id=? AND state='recorded' AND closed=0",
                              (time.time(), correlation_id)).rowcount == 1

    def _interrupted(self, correlation_id: str) -> dict[str, Any]:
        """Another process recovered this hand-off as create_outcome_unknown before the issue was asked for. This process
        knows that no issue exists, so the record says that instead of sending the user to look for one (#65 review N-1)."""
        with self.store.tx() as db:
            db.execute("UPDATE launches SET error=? WHERE correlation_id=? AND state='failed' AND error='create_outcome_unknown'",
                       (INTERRUPTED_BEFORE_ISSUE, correlation_id))
        return {"correlation_id": correlation_id, "duplicate": False, "state": "failed", "error": INTERRUPTED_BEFORE_ISSUE}

    def _create(self, client: MulticaClient, correlation_id: str, title: str, description: str, agent_id: str,
                files: list[dict[str, Any]]) -> dict[str, Any]:
        """launch(), once recorded: upload the claimed files, create the issue with them, assign the agent."""
        body = description.strip()
        tag = f"crew.correlation_id: {correlation_id}"
        try:
            files = self._upload(client, files, correlation_id, correlation_id, keep_going=lambda: self._keep_launching(correlation_id))
        except (MulticaError, InputError) as exc:
            if exc.code == "launch_recovered" or not self._keep_launching(correlation_id):
                # recovery (another process) already closed the record and freed the files: stop, send nothing more
                return self._interrupted(correlation_id)
            attachments.release(self.store, correlation_id)
            code = exc.code if isinstance(exc, InputError) else "attachment_upload_failed"
            with self.store.tx() as db:
                self.store.audit(db, "attachment_upload_failed", correlation_id, None, f"{exc.code} {getattr(exc, 'status', '') or ''}".strip())
            self._set(correlation_id, state="failed", error=f"create_issue_{code}", closed=1)
            return {"correlation_id": correlation_id, "duplicate": False, "state": "failed", "error": code}
        if not self._keep_launching(correlation_id):
            return self._interrupted(correlation_id)
        try:
            issue = client.create_issue(title, "\n\n".join(part for part in (body, attachments_note(files), DELIVERY_NOTE, tag) if part),
                                        [f["multica_attachment_id"] for f in files])
        except MulticaError as exc:
            # a clear refusal keeps the uploads for the next try; an unknown outcome (the issue may exist and hold them)
            # releases the local files but forgets the uploads, so a next try uploads fresh copies
            self._release_files(correlation_id, correlation_id, attachments.outcome_unknown(exc), exc.code)
            self._set(correlation_id, state="failed", error=f"create_issue_{exc.code}", closed=1)
            return {"correlation_id": correlation_id, "duplicate": False, "state": "failed", "error": exc.code}
        if files:
            attachments.consumed(self.store, correlation_id, expected=len(files), correlation_id=correlation_id)
        self._set(correlation_id, state="issue_created", issue_id=issue["id"], issue_identifier=str(issue.get("identifier") or "")[:64])
        return {"correlation_id": correlation_id, "duplicate": False, **self._assign(client, correlation_id, issue["id"], agent_id)}

    def _release_files(self, used_by: str, correlation_id: str, unknown: bool, why: str) -> None:
        """Free the files a failed hand-off or feedback claimed (attachments.release); an unknown outcome is audited, since
        Multica may now hold an upload the app no longer points to."""
        released = attachments.release(self.store, used_by, outcome_unknown=unknown)
        if released and unknown:
            with self.store.tx() as db:
                self.store.audit(db, "attachment_outcome_unknown", correlation_id, None, f"files={released} why={why[:80]}")

    def _upload(self, client: MulticaClient, files: list[dict[str, Any]], correlation_id: str, used_by: str, *,
                keep_going: Callable[[], bool] | None = None) -> list[dict[str, Any]]:
        """Upload each claimed file not uploaded yet (its bytes checked again against the size and sha256 shown when it
        was staged), recording the Multica id at once so a later try reuses it. Audit: name, size, sha256, id only.
        keep_going (a hand-off): checked before each upload, where False raises launch_recovered, and called again every
        UPLOAD_BEAT_S while it runs, so a slow upload never looks stale (#65 review N-2). The id is written back only
        to a row this caller still holds (used_by, not bound): a row freed meanwhile raises attachment_released, so an
        upload is never recorded on a file another send may take (#65 review M-4)."""
        for row in files:
            if row.get("multica_attachment_id"):
                continue
            if keep_going is not None and not keep_going():
                raise InputError("launch_recovered", "the hand-off was recovered as create_outcome_unknown meanwhile")
            with _repeating(keep_going, UPLOAD_BEAT_S):
                got = client.upload_file(row["name"], attachments.read_verified(row), row["content_type"])
            row.update(multica_attachment_id=got["id"], markdown_url=got["markdown_url"])
            with self.store.tx() as db:
                held = db.execute("UPDATE staged_files SET multica_attachment_id=?, markdown_url=? WHERE stage_id=? AND used_by=? AND bound=0",
                                  (got["id"], got["markdown_url"], row["stage_id"], used_by)).rowcount == 1
                self.store.audit(db, f"attachment_{'uploaded' if held else 'released'}:{row['stage_id']}", correlation_id, None,
                                 f"name={row['name'][:120]} size={row['size']} sha256={row['sha256']} id={got['id']}")
            if not held:
                raise InputError("attachment_released", "a file was freed while it was uploaded; attach it again")
        return files

    def _assign(self, client: MulticaClient, correlation_id: str, issue_id: str, agent_id: str) -> dict[str, Any]:
        try:
            issue = client.assign_agent(issue_id, agent_id)
        except MulticaError as exc:
            if exc.code != "multica_rest_unreachable":
                with self.store.tx() as db:
                    db.execute("INSERT INTO assign_failures(correlation_id,count,first_at) VALUES(?,1,?)"
                               " ON CONFLICT(correlation_id) DO UPDATE SET count=count+1", (correlation_id, time.time()))
                    row = db.execute("SELECT count, first_at FROM assign_failures WHERE correlation_id=?", (correlation_id,)).fetchone()
                if row["count"] >= ASSIGN_MAX_ATTEMPTS or time.time() - row["first_at"] >= ASSIGN_GIVE_UP_S:
                    self._set(correlation_id, state="failed", error=f"assign_{exc.code}", closed=1)
                    with self.store.tx() as db:
                        self.store.audit(db, "assign_gave_up", correlation_id, None, f"{row['count']} attempts: {exc.code}")
                    return {"state": "failed", "error": exc.code}
            self._set(correlation_id, error=f"assign_{exc.code}")
            return {"state": "issue_created", "error": exc.code}
        outcome = issue.get("run_outcome") if isinstance(issue.get("run_outcome"), dict) else None
        self._set(correlation_id, state="assigned", error=None, run_outcome=json.dumps(outcome) if outcome else None)
        with self.store.tx() as db:
            db.execute("DELETE FROM assign_failures WHERE correlation_id=?", (correlation_id,))
        return {"state": "assigned", "run_outcome": outcome}

    def _set(self, correlation_id: str, **fields: Any) -> None:
        allowed = {"state", "issue_id", "issue_identifier", "run_outcome", "error", "closed", "decision"}
        if not set(fields) <= allowed:  # explicit, not assert: python -O drops asserts, and the UPDATE below builds its SQL from these keys
            raise ValueError(f"unknown launch columns: {sorted(set(fields) - allowed)}")
        fields["updated_at"] = time.time()
        assignments = ",".join(f"{key}=?" for key in fields)
        with self.store.tx() as db:
            db.execute(f"UPDATE launches SET {assignments} WHERE correlation_id=?", (*fields.values(), correlation_id))  # nosec B608 -- columns are checked against a fixed set above; values are bound  # nosemgrep: sqlalchemy-execute-raw-query

    # cancel / rerun (rerun cancels first, red line S13); local marks are written before the call
    def mark(self, task_id: str, mark: str) -> None:
        with self.store.tx() as db:
            db.execute("INSERT OR IGNORE INTO local_marks(task_id,mark,at) VALUES(?,?,?)", (task_id, mark, time.time()))

    def _launch_for_task(self, task_id: str) -> sqlite3.Row:
        with self.store.tx() as db:
            row = db.execute("SELECT t.correlation_id, t.data, l.agent_id, l.issue_id FROM tasks t JOIN launches l ON l.correlation_id=t.correlation_id"
                             " WHERE t.task_id=?", (task_id,)).fetchone()
        if not row:
            raise NotFound("unknown_task", "unknown task (not part of a launch made by this app)")
        # 0.4.7: the app only stops or reruns the agent it handed the task to. Another agent on the same issue (asked in by a
        # comment, reassigned, woken by the platform) is shown, never controlled from here (research report, scenario 6).
        if json.loads(row["data"]).get("agent_id") != row["agent_id"]:
            raise InputError("not_assignee_task", "this task belongs to another agent on the same issue; only the agent the task was handed to can be cancelled or rerun from the app")
        return row

    def _collaborator_active(self, row: sqlite3.Row, tasks: list[dict[str, Any]] | None = None) -> bool:
        """Another agent's task on the issue still queued or running. tasks: Multica's task runs read just now (0.5.1,
        rerun); else the last synced ones (a decided launch is no longer synced, so those may miss a later run)."""
        if tasks is None:
            with self.store.tx() as db:
                rows = db.execute("SELECT data FROM tasks WHERE correlation_id=?", (row["correlation_id"],)).fetchall()
            tasks = [json.loads(r["data"]) for r in rows]
        return any(t.get("agent_id") != row["agent_id"] and t.get("status") in ACTIVE for t in tasks)

    def cancel(self, client: MulticaClient, task_id: str) -> dict[str, Any]:
        row = self._launch_for_task(task_id)
        # 0.4.7 (PR #25 review X-1): collaborating (the assignee delivered this round, another agent on the issue still runs)
        # has nothing to stop here. Cancelling would only mark the delivered round cancel_requested, and its result would be
        # lost (completed_after_cancel). Refused before any mark or Multica call. Any other cancel (retrying included) is
        # unchanged; rerun cancels only an active task.
        if json.loads(row["data"]).get("status") == "completed" and self._collaborator_active(row):
            raise InputError("task_finished", "the assignee already delivered this round and another agent is still working on the issue; nothing to cancel here. Stop the other agent in Multica")
        self.mark(task_id, "cancel_requested")
        with self.store.tx() as db:
            self.store.audit(db, "cancel_requested", row["correlation_id"], task_id)
        result = client.cancel_task(task_id)
        return {"task_id": task_id, "status": result.get("status"), "ack": result.get("status") == "cancelled"}

    def rerun(self, client: MulticaClient, task_id: str) -> dict[str, Any]:
        row = self._launch_for_task(task_id)
        # 0.5.1 (user ruling 2026-11-30): while another agent on the issue still runs (collaborating, e.g. reviewing round 1),
        # a rerun would start a new round and replace the one it is working on. Same judgement as cancel's refusal
        # (_collaborator_active), refused before any mark or Multica write; agent_tools.rerun_blocked_of says it on the card.
        # Judged on the issue's task runs read now: the card's synced copy can miss a run that started after the decision.
        if self._collaborator_active(row, client.task_runs(row["issue_id"]) if row["issue_id"] else None):
            raise InputError("rerun_while_collaborating", "another agent on the issue is still working on this round; wait for it to finish, or hand off a new task")
        status = json.loads(row["data"]).get("status")
        if status not in TERMINAL:
            self.cancel(client, task_id)
        # 0.4.3 (PX-1 / C-1): the superseded mark also retires the old task's result waiting for confirmation, so the card
        # follows the new attempt and a confirm can only land on the new result (agent_tools.live_resumptions).
        already = "superseded" in self._marks(task_id)
        self.mark(task_id, "superseded")
        try:
            new_task = client.rerun_task(task_id)
        except MulticaError:
            if not already:  # Multica refused: nothing replaced the old task, so its result stays the one to confirm
                with self.store.tx() as db:
                    db.execute("DELETE FROM local_marks WHERE task_id=? AND mark='superseded'", (task_id,))
            raise
        with self.store.tx() as db:
            self.store.audit(db, "rerun_requested", row["correlation_id"], task_id, str(new_task.get("id") or ""))
            db.execute("UPDATE launches SET closed=0, updated_at=? WHERE correlation_id=?", (time.time(), row["correlation_id"]))
            # a rerun is a fresh attempt the user asked for: an earlier "let it go" must not silently swallow its result
            db.execute("DELETE FROM dismissals WHERE correlation_id=?", (row["correlation_id"],))
        return {"old_task_id": task_id, "new_task_id": new_task.get("id"), "status": new_task.get("status")}

    def feedback_text(self, client: MulticaClient, task_id: str) -> dict[str, Any]:
        """0.5.1: the words of the feedback that started this run (the flow's "your feedback" node), read from Multica on each
        request: the issue's comments (an existing GET), the one whose id the app recorded for this launch. The words are
        returned only, never written to SQLite, a file or a log (the feedbacks table keeps the comment id, not the text).
        text None + reason comment_not_found: the comment is gone (deleted in Multica); the page links to the issue."""
        row = self._launch_for_task(task_id)
        with self.store.tx() as db:
            tasks = [json.loads(r["data"]) for r in db.execute("SELECT data FROM tasks WHERE correlation_id=?", (row["correlation_id"],))]
            ours = {r["comment_id"] for r in db.execute("SELECT comment_id FROM feedbacks WHERE correlation_id=?", (row["correlation_id"],))}
            issue_id = db.execute("SELECT issue_id FROM launches WHERE correlation_id=?", (row["correlation_id"],)).fetchone()["issue_id"]
        comment_id = feedback_trigger_of(json.loads(row["data"]), tasks)
        if not comment_id or comment_id not in ours or not issue_id:
            raise NotFound("not_feedback_round", "this run was not started by feedback sent from this app")
        comment = next((c for c in self._shared_comments(client, issue_id) if isinstance(c, dict) and c.get("id") == comment_id), None)
        if not comment or not isinstance(comment.get("content"), str):
            return {"task_id": task_id, "text": None, "truncated": False, "reason": "comment_not_found"}
        words = feedback_words(comment["content"])
        return {"task_id": task_id, "text": words[:FEEDBACK_MAX_CHARS], "truncated": len(words) > FEEDBACK_MAX_CHARS, "reason": None}

    def _shared_comments(self, client: MulticaClient, issue_id: str) -> list[dict[str, Any]]:
        """An issue's comments, one GET for every request that asks while it is under way. The page asks for each round's
        words at once and Multica only answers with the whole list, so a task with many rounds would otherwise read that
        list once per round. Only requests over the same connection share: after a new token, address or workspace the old
        one's answer (or its 401) is not theirs. Nothing is kept once the read ends: the next request reads Multica again."""
        key = (client.connection_key, issue_id)
        with self._comment_reads_lock:
            under_way = self._comment_reads.get(key)
            if under_way is None:
                mine = self._comment_reads[key] = Future()
        if under_way is not None:
            return under_way.result()
        try:
            mine.set_result(client.comments(issue_id))
        except BaseException as exc:
            mine.set_exception(exc)
        finally:
            with self._comment_reads_lock:
                del self._comment_reads[key]
        return mine.result()

    # reflow
    def sync(self, client: MulticaClient, *, reason: str = "poll") -> dict[str, Any]:
        """One reflow pass over every unfinished launch (startup, poll and cron all use this)."""
        observed = now_iso()
        runtimes = client.runtimes()
        with self.store.tx() as db:
            for runtime in runtimes:
                if isinstance(runtime.get("id"), str):
                    keep = {key: runtime.get(key) for key in ("id", "name", "custom_name", "status", "last_seen_at", "provider", "launch_header",
                                                                     "daemon_id", "runtime_mode", "visibility", "created_at", "device_info")}
                    metadata = runtime.get("metadata") if isinstance(runtime.get("metadata"), dict) else {}
                    keep["launched_by"] = str(metadata.get("launched_by") or "")[:64] or None
                    db.execute("INSERT INTO runtimes(runtime_id,data,observed_at) VALUES(?,?,?) ON CONFLICT(runtime_id) DO UPDATE SET data=excluded.data, observed_at=excluded.observed_at",
                               (runtime["id"], json.dumps(keep), observed))
            launches = [dict(row) for row in db.execute("SELECT * FROM launches WHERE closed=0")]
        self._refresh_agents(client, observed)
        counts = {"launches": len(launches), "resumed": 0}
        for launch in launches:
            if launch["state"] == "recorded":
                # a hand-off this process is still making (slow uploads) is not stale, however old its record
                if launch["correlation_id"] not in self._launching and time.time() - launch["updated_at"] > RECORDED_STALE_S:
                    # create_issue outcome unknown (crash mid-call): never retry to avoid a duplicate issue
                    self._set(launch["correlation_id"], state="failed", error="create_outcome_unknown", closed=1)
                    self._release_files(launch["correlation_id"], launch["correlation_id"], True, "create_outcome_unknown")
                continue
            if launch["state"] == "issue_created":
                self._assign(client, launch["correlation_id"], launch["issue_id"], launch["agent_id"])
                continue
            if launch["state"] != "assigned":
                continue
            if self._reflow(client, launch, observed):
                counts["resumed"] += 1
        counts["artifacts"] = self.fetch_artifacts(client)
        self.store.kv_set("last_sync", {"at": observed, "ok": True, "reason": reason})
        return counts

    def _refresh_agents(self, client: MulticaClient, observed: str) -> None:
        """Whitelisted agent cache for the board (names, owner, sharing); never fatal except when Multica is down."""
        cached = self.store.kv_get("agents_cache") or {}
        if time.time() - float(cached.get("fetched") or 0) < AGENTS_REFRESH_S:
            return
        try:
            agents = client.agents()
        except MulticaError as exc:
            if exc.code == "multica_rest_unreachable":
                raise
            return
        keep = [{"id": a.get("id"), "name": str(a.get("name") or "")[:120], "runtime_id": a.get("runtime_id"),
                 "visibility": a.get("visibility"), "owner_id": a.get("owner_id"),
                 "shared_with_count": len(a.get("shared_with")) if isinstance(a.get("shared_with"), list) else None,
                 "model": str(a.get("model") or "")[:120] or None}
                for a in agents[:200] if isinstance(a.get("id"), str)]
        self.store.kv_set("agents_cache", {"fetched": time.time(), "at": observed, "agents": keep})
        try:
            slug = workspace_slug(client)
        except MulticaError:
            slug = None
        if slug:
            self.store.kv_set("workspace_meta", {"slug": slug, "at": observed})

    def _reflow(self, client: MulticaClient, launch: dict[str, Any], observed: str) -> bool:
        correlation_id, issue_id, agent_id = launch["correlation_id"], launch["issue_id"], launch["agent_id"]
        raw_tasks = client.task_runs(issue_id)
        tasks = [whitelist_task(task) for task in raw_tasks if task.get("issue_id") in (None, issue_id) and isinstance(task.get("id"), str)]
        superseded = {task.get("rerun_of_task_id") for task in tasks if task.get("rerun_of_task_id")}
        for task in tasks:
            task["superseded_by"] = next((other["id"] for other in tasks if other.get("rerun_of_task_id") == task["id"]), None)
        comments = self._triggers(client, correlation_id, issue_id, agent_id, tasks)
        active = client.active_task(issue_id)
        decision = decide_terminal(tasks, agent_id, active)
        latest = latest_task(tasks, agent_id)
        if decision["terminal"] and latest and latest["id"] in self._feedback_rounds(correlation_id):
            # 0.4.10: the user's feedback continued from this round; the next round has not shown up yet. Not the end again.
            decision = {"terminal": False, "reason": "feedback_waiting", "task_id": latest["id"]}
        raw_by_id = {task["id"]: task for task in raw_tasks if isinstance(task.get("id"), str)}
        with self.store.tx() as db:
            for task in tasks:
                db.execute("INSERT INTO tasks(task_id,correlation_id,data,observed_at) VALUES(?,?,?,?) ON CONFLICT(task_id) DO UPDATE SET data=excluded.data, observed_at=excluded.observed_at",
                           (task["id"], correlation_id, json.dumps(task), observed))
            for task_id in superseded:
                db.execute("INSERT OR IGNORE INTO local_marks(task_id,mark,at) VALUES(?,?,?)", (task_id, "superseded", time.time()))
        if latest:
            self._pull_messages(client, latest["id"])
        resumed = False
        if decision["terminal"] and latest:
            marks = self._marks(latest["id"])
            raw_latest = raw_by_id.get(latest["id"], {})
            final = latest  # the task the result is judged on; an earlier round only when the newest one has no result (#2)
            files: list[dict[str, Any]] = []  # comments: already read when a trigger needed them, else fetched below
            if latest.get("status") == "cancelled" or "cancel_requested" in marks:
                # 0.4.3 (live LIVE-47): the user cancelled. There is no result to look for, so the conclusion is not parsed and
                # no comment is fetched: a cancelled task is never "no ATTEMPT-RESULT" (no conclusion_* audit, no failure shown).
                resolved = {"ok": False, "error": None, "cancelled": True}
                excerpt = conclusion.excerpt(raw_latest, None)  # what the run's own output said, if anything
            else:
                resolved = conclusion.resolve(raw_latest, None)
                output_error = resolved.get("error")
                if not resolved["ok"] and resolved["error"] != "unknown_schema_version" and latest.get("status") == "completed":
                    comments = client.comments(issue_id)
                    resolved = conclusion.resolve(raw_latest, comments)
                files = ((resolved.get("record") or {}).get("files") or []) if resolved["ok"] else []
                if files and comments is None:
                    comments = client.comments(issue_id)  # the files are attached to the agent's comment, whatever channel carried the line
                excerpt = conclusion.excerpt(raw_latest, comments)
                if not resolved["ok"] and resolved.get("error") == "attempt_id_mismatch" and latest.get("status") == "completed":
                    # 0.5.1 (LIVE-50): a round the user's feedback started, whose agent resumed the previous round's session
                    # and copied that round's attempt_id. The run did complete: it goes to the user to confirm, as a result
                    # without a structured line (its files are not checked or downloaded: their sha256 may be the old
                    # round's). Any other mismatch still fails closed.
                    stale = self._stale_feedback_claim(correlation_id, latest, raw_latest, comments, tasks)
                    if stale:
                        resolved = {**resolved, "unstructured": True, "stale_attempt_id": stale["attempt_id"]}
                        excerpt = conclusion.excerpt(raw_latest, comments, prefer_comment=True)
                        with self.store.tx() as db:
                            self.store.audit(db, "feedback_round_stale_attempt_id", correlation_id, latest["id"],
                                             f"claimed={stale['attempt_id'][:64]} channel={stale['channel']}")
                if (not resolved["ok"] and resolved.get("error") == output_error == "no_attempt_result"
                        and latest.get("status") == "completed"):  # no result line in the output nor in a bound comment
                    # conductor ruling (0.4.1): a real agent that wrote no ATTEMPT-RESULT line but did answer is not a failure.
                    # Its comment goes to the user as needs_confirm / no_structured_result; a malformed line still fails closed.
                    excerpt = conclusion.excerpt(raw_latest, comments, prefer_comment=True)
                    if excerpt.get("text"):
                        resolved = {**resolved, "unstructured": True}
                # 0.4.6 (live finding #2, LIVE-41): after a delivery Multica can start one more task on the same issue by
                # itself (not a rerun from this app, so it carries no superseded mark). A later round that fails or hands back
                # no ATTEMPT-RESULT line does not replace an earlier round's parsed result: the task is judged on that round.
                # A malformed line still fails closed, and a rerun the user asked for still replaces the old result (0.4.3 C-1).
                if latest.get("status") == "failed" or (not resolved["ok"] and resolved.get("error") == "no_attempt_result"):
                    if comments is None:
                        comments = client.comments(issue_id)
                    earlier = self._earlier_result(tasks, latest, raw_by_id, comments)
                    if earlier:
                        ignored = latest["id"]
                        final, resolved = earlier
                        marks = self._marks(final["id"])
                        files = (resolved.get("record") or {}).get("files") or []
                        excerpt = conclusion.excerpt(raw_by_id.get(final["id"], {}), comments)
                        decision = {**decision, "task_id": final["id"], "later_round_ignored": ignored}
                        with self.store.tx() as db:
                            self.store.audit(db, "later_round_without_result_ignored", correlation_id, ignored, final["id"])
            eligibility = resume_eligibility(final, marks, resolved)
            decision = {**decision, "conclusion": resolved, "eligibility": eligibility}
            with self.store.tx() as db:
                stored = {**resolved, "excerpt": excerpt}  # the agent's own words, bounded
                db.execute("UPDATE tasks SET conclusion=? WHERE task_id=?", (json.dumps(stored), final["id"]))
                if eligibility["eligible"]:
                    for row in artifacts.plan(files, comments, final["id"], final.get("agent_id") or agent_id):
                        db.execute("INSERT OR IGNORE INTO artifacts(task_id,name,correlation_id,attachment_id,size,sha256,status,reason_code,updated_at)"
                                   " VALUES(?,?,?,?,?,?,?,?,?)", (final["id"], row["name"], correlation_id, row["attachment_id"], row["size"],
                                                                  row["sha256"], row["status"], row["reason_code"], time.time()))
                        if row["status"] == "rejected":
                            self.store.audit(db, f"artifact_rejected:{row['reason_code']}", correlation_id, final["id"], row["name"])
                    resumed = self._mark_resumed(db, correlation_id, final["id"], resolved)
                else:
                    self.store.audit(db, eligibility["reason"], correlation_id, final["id"], "record only, not resumed")
                db.execute("UPDATE launches SET closed=1, decision=?, updated_at=? WHERE correlation_id=?", (json.dumps(decision), time.time(), correlation_id))
        else:
            self._set(correlation_id, decision=json.dumps(decision))
        return resumed

    # output files (0.4.1): read-only download of the attachments planned at the terminal decision
    @property
    def artifacts_root(self) -> Path:
        return self.store.path.parent / "artifacts"

    def fetch_artifacts(self, client: MulticaClient, *, limit: int = 8) -> int:
        """Download pending files, a few per sync. A row is claimed first so the backend and the cron backstop never
        fetch the same file twice; a claim older than 30 minutes (a killed process) is taken over."""
        done = 0
        for _ in range(limit):
            with self.store.tx() as db:
                row = db.execute("SELECT * FROM artifacts WHERE status='pending' OR (status='downloading' AND claimed_at < ?)"
                                 " ORDER BY updated_at LIMIT 1", (time.time() - 1800,)).fetchone()
                if not row:
                    break
                db.execute("UPDATE artifacts SET status='downloading', claimed_at=? WHERE task_id=? AND name=?",
                           (time.time(), row["task_id"], row["name"]))
            row = dict(row)
            got = artifacts.fetch(client, row, self.artifacts_root)
            attempts = row["attempts"] + 1
            status = got["status"]
            reason = got["reason_code"]
            if got["transient"] and attempts >= artifacts.MAX_TRANSIENT_ATTEMPTS:
                status, reason = "rejected", "download_failed"
            with self.store.tx() as db:
                db.execute("UPDATE artifacts SET status=?, reason_code=?, local_path=?, attempts=?, claimed_at=NULL, updated_at=?"
                           " WHERE task_id=? AND name=?", (status, reason, got["local_path"], attempts, time.time(), row["task_id"], row["name"]))
                if status == "rejected":
                    self.store.audit(db, f"artifact_rejected:{reason}", row["correlation_id"], row["task_id"], row["name"])
                elif status == "downloaded":
                    self.store.audit(db, f"artifact_downloaded:{row['name'][:80]}", row["correlation_id"], row["task_id"], row["attachment_id"] or "")
            done += 1
            if got["transient"]:
                break  # Multica is not answering: try the rest on a later sync
        return done

    def artifact_file(self, task_id: str, local_name: str) -> Path:
        """The downloaded file GET /api/artifacts/<task_id>/<name> serves: only a row this app downloaded and verified,
        and only a regular file directly inside artifacts/<task_id>/ (no symlink, no path)."""
        if not artifacts.TASK_ID_RE.fullmatch(task_id or "") or artifacts.safe_name(local_name) != local_name:
            raise NotFound("unknown_artifact", "unknown artifact")
        with self.store.tx() as db:
            rows = [dict(r) for r in db.execute("SELECT local_path FROM artifacts WHERE task_id=? AND status='downloaded'", (task_id,))]
        directory = (self.artifacts_root / task_id).resolve()
        for row in rows:
            path = Path(row["local_path"] or "")
            if path.name == local_name and path.parent.resolve() == directory and not path.is_symlink() and path.is_file():
                return path
        raise NotFound("unknown_artifact", "unknown artifact")

    def _triggers(self, client: MulticaClient, correlation_id: str, issue_id: str, agent_id: str,
                  tasks: list[dict[str, Any]]) -> list[dict[str, Any]] | None:
        """Set task["trigger"] (trigger_of) on every task. The author of a triggering comment is read once: a later sync reuses
        the trigger stored with the task, so the issue's comments (an existing GET) are fetched only for a task not seen with
        its comment before. Returns the comments when it fetched them, so the terminal decision does not read them again."""
        with self.store.tx() as db:
            stored = {row["task_id"]: json.loads(row["data"]).get("trigger")
                      for row in db.execute("SELECT task_id, data FROM tasks WHERE correlation_id=?", (correlation_id,))}
        names = {a["id"]: a.get("name") for a in (self.store.kv_get("agents_cache") or {}).get("agents") or [] if a.get("id")}
        comments: list[dict[str, Any]] | None = None
        if any(task.get("trigger_comment_id") and not (stored.get(task["id"]) or {}).get("resolved") for task in tasks):
            try:
                comments = client.comments(issue_id)
            except MulticaError as exc:
                if exc.code == "multica_rest_unreachable":
                    raise
        by_id = {c.get("id"): c for c in comments or [] if isinstance(c, dict)}
        for task in tasks:
            before = stored.get(task["id"]) or {}
            if task.get("trigger_comment_id") and before.get("resolved") and comments is None:
                task["trigger"] = before
                continue
            comment = by_id.get(task.get("trigger_comment_id"))
            # resolved: the comments were read (found or not: a deleted comment stays "a comment", author unknown) or there
            # is none to look for, so later syncs need not read them again (review S-1). Only a failed read retries.
            task["trigger"] = {**trigger_of(task, agent_id, comment, names), "resolved": comments is not None or not task.get("trigger_comment_id")}
        return comments

    def _earlier_result(self, tasks: list[dict[str, Any]], latest: dict[str, Any], raw_by_id: dict[str, dict[str, Any]],
                        comments: Any) -> tuple[dict[str, Any], dict[str, Any]] | None:
        """The newest earlier round of the same agent that completed with a parsed ATTEMPT-RESULT, and is neither replaced
        by a rerun nor cancelled, nor one the user's feedback continued from (0.4.10); None when there is none (#2)."""
        earlier = [task for task in tasks if task.get("agent_id") == latest.get("agent_id") and task["id"] != latest["id"]
                   and _order_key(task) < _order_key(latest)]
        for task in sorted(earlier, key=_order_key, reverse=True):
            if task.get("status") != "completed" or task.get("superseded_by") or self._marks(task["id"]) & {"superseded", "cancel_requested"}:
                continue
            if self._feedback_continued(task["id"]):
                continue
            resolved = conclusion.resolve(raw_by_id.get(task["id"], {}), comments)
            if resolved["ok"]:
                return task, resolved
        return None

    def _marks(self, task_id: str) -> set[str]:
        with self.store.tx() as db:
            return {row["mark"] for row in db.execute("SELECT mark FROM local_marks WHERE task_id=?", (task_id,))}

    def _feedback_rounds(self, correlation_id: str) -> set[str]:
        """The rounds of this launch the user's feedback continued from (0.4.10)."""
        with self.store.tx() as db:
            return {row["task_id"] for row in db.execute("SELECT task_id FROM feedbacks WHERE correlation_id=? AND outcome!=?",
                                                         (correlation_id, FEEDBACK_PENDING))}

    def _stale_feedback_claim(self, correlation_id: str, latest: dict[str, Any], raw_latest: dict[str, Any],
                              comments: Any, tasks: list[dict[str, Any]]) -> dict[str, Any] | None:
        """0.5.1 (LIVE-50): ``latest`` is the round one of our feedback comments started (its trigger_comment_id, or that of
        the run it reruns), and its result line names exactly the round THAT feedback continued from: not any other round
        of the task (#50 recheck S-2). A line found in a comment counts only when that comment provably came after the
        feedback comment (comes_after)."""
        with self.store.tx() as db:
            fed = {row["comment_id"]: row["task_id"] for row in db.execute(
                "SELECT task_id, comment_id FROM feedbacks WHERE correlation_id=? AND outcome!=?", (correlation_id, FEEDBACK_PENDING))}
        trigger = feedback_trigger_of(latest, tasks)
        if not trigger or trigger not in fed:
            return None
        claim = conclusion.claimed_attempt(raw_latest, comments)
        if not claim or claim["attempt_id"] != fed[trigger]:
            return None
        if claim["channel"] == "issue_comment":
            posted = next((c for c in comments or [] if isinstance(c, dict) and c.get("id") == trigger), None)
            if not posted or not comes_after(claim.get("created_at"), claim.get("comment_id"), posted.get("created_at"), trigger):
                return None  # not provably after the feedback comment: an older reply is never this round's
        return claim

    def _feedback_continued(self, task_id: str) -> bool:
        with self.store.tx() as db:
            return db.execute("SELECT 1 FROM feedbacks WHERE task_id=?", (task_id,)).fetchone() is not None

    # 0.4.10 "continue with feedback": the user's own words, posted as the user, to the step's assigned agent only.
    def feedback(self, client: MulticaClient, correlation_id: str, final_task_id: str, text: str, *, agent_name: str,
                 enabled: bool, stage_ids: Any = None, stage_owner: str = "page") -> dict[str, Any]:
        """Post one top-level comment on the step's issue: the app's own mention of the assigned agent, then the user's
        words, and follow the next round. The caller (server.route) has already checked the card may take feedback
        (needs_confirm or failed, agent_tools.feedback_target) and that the user agreed. Order:
        1. refuse before any I/O: bad text, feature off, unknown or let-go task, a round already continued (never how many
           rounds there were: there is no limit);
        2. read Multica: the assigned agent has no queued / dispatched / running task and the issue has no active task
           (otherwise Multica coalesces the comment into that task or the round collides with a collaborator);
        3. post; a run must follow (trigger_outcomes for the agent: queued, coalesced or deferred); else nothing is recorded
           and the error says so (the comment stays in Multica: it cannot be unsent);
        4. record the round (comment id and length only, never the text), reopen the launch, audit.
        The round is reserved (a 'pending' feedbacks row, in the same transaction as the checks of step 1) before any I/O,
        so of two requests at once only one posts: the other gets feedback_already_pending. Any failure after the
        reservation removes it.
        Attachments phase 1: stage_ids are claimed with the reservation, uploaded after the busy check, and go with the
        comment (attachment_ids, and listed with the download command in the app's reminder). A failure before the comment
        is posted releases them; once it is posted they belong to that comment."""
        problem = feedback_text_problem(text)
        if problem:
            raise InputError(problem, "feedback text refused")
        if not enabled:
            raise InputError("feedback_off", "continue with feedback is turned off in the settings")
        stage_ids = attachments.check_stage_ids(stage_ids)
        used_by = f"feedback:{correlation_id}:{final_task_id}"
        with self.store.tx() as db:
            launch = db.execute("SELECT * FROM launches WHERE correlation_id=?", (correlation_id,)).fetchone()
            if not launch or not launch["issue_id"]:
                raise NotFound("unknown_task", "unknown task (not part of a launch made by this app)")
            if db.execute("SELECT 1 FROM dismissals WHERE correlation_id=?", (correlation_id,)).fetchone():
                raise InputError("task_abandoned", "the user chose not to pick this result up")
            if db.execute("SELECT 1 FROM feedbacks WHERE correlation_id=? AND outcome=?", (correlation_id, FEEDBACK_PENDING)).fetchone():
                raise InputError("feedback_already_pending", "feedback on this task is being sent; wait for it")
            if db.execute("SELECT 1 FROM feedbacks WHERE correlation_id=? AND task_id=?", (correlation_id, final_task_id)).fetchone():
                raise InputError("feedback_already_sent", "feedback on this round was already sent; wait for the next round")
            used = db.execute("SELECT COUNT(*) AS n FROM feedbacks WHERE correlation_id=?", (correlation_id,)).fetchone()["n"]
            try:  # the reservation; BEGIN IMMEDIATE serialises this with any other request, the key is the last guard
                db.execute("INSERT INTO feedbacks(correlation_id,task_id,comment_id,chars,outcome,at) VALUES(?,?,?,?,?,?)",
                           (correlation_id, final_task_id, "", len(text), FEEDBACK_PENDING, time.time()))
            except sqlite3.IntegrityError as exc:
                raise InputError("feedback_already_pending", "feedback on this task is being sent; wait for it") from exc
            files = attachments.claim(db, stage_ids, owner_prefix=stage_owner, used_by=used_by) if stage_ids else []
        try:
            return self._post_feedback(client, launch, final_task_id, text, agent_name, used, files, used_by)
        except BaseException:
            with self.store.tx() as db:
                db.execute("DELETE FROM feedbacks WHERE correlation_id=? AND task_id=? AND outcome=?",
                           (correlation_id, final_task_id, FEEDBACK_PENDING))
            raise

    def clear_pending_feedback(self) -> int:
        """At backend start: a 'pending' reservation left by a backend that stopped while posting is removed, so the round
        can take feedback again.
        shortcut: if Multica had already taken that comment, a second one can follow; record the comment id before the
        post if that turns out to matter."""
        with self.store.tx() as db:
            for row in db.execute("SELECT correlation_id, task_id FROM feedbacks WHERE outcome=?", (FEEDBACK_PENDING,)).fetchall():
                # attachments phase 1: files claimed for that reservation and never bound can be attached again; the post's
                # outcome is unknown, so their uploads are forgotten (the comment may hold them) and a next send re-uploads
                db.execute("UPDATE staged_files SET used_by=NULL, used_at=NULL, multica_attachment_id=NULL, markdown_url=NULL"
                           " WHERE used_by=? AND bound=0", (f"feedback:{row['correlation_id']}:{row['task_id']}",))
            return db.execute("DELETE FROM feedbacks WHERE outcome=?", (FEEDBACK_PENDING,)).rowcount

    def _post_feedback(self, client: MulticaClient, launch: sqlite3.Row, final_task_id: str, text: str, agent_name: str,
                       used: int, files: list[dict[str, Any]] | None = None, used_by: str = "") -> dict[str, Any]:
        """Steps 2-4 of feedback(), once the round is reserved."""
        correlation_id, issue_id, agent_id = launch["correlation_id"], launch["issue_id"], launch["agent_id"]
        files = files or []
        try:
            tasks = client.task_runs(issue_id)
            if any(t.get("agent_id") == agent_id and t.get("status") in ACTIVE for t in tasks) or client.active_task(issue_id) != "empty":
                raise InputError("feedback_agent_busy", "a run is queued or running on this issue; wait for it to end")
            files = self._upload(client, files, correlation_id, used_by)
            listed = [(f["multica_attachment_id"], f["name"]) for f in files]
            content = feedback_mention(agent_name, agent_id) + text + feedback_reminder(final_task_id, listed)
        except BaseException:
            if files:
                attachments.release(self.store, used_by)  # nothing posted: the files can go with the next try
            raise
        try:
            comment = client.post_feedback(issue_id, content, [aid for aid, _ in listed])
        except BaseException as exc:
            if files:  # a clear refusal keeps the uploads; an unknown outcome forgets them (the comment may hold them)
                self._release_files(used_by, correlation_id, attachments.outcome_unknown(exc), getattr(exc, "code", type(exc).__name__))
            raise
        if files:
            # bound to this comment, whatever its outcome below
            attachments.consumed(self.store, used_by, expected=len(files), correlation_id=correlation_id)
        outcomes = [o for o in comment.get("trigger_outcomes") or [] if isinstance(o, dict) and o.get("target_id") == agent_id]
        outcome = str((outcomes[0] if outcomes else {}).get("status") or "")
        if outcome not in FEEDBACK_RUN_OUTCOMES:
            reason = str((outcomes[0] if outcomes else {}).get("reason_code") or "no_outcome")[:80]
            with self.store.tx() as db:
                self.store.audit(db, "feedback_not_started", correlation_id, final_task_id, f"comment={comment['id']} outcome={outcome or 'none'} reason={reason}")
            raise InputError("feedback_blocked", f"Multica did not start a run of the agent ({outcome or 'no outcome'}: {reason})")
        with self.store.tx() as db:
            db.execute("UPDATE feedbacks SET comment_id=?, outcome=?, at=? WHERE correlation_id=? AND task_id=?",
                       (comment["id"][:64], outcome, time.time(), correlation_id, final_task_id))
            waiting = json.dumps({"terminal": False, "reason": "feedback_waiting", "task_id": final_task_id})
            db.execute("UPDATE launches SET closed=0, decision=?, updated_at=? WHERE correlation_id=?", (waiting, time.time(), correlation_id))
            self.store.audit(db, "feedback_posted", correlation_id, final_task_id,
                             f"comment={comment['id'][:64]} chars={len(text)} outcome={outcome} files={len(files)}")
        return {"comment_id": comment["id"], "outcome": outcome, "rounds_used": used + 1,
                "attachments": [{"name": f["name"], "size": f["size"], "sha256": f["sha256"], "attachment_id": f["multica_attachment_id"]} for f in files]}

    def _mark_resumed(self, db: sqlite3.Connection, correlation_id: str, task_id: str, resolved: dict[str, Any]) -> bool:
        """Write the 'resumed' marker first; the unique key makes a duplicate reflow a no-op."""
        outcome = resumption_outcome(resolved)
        cursor = db.execute("INSERT OR IGNORE INTO resumptions(correlation_id,final_task_id,outcome,conclusion,marked_at) VALUES(?,?,?,?,?)",
                            (correlation_id, task_id, outcome, json.dumps(resolved), time.time()))
        if cursor.rowcount:
            self.store.audit(db, "resume_marked", correlation_id, task_id)
            return True
        self.store.audit(db, "duplicate_reflow_ignored", correlation_id, task_id)
        return False

    def _pull_messages(self, client: MulticaClient, task_id: str) -> None:
        with self.store.tx() as db:
            row = db.execute("SELECT MAX(seq) AS seq FROM messages WHERE task_id=?", (task_id,)).fetchone()
        since = row["seq"] or 0
        try:
            items = client.messages(task_id, since)
        except MulticaError as exc:
            if exc.code == "multica_rest_unreachable":
                raise
            return
        with self.store.tx() as db:
            for item in items[:500]:
                seq = item.get("seq")
                if isinstance(seq, int) and seq > since:
                    # REQ-UI-04 / S3: cache seq + summary only, never the full message
                    db.execute("INSERT OR IGNORE INTO messages(task_id,seq,type,summary,created_at) VALUES(?,?,?,?,?)",
                               (task_id, seq, str(item.get("type") or "")[:32], message_summary(item), str(item.get("created_at") or "")[:40]))
            # 0.4.5 (K-8): keep the newest MESSAGES_KEPT per task; MAX(seq), the next pull's cursor, is always kept
            db.execute("DELETE FROM messages WHERE task_id=? AND seq <= (SELECT seq FROM messages WHERE task_id=? ORDER BY seq DESC LIMIT 1 OFFSET ?)",
                       (task_id, task_id, MESSAGES_KEPT))

    # local resume: 待你确认 -> 确认并接回. "Only once" rests on the (correlation_id, final_task_id) key and local_ref.
    def ack_resumption(self, correlation_id: str, final_task_id: str, local_ref: str, *, by_bot: bool = False) -> dict[str, Any]:
        """continue_step is true for exactly one call per result, and only for a Bot (the App page continues nothing): the
        Bot's own first confirm, or (0.4.4, U-3) its first claim of a result the user already confirmed on the App page."""
        if not local_ref or len(local_ref) > 200:
            raise InputError("missing_field", "local_ref is required")
        with self.store.tx() as db:
            row = db.execute("SELECT local_ref FROM resumptions WHERE correlation_id=? AND final_task_id=?", (correlation_id, final_task_id)).fetchone()
            if not row:
                raise NotFound("unknown_resumption", "no resumption marker for this (correlation_id, final_task_id)")
            if row["local_ref"]:
                out = {"already_acked": True, "local_ref": row["local_ref"], "continue_step": False}  # do not execute again
                owned = db.execute("SELECT 1 FROM launch_owners WHERE correlation_id=?", (correlation_id,)).fetchone()
                if by_bot and owned and row["local_ref"].startswith(PAGE_REF_PREFIX):
                    cursor = db.execute("INSERT OR IGNORE INTO bot_pickups(correlation_id,final_task_id,local_ref,at) VALUES(?,?,?,?)",
                                        (correlation_id, final_task_id, local_ref, time.time()))
                    out["continue_step"] = bool(cursor.rowcount)
                    if cursor.rowcount:
                        self.store.audit(db, "bot_picked_up", correlation_id, final_task_id, local_ref)
                return out
            # 0.4.3: a result a rerun replaced, or one the user chose not to pick up, is never confirmed
            if db.execute("SELECT 1 FROM local_marks WHERE task_id=? AND mark='superseded'", (final_task_id,)).fetchone():
                raise InputError("resumption_superseded", "a rerun replaced this result; confirm the new one")
            # 0.4.10: only the final round is picked up; a round the user's feedback continued from never is
            if db.execute("SELECT 1 FROM feedbacks WHERE correlation_id=? AND task_id=?", (correlation_id, final_task_id)).fetchone():
                raise InputError("resumption_feedback_continued", "your feedback continued from this round; confirm the newer one")
            if db.execute("SELECT 1 FROM dismissals WHERE correlation_id=?", (correlation_id,)).fetchone():
                raise InputError("task_abandoned", "the user chose not to pick this result up")
            db.execute("UPDATE resumptions SET local_ref=?, acked_at=? WHERE correlation_id=? AND final_task_id=?",
                       (local_ref, time.time(), correlation_id, final_task_id))
            self.store.audit(db, "resume_acked", correlation_id, final_task_id, local_ref)
        return {"already_acked": False, "local_ref": local_ref, "continue_step": by_bot}

    # "不再处理" (dismiss): a local mark only; nothing is written to Multica
    def dismiss(self, correlation_id: str) -> dict[str, Any]:
        """0.4.10 (#43 recheck B-2): also the way out of "feedback sent, the next round has not started": the launch is
        closed here (decision feedback_given_up) so the sync stops following it. The comment stays in Multica, and a round
        it may still start there is no longer followed."""
        with self.store.tx() as db:
            launch = db.execute("SELECT closed, decision FROM launches WHERE correlation_id=?", (correlation_id,)).fetchone()
            if not launch:
                raise NotFound("unknown_task", "unknown task (not part of a launch made by this app)")
            cursor = db.execute("INSERT OR IGNORE INTO dismissals(correlation_id,at) VALUES(?,?)", (correlation_id, time.time()))
            waiting = json.loads(launch["decision"] or "{}") if not launch["closed"] else {}
            if waiting.get("reason") == "feedback_waiting":
                given_up = json.dumps({"terminal": False, "reason": "feedback_given_up", "task_id": waiting.get("task_id")})
                db.execute("UPDATE launches SET closed=1, decision=?, updated_at=? WHERE correlation_id=?", (given_up, time.time(), correlation_id))
                self.store.audit(db, "feedback_wait_given_up", correlation_id, waiting.get("task_id"),
                                 "local mark only: the next round had not started; nothing written to Multica")
            elif cursor.rowcount:
                self.store.audit(db, "dismissed", correlation_id, None, "local mark only")
        return {"ref": correlation_id, "dismissed": True, "already_dismissed": not cursor.rowcount}

    # read model for the UI
    def snapshot(self, *, include_multica: bool) -> dict[str, Any]:
        """0.4.5 (K-8): the board's launches, and only their rows of every other table (an IN over the chosen ids, passed as
        one JSON parameter), grouped once instead of filtered per launch. Which launches: the newest SNAPSHOT_LAUNCHES, plus
        every one that is still unfinished (not closed, or a result waiting for confirmation and not dropped), however old,
        so its result can still be confirmed from the page and through the MCP tools."""
        enabled = feedback_on(self.store)  # read before the transaction below: kv_get opens its own
        with self.store.tx() as db:
            launches = [dict(row) for row in db.execute(
                "SELECT * FROM launches WHERE correlation_id IN (SELECT correlation_id FROM launches ORDER BY created_at DESC LIMIT ?)"  # nosemgrep: string-concat-in-list -- one SQL statement split over lines on purpose
                " OR (correlation_id NOT IN (SELECT correlation_id FROM dismissals) AND (closed=0 OR correlation_id IN"
                " (SELECT correlation_id FROM resumptions WHERE local_ref IS NULL))) ORDER BY created_at DESC", (SNAPSHOT_LAUNCHES,))]
            ids = json.dumps([launch["correlation_id"] for launch in launches])
            chosen = "IN (SELECT value FROM json_each(?))"

            def by_launch(sql: str) -> list[sqlite3.Row]:
                return db.execute(sql.format(chosen=chosen), (ids,)).fetchall()  # nosemgrep: sqlalchemy-execute-raw-query -- {chosen} is a fixed json_each(?) clause; ids are bound

            tasks = by_launch("SELECT * FROM tasks WHERE correlation_id {chosen}")
            task_ids = json.dumps([row["task_id"] for row in tasks])
            marks = db.execute(f"SELECT task_id, mark FROM local_marks WHERE task_id {chosen}", (task_ids,)).fetchall()  # nosec B608 -- {chosen} is a fixed json_each(?) clause; ids are bound  # nosemgrep: sqlalchemy-execute-raw-query
            resumptions = by_launch("SELECT * FROM resumptions WHERE correlation_id {chosen} ORDER BY marked_at, rowid")  # oldest first
            runtimes = {row["runtime_id"]: {**json.loads(row["data"]), "observed_at": row["observed_at"]} for row in db.execute("SELECT * FROM runtimes")}
            messages = db.execute("SELECT task_id, seq, type, summary, created_at FROM (SELECT *, ROW_NUMBER() OVER"  # nosec B608 -- {chosen} is a fixed json_each(?) clause; ids are bound
                                  f" (PARTITION BY task_id ORDER BY seq DESC) AS newest FROM messages WHERE task_id {chosen})"
                                  " WHERE newest <= ? ORDER BY task_id, seq", (task_ids, MESSAGES_KEPT)).fetchall() if include_multica else []
            pickups: dict[str, dict[str, str]] = {}
            for row in by_launch("SELECT correlation_id, final_task_id, local_ref FROM bot_pickups WHERE correlation_id {chosen}"):
                pickups.setdefault(row["correlation_id"], {})[row["final_task_id"]] = row["local_ref"]
            dismissed = {row["correlation_id"]: row["at"] for row in by_launch("SELECT correlation_id, at FROM dismissals WHERE correlation_id {chosen}")}
            fed: dict[str, list[dict[str, Any]]] = {}
            # a 'pending' reservation is not a round yet: the card keeps showing the result until the comment is posted
            for row in by_launch("SELECT correlation_id, task_id, comment_id, chars, outcome, at FROM feedbacks WHERE correlation_id {chosen}"
                                 " AND outcome != 'pending' ORDER BY at"):
                fed.setdefault(row["correlation_id"], []).append({k: row[k] for k in ("task_id", "comment_id", "chars", "outcome", "at")})
            details = {row["correlation_id"]: row["description"] for row in by_launch("SELECT correlation_id, description FROM launch_details WHERE correlation_id {chosen}")}
            owner_slugs = {row["correlation_id"]: row["bot_slug"] for row in by_launch("SELECT correlation_id, bot_slug FROM launch_owners WHERE correlation_id {chosen}")}
            from_app = {row["correlation_id"] for row in by_launch("SELECT correlation_id FROM app_launches WHERE correlation_id {chosen}")}
            # 0.4.6 (flow): every step of the chosen launches' flows, also a step older than the newest SNAPSHOT_LAUNCHES
            flows = flow_views(db.execute("SELECT correlation_id, flow_id, parent_ref, flow_title, title FROM launches WHERE flow_id IN"  # nosec B608 -- {chosen} is a fixed json_each(?) clause; ids are bound  # nosemgrep: sqlalchemy-execute-raw-query
                                          " (SELECT flow_id FROM launches WHERE correlation_id {chosen}) ORDER BY created_at, rowid".format(chosen=chosen),
                                          (ids,)).fetchall())
            # attachments phase 1: what the user attached and Multica holds (names, sizes, sha256 and ids only)
            attached: dict[str, list[dict[str, Any]]] = {}
            for row in db.execute("SELECT used_by, name, size, sha256, multica_attachment_id FROM staged_files WHERE bound=1 ORDER BY used_at, rowid"):
                via, _, rest = str(row["used_by"]).partition(":") if str(row["used_by"]).startswith("feedback:") else ("launch", "", str(row["used_by"]))
                cid, _, task_id = rest.partition(":")
                attached.setdefault(cid, []).append({"via": via, "task_id": task_id or None, "name": row["name"], "size": row["size"],
                                                     "sha256": row["sha256"], "attachment_id": row["multica_attachment_id"]})
            files: dict[str, list[dict[str, Any]]] = {}
            for row in by_launch("SELECT * FROM artifacts WHERE correlation_id {chosen} ORDER BY rowid"):
                files.setdefault(row["correlation_id"], []).append(
                    {key: row[key] for key in ("task_id", "name", "attachment_id", "size", "sha256", "status", "reason_code", "local_path")})
        marks_by_task: dict[str, list[str]] = {}
        for item in marks:
            marks_by_task.setdefault(item["task_id"], []).append(item["mark"])
        tasks_by_launch: dict[str, list[sqlite3.Row]] = {}
        for row in tasks:
            tasks_by_launch.setdefault(row["correlation_id"], []).append(row)
        resumptions_by_launch: dict[str, list[dict[str, Any]]] = {}
        for r in resumptions:
            resumptions_by_launch.setdefault(r["correlation_id"], []).append(dict(r))
        messages_by_task: dict[str, list[dict[str, Any]]] = {}
        for m in messages:
            messages_by_task.setdefault(m["task_id"], []).append({k: m[k] for k in ("seq", "type", "summary", "created_at")})
        out = []
        for launch in launches:
            entry = {key: launch[key] for key in ("correlation_id", "local_step_id", "title", "agent_id", "state", "issue_id", "issue_identifier", "error", "closed", "created_at", "updated_at")}
            entry["run_outcome"] = json.loads(launch["run_outcome"]) if launch["run_outcome"] else None
            entry["dismissed_at"] = dismissed.get(launch["correlation_id"])
            entry["description"] = details.get(launch["correlation_id"], "")
            entry["owner_slug"] = owner_slugs.get(launch["correlation_id"])
            entry["from_app"] = launch["correlation_id"] in from_app
            entry["pickups"] = pickups.get(launch["correlation_id"], {})  # final_task_id -> the Bot's local_ref (0.4.4, U-3)
            entry["artifacts"] = files.get(launch["correlation_id"], [])  # local files: shown whether or not Multica is live
            entry["attached_files"] = attached.get(launch["correlation_id"], [])
            entry["parent_ref"] = launch["parent_ref"]
            entry["flow_id"] = launch["flow_id"] or launch["correlation_id"]
            flow = flows.get(entry["flow_id"])
            # a flow shows once it has a second step or a name; a lone launch without flow_title looks exactly as before
            entry["flow"] = flow if flow and (len(flow["steps"]) > 1 or flow["title"]) else None
            # the app's own terminal decision is a local record: closed launches never reopen except by a rerun
            entry["local_decision"] = json.loads(launch["decision"]) if launch["closed"] and launch["decision"] else None
            # superseded: a rerun replaced that task (a local mark, so it holds while Multica is not live too), or (0.4.10) the
            # user's feedback continued from it: only the final round is picked up
            rounds = fed.get(launch["correlation_id"], [])
            continued = {row["task_id"] for row in rounds}
            entry["feedback"] = {"rounds": rounds, "rounds_used": len(rounds), "on": enabled}
            entry["resumptions"] = [{**r, "conclusion": json.loads(r["conclusion"]),
                                     "superseded": "superseded" in marks_by_task.get(r["final_task_id"], []) or r["final_task_id"] in continued,
                                     "feedback_continued": r["final_task_id"] in continued}
                                    for r in resumptions_by_launch.get(launch["correlation_id"], [])]
            if include_multica:
                chain = []
                for row in tasks_by_launch.get(launch["correlation_id"], []):
                    task = json.loads(row["data"])
                    task.update(observed_at=row["observed_at"], source="multica", local_marks=marks_by_task.get(task["id"], []),
                                conclusion=json.loads(row["conclusion"]) if row["conclusion"] else None,
                                messages=messages_by_task.get(task["id"], []))
                    runtime = runtimes.get(task.get("runtime_id") or "")
                    task["runtime"] = runtime
                    if task.get("trigger_comment_id") and task["trigger_comment_id"] in {r["comment_id"] for r in rounds}:
                        # 0.4.10: the round your feedback started (Multica reports it as a mention by you)
                        task["trigger"] = {**(task.get("trigger") or {}), "kind": "feedback", "by_agent_id": None}
                    chain.append(task)
                chain.sort(key=_order_key)
                entry["tasks"] = chain
                entry["decision"] = json.loads(launch["decision"]) if launch["decision"] else None
                latest = latest_task(chain, launch["agent_id"])
                alerts = []
                if latest and latest.get("status") == "running" and (latest.get("runtime") or {}).get("status") != "online":
                    alerts.append({"code": "runtime_offline_task_running", "task_id": latest["id"], "runtime_id": latest.get("runtime_id"),
                                   "runtime_status": (latest.get("runtime") or {}).get("status"), "auto_migrate": False})
                entry["alerts"] = alerts
            out.append(entry)
        return {"launches": out}
