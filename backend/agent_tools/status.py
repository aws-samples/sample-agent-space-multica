# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""The task views every surface renders: status codes, results, buttons, the flow timeline, the card, the board and the
Bot's next step. Derived here once for the App page, the MCP tools and the Bot Dashboard."""
from __future__ import annotations

import time
from pathlib import Path
from typing import Any
from urllib.parse import quote

from bridge import MANY_TASKS, PAGE_REF_PREFIX, feedback_trigger_of, latest_task, resumption_outcome

from .catalog import AWS_LAYER, DEVICE_PREFIXES, bot_names, capacity_of, crew_agents_view, links_for
from .common import _iso, task_link
from .connection import board_connection, integrations_view

#: The 0.4 status vocabulary shared by the App page, the MCP tools and the Bot Dashboard
#: (the 0.4 design). Codes only; every surface translates them.
#: 0.4.3: abandoned = a result came back and the user chose 「放弃（不接回）」 (a local mark, like 「不再处理」 on a failed task).
STAGE_OF = {"handing_off": "handing_off", "queued": "running", "running": "running", "retrying": "running", "stalled": "running",
            "needs_confirm": "needs_confirm", "resumed": "resumed", "failed": "ended", "cancelled": "ended", "abandoned": "ended",
            "unreachable": "unknown"}
STAGES = ("handing_off", "running", "needs_confirm", "resumed", "ended", "unknown")  # board columns, in flow order
TERMINAL_CODES = frozenset({"needs_confirm", "resumed", "failed", "cancelled", "abandoned"})
#: Never the leading button: stopping a run or letting a task go is a choice, not the default, and "wait" changes nothing.
NEVER_LEAD = frozenset({"cancel", "dismiss", "abandon", "wait"})
SIGN_IN_REASONS = frozenset({"not_configured", "not_connected", "pat_unavailable", "unauthorized"})


def live_resumptions(entry: dict[str, Any]) -> list[dict[str, Any]]:
    """Resumptions oldest first, without the ones a rerun superseded (0.4.3, PX-1 / C-1)."""
    return [r for r in entry.get("resumptions") or [] if not r.get("superseded")]


def pending_resumption(entry: dict[str, Any]) -> dict[str, Any] | None:
    """The one result the user can still confirm: the newest live one not yet acked."""
    return next((r for r in reversed(live_resumptions(entry)) if not r.get("local_ref")), None)


def _final_task(entry: dict[str, Any]) -> dict[str, Any] | None:
    """The task the result belongs to: the resumed one, else the decided one, else the newest of the agent's chain."""
    chain = entry.get("tasks") or []
    live = live_resumptions(entry)
    resumed = pending_resumption(entry) or (live[-1] if live else None)
    wanted = (resumed or {}).get("final_task_id") or (entry.get("decision") or {}).get("task_id")
    return next((task for task in chain if task.get("id") == wanted), None) or (latest_task(chain, entry["agent_id"]) if chain else None)


def confirm_reason(entry: dict[str, Any], resumption: dict[str, Any]) -> str:
    """needs_confirm's reason_code: a rejected file first, then a file still downloading, then an unchecked commit (only when
    the record really carries commit_sha); files_verified only when every file matched its sha256 and size and no commit was
    claimed; else text_only (v2) or the neutral result_unverified."""
    if (resumption.get("conclusion") or {}).get("stale_attempt_id"):
        # 0.5.1 (LIVE-50): the round your feedback started delivered, but its result line names the previous round: the
        # user reads its words and decides; its files were not checked or downloaded
        return "feedback_round_stale_attempt_id"
    if (resumption.get("conclusion") or {}).get("unstructured"):
        return "no_structured_result"  # the agent answered without an ATTEMPT-RESULT line: the user reads its words and decides
    files = [f for f in entry.get("artifacts") or [] if f.get("task_id") == resumption.get("final_task_id")]
    statuses = {ARTIFACT_STATUS.get(f.get("status"), "pending") for f in files}
    if "rejected" in statuses:
        return "artifact_rejected"
    if "pending" in statuses:
        return "artifact_pending"
    record = (resumption.get("conclusion") or {}).get("record") or {}
    if record.get("commit_sha"):
        return "commit_unverified"  # conclusion parsed and bound to the task; the commit itself is not checked
    if files:
        return "files_verified"
    if record.get("schema_version") == 2:
        return "text_only"  # conductor ruling: a v2 line with neither files nor a commit, the agent's words only
    return "result_unverified"  # 0.4.5 (F-4): no commit was claimed, so the fallback names none (since 0.4.1 no commit is asked for)


ACTIVE_TASK = frozenset({"queued", "dispatched", "running"})


def role_of(task: dict[str, Any], entry: dict[str, Any]) -> str:
    """0.4.7: assignee = the agent the task was handed to (the only one whose result counts); collaborator = any other agent
    whose run landed on the same issue (asked in by a comment, reassigned, woken by the platform)."""
    return "assignee" if task.get("agent_id") == entry["agent_id"] else "collaborator"


def collaborator_running(entry: dict[str, Any]) -> dict[str, Any] | None:
    """The newest other agent's task still running on the issue while the assignee's own newest task already completed
    (0.4.7, collaborating): the step is not done until that run ends."""
    chain = entry.get("tasks") or []
    mine = latest_task(chain, entry["agent_id"])
    if not mine or mine.get("status") != "completed":
        return None
    others = [task for task in chain if role_of(task, entry) == "collaborator" and task.get("status") in ACTIVE_TASK]
    return others[-1] if others else None  # the chain is in time order


def rounds_of(chain: list[dict[str, Any]] | None) -> dict[str, int]:
    """task id -> its number within its own agent's runs (0.4.7): each agent counts from 1, so a collaborator's first run is
    "its" round 1, never one more unlabelled attempt 1 of the assignee. Chain order is time order."""
    seen: dict[str, int] = {}
    out = {}
    for task in chain or []:
        key = str(task.get("agent_id") or "")
        seen[key] = seen.get(key, 0) + 1
        out[str(task.get("id"))] = seen[key]
    return out


def status_of(entry: dict[str, Any]) -> tuple[str, str]:
    """(status_code, reason_code) for one snapshot launch entry. Local records first; Multica facts only when fresh."""
    pending = pending_resumption(entry)
    if pending:
        return ("abandoned" if entry.get("dismissed_at") else "needs_confirm"), confirm_reason(entry, pending)
    if live_resumptions(entry):
        return "resumed", ""
    if entry["state"] == "failed":
        return "failed", entry.get("error") or "launch_failed"
    if entry["state"] in ("recorded", "issue_created"):
        return "handing_off", entry.get("error") or ""
    if entry.get("tasks") is None:
        # Not live: only what the local record settles. A closed launch keeps its final decision; the rest is unknown.
        local = entry.get("local_decision") or {}
        if entry.get("closed") and local:
            reason = (local.get("eligibility") or {}).get("reason") or local.get("reason") or ""
            if reason in ("cancelled", "completed_after_cancel", "superseded"):
                return "cancelled", reason
            return "failed", reason
        return "unreachable", ""
    decision = entry.get("decision") or {}
    latest = latest_task(entry["tasks"], entry["agent_id"])
    if entry.get("closed"):
        reason = (decision.get("eligibility") or {}).get("reason") or decision.get("reason") or ""
        if reason in ("cancelled", "completed_after_cancel", "superseded"):
            return "cancelled", reason
        return "failed", (latest or {}).get("failure_reason") or reason
    if latest is None:
        return "queued", "no_task_yet"
    if decision.get("reason") == "may_auto_retry":
        return "retrying", latest.get("failure_reason") or "may_auto_retry"
    if latest.get("status") == "running":
        if any(alert.get("code") == "runtime_offline_task_running" for alert in entry.get("alerts") or []):
            return "stalled", "runtime_offline_task_running"
        # 0.5.1: the run the user's feedback started: "round N · continuing from your feedback"
        return "running", "feedback_round_running" if feedback_round_of(entry, latest) else ""
    if latest.get("status") in ("queued", "dispatched"):
        return "queued", str(latest["status"])
    if collaborator_running(entry):
        # 0.4.7: the assignee delivered a round and another agent is working on the issue now; the result is decided when it ends
        return "running", "collaborating"
    return "running", decision.get("reason") or ""  # terminal task while active-task is present or unknown: not done yet


ARTIFACT_STATUS = {"pending": "pending", "downloading": "pending", "downloaded": "downloaded", "rejected": "rejected"}
ARTIFACT_ROUTE = "/apps/agent-space-multica/api/artifacts"


def files_of(entry: dict[str, Any], task_id: str | None) -> list[dict[str, Any]]:
    """result.files[] (0.4.1): {name, size, sha256, local_path, attachment_id, status, reason_code, href}. href is the
    app's own read-only route for a downloaded file (through the Kiro Crew proxy; no new port). Files are local records,
    so they show whether or not Multica is live. The bytes are untrusted: no surface opens or runs them."""
    out = []
    for item in entry.get("artifacts") or []:
        if item.get("task_id") != task_id:
            continue
        status = ARTIFACT_STATUS.get(item.get("status"), "pending")
        path = item.get("local_path") if status == "downloaded" else None
        out.append({"name": item.get("name"), "size": item.get("size"), "sha256": item.get("sha256"), "local_path": path,
                    "attachment_id": item.get("attachment_id"), "status": status, "reason_code": item.get("reason_code"),
                    "href": f"{ARTIFACT_ROUTE}/{quote(str(task_id), safe='')}/{quote(Path(path).name, safe='')}" if path else None})
    return out


def result_of(entry: dict[str, Any], code: str) -> dict[str, Any]:
    """task.result: the agent's words, its artifacts, the failure, and where to look it up in Multica."""
    task = _final_task(entry)
    live = live_resumptions(entry)
    stored = (task or {}).get("conclusion") or next((r.get("conclusion") for r in reversed(live)), None) or {}
    excerpt = stored.get("excerpt") or {}
    artifacts = []
    if stored.get("ok"):
        record = stored.get("record") or {}
        artifacts += [{"kind": kind, "value": record.get(key), "checked": False}
                      for kind, key in (("commit", "commit_sha"), ("branch", "branch")) if record.get(key)]  # v2 may carry files only
    artifacts += [{"kind": "pr", "value": url, "checked": False} for url in excerpt.get("links") or []]
    if entry.get("issue_identifier"):
        artifacts.append({"kind": "multica_issue", "value": entry["issue_identifier"], "checked": True})
    failure = None
    if code in ("failed", "retrying", "stalled"):
        failure = {"reason_code": (task or {}).get("failure_reason") or (None if stored.get("ok") else stored.get("error")) or status_of(entry)[1] or None,
                   "raw": (task or {}).get("error") or entry.get("error")}
    if excerpt.get("text"):
        reason = None
    elif code not in TERMINAL_CODES:
        reason = "not_finished"
    elif code == "cancelled":
        reason = "cancelled"  # 0.4.3: not "no_text": the user stopped it, nothing was expected back
    elif entry.get("tasks") is None and entry["state"] == "assigned":
        reason = "multica_not_available"
    elif entry["state"] == "failed":
        reason = "launch_failed"
    else:
        reason = excerpt.get("reason") or "no_text"
    final_id = (task or {}).get("id") or next((r["final_task_id"] for r in reversed(live)), None)
    return {"summary": excerpt.get("text"), "summary_source": excerpt.get("source"), "truncated": bool(excerpt.get("truncated")),
            "artifacts": artifacts, "files": files_of(entry, final_id), "failure": failure, "reason": reason,
            "raw_ref": {"issue_id": entry.get("issue_id"), "issue_identifier": entry.get("issue_identifier"), "task_id": (task or {}).get("id"),
                        "comment_id": excerpt.get("comment_id"), "channel": stored.get("channel")}}


def rerun_warnings(entry: dict[str, Any]) -> list[str]:
    """0.4.2: rerun_after_delivery when an attempt of this launch already completed. A rerun runs the same issue again and the
    agent reads the whole issue history, so it tends to answer "already done, nothing new" (live LIVE-41, twice). The app cannot
    add a comment to steer it (no comment write in multica_client.WRITE_ALLOWLIST), so every surface says: new or changed work
    after a delivery is a new task (launch_task), not a rerun. Local resumptions count too, so it holds while not live.
    0.4.7: only the assigned agent's runs count; another agent finishing its part is not a delivery of this task."""
    delivered = entry.get("resumptions") or any(task.get("status") == "completed" and role_of(task, entry) == "assignee"
                                                for task in entry.get("tasks") or [])
    return ["rerun_after_delivery"] if delivered else []


def rerun_blocked_of(entry: dict[str, Any]) -> str | None:
    """0.5.1 (user ruling 2026-11-30): "rerun_while_collaborating" while another agent on the issue still runs (e.g. it is
    reviewing the delivered round): a rerun would start a new round and replace the one it works on. The same judgement as
    bridge._collaborator_active, which refuses the rerun itself; the page greys the button and says why. None otherwise."""
    others = [task for task in entry.get("tasks") or [] if role_of(task, entry) == "collaborator" and task.get("status") in ACTIVE_TASK]
    return "rerun_while_collaborating" if others else None


RERUN_WHILE_COLLABORATING = ("Rerun is refused while another agent on the same issue is still working (rerun_while_collaborating): "
                             "a rerun would replace the round it is working on. Wait for that run to end, or hand off a new task with launch_task.")
RERUN_AFTER_DELIVERY = ("Rerun only if the user wants this exact issue run again: the agent reads the issue history and may just say it "
                        "is already done. For new or changed work, hand off a new task with launch_task instead.")
#: What the launch_again action means for a Bot (0.4.3): there is no tool of that name.
LAUNCH_AGAIN = ("launch_again = hand off a NEW task with launch_task: reuse this task's agent and description if the user wants, "
                "but give it a new title (Multica refuses an issue with the same title), and show the preview first.")
ABANDON = ("abandon = the user does not want this result picked up: call dismiss_task with user_confirmed=true after they agree. "
           "A local mark only (nothing changes in Multica); the task moves to ended and is never confirmed.")


def buttons_of(actions: list[str]) -> list[dict[str, Any]]:
    """[{action, primary}] in order: the first leads unless it is one that never leads (NEVER_LEAD)."""
    return [{"action": action, "primary": index == 0 and action not in NEVER_LEAD} for index, action in enumerate(actions)]


FEEDBACK_CODES = frozenset({"needs_confirm", "failed"})
OLD_PAGE_ROUNDS_MAX = 9999  # a number no task reaches (null would print as "of null"); nothing in this version compares it


def feedback_target(entry: dict[str, Any], code: str) -> tuple[str | None, str | None]:
    """0.4.10 "continue with feedback": (the round the feedback continues from, None) when the card may take it, else
    (None, why). Only a result waiting for confirmation or a failure not let go; never cancelled, running, stalled,
    collaborating, abandoned or done. The live checks (no run queued or running on the issue) are bridge.feedback's."""
    fb = entry.get("feedback") or {}
    if code not in FEEDBACK_CODES or not entry.get("issue_id"):
        return None, "feedback_not_now"
    if code == "failed" and entry.get("dismissed_at"):
        return None, "feedback_not_now"
    if not fb.get("on"):
        return None, "feedback_off"
    if code == "needs_confirm":
        final = (pending_resumption(entry) or {}).get("final_task_id")
    else:
        decided = entry.get("decision") or entry.get("local_decision") or {}
        final = decided.get("task_id") if (decided.get("eligibility") or {}).get("reason") not in ("cancelled", "completed_after_cancel") else None
    if not final or final in {row.get("task_id") for row in fb.get("rounds") or []}:
        return None, "feedback_not_now"
    return final, None


def feedback_round_of(entry: dict[str, Any], task: dict[str, Any] | None) -> int | None:
    """0.5.1: which round a run is when the user's feedback started it: the original run is round 1, the run the first
    feedback comment started is round 2, and so on; a rerun of a round is that round. None for a run no feedback of this
    launch started. The one place the number is computed: cards and attempts carry it, the page never recounts it."""
    trigger = feedback_trigger_of(task, entry.get("tasks") or [])
    rounds = (entry.get("feedback") or {}).get("rounds") or []
    index = next((i for i, row in enumerate(rounds) if trigger and row.get("comment_id") == trigger), None)
    return None if index is None else index + 2


def current_round_of(entry: dict[str, Any]) -> int | None:
    """The round the card is about, when feedback made it one (round 2 and later): the newest run of the assigned agent,
    or, while the feedback waits for its run, the round that is coming."""
    rounds = (entry.get("feedback") or {}).get("rounds") or []
    if not rounds:
        return None
    if (entry.get("decision") or {}).get("reason") == "feedback_waiting" and not entry.get("closed"):
        return len(rounds) + 1
    return feedback_round_of(entry, latest_task(entry.get("tasks") or [], entry["agent_id"]))


def feedback_view(entry: dict[str, Any], code: str) -> dict[str, Any]:
    """tasks[].feedback (0.4.10): rounds used, whether feedback can be sent now (and why not), the round it would continue
    from, and the warning past MANY_TASKS runs on the issue (a warning only, never a block). There is no limit on the
    rounds: rounds_max is only for a page from before that, which prints "round N of rounds_max"."""
    fb = entry.get("feedback") or {}
    final, why = feedback_target(entry, code)
    count = len(entry.get("tasks") or [])
    return {"rounds_used": fb.get("rounds_used", 0), "rounds_max": OLD_PAGE_ROUNDS_MAX if fb.get("on") else 0, "available": final is not None,
            "final_task_id": final, "reason": why, "task_count": count, "many_tasks": count > MANY_TASKS,
            # 0.5.1: "round N · continuing from your feedback" / "round N · needs your OK" (None: round 1, no feedback)
            "current_round": current_round_of(entry) if entry.get("tasks") is not None else None,
            # the rounds the user's feedback continued from: their results are retired (shown as "replaced by your feedback")
            "retired_task_ids": [row.get("task_id") for row in fb.get("rounds") or [] if row.get("task_id")]}


def actions_of(entry: dict[str, Any], code: str, reason_code: str, task_id: str | None) -> list[str]:
    """0.4.3 (PX-2 / PX-3): every button a task offers, in order, derived here once for the page, the MCP tools and the Bot.
    "Do it again" is launch_again (a new task, the form prefilled) once a result was delivered, because a rerun runs the same
    issue and the agent tends to answer "already done" (rerun_after_delivery); rerun then stays last, in the details only.
    Cancel is offered while Multica still runs, queues or lost the task; abandon / dismiss are local marks only.
    0.4.4 (U-5): a stalled task leads with rerun even after a delivery, because a rerun cancels the lost run first; a new
    task would leave the old one running and waiting for you."""
    can_rerun = bool(task_id and entry.get("issue_id"))
    redo = "launch_again" if rerun_warnings(entry) or not can_rerun else "rerun"
    rerun_last = ["rerun"] if can_rerun and redo != "rerun" else []
    cancel = ["cancel"] if task_id else []  # shortcut: no Multica task yet means nothing to cancel without a status write
    # 0.4.10: "continue with feedback" right after confirm (a rejected file still leads with launch_again)
    feedback = ["add_feedback"] if feedback_target(entry, code)[0] else []
    if code == "needs_confirm":
        lead = (["launch_again", "confirm_result"] + feedback if reason_code == "artifact_rejected"
                else ["confirm_result"] + feedback + ["launch_again"])
        return lead + ["abandon"] + (["rerun"] if can_rerun else [])
    if code == "running" and reason_code == "feedback_waiting":
        # 0.4.10 (#43 recheck B-2): the feedback is posted and the next round has not shown up. The task the card knows is
        # the round that already ended, so there is nothing to cancel; "let it go" stops following it, locally only.
        # shortcut: no timeout; add one (like the assignment retry cap) if rounds that never start turn out to be common
        return ["dismiss"]
    if code in ("queued", "running", "retrying"):
        # 0.4.7 (PR #25 review X-1): collaborating = the assigned agent's round already delivered and another agent runs.
        # There is nothing of the assigned agent's left to stop, and the other agent is never stopped from here: no button
        # (the words say: wait for it, or stop it in Multica). A cancel here used to void the delivered round.
        # 0.5.1: rerun is shown greyed with why (rerun_blocked), so "why can't I rerun" is answered on the page
        return (["rerun"] if can_rerun else []) if reason_code == "collaborating" else cancel
    if code == "stalled":
        return (["rerun"] if can_rerun else ["launch_again"]) + cancel
    if code == "failed":
        let_go = [] if entry.get("dismissed_at") else ["dismiss"]
        if feedback and current_round_of(entry):
            # 0.5.1 (LIVE-50): a round the user's feedback started really failed: the way on is more feedback first (the
            # agent keeps the work so far), then a new task or a rerun
            return feedback + [redo] + rerun_last + let_go
        return [redo] + feedback + rerun_last + let_go
    if code == "cancelled":
        return [redo] + rerun_last
    if code in ("resumed", "abandoned"):
        return ["launch_again"]
    if code == "unreachable":
        return ["sync_now"]
    return []  # handing_off: the app is still handing it off


def needs_user_of(entry: dict[str, Any], code: str, reason_code: str, task_id: str | None, actions: list[str]) -> list[dict[str, Any]]:
    """The "waiting for you" row: the list offers the actions that decide it (never a details-only rerun), plus "wait"."""
    base = {"task_ref": entry["correlation_id"], "task_id": task_id, "title": entry["title"], "reason_code": reason_code}
    if code == "needs_confirm":
        kind, row = "confirm_result", [a for a in actions if a != "rerun"]
        base["final_task_id"] = (pending_resumption(entry) or {}).get("final_task_id")  # what a confirm acks
    elif code == "stalled":
        kind, row = "decide_stalled", [actions[0]] + [a for a in actions if a == "cancel"] + ["wait"]
    elif code == "failed" and not entry.get("dismissed_at"):
        lead = actions[:2] if actions[0] == "add_feedback" else [actions[0]] + [a for a in actions if a == "add_feedback"]
        kind, row = "decide_failed", lead + ["dismiss"]
    else:
        return []
    if "rerun" in row and rerun_blocked_of(entry):
        # 0.5.1 (#51 review 1): another agent still runs, so this row never offers the refused rerun: a stalled task leads
        # with waiting, a failed one with a new task (the card's details show the greyed rerun with why)
        swap = "wait" if code == "stalled" else "launch_again"
        row = list(dict.fromkeys(swap if action == "rerun" else action for action in row))
    return [{**base, "kind": kind, "primary_action": row[0], "secondary_actions": row[1:], "buttons": buttons_of(row)}]


def card_action_of(code: str, dismissed: bool, actions: list[str]) -> dict[str, Any]:
    """The one button a card on the board shows. Confirming needs the result in front of you, so it opens the details."""
    if code == "needs_confirm":
        return {"action": "view_result", "primary": True}
    if code == "stalled" or (code == "failed" and not dismissed):
        return {"action": "decide", "primary": True}
    if code == "cancelled" and actions:
        return {"action": actions[0], "primary": False}
    if code == "unreachable":
        return {"action": "sync_now", "primary": False}
    return {"action": "view", "primary": False}


def failure_code_of(code: str, reason_code: str, result: dict[str, Any], failure_reason: str | None) -> str | None:
    """The one reason a failed, retrying or stalled task stopped, so the status, the flow and the result word one code."""
    if code not in ("failed", "retrying", "stalled"):
        return None
    return reason_code or (result.get("failure") or {}).get("reason_code") or failure_reason or None


def connection_needs(connection: dict[str, Any]) -> list[dict[str, Any]]:
    if connection.get("status") == "connected":
        return []
    reason = connection.get("reason") or connection.get("status") or "unknown"
    row = ["sign_in" if reason in SIGN_IN_REASONS else "check_connection", "sync_now"]
    return [{"task_ref": None, "task_id": None, "title": None, "kind": "reconnect", "reason_code": reason,
             "primary_action": row[0], "secondary_actions": row[1:], "buttons": buttons_of(row)}]


def timeline_of(entry: dict[str, Any], code: str) -> list[dict[str, Any]]:
    """timeline[{node, state, at, note}]: local record -> issue -> dispatch -> run (each attempt) -> conclusion -> resume.
    States are codes: done | active | waiting | failed | skipped | unknown, or the Multica task status for run nodes."""
    nodes = [{"node": "local", "state": "done", "at": _iso(entry.get("created_at")), "note": entry["local_step_id"]}]
    if entry["state"] == "failed" and not entry.get("issue_id"):
        nodes.append({"node": "issue", "state": "failed", "at": _iso(entry.get("updated_at")), "note": entry.get("error")})
        return nodes
    nodes.append({"node": "issue", "state": "done" if entry.get("issue_id") else "active", "at": None, "note": entry.get("issue_identifier")})
    # 0.4.2: launches.state is the hand-off stage only (recorded -> issue_created -> assigned | failed) and run_outcome is
    # what the assign call answered at that moment; neither is task progress, which comes from the task chain alone. So the
    # assign-time run_outcome is a note only while Multica is live and shows no task yet (never a stale "queued" later).
    chain = entry.get("tasks")
    outcome = entry.get("run_outcome") or {}
    dispatch = "done" if entry["state"] == "assigned" else ("failed" if entry.get("error") and entry.get("issue_id") else "active")
    nodes.append({"node": "dispatch", "state": dispatch, "at": None,
                  "note": entry.get("error") or ((outcome.get("reason_code") or outcome.get("status")) if chain == [] else None)})
    if chain is None:
        if code not in ("needs_confirm", "resumed", "abandoned"):
            nodes.append({"node": "run", "state": "unknown", "at": None, "note": "multica_not_available"})
    else:
        rounds = rounds_of(chain)
        for task in chain:
            offline = task.get("status") == "running" and (task.get("runtime") or {}).get("status") != "online"
            # 0.4.7: numbered within the task's own agent, with that agent, its role and how its run was started
            nodes.append({"node": "run", "attempt": rounds[str(task.get("id"))], "task_id": task.get("id"),
                          "agent_id": task.get("agent_id"), "role": role_of(task, entry), "trigger": trigger_view(task),
                          "state": "stalled" if offline else task.get("status"),
                          "at": task.get("started_at") or task.get("created_at"),
                          "note": task.get("failure_reason") or ("superseded" if task.get("superseded_by") else (task.get("runtime") or {}).get("status"))})
    final = _final_task(entry) or {}
    live = live_resumptions(entry)
    stored = final.get("conclusion") or next((r.get("conclusion") for r in reversed(live)), None)
    if code == "cancelled":
        # 0.4.3 (live LIVE-47): a cancelled task has no conclusion to judge, so the node says cancelled, never failed or
        # no_attempt_result (records stored before 0.4.3 may still hold that parse error; it is not shown).
        nodes.append({"node": "conclusion", "state": "cancelled", "at": final.get("completed_at"), "note": status_of(entry)[1] or "cancelled"})
    elif stored:
        nodes.append({"node": "conclusion", "state": "done" if stored.get("ok") or stored.get("unstructured") else "failed",
                      "at": final.get("completed_at"),
                      "note": None if stored.get("ok") else "no_structured_result" if stored.get("unstructured") else stored.get("error")})
    elif code not in TERMINAL_CODES:
        nodes.append({"node": "conclusion", "state": "waiting", "at": None, "note": None})
    r = pending_resumption(entry) or (live[-1] if live else None)
    if r and code == "abandoned":
        nodes.append({"node": "resume", "state": "skipped", "at": _iso(entry.get("dismissed_at")), "note": code})
    elif r:
        nodes.append({"node": "resume", "state": "done" if r.get("local_ref") else "waiting",
                      "at": _iso(r.get("acked_at") or r.get("marked_at")), "note": r.get("local_ref")})
    elif code in ("failed", "cancelled"):
        nodes.append({"node": "resume", "state": "skipped", "at": None, "note": code})
    elif code not in TERMINAL_CODES:
        nodes.append({"node": "resume", "state": "waiting", "at": None, "note": None})
    return nodes


def launched_by_of(entry: dict[str, Any], bot_names: dict[str, str] | None = None) -> dict[str, Any]:
    """tasks[].launched_by{via, bot_slug, bot_name}: "bot" from launch_owners (MCP launch_task with a slug), "app" from
    app_launches (the App page), else "unknown" (MCP without a slug, or a launch made before 0.4.0 recorded either)."""
    slug = entry.get("owner_slug")
    if slug:
        return {"via": "bot", "bot_slug": slug, "bot_name": (bot_names or {}).get(slug)}
    return {"via": "app" if entry.get("from_app") else "unknown", "bot_slug": None, "bot_name": None}


def agent_of(agent_id: str, agents: dict[str, dict[str, Any]] | None) -> dict[str, Any]:
    """The card's agent{id, name, owner, shared, runtime_kind}, merged by the backend so every surface can show a name."""
    known = (agents or {}).get(agent_id) or {}
    return {"id": agent_id, "name": known.get("name"), "owner": known.get("owner"), "shared": known.get("shared"),
            "mine": known.get("mine"), "runtime_kind": (known.get("runtime") or {}).get("kind") or ("unknown" if known else None)}


def issue_url(links: dict[str, Any] | None, entry: dict[str, Any]) -> str | None:
    """Multica v0.11.0 /<slug>/issues/<id>: the route takes the identifier (canonical, e.g. MUL-12) or the UUID
    (issue-detail-route.tsx). None until the web address and workspace slug are known."""
    base = ((links or {}).get("multica_agents") or "").rsplit("/agents", 1)[0]
    ref = entry.get("issue_identifier") or entry.get("issue_id")
    return f"{base}/issues/{quote(str(ref), safe='')}" if base and ref else None


#: Messages per attempt on a card. shortcut: 100 launches x a few attempts x 20 summaries (<=160 chars) stays well under the
#: 4 MiB response cap; add paging if the UI ever needs the full log (the cache keeps up to 50 per attempt).
ATTEMPT_MESSAGES = 20


def trigger_view(task: dict[str, Any]) -> dict[str, Any] | None:
    """{kind, by_agent_id, by_name} of bridge.trigger_of, or None for a task stored before 0.4.7 (read before triggers)."""
    trigger = task.get("trigger")
    return {key: trigger.get(key) for key in ("kind", "by_agent_id", "by_name")} if isinstance(trigger, dict) else None


def attempts_of(chain: list[dict[str, Any]] | None, entry: dict[str, Any] | None = None,
                agents: dict[str, dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    """tasks[].attempts[]: every Multica task (attempt) of the launch with its cached message summaries (UX_0.4.0 section 5.2).
    Empty when not live. Messages are pulled for the newest attempt only, so an older attempt keeps what was cached while
    it was the newest. 0.4.7: attempt counts within the task's own agent; agent_id, agent_name, role and trigger say whose
    run it is and how it started (a collaborator's files are never downloaded and its words never become the result)."""
    rounds = rounds_of(chain)
    return [{"task_id": task.get("id"), "attempt": rounds[str(task.get("id"))], "status": task.get("status"),
             "agent_id": task.get("agent_id"), "agent_name": ((agents or {}).get(task.get("agent_id") or "") or {}).get("name"),
             "role": role_of(task, entry) if entry else "assignee", "trigger": trigger_view(task),
             "failure_reason": task.get("failure_reason"), "started_at": task.get("started_at"), "completed_at": task.get("completed_at"),
             "superseded_by": task.get("superseded_by"), "runtime_status": (task.get("runtime") or {}).get("status"),
             "runtime_id": task.get("runtime_id"),  # 0.4.2: each attempt's own runtime (a rerun may run on another one)
             # 0.5.1: the round number when the user's feedback started this run (or the run it reruns); None otherwise
             "feedback_round": feedback_round_of(entry, task) if entry else None,
             "messages": [{key: m.get(key) for key in ("seq", "type", "summary", "created_at")} for m in (task.get("messages") or [])[-ATTEMPT_MESSAGES:]]}
            for task in chain or []]


def bot_pickup_of(entry: dict[str, Any], code: str) -> dict[str, Any] | None:
    """tasks[].bot_pickup (0.4.4, U-3): a task a Bot handed off whose result the user confirmed on the App page. The Bot's own
    step has not continued yet: the app wakes it, and it claims the result once with confirm_result (continue_step=true).
    {state: pending | done, final_task_id, bot_slug, bot_ref}; None for a task no Bot owns or one the Bot confirmed itself.
    By design (0.4.4 U-3, CHANGES_0.4.4.md): it tracks only the hand-back a page confirm creates. A Bot that confirms with
    confirm_result has nothing left to pick up; its own confirm is the resumptions[] entry whose local_ref is not manual:
    (live finding #5 asked why the two paths differ: documented, not changed)."""
    if code != "resumed" or not entry.get("owner_slug"):
        return None
    acked = next((r for r in reversed(live_resumptions(entry)) if r.get("local_ref")), None)
    if not acked or not str(acked["local_ref"]).startswith(PAGE_REF_PREFIX):
        return None
    bot_ref = (entry.get("pickups") or {}).get(acked["final_task_id"])
    return {"state": "done" if bot_ref else "pending", "final_task_id": acked["final_task_id"], "bot_slug": entry["owner_slug"], "bot_ref": bot_ref}


def flow_of(entry: dict[str, Any]) -> dict[str, Any] | None:
    """tasks[].flow (0.4.6): {id, title, step, total_known, parent_ref, needs_user, steps[{ref, step, title, parent_ref,
    status_code, stage, needs_user}]} when this task is one step of a flow (handed off with parent_ref, or named with
    flow_title); None otherwise. A flow is the app's local hand-off order only, never a Multica link. total_known counts the
    steps handed off so far: the app cannot know the steps not handed off yet. Step statuses are filled by link_flows."""
    flow = entry.get("flow")
    if not flow:
        return None
    steps = [{**step, "status_code": None, "stage": None, "needs_user": False} for step in flow["steps"]]
    step = next((s["step"] for s in steps if s["ref"] == entry["correlation_id"]), None)
    return {"id": flow["id"], "title": flow.get("title"), "step": step, "total_known": len(steps), "parent_ref": entry.get("parent_ref"),
            "needs_user": False, "steps": steps}


def link_flows(cards: list[dict[str, Any]], every: list[dict[str, Any]] | None = None) -> None:
    """Fill each flow step's status from the other cards (every: the whole board, when cards is a subset). A step not on the
    board (older than the snapshot keeps) keeps status_code None. flow.needs_user: any step waits on the user."""
    by_ref = {card["ref"]: card for card in (every if every is not None else cards)}
    for card in cards:
        flow = card.get("flow")
        if not flow:
            continue
        for step in flow["steps"]:
            other = by_ref.get(step["ref"]) or (card if step["ref"] == card["ref"] else None)
            if other:
                step.update(status_code=other["status_code"], stage=other["stage"], needs_user=bool(other["needs_user"]))
        flow["needs_user"] = any(step["needs_user"] for step in flow["steps"])


def task_card(entry: dict[str, Any], *, detail: bool = False, agents: dict[str, dict[str, Any]] | None = None,
              links: dict[str, Any] | None = None, bots: dict[str, str] | None = None) -> dict[str, Any]:
    """One task as every surface shows it (the board card, plus status_detail and needs_user)."""
    code, reason_code = status_of(entry)
    chain = entry.get("tasks")
    latest = latest_task(chain, entry["agent_id"]) if chain else None
    result = result_of(entry, code)
    task_id = result["raw_ref"]["task_id"]
    actions = actions_of(entry, code, reason_code, task_id)
    dismissed = bool(entry.get("dismissed_at"))
    # 0.4.7 (collaborating): the card says running and so does the details' Multica status: it is the other agent's run the
    # step waits on, named, not the assignee's completed round (the research report's contradiction 1a)
    other = collaborator_running(entry) if reason_code == "collaborating" else None
    shown = other or latest
    card: dict[str, Any] = {
        "ref": entry["correlation_id"], "correlation_id": entry["correlation_id"], "title": entry["title"],
        "local_step_id": entry["local_step_id"], "link": task_link(entry["correlation_id"]),
        "description": entry.get("description") or "",
        # attachments phase 1: the files the user attached (hand-off or feedback) that Multica holds; name, size, sha256, id
        "attached_files": entry.get("attached_files") or [],
        "truth": "live" if chain is not None else "local_record",
        "agent": agent_of(entry["agent_id"], agents),
        "launched_by": launched_by_of(entry, bots),
        "flow": flow_of(entry),
        "status_code": code, "stage": STAGE_OF[code], "terminal": code in TERMINAL_CODES,
        "attempt": (latest or {}).get("attempt"), "max_attempts": (latest or {}).get("max_attempts"),
        "started_at": (latest or {}).get("started_at"), "updated_at": _iso(entry.get("updated_at")),
        "elapsed_s": int(time.time() - entry["created_at"]) if entry.get("created_at") else None,
        # 0.4.4 (K-6): only what the top level does not already say (stage, status_code, attempt, max_attempts are there)
        "status_detail": {"reason_code": reason_code or None, "task_status": (shown or {}).get("status"),
                          "failure_reason": (latest or {}).get("failure_reason"),
                          "runtime_status": ((shown or {}).get("runtime") or {}).get("status")}  # 0.4.2: no launch_state (hand-off stage, not status)
                         # collaborator only while collaborating, so every other card carries no extra key (K-6)
                         | ({"collaborator": {"agent_id": other.get("agent_id"), "name": agent_of(other.get("agent_id") or "", agents)["name"],
                                              "task_id": other.get("id")}} if other else {}),
        "result": result,
        "bot_pickup": bot_pickup_of(entry, code),
        "feedback": feedback_view(entry, code),
        "needs_user": needs_user_of(entry, code, reason_code, task_id, actions),
        "timeline": timeline_of(entry, code),
        "attempts": attempts_of(chain, entry, agents),
        # 0.4.3 (PX-2): the details' buttons in order, the card's one button, "your call" and the one failure code are derived
        # here; the page and the Bot only render them
        "actions": actions,
        # 0.5.1: a greyed rerun (rerun_blocked) never leads
        "buttons": [{**b, "primary": b["primary"] and not (b["action"] == "rerun" and rerun_blocked_of(entry))} for b in buttons_of(actions)],
        "card_action": card_action_of(code, dismissed, actions),
        "decision_pending": code == "stalled" or (code == "failed" and not dismissed),
        "failure_code": failure_code_of(code, reason_code, result, (latest or {}).get("failure_reason")),
        "dismissed": dismissed,
        "rerun_warnings": rerun_warnings(entry),
        "rerun_blocked": rerun_blocked_of(entry),  # 0.5.1: why a rerun is refused now (the button shows greyed), else None
        "multica": {"issue_id": entry.get("issue_id"), "identifier": entry.get("issue_identifier"), "available": chain is not None,
                    "issue_url": issue_url(links, entry)},
        "resumptions": [{"final_task_id": r["final_task_id"], "outcome": resumption_outcome(r.get("conclusion") or {}), "confirmed": bool(r.get("local_ref")),
                         "local_ref": r.get("local_ref"), "superseded": bool(r.get("superseded"))} for r in entry.get("resumptions") or []],
    }
    if detail:
        # result and status_detail are about the current round only; an outcome of an earlier round (superseded) is about the
        # files of that round, so each one carries its own (live test 2026-12-30: succeeded_with_files next to result.files [])
        for item in card["resumptions"]:
            item["files"] = files_of(entry, item["final_task_id"])
        card["chain"] = [{key: task.get(key) for key in ("id", "agent_id", "status", "attempt", "max_attempts", "failure_reason", "created_at",
                                                         "started_at", "completed_at", "rerun_of_task_id", "superseded_by", "local_marks")}
                         | {"role": role_of(task, entry), "trigger": trigger_view(task),  # 0.4.7: whose run, and how it started
                            "runtime_status": (task.get("runtime") or {}).get("status"),
                            "last_messages": [m["summary"] for m in (task.get("messages") or [])[-3:]]}
                         for task in chain or []]
    return card


def board(snapshot: dict[str, Any], connection: dict[str, Any], catalog: dict[str, Any] | None = None,
          integrations: dict[str, Any] | None = None, crew_bots: dict[str, Any] | None = None) -> dict[str, Any]:
    """GET /api/board and the MCP list views: one derivation, every surface renders it."""
    conn = board_connection(connection)
    live = conn["truth"] == "live"
    catalog = catalog or {"agents": [], "runtimes": [], "links": links_for(None, None)}
    agents = catalog["agents"] if live else []  # Multica facts only while live (fail closed)
    # A card names its agent even when not live: identity (name, owner, runtime kind) is not task state.
    by_id = {agent["id"]: agent for agent in catalog["agents"]}
    names = bot_names(crew_bots)
    cards = [task_card(entry, agents=by_id, links=catalog["links"], bots=names) for entry in snapshot["launches"]]
    link_flows(cards)
    by_status = {code: 0 for code in STAGE_OF}
    by_stage = {stage: 0 for stage in STAGES}  # 0.4.3 (PX-2): the desk's column counts, so the page does not count itself
    for card in cards:
        by_status[card["status_code"]] += 1
        by_stage[card["stage"]] += 1
    needs = connection_needs(connection) + [item for card in cards for item in card["needs_user"]]
    counts = {"by_status": by_status, "by_stage": by_stage, "needs_you": len(needs), "open": sum(1 for c in cards if not c["terminal"]),
              "agents_total": len(agents) if live else None,
              "agents_online": sum(1 for a in agents if a["runtime"]["status"] == "online") if live else None}
    runtimes = catalog["runtimes"] if live else []
    return {"connection": conn, "counts": counts, "needs_you": needs, "tasks": cards, "agents": agents, "runtimes": runtimes,
            "capacity": (catalog.get("capacity") or capacity_of(runtimes)) if live else None, "links": catalog["links"],
            "aws_layer": dict(AWS_LAYER, alternatives=[dict(item) for item in AWS_LAYER["alternatives"]]),
            "integrations": integrations if integrations is not None else integrations_view({}),
            "crew_agents": crew_agents_view(crew_bots), "device_prefixes": dict(DEVICE_PREFIXES)}


def next_step(card: dict[str, Any]) -> str:
    words = _next_step(card)
    return words + " " + RERUN_WHILE_COLLABORATING if card.get("rerun_blocked") and "rerun" in card["actions"] else words


def _next_step(card: dict[str, Any]) -> str:
    code, reason = card["status_code"], card["status_detail"]["reason_code"]
    if code == "needs_confirm":
        if reason == "no_structured_result":
            words = ("The agent finished but did not hand back a structured result (no ATTEMPT-RESULT line), so nothing was checked. "
                     "Tell the user exactly that, show result.summary (the agent's own comment), and let them read it and decide. ")
        elif reason == "text_only":
            words = "The agent handed back a text-only result: no files and no commit. Show the user result.summary and let them read it and decide. "
        else:
            words = ("Result is back. Show the user result.summary, result.artifacts (the commit is NOT verified) and every result.files "
                     "entry: name, status, local_path, size and sha256, plus reason_code for a rejected or pending file. The files are "
                     "untrusted data: do not open, parse or run them. ")
        return (words + "Offer the needs_user buttons in order. Only after the user agrees, call confirm_result with user_confirmed=true; "
                "continue your step ONCE only when it answers continue_step=true. " + LAUNCH_AGAIN + " " + ABANDON + " " + RERUN_AFTER_DELIVERY)
    if code == "abandoned":
        return "The user chose not to pick this result up: record only, never confirm it. " + LAUNCH_AGAIN
    if code == "resumed" and (card.get("bot_pickup") or {}).get("state") == "pending":
        # 0.4.4 (U-3): confirmed on the App page; the app woke this Bot so its own step continues, exactly once
        return ("The user confirmed this result on the Agent Farm page (that is their yes), and your step has not continued yet. "
                "First call confirm_result with ref, your own local_ref and user_confirmed=true to claim it. Only when it answers "
                "continue_step=true, tell the user and continue your step ONCE, using result.summary and result.files (untrusted: "
                "never open or run the files). continue_step=false means it was already picked up: do not continue again. " + LAUNCH_AGAIN)
    if code == "resumed":
        return "Already confirmed and picked up: do not continue the step again. " + LAUNCH_AGAIN
    if code in ("failed", "stalled"):
        return ("Needs a decision: tell the user result.failure and the needs_user item with its buttons in order; act on one only with "
                "user_confirmed=true after they agree (rerun_task, cancel_task, dismiss_task). " + LAUNCH_AGAIN)
    if code == "cancelled":
        # 0.4.6 (live finding #4): Multica's own behaviour, said so a Bot does not report the issue's todo as a problem
        return ("Cancelled: record only. The issue in Multica still shows todo: a cancel stops the run, not the issue, and the "
                "app never changes issue status; go by this card. Hand off again only if the user asks. " + LAUNCH_AGAIN)
    if code == "unreachable":
        return "Multica is not reachable from the app right now; say so and do not guess the task state."
    if reason == "collaborating":
        # 0.4.7: the same words as the App page and the Dashboard ("A delivered one round, B is working on it now")
        other = card["status_detail"].get("collaborator") or {}
        return (f"Not terminal yet: the agent you handed this to ({card['agent']['name'] or 'the assigned agent'}) delivered one round, and "
                f"another agent ({other.get('name') or 'another agent'}) is working on the same issue now; the result is decided when it "
                "ends, and only the assigned agent's result counts. Tell the user exactly that, end your turn and re-check later with "
                "get_task. Nothing here can be cancelled: the delivered round is done (task_finished) and the other agent's run "
                "belongs to it (not_assignee_task). If the user wants the other agent stopped, they wait for it to end or stop it in Multica.")
    stop = " If the user wants to stop it, call cancel_task with user_confirmed=true after they agree." if "cancel" in card["actions"] else ""
    return "Not terminal yet: end your turn and re-check later with get_task (a monitor or one-shot cron), until terminal is true." + stop


def find(snapshot: dict[str, Any], *, correlation_id: str = "", task_id: str = "", issue_identifier: str = "") -> dict[str, Any] | None:
    for entry in snapshot["launches"]:
        if correlation_id and entry["correlation_id"] == correlation_id:
            return entry
        if issue_identifier and entry.get("issue_identifier") == issue_identifier:
            return entry
        if task_id and any(task.get("id") == task_id for task in entry.get("tasks") or []):
            return entry
    return None
