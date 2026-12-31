# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Minimal Multica v0.11.0 REST client used only by the app backend.

Write surface is an explicit allowlist (red line S8: the app never writes issue status; 0.4.10, "continue with
feedback": the one comment it may post is a top-level comment that starts with the single mention of the step's
assigned agent the app builds itself, and carries no other @mention; see check_write). Attachments phase 1: one
multipart upload of a file bound to nothing, then its id on the new issue or on that comment (and nothing else: no
attachment read, no delete).
Redirects are refused so the PAT is never forwarded to another origin. The one exception is the
read-only attachment download (0.4.1): it follows a single https redirect and sends the PAT only
back to Multica's own origin.
"""
from __future__ import annotations

import hashlib
import ipaddress
import json
import os
import re
import secrets
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Callable, Iterator, NamedTuple

# shortcut: an issue's comments and task runs come whole (Multica has no pages for them) and grow with every feedback round;
# past this the sync fails with response_too_large, for every task. Read one issue apart if that is ever reached.
MAX_RESPONSE_BYTES = 16 * 1024 * 1024
TIMEOUT_S = 10.0
ID_PATTERN = r"[0-9A-Za-z-]{1,64}"  # one Multica id shape for every module (0.4.4, K-4)
ATTACHMENT_IDS_MAX = 5  # attachments phase 1: at most this many files per hand-off or feedback (the user's ruling)

# (method, path regex, allowed body keys). Anything else raises before any network I/O.
WRITE_ALLOWLIST: tuple[tuple[str, re.Pattern[str], frozenset[str]], ...] = (
    # attachments phase 1: attachment_ids = files this app uploaded just before, for the new issue
    ("POST", re.compile(r"^/api/issues$"), frozenset({"title", "description", "attachment_ids"})),
    ("PUT", re.compile(rf"^/api/issues/{ID_PATTERN}$"), frozenset({"assignee_type", "assignee_id"})),
    ("POST", re.compile(rf"^/api/tasks/{ID_PATTERN}/cancel$"), frozenset()),
    ("POST", re.compile(rf"^/api/tasks/{ID_PATTERN}/rerun$"), frozenset()),
    # web sign-in only: exchange the browser JWT for a short-lived PAT (same call `multica login` makes)
    ("POST", re.compile(r"^/api/tokens$"), frozenset({"name", "expires_in_days"})),
    # 0.4.10 "continue with feedback": one top-level comment (no parent_id or steer); attachments phase 1: plus the files
    # this app uploaded just before, named again in the app's own reminder at the end of the content (check_write)
    ("POST", re.compile(rf"^/api/issues/{ID_PATTERN}/comments$"), frozenset({"content", "attachment_ids"})),
    # attachments phase 1: one multipart field, file. Never issue_id, comment_id, task_id or chat_session_id: the file is
    # bound only by the issue or comment call that names it
    ("POST", re.compile(r"^/api/upload-file$"), frozenset({"file"})),
)
PAT_DAYS = 30
MENTION_RE = re.compile(r"mention://|(?:^|[\s(\[])@[A-Za-z0-9_][\w.-]*", re.MULTILINE)
COMMENT_PATH_RE = re.compile(rf"^/api/issues/{ID_PATTERN}/comments$")
#: The only mention the app ever writes: the step's assigned agent, first, then a blank line, then the user's own words.
FEEDBACK_MENTION_RE = re.compile(rf"\[@[^\[\]()@\n]{{1,80}}\]\(mention://agent/{ID_PATTERN}\)\n\n")
NOTE_PREFIX = "/note"  # Multica v0.11.0 comment.go noteCommentPrefix: such a comment wakes nobody
FEEDBACK_MAX_CHARS = 4000  # the user's words; the app's reminder below does not count
#: 0.5.1 (LIVE-50): the app's own delivery reminder, after the user's words. A feedback round resumes the previous
#: round's session, and the agent may copy that round's attempt_id; the new run's id is not known when the comment is
#: posted, so the reminder names the old id not to reuse and the line format. No @, no mention: only plain text.
FEEDBACK_REMINDER = (
    "\n\n---\n(Agent Space) 这条评论会开始新的一次执行。交付时最后一行写这一次的结论行，attempt_id 用这一次的 $MULTICA_TASK_ID，"
    "不要沿用上一次的 {previous}。\n"
    "(Agent Space) This comment starts a NEW run. End your delivery with this run's result line, attempt_id = this run's "
    "$MULTICA_TASK_ID, not the previous run's {previous}: "
    '`ATTEMPT-RESULT {{"schema_version":2,"attempt_id":"<this run\'s $MULTICA_TASK_ID>","files":[{{"name":"<file>",'
    '"sha256":"<sha256>","size":<bytes>}}]}}` (no files: "files":[]).'
)
#: attachments phase 1: after the reminder, when the comment carries files, the app lists them and how to fetch them (the
#: agent's runtime does not download attachments by itself). One line per file: "- <attachment id> <file name>".
FEEDBACK_FILES_HEAD = (
    "\n(Agent Space) 这条评论附了文件。先用 `multica attachment download <附件 ID>` 把每个文件下载到工作目录，再处理：\n"
    "(Agent Space) Files are attached to this comment. Download each into the workdir first with "
    "`multica attachment download <attachment id>`:"
)
#: the characters a file name may carry here: what attachments.safe_name leaves (no newline, @, :, `, [, ], (, ), \, ", <, >)
FILE_NAME_PATTERN = r"[^\n@:`\[\]()\\\"<>]{1,200}"
_FILES_RE = rf"(?P<files>{re.escape(FEEDBACK_FILES_HEAD)}(?:\n- {ID_PATTERN} {FILE_NAME_PATTERN}){{1,{ATTACHMENT_IDS_MAX}}})?"
_FILE_LINE_RE = re.compile(rf"^- ({ID_PATTERN}) ", re.MULTILINE)
_REMINDER_PARTS = FEEDBACK_REMINDER.replace("{{", "{").replace("}}", "}").split("{previous}")
FEEDBACK_REMINDER_RE = re.compile(rf"{re.escape(_REMINDER_PARTS[0])}({ID_PATTERN}){re.escape(_REMINDER_PARTS[1])}\1"
                                  rf"{re.escape(_REMINDER_PARTS[2])}{_FILES_RE}\Z")


def feedback_reminder(previous_task_id: str, files: list[tuple[str, str]] | tuple[()] = ()) -> str:
    """The app's delivery reminder that ends a feedback comment (0.5.1), naming the round it continues from; with files
    (attachment id, name), followed by the list of them and the download command (attachments phase 1)."""
    if not re.fullmatch(ID_PATTERN, previous_task_id or ""):
        raise InputError("invalid_task", "the round the feedback continues from is not a Multica id")
    if len(files) > ATTACHMENT_IDS_MAX:
        raise InputError("attachment_too_many", f"at most {ATTACHMENT_IDS_MAX} files at once")
    for attachment_id, name in files:
        if not re.fullmatch(ID_PATTERN, attachment_id or "") or not re.fullmatch(FILE_NAME_PATTERN, name or ""):
            raise InputError("attachment_name_invalid", "an attachment id or file name has an unexpected shape")
    listing = FEEDBACK_FILES_HEAD + "".join(f"\n- {attachment_id} {name}" for attachment_id, name in files) if files else ""
    return FEEDBACK_REMINDER.format(previous=previous_task_id) + listing


def _check_attachment_ids(value: Any) -> list[str]:
    if not isinstance(value, list) or not 1 <= len(value) <= ATTACHMENT_IDS_MAX or len(set(value)) != len(value):
        raise ForbiddenWrite(f"attachment_ids must be 1-{ATTACHMENT_IDS_MAX} distinct Multica ids")
    if not all(isinstance(item, str) and re.fullmatch(ID_PATTERN, item) for item in value):
        raise ForbiddenWrite("attachment_ids must be Multica ids")
    return value


def feedback_words(content: str) -> str:
    """0.5.1: the user's own words in a feedback comment the app posted: without the app's mention before them and its
    delivery reminder after them. A comment edited in Multica keeps whatever no longer matches either part."""
    content = FEEDBACK_MENTION_RE.sub("", content, count=1) if FEEDBACK_MENTION_RE.match(content) else content
    reminder = FEEDBACK_REMINDER_RE.search(content)
    return (content[:reminder.start()] if reminder else content).strip()


def feedback_mention(agent_name: str, agent_id: str) -> str:
    """The mention prefix of a feedback comment, built by the app (never from the user's text)."""
    name = re.sub(r"[\[\]()@\n]", "", agent_name or "").strip()[:80] or "agent"
    if not re.fullmatch(ID_PATTERN, agent_id or ""):
        raise InputError("invalid_agent", "the assigned agent id is not a Multica id")
    return f"[@{name}](mention://agent/{agent_id})\n\n"


def feedback_text_problem(text: str) -> str | None:
    """Why the user's own feedback words cannot be sent, or None. Shared by check_write and the bridge."""
    if not isinstance(text, str) or not text.strip():
        return "feedback_empty"
    if len(text) > FEEDBACK_MAX_CHARS:
        return "feedback_too_long"
    if MENTION_RE.search(text):
        return "mention_not_allowed"
    if text.lstrip().lower().startswith(NOTE_PREFIX):
        return "feedback_note_prefix"
    return None


class MulticaError(Exception):
    def __init__(self, code: str, status: int | None = None, detail: str = "") -> None:
        super().__init__(f"{code} ({status})" if status else code)
        self.code = code
        self.status = status
        self.detail = detail[:300]


class InputError(ValueError):
    """A request the app refuses before any I/O. `code` is what the UI translates; the message is for logs."""
    def __init__(self, code: str, message: str = "") -> None:
        super().__init__(message or code)
        self.code = code


class NotFound(LookupError):
    def __init__(self, code: str, message: str = "") -> None:
        super().__init__(message or code)
        self.code = code


class ForbiddenWrite(AssertionError):
    pass


def check_write(method: str, path: str, body: dict[str, Any] | None) -> None:
    keys = set((body or {}).keys())
    if "status" in keys:
        raise ForbiddenWrite("red line S8: the app never writes issue status")
    for allowed_method, pattern, allowed_keys in WRITE_ALLOWLIST:
        if method == allowed_method and pattern.fullmatch(path):
            extra = keys - allowed_keys
            if extra:
                raise ForbiddenWrite(f"body keys not allowed for {method} {path}: {sorted(extra)}")
            attached = _check_attachment_ids((body or {})["attachment_ids"]) if "attachment_ids" in keys else []
            if COMMENT_PATH_RE.fullmatch(path):
                # the one comment the app writes: the app's own mention of the assigned agent, then the user's words
                content = (body or {}).get("content")
                head = FEEDBACK_MENTION_RE.match(content) if isinstance(content, str) else None
                if not head:
                    raise ForbiddenWrite("a comment must start with the app's single mention of the assigned agent")
                words = content[head.end():]
                tail = FEEDBACK_REMINDER_RE.search(words)  # the app's own reminder, exactly, at the very end (0.5.1)
                problem = feedback_text_problem(words[:tail.start()] if tail else words)
                if problem:
                    raise ForbiddenWrite(f"comment text refused: {problem}")
                listed = _FILE_LINE_RE.findall(tail.group("files") or "") if tail else []
                if listed != attached:  # the files the comment carries are exactly the ones its reminder names, in order
                    raise ForbiddenWrite("attachment_ids must match the files the app's reminder lists")
                return
            for value in (body or {}).values():
                if isinstance(value, str) and MENTION_RE.search(value):
                    raise ForbiddenWrite("text written to Multica must not contain an @mention")
            return
    raise ForbiddenWrite(f"write not allowlisted: {method} {path}")


def is_loopback_url(url: str) -> bool:
    """A URL whose host is this computer (localhost, 127.0.0.0/8, ::1): a port-forward to a self-hosted Multica."""
    host = urllib.parse.urlsplit((url or "").strip()).hostname or ""
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback  # nosemgrep: is-function-without-parentheses -- ipaddress exposes is_loopback as a property
    except ValueError:
        return False


def normalize_base_url(raw: str) -> str:
    """https:// anywhere, or http:// only to a loopback host (port-forward during live windows)."""
    value = (raw or "").strip().rstrip("/")
    parsed = urllib.parse.urlsplit(value)
    if parsed.scheme not in {"https", "http"} or not parsed.hostname:
        raise InputError("invalid_multica_url", "MulticaUrl must be an absolute http(s) URL")
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise InputError("invalid_multica_url", "MulticaUrl must not carry credentials, query or fragment")
    if parsed.path not in {"", "/"}:
        raise InputError("invalid_multica_url", "MulticaUrl must be the server origin, without a path")
    if parsed.scheme == "http" and not is_loopback_url(value):
        raise InputError("invalid_multica_url", "plain http is only accepted for a loopback port-forward; use https")
    return f"{parsed.scheme}://{parsed.netloc}"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args: Any, **_kwargs: Any) -> None:  # type: ignore[override]
        return None


Transport = Callable[[str, str, dict[str, str], bytes | None], tuple[int, bytes]]

MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024  # Multica's own per-file upload cap (server/internal/handler/file_upload_limits.go)
CHUNK = 64 * 1024


class StreamResponse(NamedTuple):
    """A GET that is never redirected by the transport: 3xx come back with ``location`` set."""
    status: int
    location: str | None
    length: int | None
    chunks: Iterator[bytes]


StreamTransport = Callable[[str, dict[str, str]], StreamResponse]


class DownloadRejected(Exception):
    """A download the app refuses. ``transient`` = worth retrying on a later sync (network, 5xx)."""
    def __init__(self, reason_code: str, *, transient: bool = False) -> None:
        super().__init__(reason_code)
        self.reason_code = reason_code
        self.transient = transient


def _urllib_stream(url: str, headers: dict[str, str]) -> StreamResponse:
    opener = urllib.request.build_opener(_NoRedirect())
    try:
        response = opener.open(urllib.request.Request(url, method="GET", headers=headers), timeout=TIMEOUT_S)
    except urllib.error.HTTPError as exc:  # 3xx land here too, because _NoRedirect refuses to follow
        location = exc.headers.get("Location") if exc.headers else None
        exc.close()
        return StreamResponse(exc.code, location, None, iter(()))
    except (urllib.error.URLError, OSError, TimeoutError) as exc:
        raise MulticaError("multica_rest_unreachable", detail=type(exc).__name__) from None
    length = response.headers.get("Content-Length")

    def chunks() -> Iterator[bytes]:
        try:
            while True:
                block = response.read(CHUNK)
                if not block:
                    return
                yield block
        except (OSError, TimeoutError) as exc:
            raise MulticaError("multica_rest_unreachable", detail=type(exc).__name__) from None
        finally:
            response.close()

    return StreamResponse(response.status, None, int(length) if length and length.isdigit() else None, chunks())


def _redirect_target(base_url: str, url: str, location: str | None) -> tuple[str, bool]:
    """(absolute target, same_origin). One hop, https only, never a literal private/loopback address on another host."""
    if not location:
        raise DownloadRejected("redirect_without_location")
    target = urllib.parse.urljoin(url, location)
    parsed, base = urllib.parse.urlsplit(target), urllib.parse.urlsplit(base_url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise DownloadRejected("redirect_not_https")
    same_origin = (parsed.scheme, parsed.netloc.lower()) == (base.scheme, base.netloc.lower())
    if not same_origin:
        try:
            address = ipaddress.ip_address(parsed.hostname)
        except ValueError:
            address = None
        if address is not None and (address.is_private or address.is_loopback or address.is_link_local or address.is_reserved):  # nosemgrep: is-function-without-parentheses -- ipaddress exposes these as properties
            raise DownloadRejected("redirect_not_allowed")
    return target, same_origin


def unreachable_kind(exc: BaseException) -> str:
    """0.5.4: the type name of why Multica could not be reached: a URLError names the error it wraps (ConnectionRefusedError
    for a port forward that stopped, gaierror for DNS, SSLCertVerificationError, TimeoutError …). A type name only."""
    inner = exc.reason if isinstance(exc, urllib.error.URLError) else None
    return type(inner).__name__ if isinstance(inner, BaseException) else type(exc).__name__


def _urllib_transport(method: str, url: str, headers: dict[str, str], body: bytes | None) -> tuple[int, bytes]:
    opener = urllib.request.build_opener(_NoRedirect())
    request = urllib.request.Request(url, data=body, method=method, headers=headers)
    # The timeout covers each step on its own, not the request: connecting, sending the whole body (sendall, Python >= 3.5),
    # and each read of the answer. So one upload can take longer than this number.
    # shortcut: a file upload gets 1 s more per 256 KiB (20 MiB: about 90 s); make it a setting if slower links need more
    timeout = TIMEOUT_S + len(body or b"") / (256 * 1024)
    try:
        with opener.open(request, timeout=timeout) as response:
            return response.status, response.read(MAX_RESPONSE_BYTES + 1)
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read(64 * 1024) if exc.fp else b""
    except (urllib.error.URLError, OSError, TimeoutError) as exc:
        raise MulticaError("multica_rest_unreachable", detail=unreachable_kind(exc)) from None


class MulticaClient:
    def __init__(self, base_url: str, pat: str, workspace_id: str = "", transport: Transport | None = None,
                 stream: StreamTransport | None = None) -> None:
        self.base_url = normalize_base_url(base_url)
        self._pat = pat
        self.workspace_id = workspace_id
        self._transport = transport or _urllib_transport
        self._stream = stream or _urllib_stream

    def __repr__(self) -> str:  # never leak the PAT through logs
        return f"MulticaClient({self.base_url!r}, workspace={self.workspace_id!r})"

    @property
    def connection_key(self) -> str:
        """Tells this connection (address, workspace, token) from another without holding the PAT: a digest, for keys in memory."""
        return hashlib.sha256(json.dumps([self.base_url, self.workspace_id, self._pat]).encode("utf-8")).hexdigest()

    def _call(self, method: str, path: str, body: dict[str, Any] | None = None, *, allow: tuple[int, ...] = (),
              payload: tuple[str, bytes] | None = None) -> tuple[int, Any]:
        """payload: (content type, bytes) sent instead of body as JSON (the multipart upload); body is still what
        check_write judges, so a payload goes with the upload route only."""
        if method != "GET":
            check_write(method, path, body)
        if payload is not None and (method, path) != ("POST", "/api/upload-file"):
            raise ForbiddenWrite("a raw payload is only sent to POST /api/upload-file")
        headers = {"Authorization": f"Bearer {self._pat}", "Accept": "application/json"}
        if self.workspace_id:
            headers["X-Workspace-ID"] = self.workspace_id
        data = None
        if payload is not None:
            headers["Content-Type"], data = payload
        elif body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        status, raw = self._transport(method, self.base_url + path, headers, data)
        if len(raw) > MAX_RESPONSE_BYTES:
            raise MulticaError("response_too_large", status)
        if status in allow:
            return status, None
        if status == 401:
            raise MulticaError("unauthorized", status)
        if status == 403:
            raise MulticaError("forbidden", status, raw.decode("utf-8", "replace"))
        if not 200 <= status < 300:
            raise MulticaError("http_error", status, raw.decode("utf-8", "replace"))
        if not raw.strip():
            return status, None
        try:
            return status, json.loads(raw)
        except json.JSONDecodeError:
            raise MulticaError("invalid_json", status) from None

    # --- reads -----------------------------------------------------------------------
    def me(self) -> dict[str, Any]:
        _, body = self._call("GET", "/api/me")
        if not isinstance(body, dict) or not isinstance(body.get("id"), str):
            raise MulticaError("invalid_me_response")
        return body

    def task_runs(self, issue_id: str) -> list[dict[str, Any]]:
        _, body = self._call("GET", f"/api/issues/{_q(issue_id)}/task-runs")
        if not isinstance(body, list):
            raise MulticaError("invalid_task_runs_response")
        return [item for item in body if isinstance(item, dict)]

    def active_task(self, issue_id: str) -> str:
        """'empty' | 'present' | 'unknown'. Anything unexpected is 'unknown' (fail closed).

        Live v0.11.0 shape (w2 APP-0.2.1.md): 200 {"tasks": []} when nothing runs (unassigned,
        after completed, after cancelled); 200 {"tasks": [{"id": ..., ...}]} while a task runs."""
        try:
            status, body = self._call("GET", f"/api/issues/{_q(issue_id)}/active-task", allow=(204,))
        except MulticaError as exc:
            if exc.code == "multica_rest_unreachable":
                raise
            return "unknown"
        if isinstance(body, dict) and isinstance(body.get("tasks"), list):
            tasks = body["tasks"]
            if not tasks:
                return "empty"
            if any(isinstance(task, dict) and isinstance(task.get("id"), str) for task in tasks):
                return "present"
            return "unknown"
        if status == 204 or body is None or body == {} or body == []:
            return "empty"
        if isinstance(body, dict):
            inner = body.get("task", body) if "task" in body else body
            if inner is None:
                return "empty"
            if isinstance(inner, dict) and isinstance(inner.get("id"), str):
                return "present"
        return "unknown"

    def comments(self, issue_id: str) -> list[dict[str, Any]]:
        """0.5.4: an answer that is not a list is Multica misbehaving, not "no comments": it raises (502 to the page, a failed
        sync that is tried again), so a deleted feedback comment, a missing result comment or an unknown trigger author is
        never concluded from it. The same rule as task_runs()."""
        _, body = self._call("GET", f"/api/issues/{_q(issue_id)}/comments")
        if not isinstance(body, list):
            raise MulticaError("invalid_comments_response")
        return [item for item in body if isinstance(item, dict)]

    def messages(self, task_id: str, since: int) -> list[dict[str, Any]]:
        _, body = self._call("GET", f"/api/tasks/{_q(task_id)}/messages?since={int(since)}")
        return [item for item in body if isinstance(item, dict)] if isinstance(body, list) else []

    def runtimes(self) -> list[dict[str, Any]]:
        _, body = self._call("GET", "/api/runtimes")
        return [item for item in body if isinstance(item, dict)] if isinstance(body, list) else []

    def agents(self) -> list[dict[str, Any]]:
        _, body = self._call("GET", "/api/agents")
        if isinstance(body, dict) and isinstance(body.get("agents"), list):
            body = body["agents"]
        return [item for item in body if isinstance(item, dict)] if isinstance(body, list) else []

    def download_attachment(self, attachment_id: str, part: Path, *, max_bytes: int = MAX_DOWNLOAD_BYTES) -> dict[str, Any]:
        """GET /api/attachments/{id}/download (read-only) streamed into ``part`` (created new, 0600), hashing as it writes.

        A 302 (S3 / CloudFront deployments) is followed once, only to https; the PAT goes only to Multica's own origin,
        never to a third-party host. More than ``max_bytes`` aborts. On any refusal ``part`` is removed and
        DownloadRejected says why. Returns {size, sha256}; the caller compares them with the agent's files[] entry."""
        url = f"{self.base_url}/api/attachments/{_q(attachment_id)}/download"
        auth = {"Authorization": f"Bearer {self._pat}", "Accept": "*/*"}
        if self.workspace_id:
            auth["X-Workspace-ID"] = self.workspace_id
        response = self._stream(url, auth)
        if response.status in (301, 302, 303, 307, 308):
            target, same_origin = _redirect_target(self.base_url, url, response.location)
            response = self._stream(target, auth if same_origin else {"Accept": "*/*"})
            if 300 <= response.status < 400:
                raise DownloadRejected("too_many_redirects")
        if response.status >= 500 or response.status == 429:
            raise DownloadRejected(f"download_http_{response.status}", transient=True)
        if response.status != 200:
            raise DownloadRejected(f"download_http_{response.status}")
        if response.length is not None and response.length > max_bytes:
            raise DownloadRejected("too_large")
        digest, size = hashlib.sha256(), 0
        fd = os.open(part, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        try:
            with os.fdopen(fd, "wb") as out:
                for block in response.chunks:
                    size += len(block)
                    if size > max_bytes:
                        raise DownloadRejected("too_large")
                    digest.update(block)
                    out.write(block)
        except MulticaError:
            part.unlink(missing_ok=True)
            raise DownloadRejected("multica_rest_unreachable", transient=True) from None
        except BaseException:
            part.unlink(missing_ok=True)
            raise
        finally:
            close = getattr(response.chunks, "close", None)
            if close:
                close()  # an aborted generator closes its HTTP response
        return {"size": size, "sha256": digest.hexdigest()}

    # --- allowlisted writes ----------------------------------------------------------
    def upload_file(self, name: str, data: bytes, content_type: str) -> dict[str, Any]:
        """POST /api/upload-file (attachments phase 1): one multipart field, file, bound to nothing yet. Returns
        {id, markdown_url}; the caller binds it by naming the id when it creates the issue or posts the comment."""
        boundary = "AgentSpace" + secrets.token_hex(16)
        while boundary.encode() in data:
            boundary = "AgentSpace" + secrets.token_hex(16)
        if not re.fullmatch(r"[\w.+-]{1,100}/[\w.+-]{1,100}", content_type or ""):
            raise InputError("attachment_type_not_allowed", "unexpected content type")
        head = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\n'
                f"Content-Type: {content_type}\r\n\r\n").encode("utf-8")
        payload = head + data + f"\r\n--{boundary}--\r\n".encode()
        _, body = self._call("POST", "/api/upload-file", {"file": name}, payload=(f"multipart/form-data; boundary={boundary}", payload))
        attachment_id = body.get("id") if isinstance(body, dict) else None
        url = body.get("markdown_url") if isinstance(body, dict) else None
        if not isinstance(attachment_id, str) or not re.fullmatch(ID_PATTERN, attachment_id):
            raise MulticaError("invalid_upload_response")
        if not isinstance(url, str) or not re.fullmatch(r"[^\s()<>\[\]]{1,2048}", url):
            raise MulticaError("invalid_upload_response")
        return {"id": attachment_id, "markdown_url": url}

    def create_issue(self, title: str, description: str, attachment_ids: list[str] | tuple[()] = ()) -> dict[str, Any]:
        sent: dict[str, Any] = {"title": title, "description": description}
        if attachment_ids:  # left out when there are none, so a hand-off without files sends exactly what it always did
            sent["attachment_ids"] = list(attachment_ids)
        status, body = self._call("POST", "/api/issues", sent, allow=(409,))
        if status == 409:
            # live v0.11.0: an issue with the same title already exists (w2 APP-0.2.1.md). No issue was
            # created; the app does not send allow_duplicate, so the user picks a new title.
            raise MulticaError("duplicate_title", 409)
        if not isinstance(body, dict) or not isinstance(body.get("id"), str):
            raise MulticaError("invalid_issue_response")
        return body

    def assign_agent(self, issue_id: str, agent_id: str) -> dict[str, Any]:
        _, body = self._call("PUT", f"/api/issues/{_q(issue_id)}", {"assignee_type": "agent", "assignee_id": agent_id})
        return body if isinstance(body, dict) else {}

    def cancel_task(self, task_id: str) -> dict[str, Any]:
        _, body = self._call("POST", f"/api/tasks/{_q(task_id)}/cancel", {})
        return body if isinstance(body, dict) else {}

    def rerun_task(self, task_id: str) -> dict[str, Any]:
        _, body = self._call("POST", f"/api/tasks/{_q(task_id)}/rerun", {})
        return body if isinstance(body, dict) else {}

    def post_feedback(self, issue_id: str, content: str, attachment_ids: list[str] | tuple[()] = ()) -> dict[str, Any]:
        """POST /api/issues/{id}/comments with content, plus attachment_ids when files go with it (check_write holds the
        shape). Returns the comment with trigger_outcomes (Multica v0.11.0 comment.go: one per explicit @agent: queued |
        coalesced | deferred | blocked)."""
        sent: dict[str, Any] = {"content": content}
        if attachment_ids:
            sent["attachment_ids"] = list(attachment_ids)
        _, body = self._call("POST", f"/api/issues/{_q(issue_id)}/comments", sent)
        if not isinstance(body, dict) or not isinstance(body.get("id"), str):
            raise MulticaError("invalid_comment_response")
        return body

    def create_pat(self, name: str) -> str:
        """Called with the browser JWT as bearer. Always asks for PAT_DAYS (never a non-expiring PAT)."""
        _, body = self._call("POST", "/api/tokens", {"name": name[:100], "expires_in_days": PAT_DAYS})
        if not isinstance(body, dict) or not isinstance(body.get("token"), str) or not body["token"]:
            raise MulticaError("invalid_token_response")
        if not body.get("expires_at"):
            raise MulticaError("token_without_expiry")  # fail closed: never keep a non-expiring PAT
        return body["token"]


def workspace_slug(client: "MulticaClient") -> str | None:
    """GET /api/workspaces/{id} (read-only) -> slug, needed for Multica web links such as /<slug>/agents/new."""
    _, body = client._call("GET", f"/api/workspaces/{_q(client.workspace_id)}")
    slug = body.get("slug") if isinstance(body, dict) else None
    return slug if isinstance(slug, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}", slug) else None


def _q(value: str) -> str:
    if not re.fullmatch(ID_PATTERN, value or ""):
        raise MulticaError("invalid_id")
    return value
