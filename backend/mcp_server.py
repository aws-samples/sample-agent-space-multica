# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Agent Farm stdio MCP server (0.4.0): lets any Kiro Crew Bot launch, follow, cancel and rerun
Multica tasks through this app.

Launched by the manifest entry ``mcpServers.agent-space`` (``python3 backend/mcp_server.py``);
kiro-cli starts it in the agent sandbox, where it has no app secret and no app token
(App Kit api-reference, "Backend Environment Variables"). So it never talks to Multica and
never reads the PAT: reads come from the backend's SQLite cache, writes are queued in
``agent_requests`` and executed by the backend through ``server.route`` (see agent_tools.py).
Newline-delimited JSON-RPC 2.0 on stdin/stdout, protocol 2024-11-05.
"""
from __future__ import annotations

import json
import os
import sys
import time
import hashlib
from pathlib import Path
from typing import Any, Callable

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import agent_tools  # noqa: E402
import attachments  # noqa: E402
import bridge  # noqa: E402
from bridge import Bridge, Store, data_dir  # noqa: E402
from multica_client import InputError, feedback_text_problem  # noqa: E402

PROTOCOL_VERSION = "2024-11-05"
SERVER_INFO = {"name": "agent-space", "version": "0.7.0"}
WRITE_WAIT_S = 25
MAX_RESULT_CHARS = 60_000
SKILL_HINT = "Read skill agent-space-multica/agent-space-tasks before the first call."
#: What a task without an owning Bot misses, and how to fix it (live finding #1, LIVE-41 to 47).
OWNER_MISSING = {
    "code": "bot_slug_unknown",
    "missing": ["launched_by", "bot_dashboard_row", "bot_wake_up"],
    "hint": ("No Bot owns this task, because bot_slug was not passed and this chat does not name a Bot. The task runs and its result "
             "comes back as usual, but it does not show as launched by you, is not on your Dashboard, and the app never wakes you "
             "for it. Pass bot_slug (your own Bot slug, the part after 'member-' in your workspace name) in every launch_task call. "
             "To fix a task already handed off, ask the user, then call launch_task with claim_with.arguments and your slug: the "
             "idempotency_key makes it the same hand-off, so nothing new is sent and you are recorded as its owner."),
}
#: add_feedback: why a confirmed call sent nothing, and the way on (a new preview, a new yes)
STALE_ROUND = "Nothing was sent. final_task_id is not the round that takes feedback now: the task moved on since that preview, or the id is wrong."
PREVIEW_AGAIN = (" Call add_feedback again without user_confirmed, show the user the new preview, and only after they agree to it "
                 "call again with user_confirmed=true and that preview's final_task_id.")
#: attachments phase 1: what the preview says about files, and why one was refused
FILES_NOTE = ("Each file is uploaded to the Multica workspace only after the user confirms, as the user's own attachment. "
              "The app cannot delete it afterwards: to remove it, delete it in the Multica web page.")
AGENTCORE_FILES = ("This agent runs on AgentCore, which cannot see attachments yet (phase 1 supports local devices and EC2 "
                   "runners only). Tell the user: pick another agent, or send it without files.")
FILE_HINTS = {
    "attachment_path_invalid": "Pass the file's absolute local path.",
    "attachment_not_found": "No file at this path.",
    "attachment_not_readable": "The file cannot be read here.",
    "attachment_symlink": "A symlink on the path is never followed: pass the real file's path.",
    "attachment_not_regular_file": "Only a regular file can be attached, not a folder or a device.",
    "attachment_path_denied": ("This path is not allowed to be attached (hidden files and folders such as ~/.ssh, ~/.aws, ~/.kiro, "
                               "and system or app-data locations). If it really must be attached, ask the user to put the file "
                               "in a folder that is not hidden themselves, then give that path. Never copy a file out of a hidden "
                               "or sensitive folder yourself to attach it."),
    "attachment_name_invalid": "The file name is empty, hidden, or names someone with @ (a mention); rename the file.",
    "attachment_released": "A file was freed while it was uploaded (the hand-off was recovered meanwhile): attach it again.",
    "attachment_type_not_allowed": "Accepted types: pdf, png, jpg/jpeg, gif, webp, docx, xlsx, pptx, txt, md, csv, tsv, json, yaml/yml, log. No html, svg, scripts, executables or archives.",
    "attachment_content_mismatch": ("The file's content does not match its extension, or a text file starts like html (for "
                                    "example a README that opens with <div> or <!--): remove the leading html tags, then attach it."),
    "attachment_too_large": f"A file can be at most {attachments.MAX_FILE_BYTES // (1024 * 1024)} MiB.",
    "attachment_empty": "The file is empty.",
    "attachment_changed": "The file changed while it was read; try again.",
    "attachment_not_previewed": "This file is not the one the preview showed (it changed, or no preview was made): call again without user_confirmed, show the user the new preview, and confirm that.",
}


def _size(value: Any) -> int:
    """Characters of a value as _text writes it."""
    return len(json.dumps(value, ensure_ascii=False))


def _clip(text: str, limit: int) -> str:
    return text if len(text) <= limit else text[:limit] + "…"


#: The card lists that get longer with every round. The page's GET /api/board always has them whole.
PER_ROUND = ("attempts", "chain", "timeline", "resumptions", "attached_files")
LISTED_FILES = 5  # result.files on a shortened list card; get_task shows at least as many of a round it has to cut, when it can
NOTE_ROOM = 1_500  # kept free for the notes that say what was left out
FIRST_PAGE_AGAIN = "list again from offset=0"


def _lean_card(card: dict[str, Any]) -> dict[str, Any]:
    """A list card without its per-round history and with short texts. shortened: {field: characters left out}, so a missing
    field is never read as an empty one. The status, needs_user, actions and the issue stay as they are."""
    cut = {key: _size(card[key]) for key in PER_ROUND if card.get(key)}
    out = {key: value for key, value in card.items() if key not in cut}
    out["description"] = _clip(card["description"], 200)
    result = card["result"]
    out["result"] = {**result, "summary": _clip(result["summary"] or "", 300) or None, "files": result["files"][:LISTED_FILES]}
    out["feedback"] = {key: value for key, value in card["feedback"].items() if key != "retired_task_ids"}
    if card["flow"]:
        out["flow"] = {key: value for key, value in card["flow"].items() if key != "steps"}
    for name, before, after in (("description", card["description"], out["description"]), ("result.summary", result["summary"], out["result"]["summary"]),
                                ("result.files", result["files"], out["result"]["files"]),
                                ("feedback.retired_task_ids", card["feedback"].get("retired_task_ids") or None, None),
                                ("flow.steps", (card["flow"] or {}).get("steps"), None)):
        if before != after:
            cut[name] = _size(before) - (0 if after is None else _size(after))
    return {**out, "shortened": cut}


def _brief_card(card: dict[str, Any]) -> dict[str, Any]:
    """The least a list may show of a task: which one it is, its state, and everything the user can do about it. Also, when
    set, what changes how that state reads: a result the Bot has yet to pick up (resumed is not done then), a refused rerun,
    and the step of a flow."""
    out = {"ref": card["ref"], "title": _clip(card["title"], 80), "truth": card["truth"], "agent": {"name": card["agent"]["name"]},
           "status_code": card["status_code"], "stage": card["stage"], "terminal": card["terminal"],
           "status_detail": {"reason_code": card["status_detail"]["reason_code"]},
           "needs_user": [{key: item.get(key) for key in ("kind", "reason_code", "task_id", "final_task_id", "primary_action", "secondary_actions")}
                          for item in card["needs_user"]],
           "actions": card["actions"], "multica": {"identifier": card["multica"]["identifier"]}}
    out.update({key: card[key] for key in ("bot_pickup", "rerun_blocked") if card[key]})
    if card["flow"]:
        out["flow"] = {key: card["flow"][key] for key in ("id", "step", "total_known")}
    return {**out, "shortened": {"all_other_fields": _size(card) - _size(out)}}


def _fit_list(cards: list[dict[str, Any]], room: int) -> list[dict[str, Any]]:
    """Cards that do not fit whole, in as much detail as room (characters) allows: every task is still listed, as a lean card
    while there is room (first a result the Bot has yet to pick up, then the tasks waiting on the user), else as a brief
    one. 50 brief cards take about 40k; should even they not fit, the last ones are left to the next page."""
    out = [_brief_card(card) for card in cards]
    while _size(out) > room:
        out.pop()
    room -= _size(out)
    for index in sorted(range(len(out)), key=lambda i: ((cards[i]["bot_pickup"] or {}).get("state") != "pending", not cards[i]["needs_user"])):
        lean = _lean_card(cards[index])
        more = _size(lean) - _size(out[index])
        if more <= room:
            out[index], room = lean, room - more
    return out


def _history(card: dict[str, Any]) -> list[tuple[str, dict[str, Any], str, list[int]]]:
    """(name, holder, key, positions) of every list on a card that grows with its rounds or its flow; each is oldest first.
    positions: the entries that count. The timeline's own steps (hand-off, conclusion, pick-up) do not, only its runs."""
    found = [(key, card, key) for key in PER_ROUND] + [("feedback.retired_task_ids", card["feedback"], "retired_task_ids")]
    found += [("flow.steps", card["flow"], "steps")] if card["flow"] else []
    return [(name, holder, key, [i for i, item in enumerate(holder[key]) if key != "timeline" or item["node"] == "run"])
            for name, holder, key in found if holder.get(key)]


def _view(card: dict[str, Any], skip: int, keep: int, files: int, result_files: int, short: bool) -> tuple[dict[str, Any], dict[str, str]]:
    """A smaller copy of a card and, by field, how much of it is there. Its history lists hold the newest `keep` entries after
    skipping the newest `skip`; each round has at most `files` files and the current result at most `result_files`; short:
    the description and the summary are cut."""
    out = {**card, "feedback": dict(card["feedback"]), "result": dict(card["result"]), "flow": dict(card["flow"]) if card["flow"] else None}
    left = {}
    for name, holder, key, counted in _history(out):
        end = max(0, len(counted) - skip)
        gone = set(counted) - set(counted[max(0, end - keep):end])
        if gone:
            left[name] = f"{len(counted) - len(gone)} of {len(counted)}"
            holder[key] = [item for i, item in enumerate(holder[key]) if i not in gone]
    for name, holder, key, limit in (("description", out, "description", 1000), ("result.summary", out["result"], "summary", 500)) if short else ():
        if len(holder[key] or "") > limit:
            left[name] = f"first {limit} of {len(holder[key])} characters"
            holder[key] = _clip(holder[key], limit)
    total = len(out["result"]["files"])
    if total > result_files:
        left["result.files"] = f"{result_files} of {total}"
        out["result"]["files"] = out["result"]["files"][:result_files]
    if any(len(row["files"]) > files for row in out["resumptions"]):
        left["resumptions[].files"] = f"at most {files} each, see files_shown"
        out["resumptions"] = [{**row, "files": row["files"][:files], "files_shown": f"{files} of {len(row['files'])}"} if len(row["files"]) > files else row
                              for row in out["resumptions"]]
    return out, left


def _most(high: int, fits: Callable[[int], bool]) -> int:
    """The largest number up to high that fits, 0 when none does (fits: true up to some number, then false)."""
    low = 0
    while low < high:
        middle = (low + high + 1) // 2
        low, high = (middle, high) if fits(middle) else (low, middle - 1)
    return low


def _fit_task(out: dict[str, Any], skip: int = 0) -> dict[str, Any]:
    """An answer that carries one whole card (out["task"]), under the limit. When it does not fit, `shortened` says how much
    of each field is there and which history_offset shows the older rounds. Every answer moves at least one round on and
    keeps the summary, so the first round can always be reached. Older rounds give way first, so each round shown has all
    of its files; only when one round does not fit by itself are its files cut (PR #68 second review N1), and last the
    texts. On the older pages the current result's files give way before a round's own: the first page has them."""
    card = out.get("task")
    if not card or (not skip and _size(out) <= MAX_RESULT_CHARS):
        return out
    room = MAX_RESULT_CHARS - NOTE_ROOM - _size({**out, "task": None})
    longest = max([len(counted) for *_, counted in _history(card)] or [1])
    every = max(len(card["result"]["files"]), *(len(row["files"]) for row in card["resumptions"]), 0)

    def fits(keep: int, files: int, result_files: int, short: bool) -> bool:
        return _size(_view(card, skip, keep, files, result_files, short)[0]) <= room

    # (files of a round, files of the current result, texts cut): the least that must fit, tried in this order. With all
    # files of a round, as many rounds as fit; with fewer, one round, which then gets as many files as fit. What room is
    # left goes to the current result's files first, on an older page last (PR #69 review N-1)
    few = min(LISTED_FILES, every)
    second, third = ((every, 0), (few, 0)) if skip else ((few, every), (few, few))
    for files, result_files, short in ((every, every, False), (*second, False), (*third, False), (every, every, True), (*second, True), (0, 0, True)):
        keep = _most(longest if files == every else 1, lambda n: fits(n, files, result_files, short))
        if keep:
            if skip and files < every:
                files = _most(every, lambda n: fits(keep, n, result_files, short))
            if result_files < every:
                result_files = _most(every, lambda n: fits(keep, files, n, short))
            if files < every:
                files = _most(every, lambda n: fits(keep, n, result_files, short))
            shown, left = _view(card, skip, keep, files, result_files, short)
            break
    else:  # no known card gets here (every text at its cap does not); its state, actions and summary are still told
        keep, left = 1, {"task": "only its state, actions and result.summary", "result.summary": "first 300 characters"}
        shown = {**_brief_card(card), "link": card["link"], "result": {"summary": _clip(card["result"]["summary"] or "", 300) or None}}
    more = skip + keep if skip + keep < longest else None
    if not left:
        return {**out, "task": shown}
    return {"ok": out.get("ok"), "shortened": {"shown": left, "next_history_offset": more, "hint": (
        "This is not the whole card: shown says how much of each field is here, of a list its newest entries unless history_offset was passed. "
        + (f"get_task with this ref and history_offset={more} shows the older ones. " if more else "")
        + "Where a round's files are cut, that round alone is too long for one answer: Multica has all of them on the issue. "
        "The App page (task.link) shows the whole description and every run.")}, **out, "task": shown}


def slug_from_label(label: str) -> str:
    """The Bot slug a session label names, read the way Kiro Crew reads its own member session keys (members_parts:
    _slot_part, then slug_from_dm_slot_key): an optional dashboard_ / dashboard: layer prefix, then member-<slug>, then an
    optional .memory-<store> suffix (a Bot with its own memory store). Anything else names no Bot and gives "": a dashboard
    chat (dashboard:chat-<n>-<ts>), a worker session, or no label at all. Never a guess."""
    for prefix in ("dashboard_", "dashboard:"):
        if label.startswith(prefix):
            label = label[len(prefix):]
            break
    if not label.startswith("member-"):
        return ""
    slug = label[len("member-"):].split(".memory-", 1)[0]
    return slug if agent_tools.SLUG_RE.fullmatch(slug) else ""


class Tools:
    def __init__(self, bridge: Bridge, *, session_label: str = "", sleep: Callable[[float], None] = time.sleep,
                 write_wait_s: float = WRITE_WAIT_S) -> None:
        self.bridge = bridge
        self.store = bridge.store
        self.session_label = session_label
        self.sleep = sleep
        self.write_wait_s = write_wait_s

    # --- helpers ------------------------------------------------------------------------------
    def _board(self) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
        """(board, snapshot, agents_by_id): the same derivation GET /api/board uses."""
        connection = agent_tools.connection_view(self.store)
        snapshot = self.bridge.snapshot(include_multica=connection["status"] == "connected")
        catalog = agent_tools.directory_from_cache(self.store, connection, snapshot["launches"])
        integrations = agent_tools.integrations_view(self.store.kv_get("integrations") or {}, self.store.kv_get(agent_tools.SIDE_PATH_ERROR_KEY))
        board = agent_tools.board(snapshot, connection, catalog, integrations, self.store.kv_get("crew_bots"))
        # only older pages need these numbers; a Bot would tell the user there is a limit on the rounds, and there is none
        for card in board["tasks"]:
            card["feedback"].pop("rounds_max", None)
        for key in ("feedback_rounds", "max_feedback_rounds"):
            board["connection"].pop(key, None)
        return board, snapshot, {a["id"]: a for a in board["agents"]}

    def _bot_slug(self, explicit: str) -> str:
        if explicit:
            if not agent_tools.SLUG_RE.fullmatch(explicit):
                raise ValueError("bot_slug must be a Bot slug (lowercase letters, digits, '-')")
            return explicit
        return slug_from_label(self.session_label)

    def _owner_fix(self, card: dict[str, Any]) -> dict[str, Any] | None:
        """For a task with no owning Bot (launched_by.via unknown): what it misses and the one call that records the owner.
        The launch's own idempotency_key makes that call a duplicate of the existing hand-off whatever chat it comes from,
        so nothing new reaches Multica; launch_owners is INSERT OR IGNORE, so a task that already has an owner keeps it."""
        if (card.get("launched_by") or {}).get("via") != "unknown":
            return None
        with self.store.tx() as db:
            row = db.execute("SELECT idempotency_key, title, agent_id FROM launches WHERE correlation_id=?", (card["ref"],)).fetchone()
        if not row:
            return None
        return {**OWNER_MISSING, "claim_with": {"tool": "launch_task", "arguments": {
            "idempotency_key": row["idempotency_key"], "title": row["title"], "agent_id": row["agent_id"],
            "bot_slug": "<your own Bot slug>", "user_confirmed": True}}}

    def _queued(self, op: str, args: dict[str, Any]) -> dict[str, Any]:
        if not agent_tools.backend_alive(self.store):
            return {"ok": False, "error": "backend_not_running",
                    "hint": "The Agent Farm app backend is not running; nothing was queued. Ask the user to open the Agent Farm page or re-enable the app."}
        request_id = agent_tools.enqueue(self.store, op, args, self.session_label)
        row = agent_tools.wait_request(self.store, request_id, self.write_wait_s, sleep=self.sleep)
        state = (row or {}).get("state")
        if state == "done":
            return {"ok": True, **(row["result"] or {})}
        if state == "error":
            return {"ok": False, **(row["result"] or {})}
        if state == "expired":
            return {"ok": False, "error": "request_expired", "hint": "The backend did not pick the request up in time; nothing was sent."}
        return {"ok": False, "error": "pending", "request_id": request_id,
                "hint": "Still queued or running. For launch_task call again with the same arguments (it never creates a second issue); otherwise check get_task."}

    def _files(self, raw: Any, *, confirmed: bool) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
        """Attachments phase 1: the local files a launch_task / add_feedback call names. Preview call: each is checked and
        staged in the app data directory (never sent anywhere), and the preview lists the resolved path, name, size and
        sha256. Confirmed
        call: each is read again and must match a file staged for that preview byte for byte (same name, size and
        sha256); a file that changed, or was never previewed, sends nothing. Returns (files, error)."""
        if raw in (None, [], ""):
            return [], None
        if not isinstance(raw, list) or not all(isinstance(item, str) for item in raw):
            return [], {"ok": False, "error": "attachment_path_invalid", "hint": "files must be a list of absolute local paths. Nothing was sent."}
        if len(raw) > attachments.MAX_FILES or len(set(raw)) != len(raw):
            return [], {"ok": False, "error": "attachment_too_many", "hint": f"At most {attachments.MAX_FILES} different files at once. Nothing was sent."}
        owner = f"bot:{self.session_label}"[:200]
        files = []
        for path in raw:
            try:
                if confirmed:
                    seen = attachments.hash_local(self.store, path)
                    stage_id = attachments.find_staged(self.store, owner=owner, include_used=True, **seen)
                    if not stage_id:
                        raise InputError("attachment_not_previewed", "this file is not the one the preview showed")
                    files.append({**seen, "stage_id": stage_id, "path": os.path.realpath(path)})
                else:
                    files.append({**attachments.stage_local(self.store, path, owner=owner), "path": os.path.realpath(path)})
            except InputError as exc:
                return [], {"ok": False, "error": exc.code, "file": path, "hint": FILE_HINTS.get(exc.code, "This file cannot be attached.") + " Nothing was sent."}
        if sum(item["size"] for item in files) > attachments.MAX_TOTAL_BYTES:
            return [], {"ok": False, "error": "attachment_total_too_large", "hint": f"The files can be at most {attachments.MAX_TOTAL_BYTES // (1024 * 1024)} MiB together. Nothing was sent."}
        return files, None

    @staticmethod
    def _files_preview(files: list[dict[str, Any]], runtime_kind: str | None, workspace_id: str | None) -> dict[str, Any]:
        out: dict[str, Any] = {"files": [{key: item[key] for key in ("path", "name", "size", "sha256")} for item in files],
                               "upload_to_workspace": workspace_id, "files_note": FILES_NOTE}
        if runtime_kind == "agentcore":
            out["files_warning"] = AGENTCORE_FILES
        return out

    @staticmethod
    def _consent(args: dict[str, Any], action: str) -> dict[str, Any] | None:
        if args.get("user_confirmed") is True:
            return None
        return {"ok": False, "error": "user_confirmation_required",
                "hint": f"{action} needs the user's explicit agreement in this conversation. Ask them, then call again with user_confirmed=true. Nothing was done."}

    def _card(self, **keys: str) -> tuple[dict[str, Any], dict[str, Any] | None, dict[str, Any] | None]:
        board, snapshot, agents = self._board()
        entry = agent_tools.find(snapshot, correlation_id=keys.get("ref", ""), task_id=keys.get("task_id", ""),
                                 issue_identifier=keys.get("issue_identifier", ""))
        card = agent_tools.task_card(entry, detail=True, agents=agents, links=board["links"],
                                     bots=agent_tools.bot_names(self.store.kv_get("crew_bots"))) if entry else None
        if card:
            card["feedback"].pop("rounds_max", None)  # as in _board
            agent_tools.link_flows([card], board["tasks"])
        return board, entry, card

    def _task_id_for(self, args: dict[str, Any]) -> str:
        task_id = str(args.get("task_id") or "")
        if task_id or not args.get("ref"):
            return task_id
        _, _, card = self._card(ref=str(args["ref"]))
        return str(((card or {}).get("result") or {}).get("raw_ref", {}).get("task_id") or "")

    # --- tools (UX_REDESIGN_0.4.md section 11) ---------------------------------------------------
    def list_agents(self, _args: dict[str, Any]) -> dict[str, Any]:
        return self._queued("agents", {})

    def launch_task(self, args: dict[str, Any]) -> dict[str, Any]:
        title, agent_id = str(args.get("title") or ""), str(args.get("agent_id") or "")
        description = str(args.get("description") or "")
        slug = self._bot_slug(str(args.get("bot_slug") or ""))
        key = str(args.get("idempotency_key") or "")
        parent_ref, flow_title = str(args.get("parent_ref") or "").strip(), str(args.get("flow_title") or "").strip()
        files, refused = self._files(args.get("files"), confirmed=args.get("user_confirmed") is True)
        if refused:
            return refused
        if not key:
            # Same caller + same ask = same key, so a retried call never hands the step off twice. 0.4.2: the slug is NOT part
            # of the key (its slot stays empty, so keys of slugless calls are unchanged): a confirm call that adds or drops
            # bot_slug is still the same hand-off, and repeating it with bot_slug records the owner of the existing launch.
            seed = "\n".join((self.session_label, "", agent_id, title, description))
            # 0.4.6: a step that continues another one is a different hand-off from the same ask standing alone; appended
            # only when set, so every key without parent_ref stays what it was
            seed += f"\nparent_ref:{parent_ref}" if parent_ref else ""
            # attachments phase 1: the same ask with other files is another hand-off; only when files are named
            seed += "\nfiles:" + ",".join(item["sha256"] for item in files) if files else ""
            key = "mcp-" + hashlib.sha256(seed.encode("utf-8")).hexdigest()[:40]
        step = str(args.get("local_step_id") or "") or f"bot:{slug or self.session_label or 'unknown'}"[:200]
        # 0.4.2: Kiro Crew gives this server only KIROCREW_SESSION_LABEL, the session key. It names the Bot only in the Bot's
        # pinned thread (member-<slug>); a dashboard chat with a Bot is dashboard:chat-<n>-<ts> and names no Bot. Without
        # an explicit bot_slug the launch then has no owner: no "launched by", no Dashboard row, no wake-up. Say so.
        warnings = [] if slug else ["bot_slug_unknown"]
        slug_hint = ("" if slug else " bot_slug is unknown in this session, so the task would not show as launched by your Bot: pass "
                     "bot_slug (your own Bot slug, the part after 'member-' in your workspace name) in both calls.")
        # 0.4.6 (flow): checked here too, so the preview already says when parent_ref names no task; the backend checks again
        parent = self.bridge.parent_flow(parent_ref) if parent_ref else None
        if parent_ref and parent is None:
            return {"ok": False, "error": "unknown_parent_ref", "parent_ref": parent_ref,
                    "hint": "Nothing was sent. parent_ref must be the ref (correlation_id) launch_task or list_tasks returned for the "
                            "previous step of this flow, not an issue identifier or a task id. Check it with list_tasks, or leave "
                            "parent_ref out to start a new flow."}
        # A flow keeps the first name it was given (bridge.flow_views): a later step's flow_title only names a flow that has
        # none yet, so the preview shows the name the board will show
        flow = ({"parent_ref": parent_ref, "flow_id": parent["flow_id"], "flow_title": parent["flow_name"] or flow_title or None, "starts_new_flow": False}
                if parent else {"parent_ref": None, "flow_id": None, "flow_title": flow_title, "starts_new_flow": True} if flow_title else None)
        if args.get("user_confirmed") is not True:
            # Conductor ruling: handing off creates a Multica issue and uses cloud capacity, so it never rides on Kiro
            # Crew's per-call approval alone (absent under auto-approve). First call = preview only; nothing is queued.
            preview = self._launch_preview(title, description, agent_id)
            if flow:
                preview["flow"] = flow
            files_hint = ""
            if files:
                preview.update(self._files_preview(files, (preview["agent"].get("runtime") or {}).get("kind"), preview.get("workspace_id")))
                preview["will_happen"] = ["record_locally", "upload_files_to_multica", *preview["will_happen"][1:]]
                files_hint = (" List every file exactly as given (its full path, name, size, sha256) and say they go to Multica only after the user confirms and "
                              "that the app cannot delete them afterwards (files_note); pass the same files in both calls.")
                if "files_warning" in preview:
                    warnings = [*warnings, "attachments_not_visible_on_agentcore"]
                    files_hint += " files_warning: tell the user this agent cannot see the files."
            return {"ok": False, "error": "user_confirmation_required", "preview": preview,
                    "idempotency_key": key, "bot_slug": slug or None, "warnings": warnings,
                    "hint": "Nothing was sent. Show the user this preview (workspace, agent and where it runs, title, description, "
                            "what will happen), end with [OPTIONS: ...] so they can confirm, then call launch_task again with the "
                            "same arguments (bot_slug included) and user_confirmed=true." + files_hint + slug_hint}
        request = {"idempotency_key": key, "local_step_id": step, "title": title, "description": description,
                   "agent_id": agent_id, "bot_slug": slug, "session_label": self.session_label, "user_confirmed": True}
        if files:
            request["stage_ids"] = [item["stage_id"] for item in files]
        if parent_ref:
            request["parent_ref"] = parent_ref
        if flow_title:
            request["flow_title"] = flow_title
        result = self._queued("launch", request)
        result.update(idempotency_key=key, bot_slug=slug or None)
        if files and not result.get("duplicate"):  # a duplicate is the earlier hand-off: these files did not go with it
            result["files"] = [{key_: item[key_] for key_ in ("path", "name", "size", "sha256")} for item in files]
        if files:
            if ((self._board()[2].get(agent_id) or {}).get("runtime") or {}).get("kind") == "agentcore":
                warnings = [*warnings, "attachments_not_visible_on_agentcore"]
        if warnings:
            result["warnings"] = warnings
        if result.get("ok") and result.get("state") == "failed":
            # 0.4.3 (PX-5 / C-2): the route answered, but Multica refused the issue. Nothing was handed off; say so.
            why = result.get("error")
            if why in (bridge.INTERRUPTED_BEFORE_ISSUE, "create_outcome_unknown"):  # #65 review N-1: Multica refused nothing
                result.update(ok=False, error="launch_failed", reason_code=why, ref=str(result["correlation_id"]), hint=(
                    "Nothing was handed off: the hand-off was interrupted while its files were uploading, before the issue was created. No "
                    "issue exists, so the user need not look for one in Multica. " if why == bridge.INTERRUPTED_BEFORE_ISSUE else
                    "The hand-off was interrupted and the app does not know whether the issue was created. Ask the user to look in Multica "
                    "first. ") + "Calling again with the same arguments returns this same failed hand-off: to try again, after the user "
                    "agrees, pass a new idempotency_key.")
                return result
            code = f"create_issue_{why or 'failed'}"
            same_title = result.get("error") == "duplicate_title"
            result.update(ok=False, error="launch_failed", reason_code=code, hint=(
                "Nothing was handed off: Multica refused to create the issue (" + code + "). Tell the user exactly that. " +
                ("Multica already has an issue with this title: ask the user for a different title, then preview again with it."
                 if same_title else "Calling again with the same arguments returns this same failed hand-off; change the title "
                 "(or pass a new idempotency_key) to try again, after the user agrees.")))
            if result.get("correlation_id"):
                result["ref"] = str(result["correlation_id"])
            return result
        if result.get("ok") and result.get("correlation_id"):
            ref = str(result["correlation_id"])
            result["ref"] = ref
            result["link"] = agent_tools.task_link(ref)
            result["task"] = self._card(ref=ref)[2]
            if result.get("state") != "issue_created":
                result["next"] = "Tell the user it was handed off (title, agent, link). Follow it with get_task(ref) or list_needs_user later; do not loop."
            else:  # the issue exists but assigning the agent failed; the backend retries on its next syncs, then fails it (0.4.4, U-4)
                result["next"] = ("The Multica issue was created but the agent is not assigned yet (" + str(result.get("error") or "pending") +
                                  f"); the app retries on its next syncs, up to {bridge.ASSIGN_MAX_ATTEMPTS} times, then marks it failed. "
                                  "Tell the user it is not running yet, and check get_task(ref) later.")
            owner = self._owner_fix(result["task"]) if result.get("task") else None
            if owner:  # live finding #1: handed off, but no Bot owns it; say so in the answer itself, not only in the preview
                result["owner"] = owner
                result["next"] += (" No Bot owns this task (bot_slug_unknown): tell the user it will not wake you or show on your "
                                   "Dashboard, and follow owner.hint to fix it.")
        return _fit_task(result)  # a repeated call returns the card of a task that may have had many rounds since

    def _launch_preview(self, title: str, description: str, agent_id: str) -> dict[str, Any]:
        board, _, agents = self._board()
        conn = board["connection"]
        agent = agents.get(agent_id) or {}
        return {"workspace_id": conn.get("workspace_id"), "multica_url": conn.get("multica_url"), "signed_in_as": conn.get("me_name"),
                "agent": {"id": agent_id, "name": agent.get("name"), "known": bool(agent), "model": agent.get("model"),
                          "runtime": agent.get("runtime")},
                "title": title, "description": description,
                "will_happen": ["record_locally", "create_multica_issue", "assign_to_agent", "agent_runs_on_its_runtime"],
                "connection": conn.get("status")}

    def list_tasks(self, args: dict[str, Any]) -> dict[str, Any]:
        limit = int(args.get("limit") or 20)
        board, _, _ = self._board()
        cards = board["tasks"]
        if args.get("open_only"):
            cards = [card for card in cards if not card["terminal"] or card["needs_user"]]
        flow_id = str(args.get("flow_id") or "")
        if flow_id:  # 0.4.6: the steps of one flow, in hand-off order; a task outside any flow is its own flow_id
            cards = sorted((card for card in cards if (card["flow"] or {}).get("id", card["ref"]) == flow_id),
                           key=lambda card: (card["flow"] or {}).get("step") or 1)
        offset = max(0, int(args.get("offset") or 0))
        page = cards[offset:offset + max(1, min(limit, 50))]
        # live finding #7: the same integrations GET /api/board has (status codes only, never a token), so a Bot can check
        # whether notifications, wake-ups and its Dashboard are approved
        out = {"ok": True, "connection": board["connection"], "counts": board["counts"], "tasks": [], "total": len(cards),
               "integrations": board["integrations"]}
        unowned = [card["ref"] for card in page if (card.get("launched_by") or {}).get("via") == "unknown"]
        if unowned:  # live finding #1
            out.update(warnings=["bot_slug_unknown"], unowned_refs=unowned,
                       owner_hint="No Bot owns these tasks (no bot_slug when they were handed off): they never wake a Bot or show "
                                  "on a Dashboard. get_task(ref) on one says how to record its owner.")
        if offset:  # also on the last page, where nothing else would say it (PR #68 review B1)
            out["page_note"] = ("Pages go by position. If any task changed since the page before (you or the user acted on one, a run ended), tasks that "
                                f"still wait may be on neither page: {FIRST_PAGE_AGAIN} before you tell the user this is everything. "
                                "The same total does not prove that nothing changed.")

        def answer(shown: list[dict[str, Any]]) -> dict[str, Any]:
            notes = {}
            short = sum("shortened" in card for card in shown)
            if short:
                notes["shortened"] = {"count": short, "hint": "The cards of this many tasks are too long to list whole: card.shortened names the "
                                                              "fields left out or cut, and by how many characters. get_task(ref) shows them."}
            after = cards[offset + len(shown):]
            if after:
                notes["not_listed"] = {"count": len(after), "needs_user": sum(bool(card["needs_user"]) for card in after), "next_offset": offset + len(shown),
                                       "hint": "This is not every task. Before you act on any, call list_tasks again with offset=next_offset (and the same other "
                                               "arguments) for the next ones. Pages go by position: once a task changed (confirmed, let go, finished), "
                                               f"{FIRST_PAGE_AGAIN}, or tasks that still wait are skipped."}
            return {"ok": True, **notes, **out, "tasks": shown}

        whole = answer(page)
        return whole if _size(whole) <= MAX_RESULT_CHARS else answer(_fit_list(page, MAX_RESULT_CHARS - NOTE_ROOM - _size(out)))

    def get_task(self, args: dict[str, Any]) -> dict[str, Any]:
        keys = {k: str(args.get(k) or "") for k in ("ref", "task_id", "issue_identifier")}
        if not any(keys.values()):
            raise ValueError("pass ref, task_id or issue_identifier")
        board, _, card = self._card(**keys)
        if card is None:
            return {"ok": False, "error": "not_found", "connection": board["connection"],
                    "hint": "Unknown to this app (task ids resolve only while Multica data is live)."}
        out: dict[str, Any] = {"ok": True, "connection": board["connection"], "task": card, "next": agent_tools.next_step(card),
                               "integrations": board["integrations"]}  # live finding #7
        owner = self._owner_fix(card)
        if owner:  # live finding #1
            out.update(warnings=["bot_slug_unknown"], owner=owner)
        if not card["terminal"]:
            out["watch"] = {
                "advice": "Not terminal yet. Do not poll in a loop: end your turn and re-check later with a Kiro Crew monitor or a one-shot cron that calls get_task (see the babysit skill). If the owner allowed it, the app also wakes this Bot when the task needs the user.",
                "check_with": {"tool": "get_task", "arguments": {"ref": card["ref"]}}, "suggested_interval_s": 120}
        return _fit_task(out, max(0, int(args.get("history_offset") or 0)))

    def list_needs_user(self, _args: dict[str, Any]) -> dict[str, Any]:
        board, _, _ = self._board()
        needs = list(board["needs_you"])
        out = {"ok": True, "connection": board["connection"], "needs_you": needs,
               "hint": "Tell the user each item in their words. Act on one only after the user agrees, passing user_confirmed=true." if needs else "Nothing needs the user right now."}
        if _size(out) <= MAX_RESULT_CHARS:
            return out
        while needs and _size(out) > MAX_RESULT_CHARS - NOTE_ROOM:
            needs.pop()
        out["not_listed"] = {"count": len(board["needs_you"]) - len(needs),
                             "hint": "More items wait on the user than fit here. list_tasks(open_only=true) lists every such task, page by page "
                                     "(offset); each card has its needs_user. Read every page before you act on any; once a task changed, "
                                     f"{FIRST_PAGE_AGAIN}."}
        return out

    def confirm_result(self, args: dict[str, Any]) -> dict[str, Any]:
        refused = self._consent(args, "Confirming a result")
        if refused:
            return refused
        ref, local_ref = str(args.get("ref") or ""), str(args.get("local_ref") or "")
        final_task_id = str(args.get("final_task_id") or "")
        if not final_task_id:
            # 0.4.3 (PX-1): the result the board itself asks to confirm, never an older one a rerun superseded
            _, _, card = self._card(ref=ref)
            need = next((n for n in (card or {}).get("needs_user") or [] if n["kind"] == "confirm_result"), None)
            pickup = (card or {}).get("bot_pickup") or {}
            # 0.4.4 (U-3): the user confirmed on the App page; this call claims the pick-up for the Bot, once
            final_task_id = (need or {}).get("final_task_id") or (pickup.get("final_task_id") if pickup.get("state") == "pending" else "")
            if not final_task_id:
                return {"ok": False, "error": "nothing_to_confirm", "hint": "No finished result waits for confirmation on this task."}
        return self._queued("ack", {"correlation_id": ref, "final_task_id": final_task_id, "local_ref": local_ref, "user_confirmed": True})

    def cancel_task(self, args: dict[str, Any]) -> dict[str, Any]:
        refused = self._consent(args, "Cancel")
        if refused:
            return refused
        return self._queued("cancel", {"task_id": self._task_id_for(args), "user_confirmed": True})

    def dismiss_task(self, args: dict[str, Any]) -> dict[str, Any]:
        """「不再处理」 for a failed task, 「放弃（不接回）」 (abandon) for a result waiting for confirmation: one local mark."""
        ref = str(args.get("ref") or "")
        if args.get("user_confirmed") is not True:
            _, _, card = self._card(ref=ref)
            action = next((a for a in (card or {}).get("actions") or [] if a in ("dismiss", "abandon")), None)
            return {"ok": False, "error": "user_confirmation_required",
                    "hint": "Letting a task go needs the user's explicit agreement in this conversation. Show them the preview, "
                            "ask, then call again with user_confirmed=true. Nothing was done.",
                    "preview": {"ref": (card or {}).get("ref"), "title": (card or {}).get("title"), "status_code": (card or {}).get("status_code"),
                                "action": action,  # None: this task cannot be let go (only failed, or a result waiting for confirmation)
                                "will_happen": ["local_mark_only", "nothing_written_to_multica", "leaves_needs_you", "moves_to_ended"]
                                + (["result_never_picked_up"] if action == "abandon" else [])}}
        return self._queued("dismiss", {"ref": ref, "user_confirmed": True})

    def rerun_task(self, args: dict[str, Any]) -> dict[str, Any]:
        task_id = self._task_id_for(args)
        _, entry, card = self._card(ref=str(args.get("ref") or ""), task_id=task_id)
        warnings = agent_tools.rerun_warnings(entry) if entry else []
        if entry and task_id and any(t.get("id") == task_id and agent_tools.role_of(t, entry) == "collaborator" for t in entry.get("tasks") or []):
            # #51 review: the preview answers what the confirmed call (bridge._launch_for_task) answers first
            return {"ok": False, "error": "not_assignee_task", "hint": "This run belongs to another agent on the same issue; only the agent the task was handed to can be rerun from the app. Nothing was done."}
        blocked = agent_tools.rerun_blocked_of(entry) if entry else None
        if blocked and args.get("user_confirmed") is not True:
            # 0.5.1: no preview to agree to; a confirmed call is refused the same way by the backend (bridge.rerun)
            return {"ok": False, "error": blocked, "hint": agent_tools.RERUN_WHILE_COLLABORATING + " Tell the user this. Nothing was done."}
        if args.get("user_confirmed") is not True:
            hint = "Rerun needs the user's explicit agreement in this conversation. Ask them, then call again with user_confirmed=true. Nothing was done."
            if warnings:
                hint += " rerun_after_delivery: " + agent_tools.RERUN_AFTER_DELIVERY + " Tell the user this before they decide."
            return {"ok": False, "error": "user_confirmation_required", "warnings": warnings, "hint": hint,
                    "preview": {"ref": (card or {}).get("ref"), "title": (card or {}).get("title"), "task_id": task_id or None,
                                "status_code": (card or {}).get("status_code"), "attempts": len((card or {}).get("attempts") or []),
                                "will_happen": ["cancel_if_still_running", "mark_old_attempt_superseded", "multica_reruns_the_same_issue"]}}
        result = self._queued("rerun", {"task_id": task_id, "user_confirmed": True})
        if warnings:
            result["warnings"] = warnings
        return result

    def add_feedback(self, args: dict[str, Any]) -> dict[str, Any]:
        """0.4.10 「提意见继续」: the user's own words to the step's assigned agent, as a comment posted as the user. The
        confirmed call names the round its preview showed (final_task_id), so one yes from the user starts one round: the
        same call repeated after that round is refused, while the same words after a new preview are sent."""
        ref, text = str(args.get("ref") or ""), args.get("text")
        board, _, card = self._card(ref=ref)
        if not card:
            return {"ok": False, "error": "unknown_task", "hint": "No task with this ref."}
        fb = card.get("feedback") or {}
        problem = feedback_text_problem(text) if isinstance(text, str) else "feedback_empty"
        blocked = problem or (None if fb.get("available") else fb.get("reason") or "feedback_not_now")
        confirmed = args.get("user_confirmed") is True and not blocked
        asked = str(args.get("final_task_id") or "")
        if confirmed and asked != fb["final_task_id"]:
            return {"ok": False, "error": "feedback_stale" if asked else "final_task_id_required",
                    "hint": (STALE_ROUND if asked else "Nothing was sent. The confirming call must pass the preview's final_task_id.") + PREVIEW_AGAIN}
        files, refused = self._files(args.get("files"), confirmed=confirmed) if not blocked else ([], None)
        if refused:
            return refused
        runtime_kind = (card.get("agent") or {}).get("runtime_kind")
        if not confirmed:
            preview = {"ref": card["ref"], "title": card["title"], "to_agent": (card.get("agent") or {}).get("name"),
                       "issue": (card.get("multica") or {}).get("identifier"), "next_round": (fb.get("rounds_used") or 0) + 2,  # the number its card will show; round 1 is the hand-off
                       "final_task_id": None if blocked else fb.get("final_task_id"), "blocked_reason": blocked,
                       "many_tasks": fb.get("many_tasks"),
                       "will_happen": ["post_comment_as_you", "mention_assignee", "new_run_costs_model_calls",
                                       "current_result_retired", "comment_cannot_be_unsent"]}
            hint = "Nothing was sent." + ("" if blocked else " Show the user this preview with their own words and call again "
                                          "with user_confirmed=true and this preview's final_task_id only after they agree.")
            if files:
                preview.update(self._files_preview(files, runtime_kind, board["connection"].get("workspace_id")))
                preview["will_happen"] = ["upload_files_to_multica", *preview["will_happen"], "files_cannot_be_deleted_by_app"]
                hint += " List every file exactly as given (its full path, name, size, sha256); pass the same files in both calls."
                if "files_warning" in preview:
                    hint += " files_warning: tell the user this agent cannot see the files."
            return {"ok": False, "error": blocked or "user_confirmation_required", "hint": hint, "preview": preview}
        request = {"ref": card["ref"], "final_task_id": asked, "text": text, "user_confirmed": True}
        if files:
            request["stage_ids"] = [item["stage_id"] for item in files]
        result = self._queued("feedback", request)
        if result.get("error") == "feedback_stale":  # the task moved on between the check above and the backend's own
            result["hint"] = STALE_ROUND + PREVIEW_AGAIN
        if files and runtime_kind == "agentcore":
            result["warnings"] = ["attachments_not_visible_on_agentcore"]
        return result


_REF = {"type": "string", "maxLength": 64, "description": "The task's ref from launch_task / list_tasks"}
_TASK_ID = {"type": "string", "maxLength": 64, "description": "Optional Multica task id; defaults to the task the ref's result belongs to"}
_CONFIRMED = {"type": "boolean", "description": "true only after the user agreed to this action in this conversation"}
_FILES = {"type": "array", "maxItems": 5, "items": {"type": "string", "maxLength": 4096},
          "description": "Optional: absolute local paths of files to attach (at most 5, 20 MiB each, 50 MiB together; pdf, png, "
                         "jpg/jpeg, gif, webp, docx, xlsx, pptx, txt, md, csv, tsv, json, yaml/yml, log; never html, svg, scripts, "
                         "executables or archives; no symlinks, nothing hidden such as ~/.ssh or ~/.aws). Attach only files the "
                         "user asked for; never copy a file out of a hidden or sensitive folder to attach it. The preview call "
                         "checks and stages them locally and lists each resolved path, name, size and sha256; they "
                         "go to Multica only with the confirmed call, which must pass the same files unchanged. The app cannot "
                         "delete them afterwards (only the Multica web page can). An agent on AgentCore cannot see them."}
TOOLS: list[dict[str, Any]] = [
    {"name": "list_agents", "description": "List the Multica agents this app can hand a step to (live, via the app backend): name, owner, mine, shared, runtime state. " + SKILL_HINT,
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}},
    {"name": "launch_task", "description": "Hand one step to a Multica agent: records it locally first, creates one Multica issue assigned to that agent. Two steps: without user_confirmed it only returns a preview (workspace, agent and its runtime, title, description, what will happen) and sends nothing; show it to the user and call again with user_confirmed=true only after they confirm. Idempotent: the same caller with the same title/description/agent (or the same idempotency_key) never creates a second issue. No @mentions allowed. Returns ref, link and the task card. Multi-step flow: when this step continues an earlier hand-off (you checked step 1's result locally and now hand off step 2), pass parent_ref = that step's ref, so the app shows both as one flow (task.flow: step n of the flow); leave it out for a first or standalone step. An unknown parent_ref fails with unknown_parent_ref and sends nothing.",
     "inputSchema": {"type": "object", "additionalProperties": False, "required": ["title", "agent_id"], "properties": {
         "user_confirmed": _CONFIRMED,
         "title": {"type": "string", "maxLength": 200}, "description": {"type": "string", "maxLength": 8000},
         "agent_id": {"type": "string", "maxLength": 64, "description": "An id from list_agents"},
         "idempotency_key": {"type": "string", "maxLength": 128, "description": "Optional; set a new one only to deliberately hand the same step off again"},
         "local_step_id": {"type": "string", "maxLength": 200, "description": "Optional: a short name for your own step that continues after the result comes back. Leave it out and the app records bot:<your slug>"},
         "bot_slug": {"type": "string", "maxLength": 64, "description": "Your own Bot slug (the part after 'member-' in your workspace name): the Bot that owns this task (launched-by, Dashboard, wake-ups). Pass it in both calls; it is inferred only in the Bot's own member-<slug> thread (also with a .memory-<store> suffix), never in a dashboard chat. Without it the answer carries warnings bot_slug_unknown and owner (what the task misses, how to fix it)"},
         "parent_ref": {"type": "string", "maxLength": 64, "description": "Optional: the ref (correlation_id, as launch_task / list_tasks return it; not the issue identifier) of the previous step of the same flow. The new task joins that step's flow. Pass it in both calls"},
         "flow_title": {"type": "string", "maxLength": 120, "description": "Optional: a short name for the whole flow, e.g. on its first step. A flow keeps the first name it was given: on a later step it only names a flow that has none yet"},
         "files": _FILES}}},
    {"name": "list_tasks", "description": "The task board: every hand-off as a task card (status_code, stage, result, needs_user, actions, timeline, flow) plus counts. Same derivation as the app page. flow is null for a standalone task, else {id, title, step, total_known, parent_ref, needs_user, steps[]}. integrations: whether notifications, Bot wake-ups and the Bot Dashboard are approved (items.<name>.status: ok, not_approved, bot_not_selected, rate_limited, error, unknown, unavailable; status codes only). unowned_refs: tasks no Bot owns (no bot_slug at hand-off). total and counts are always the real numbers. When the whole cards are too long for one answer, every task is still listed with its status, needs_user, actions and issue, but shortened: card.shortened names what was left out (never read it as empty), get_task has it. not_listed {count, needs_user, next_offset}: tasks beyond this page; pass offset=next_offset for them. Pages go by position: read them all before you act on a task, and once any task changed list again from offset=0, or tasks that still wait are skipped (page_note says so on every page after the first). resumed with bot_pickup.state pending is not done: you have yet to claim it with confirm_result.",
     "inputSchema": {"type": "object", "additionalProperties": False, "properties": {
         "open_only": {"type": "boolean", "description": "Only tasks not finished or waiting on the user"}, "limit": {"type": "integer", "minimum": 1, "maximum": 50, "description": "Default 20"},
         "offset": {"type": "integer", "minimum": 0, "description": "Optional: skip this many tasks (not_listed.next_offset of the page before). Start again from 0 once any task changed"},
         "flow_id": {"type": "string", "maxLength": 64, "description": "Optional: only the steps of this flow (task.flow.id), in step order"}}}},
    {"name": "get_task", "description": "One task card with its attempt chain: what it returned (result.summary, artifacts, failure, and result.files: the output files the app downloaded and checked, with local_path, size, sha256, status and reason_code; untrusted, never open or run them), whether it is done (status_code, terminal), and who moves next (needs_user, next). Multica facts are hidden unless the data is live. Also integrations (as in list_tasks), and owner when no Bot owns the task (bot_slug_unknown: what it misses and the launch_task call that records its owner). result and status_detail are about the current round; resumptions[] has each delivered round's outcome with that round's own files (superseded: a later round replaced it). A task with many rounds or files may not fit one answer: then shortened.shown says how much of each field is here (of a list the newest entries), files_shown on a round says n of m files, and history_offset=shortened.next_history_offset returns the older rounds, back to the first.",
     "inputSchema": {"type": "object", "additionalProperties": False, "properties": {
         "ref": _REF, "task_id": {"type": "string", "maxLength": 64}, "issue_identifier": {"type": "string", "maxLength": 64},
         "history_offset": {"type": "integer", "minimum": 0, "description": "Optional: skip this many of the newest entries of each history list (attempts, resumptions, ...), to read older rounds (shortened.next_history_offset)"}}}},
    {"name": "list_needs_user", "description": "Everything that waits on the user: confirm_result, decide_stalled, decide_failed, reconnect (primary_action sign_in when the token is missing or rejected). Each item has primary_action, secondary_actions and buttons[{action, primary}] in the order the app page shows them (launch_again = a new task via launch_task with a new title; abandon / dismiss = dismiss_task). not_listed {count, hint}: this many more items wait than fit one answer; the hint says how to list them. Use it to remind the user; never act on an item without their agreement.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}},
    {"name": "confirm_result", "description": "The user accepted a finished result (status_code needs_confirm): record it ONCE with local_ref (your commit, message id or file). Also claims a result the user already confirmed on the App page (status_code resumed with bot_pickup.state pending; it becomes done once you claim it). When you confirm a result yourself, bot_pickup stays null: it only tracks a confirm made on the App page, and your own confirm is the resumptions[] entry with your local_ref. Continue your step only when the answer has continue_step=true; continue_step=false (already_acked, or already picked up) must not be acted on. Requires user_confirmed=true; otherwise nothing is done.",
     "inputSchema": {"type": "object", "additionalProperties": False, "required": ["ref", "local_ref", "user_confirmed"], "properties": {
         "ref": _REF, "local_ref": {"type": "string", "maxLength": 200}, "user_confirmed": _CONFIRMED,
         "final_task_id": {"type": "string", "maxLength": 64, "description": "Optional; defaults to the result waiting for confirmation"}}}},
    {"name": "cancel_task", "description": "Cancel a task of a launch made by this app that Multica still runs, queues, retries or lost (running, queued, retrying, stalled): Multica really stops it. Requires user_confirmed=true; otherwise nothing is done. A cancelled task never resumes. Only the agent the task was handed to: another agent's run on the same issue (attempts[].role collaborator) answers not_assignee_task. While collaborating (the assignee's round is completed and another agent on the issue still runs) it answers task_finished and nothing is marked: that task offers no cancel and its result stays.",
     "inputSchema": {"type": "object", "additionalProperties": False, "required": ["user_confirmed"], "properties": {
         "ref": _REF, "task_id": _TASK_ID, "user_confirmed": _CONFIRMED}}},
    {"name": "dismiss_task", "description": "Let a task go, a local mark only (nothing is written to Multica): 「不再处理」 (action dismiss) for status_code failed, or for running with reason_code feedback_waiting (the feedback was sent and the next round has not started: the app stops following it), 「放弃（不接回）」 (action abandon) for a result waiting for confirmation (needs_confirm): it is never picked up and moves to ended (status_code abandoned). The task leaves needs_you. Without user_confirmed it returns a preview and does nothing; call again with user_confirmed=true only after the user agrees.",
     "inputSchema": {"type": "object", "additionalProperties": False, "required": ["ref", "user_confirmed"], "properties": {
         "ref": _REF, "user_confirmed": _CONFIRMED}}},
    {"name": "rerun_task", "description": "Rerun a task of a launch made by this app (cancels it first if still active; the old attempt is marked superseded). Multica runs the SAME issue again and the agent reads its history, so after a delivery it may only say it is already done: for new or changed work after a delivery, hand off a new task with launch_task, not a rerun. Without user_confirmed it returns a preview with warnings (rerun_after_delivery) and does nothing; call again with user_confirmed=true only after the user agrees. Only the agent the task was handed to: another agent's run answers not_assignee_task. While another agent on the same issue still runs (collaborating, e.g. reviewing the delivered round) it answers rerun_while_collaborating and nothing is done: wait for that run to end, or hand off a new task.",
     "inputSchema": {"type": "object", "additionalProperties": False, "required": ["user_confirmed"], "properties": {
         "ref": _REF, "task_id": _TASK_ID, "user_confirmed": _CONFIRMED}}},
    {"name": "add_feedback", "description": "「提意见继续」 (continue with feedback): send the USER'S OWN words to the agent the task was handed to, so it runs one more round on the same issue from its previous result. Only for status_code needs_confirm, or failed and not let go (task.feedback.available). There is no limit on the rounds; one piece of feedback at a time, and none while a round still runs. The app posts one top-level comment in Multica AS THE USER, starting with its own mention of that agent; the text must not contain any @ or mention, nor start with /note. Never write the feedback yourself and never pass an agent's words as the user's: ask the user what to tell the agent. Without user_confirmed it only returns a preview (to_agent, next_round: the number of the round this starts, round 1 being the hand-off, will_happen: posted as the user, the agent runs again and that costs model calls, the current result can no longer be confirmed, the comment cannot be unsent) and sends nothing; show it with the user's words and call again with user_confirmed=true and the preview's final_task_id only after they agree. One preview and one yes start one round: without that id (final_task_id_required), or once the task has moved on (feedback_stale), nothing is sent; preview again and ask again, even for the same words. Afterwards only the next round's result can be confirmed; there is no continue_step here: your own step continues when you confirm that next result.",
     "inputSchema": {"type": "object", "additionalProperties": False, "required": ["ref", "text", "user_confirmed"], "properties": {
         "ref": _REF, "text": {"type": "string", "maxLength": 4000, "description": "The user's own feedback, in their words"},
         "final_task_id": {"type": "string", "maxLength": 64, "description": "Required with user_confirmed=true: preview.final_task_id of the preview the user agreed to. Leave it out of the preview call"},
         "user_confirmed": _CONFIRMED, "files": _FILES}}},
]
TOOL_NAMES = {tool["name"] for tool in TOOLS}


def _text(payload: dict[str, Any], is_error: bool = False) -> dict[str, Any]:
    text = json.dumps(payload, ensure_ascii=False)
    if len(text) > MAX_RESULT_CHARS:
        text = json.dumps({"ok": False, "error": "result_too_large"})
    return {"content": [{"type": "text", "text": text}], "isError": is_error}


def handle(request: dict[str, Any], tools: Callable[[], Tools]) -> dict[str, Any] | None:
    method, req_id = request.get("method"), request.get("id")
    if req_id is None:
        return None  # notification (e.g. notifications/initialized)
    if method == "initialize":
        result: dict[str, Any] = {"protocolVersion": PROTOCOL_VERSION, "capabilities": {"tools": {}}, "serverInfo": SERVER_INFO}
    elif method == "ping":
        result = {}
    elif method == "tools/list":
        result = {"tools": TOOLS}
    elif method == "tools/call":
        params = request.get("params") or {}
        name, args = params.get("name"), params.get("arguments") or {}
        if name not in TOOL_NAMES or not isinstance(args, dict):
            return {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32602, "message": "unknown tool or bad arguments"}}
        try:
            payload = getattr(tools(), name)(args)
            result = _text(payload, is_error=not payload.get("ok", True))
        except (ValueError, TypeError) as exc:
            result = _text({"ok": False, "error": "invalid_arguments", "detail": str(exc)[:200]}, True)
        except Exception as exc:  # noqa: BLE001 - never kill the server on one call
            result = _text({"ok": False, "error": f"internal_{type(exc).__name__}"}, True)
    else:
        return {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": "method not found"}}
    return {"jsonrpc": "2.0", "id": req_id, "result": result}


def main() -> None:
    cached: list[Tools] = []

    def tools() -> Tools:  # opened lazily so initialize/tools/list work before the app has data
        if not cached:
            cached.append(Tools(Bridge(Store(data_dir() / "bridge.sqlite3")), session_label=os.environ.get("KIROCREW_SESSION_LABEL", "")))
        return cached[0]

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            request = json.loads(line)
            response = handle(request, tools) if isinstance(request, dict) else None
        except json.JSONDecodeError:
            response = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "parse error"}}
        if response is not None:
            sys.stdout.write(json.dumps(response, ensure_ascii=False) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
