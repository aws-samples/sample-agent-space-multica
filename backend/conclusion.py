# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""ATTEMPT-RESULT parsing (REQ-GP-03, M10).

Same wire format as the P0 parser (kept in the development repository), plus:
- an optional integer ``schema_version``; absent means 1 (the P0-proven launcher format).
  Any other version fails closed (``unknown_schema_version``).
- schema 2 (0.4.1): ``commit_sha`` and ``branch`` become optional and ``files`` is added
  (``[{name, sha256, size}]``, the files the agent attached to its comment). A v2 line with
  neither is a text-only result (conductor ruling: needs_confirm / text_only, decided in
  agent_tools). v1 parses exactly as before.
- ``attempt_id`` must equal the Multica task id the result belongs to.
- the comment channel only accepts comments whose ``source_task_id`` equals the task id.
"""
from __future__ import annotations

import json
import re
from typing import Any

PREFIX = "ATTEMPT-RESULT "
SHA_RE = re.compile(r"^[0-9a-f]{40}$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
REQUIRED = ("attempt_id", "fencing_token", "epoch", "commit_sha", "branch")
#: v2 asks the agent only for what it can know: attempt_id is $MULTICA_TASK_ID. fencing_token and epoch were launcher
#: values (the P0 stub wrote 1/1); a real Multica agent has no source for them, so v2 makes them optional (null when
#: absent). Nothing in the app reads them beyond this parser.
REQUIRED_V2 = ("attempt_id",)
SUPPORTED_SCHEMA_VERSIONS = frozenset({1, 2})
MAX_LINE = 4096
MAX_FILES = 16


class ConclusionError(ValueError):
    def __init__(self, code: str, detail: str = "") -> None:
        super().__init__(f"{code}: {detail}" if detail else code)
        self.code = code


def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def parse_line(line: str, task_id: str) -> dict[str, Any]:
    if len(line) > MAX_LINE:
        raise ConclusionError("line_too_long")
    if not line.startswith(PREFIX):
        raise ConclusionError("no_attempt_result", "last line does not start with ATTEMPT-RESULT")
    try:
        record = json.loads(line[len(PREFIX):])
    except json.JSONDecodeError as exc:
        raise ConclusionError("invalid_json", exc.msg) from exc
    if not isinstance(record, dict):
        raise ConclusionError("invalid_json", "not an object")
    version = record.get("schema_version", 1)
    if not _is_int(version) or version not in SUPPORTED_SCHEMA_VERSIONS:
        raise ConclusionError("unknown_schema_version", repr(version)[:40])
    missing = [key for key in (REQUIRED if version == 1 else REQUIRED_V2) if key not in record]
    if missing:
        raise ConclusionError("missing_fields", ",".join(missing))
    if not isinstance(record["attempt_id"], str) or not record["attempt_id"]:
        raise ConclusionError("invalid_field", "attempt_id")
    for key in ("fencing_token", "epoch"):
        if (version == 1 or record.get(key) is not None) and not _is_int(record.get(key)):
            raise ConclusionError("invalid_field", "fencing_token/epoch")
    files = _files(record.get("files")) if version == 2 else []
    has_commit = version == 1 or record.get("commit_sha") is not None or record.get("branch") is not None
    if has_commit:  # v1 always; v2 when it names a commit at all, then both fields must be valid
        if not isinstance(record.get("commit_sha"), str) or not SHA_RE.fullmatch(record["commit_sha"]):
            raise ConclusionError("no_sha", "commit_sha must be 40 lowercase hex")
        if not isinstance(record.get("branch"), str) or not record["branch"]:
            raise ConclusionError("invalid_field", "branch")
    if record["attempt_id"] != task_id:
        raise ConclusionError("attempt_id_mismatch")
    out = {
        "schema_version": version,
        "attempt_id": record["attempt_id"],
        "commit_sha": record["commit_sha"] if has_commit else None,
        "branch": record["branch"][:256] if has_commit else None,
        "fencing_token": record.get("fencing_token"),
        "epoch": record.get("epoch"),
    }
    if version == 2:
        out["files"] = files
    return out


def _files(value: Any) -> list[dict[str, Any]]:
    """files[] shape only. Names are kept as written: a name with a path is rejected per file by the
    artifact stage (reason_code name_has_path), so the task lands on needs_confirm instead of failing."""
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > MAX_FILES:
        raise ConclusionError("invalid_files", f"files must be a list of at most {MAX_FILES}")
    out, seen = [], set()
    for item in value:
        if not isinstance(item, dict):
            raise ConclusionError("invalid_files", "each file is an object")
        name, sha, size = item.get("name"), item.get("sha256"), item.get("size")
        if not isinstance(name, str) or not 0 < len(name) <= 255:
            raise ConclusionError("invalid_files", "name")
        if not isinstance(sha, str) or not SHA256_RE.fullmatch(sha):
            raise ConclusionError("invalid_files", "sha256 must be 64 lowercase hex")
        if not _is_int(size) or size < 0:
            raise ConclusionError("invalid_files", "size must be a non-negative integer")
        if name in seen:
            raise ConclusionError("invalid_files", "duplicate name")
        seen.add(name)
        out.append({"name": name, "sha256": sha, "size": size})
    return out


def last_nonempty_line(text: str) -> str:
    for line in reversed(text.splitlines()):
        if line.strip():
            return line.strip()
    raise ConclusionError("no_attempt_result", "channel is empty")


def from_output(result: Any, task_id: str) -> dict[str, Any]:
    output = result.get("output") if isinstance(result, dict) else None
    if not isinstance(output, str):
        raise ConclusionError("no_attempt_result", "task result has no output (missing or restricted)")
    return parse_line(last_nonempty_line(output), task_id)


def from_comments(comments: Any, task_id: str) -> dict[str, Any]:
    if not isinstance(comments, list):
        raise ConclusionError("no_attempt_result", "comments unavailable")
    last_error: ConclusionError | None = None
    for comment in reversed(comments):
        if not isinstance(comment, dict) or comment.get("source_task_id") != task_id:
            continue  # REQ-GP-03: only comments bound to this task count
        content = comment.get("content")
        if not isinstance(content, str):
            continue
        try:
            return parse_line(last_nonempty_line(content), task_id)
        except ConclusionError as exc:
            last_error = exc
    if last_error and last_error.code != "no_attempt_result":
        raise last_error  # a bound comment did carry a result line, and it is malformed: fail closed with its own code
    raise ConclusionError("no_attempt_result", "no comment with matching source_task_id carries ATTEMPT-RESULT")


def claimed_attempt(task: dict[str, Any], comments: Any) -> dict[str, Any] | None:
    """0.5.1 (LIVE-50): the attempt id THE result line of this task claims, when that line is well formed in every other way.
    THE result line is the one resolve() would judge: the last line of the task's own output when it is a result line, else
    the last line of the NEWEST comment bound to the task (source_task_id) that ends with one. Only that one line counts: when
    it is malformed apart from the id, or names this task itself, the answer is None (fail closed); an older line is never
    looked at (#50 recheck B-1). Used only to recognise a feedback round whose agent copied the previous round's id; the
    caller decides what that means."""
    task_id = task.get("id")
    result = task.get("result")
    output = result.get("output") if isinstance(result, dict) else None
    line, where = _result_line(output), {"channel": "output_last_line", "comment_id": None, "created_at": None}
    if line is None and isinstance(comments, list):
        for comment in reversed(comments):  # newest first
            if isinstance(comment, dict) and comment.get("source_task_id") == task_id:
                line = _result_line(comment.get("content"))
                if line is not None:
                    where = {"channel": "issue_comment", "comment_id": comment.get("id"), "created_at": comment.get("created_at")}
                    break
    if line is None:
        return None
    try:
        claimed = json.loads(line[len(PREFIX):]).get("attempt_id")
        if not isinstance(claimed, str) or not claimed or claimed == task_id:
            return None
        parse_line(line, claimed)  # every other field must be valid
    except (ConclusionError, ValueError, AttributeError):
        return None
    return {"attempt_id": claimed, **where}


def _result_line(text: Any) -> str | None:
    """The last non-empty line of a text when it is a result line (starts with ATTEMPT-RESULT), else None."""
    if not isinstance(text, str):
        return None
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    return lines[-1] if lines and lines[-1].startswith(PREFIX) else None


EXCERPT_CHARS = 1500  # a bounded excerpt, never the full transcript (REQ-UI-04 / S3 keep the cache small)


def _strip_result_line(text: str) -> str:
    lines = text.rstrip().splitlines()
    if lines and lines[-1].strip().startswith(PREFIX):
        lines = lines[:-1]
    return "\n".join(lines).strip()


def excerpt(task: dict[str, Any], comments: Any | None, *, prefer_comment: bool = False) -> dict[str, Any]:
    """The agent's own words for the result card: the task output (minus the ATTEMPT-RESULT line), else
    the newest comment bound to this task by source_task_id. Same channels and binding as resolve().
    prefer_comment: the bound comment first (a result without ATTEMPT-RESULT: the comment is what the agent wrote
    for the reader)."""
    task_id = task.get("id")
    result = task.get("result")
    output = result.get("output") if isinstance(result, dict) else None
    text, source, comment_id = None, None, None
    from_output = _strip_result_line(output) if isinstance(output, str) else ""
    if from_output and not prefer_comment:
        text, source = from_output, "output"
    elif isinstance(comments, list):
        for comment in reversed(comments):
            if isinstance(comment, dict) and comment.get("source_task_id") == task_id and isinstance(comment.get("content"), str):
                body = _strip_result_line(comment["content"])
                if body:
                    text, source = body, "issue_comment"
                    comment_id = str(comment.get("id") or "")[:64] or None
                    break
    if text is None and from_output:
        text, source = from_output, "output"
    pr_url = result.get("pr_url") if isinstance(result, dict) else None
    links = [pr_url[:500]] if isinstance(pr_url, str) and pr_url.startswith(("https://", "http://")) else []
    if text is None:
        reason = "restricted" if result is None and task.get("status") == "completed" else "no_text"
        return {"text": None, "source": None, "comment_id": None, "truncated": False, "reason": reason, "links": links}
    return {"text": text[:EXCERPT_CHARS], "source": source, "comment_id": comment_id, "truncated": len(text) > EXCERPT_CHARS,
            "reason": None, "links": links}


def resolve(task: dict[str, Any], comments: Any | None) -> dict[str, Any]:
    """Return {ok, channel, record | error}. Output channel first, then task-bound comments."""
    task_id = task["id"]
    try:
        return {"ok": True, "channel": "output_last_line", "record": from_output(task.get("result"), task_id)}
    except ConclusionError as output_error:
        if output_error.code == "unknown_schema_version":
            return {"ok": False, "channel": "output_last_line", "error": output_error.code}
        if comments is None:
            return {"ok": False, "channel": "output_last_line", "error": output_error.code}
        try:
            return {"ok": True, "channel": "issue_comment", "record": from_comments(comments, task_id)}
        except ConclusionError as comment_error:
            if comment_error.code == "no_attempt_result" and output_error.code != "no_attempt_result":
                # no result line in any bound comment: the malformed line in the output is the real answer
                return {"ok": False, "channel": "output_last_line", "error": output_error.code}
            return {"ok": False, "channel": "issue_comment", "error": comment_error.code}
