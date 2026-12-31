# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Files the user attaches to a hand-off or to feedback (attachments, phase 1).

The page (POST /api/files/stage) and the MCP server (launch_task / add_feedback ``files``) only stage a file here, in the
app data directory: no Multica call, no user_confirmed needed. The bytes leave this computer only in the step that already
needs the user's yes (the hand-off, sending feedback): the backend then uploads each staged file with the PAT and binds it
to the new issue or the feedback comment (bridge.launch / bridge.feedback).

Checks, all here so the page and the MCP path share them (design: docs/agent-space-multica/ATTACHMENT_UPLOAD_RESEARCH.md
§5-§6, the user's rulings of 2026-12-22): at most MAX_FILES files of MAX_FILE_BYTES each and MAX_TOTAL_BYTES together; a
type allowlist checked by extension AND by content (no html, svg, scripts, executables or archives); a plain file name;
for a local path (MCP), an absolute path to a regular file with no symlink on the way and nothing in a sensitive place.
"""
from __future__ import annotations

import codecs
import hashlib
import os
import re
import sqlite3
import stat
import time
import unicodedata
import uuid
import zipfile
from pathlib import Path
from typing import Any, BinaryIO, Iterable

from multica_client import ATTACHMENT_IDS_MAX, MENTION_RE, InputError

MAX_FILE_BYTES = 20 * 1024 * 1024
MAX_FILES = ATTACHMENT_IDS_MAX
MAX_TOTAL_BYTES = 50 * 1024 * 1024
STAGE_TTL_S = 24 * 3600
NAME_MAX = 200
CHUNK = 64 * 1024
STAGE_ID_RE = re.compile(r"^[0-9a-f]{32}$")

#: extension -> (content type sent to Multica, content check). The check names one of the sniffers below.
ALLOWED: dict[str, tuple[str, str]] = {
    "pdf": ("application/pdf", "pdf"),
    "png": ("image/png", "png"),
    "jpg": ("image/jpeg", "jpeg"),
    "jpeg": ("image/jpeg", "jpeg"),
    "gif": ("image/gif", "gif"),
    "webp": ("image/webp", "webp"),
    "docx": ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"),
    "xlsx": ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"),
    "pptx": ("application/vnd.openxmlformats-officedocument.presentationml.presentation", "pptx"),
    "txt": ("text/plain", "text"),
    "md": ("text/markdown", "text"),
    "csv": ("text/csv", "text"),
    "tsv": ("text/tab-separated-values", "text"),
    "json": ("application/json", "text"),
    "yaml": ("application/yaml", "text"),
    "yml": ("application/yaml", "text"),
    "log": ("text/plain", "text"),
}
IMAGE_EXTENSIONS = frozenset({"png", "jpg", "jpeg", "gif", "webp"})
_OOXML_MAIN = {"docx": "word/document.xml", "xlsx": "xl/workbook.xml", "pptx": "ppt/presentation.xml"}
#: Go's http.DetectContentType (Multica sniffs the first 512 bytes) calls a text that starts like this text/html or
#: text/xml, which a browser may render. Such a .txt / .md / .json is refused: it is an html file by another name.
_MARKUP_PREFIXES = (b"<!doctype html", b"<html", b"<head", b"<script", b"<iframe", b"<h1", b"<div", b"<font", b"<table",
                    b"<a", b"<style", b"<title", b"<b", b"<body", b"<br", b"<p", b"<!--", b"<svg")

#: Where the MCP path never reads from, under the user's home (any dot-named file or directory is refused as well, which
#: covers ~/.ssh, ~/.aws, ~/.kiro, ~/.config, ~/.gnupg ...).
_HOME_DENIED = ("Library/Keychains", "Library/Cookies", "Library/Application Support", "Library/Containers",
                "Library/Group Containers", "Library/Mail", "Library/Messages", "Library/Safari", "Library/Preferences",
                "AppData")
_SYSTEM_DENIED = ("/etc", "/private/etc", "/dev", "/proc", "/sys", "/System", "/Library/Keychains", "/var/db",
                  "/private/var/db", "/root")


def _fold(path: Path | str) -> str:
    """A path as a case- and normalization-blind string: macOS (APFS) and Windows file systems are usually
    case-insensitive, and realpath() does not change the case, so ~/library/application support is the same place."""
    return unicodedata.normalize("NFC", str(path)).casefold().rstrip("/\\") or "/"


def _identity(path: Path | str) -> tuple[int, int] | None:
    try:
        info = os.stat(path)
    except OSError:
        return None
    return info.st_dev, info.st_ino


def in_denied_place(real: Path, places: Iterable[Path]) -> bool:
    """Whether the resolved path is one of the places or under one: compared case-insensitively, and by (device, inode)
    for every place that exists, so no spelling of the same directory gets past the list."""
    places = list(places)
    folded = _fold(real)
    for place in places:
        prefix = _fold(place)
        if folded == prefix or folded.startswith(prefix.rstrip("/") + "/"):
            return True
    identities = {identity for identity in map(_identity, places) if identity}
    return any(_identity(ancestor) in identities for ancestor in (real, *real.parents))


# --- names and types -------------------------------------------------------------------------------------------------

def safe_name(raw: Any) -> str:
    """The file name as it goes to Multica: the last path segment, without control characters, with no character that
    could start a mention, an html tag or break the markdown and the app's notes (@ : ` [ ] ( ) \\ " < > become _), at
    most NAME_MAX characters (the extension kept). Refuses an empty name or one that starts with a dot."""
    if not isinstance(raw, str):
        raise InputError("attachment_name_invalid", "the file name is missing")
    name = re.split(r"[\\/]", raw)[-1]
    name = "".join(ch for ch in name if ch.isprintable())
    name = re.sub(r"[@:`\[\]()\\\"<>]", "_", name).strip()
    if len(name) > NAME_MAX:
        stem, dot, ext = name.rpartition(".")
        name = (stem[:NAME_MAX - len(ext) - 1] + dot + ext) if dot and len(ext) <= 10 else name[:NAME_MAX]
    if not name or name.startswith(".") or MENTION_RE.search(name):
        raise InputError("attachment_name_invalid", "the file name is empty, hidden or not allowed")
    return name


def extension(name: str) -> str:
    ext = name.rpartition(".")[2].lower() if "." in name else ""
    if ext not in ALLOWED:
        raise InputError("attachment_type_not_allowed", f"files of type .{ext or '?'} are not accepted")
    return ext


def _looks_like_markup(head: bytes) -> bool:
    text = head.lstrip(b"\t\n\x0c\r ").lower()
    if text.startswith(b"\xef\xbb\xbf"):
        text = text[3:].lstrip(b"\t\n\x0c\r ")
    if text.startswith(b"<?xml"):
        return True
    return any(text.startswith(prefix) and text[len(prefix):len(prefix) + 1] in (b" ", b">", b"/", b"\n", b"\t", b"\r")
               for prefix in _MARKUP_PREFIXES)


def check_content(path: Path, ext: str) -> None:
    """The file's bytes match its extension (a rough magic-number check; full UTF-8 for text). Raises InputError."""
    kind = ALLOWED[ext][1]
    with path.open("rb") as handle:
        head = handle.read(512)
    ok = {
        "pdf": head.startswith(b"%PDF-"),
        "png": head.startswith(b"\x89PNG\r\n\x1a\n"),
        "jpeg": head.startswith(b"\xff\xd8\xff"),
        "gif": head[:6] in (b"GIF87a", b"GIF89a"),
        "webp": head[:4] == b"RIFF" and head[8:12] == b"WEBP",
    }.get(kind)
    if kind in _OOXML_MAIN:
        ok = _is_ooxml(path, _OOXML_MAIN[kind])
    elif kind == "text":
        ok = _is_text(path) and not _looks_like_markup(head)
    if not ok:
        raise InputError("attachment_content_mismatch", f"the file's content does not look like .{ext}")


def _is_ooxml(path: Path, main_part: str) -> bool:
    """An Office file is a zip with [Content_Types].xml and its main part; only the directory is read, nothing extracted."""
    try:
        with zipfile.ZipFile(path) as archive:
            names = set(archive.namelist())
    except (zipfile.BadZipFile, OSError, ValueError):
        return False
    return "[Content_Types].xml" in names and main_part in names


def _is_text(path: Path) -> bool:
    decoder = codecs.getincrementaldecoder("utf-8")()
    try:
        with path.open("rb") as handle:
            for block in iter(lambda: handle.read(CHUNK), b""):
                if b"\x00" in block:
                    return False
                decoder.decode(block)
            decoder.decode(b"", final=True)
    except UnicodeDecodeError:
        return False
    return True


# --- local paths (MCP) -----------------------------------------------------------------------------------------------

def check_local_path(raw: Any, *, home: Path | None = None, app_data: Path | None = None) -> Path:
    """A path the MCP path may read: absolute, a regular file, no symlink on the way, nothing hidden or sensitive.
    shortcut: the first component under / may be an OS link (macOS /var, /tmp -> /private/...); every component below it
    must not be a link. Upgrade to the host's canonical_file_path if the MCP process ever gets the backend SDK."""
    if not isinstance(raw, str) or not raw or "\x00" in raw or len(raw) > 4096:
        raise InputError("attachment_path_invalid", "pass the file's absolute local path")
    if not os.path.isabs(raw):
        raise InputError("attachment_path_invalid", "the path must be absolute")
    parts = Path(raw).parts
    if ".." in parts:
        raise InputError("attachment_path_invalid", "the path must not contain ..")
    current = Path(parts[0])
    for index, part in enumerate(parts[1:], start=1):
        if part.startswith("."):
            raise InputError("attachment_path_denied", "hidden files and folders are never attached")
        current = current / part
        try:
            info = os.lstat(current)
        except OSError:
            raise InputError("attachment_not_found", "no such file") from None
        if stat.S_ISLNK(info.st_mode) and index > 1:
            raise InputError("attachment_symlink", "a symlink on the path is not followed")
    if not stat.S_ISREG(os.lstat(raw).st_mode):
        raise InputError("attachment_not_regular_file", "only a regular file can be attached")
    real = Path(os.path.realpath(raw))
    home = (home or Path.home()).resolve()
    denied = [Path(p) for p in _SYSTEM_DENIED] + [home / p for p in _HOME_DENIED]
    if app_data is not None:
        denied.append(Path(os.path.realpath(app_data)))
    if in_denied_place(real, denied):
        raise InputError("attachment_path_denied", "this location is never attached")
    if any(part.startswith(".") for part in real.parts[1:]):
        raise InputError("attachment_path_denied", "hidden files and folders are never attached")
    return Path(raw)


# --- the staging area ------------------------------------------------------------------------------------------------

def staged_root(store_path: Path) -> Path:
    return store_path.parent / "staged"


def _write_stream(root: Path, stage_id: str, chunks: Iterable[bytes]) -> tuple[Path, int, str]:
    """Write chunks to staged/<stage_id> (new, 0600), counting and hashing. Over MAX_FILE_BYTES removes it."""
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    part = root / f"{stage_id}.part"
    digest, size = hashlib.sha256(), 0
    fd = os.open(part, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "wb") as out:
            for block in chunks:
                size += len(block)
                if size > MAX_FILE_BYTES:
                    raise InputError("attachment_too_large", f"a file can be at most {MAX_FILE_BYTES // (1024 * 1024)} MiB")
                digest.update(block)
                out.write(block)
    except BaseException:
        part.unlink(missing_ok=True)
        raise
    final = root / stage_id
    os.replace(part, final)
    return final, size, digest.hexdigest()


def stage(store: Any, name: Any, chunks: Iterable[bytes], *, owner: str) -> dict[str, Any]:
    """Stage one file: name and type checked first, then the bytes written, then their content checked. Returns what the
    caller may show: stage_id, name, size, sha256 (never a path)."""
    clean = safe_name(name)
    ext = extension(clean)
    stage_id = uuid.uuid4().hex
    path, size, sha256 = _write_stream(staged_root(store.path), stage_id, chunks)
    try:
        if size == 0:
            raise InputError("attachment_empty", "the file is empty")
        check_content(path, ext)
        with store.tx() as db:
            db.execute("INSERT INTO staged_files(stage_id,owner,name,size,sha256,content_type,path,created_at)"
                       " VALUES(?,?,?,?,?,?,?,?)", (stage_id, owner[:200], clean, size, sha256, ALLOWED[ext][0], str(path), time.time()))
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return {"stage_id": stage_id, "name": clean, "size": size, "sha256": sha256}


def _open_local(store: Any, raw_path: Any, home: Path | None) -> tuple[str, BinaryIO]:
    """MCP path: check the path and the name, stat before reading, open with O_NOFOLLOW and check it is the same inode."""
    path = check_local_path(raw_path, home=home, app_data=store.path.parent)
    name = safe_name(path.name)
    extension(name)
    before = os.lstat(path)
    if before.st_size > MAX_FILE_BYTES:
        raise InputError("attachment_too_large", f"a file can be at most {MAX_FILE_BYTES // (1024 * 1024)} MiB")
    try:
        handle = os.fdopen(os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0)), "rb")
    except OSError:
        raise InputError("attachment_not_readable", "the file cannot be read here") from None
    now = os.fstat(handle.fileno())
    if (now.st_dev, now.st_ino) != (before.st_dev, before.st_ino) or not stat.S_ISREG(now.st_mode):
        handle.close()
        raise InputError("attachment_changed", "the file changed while it was read")
    return name, handle


def stage_local(store: Any, raw_path: Any, *, owner: str, home: Path | None = None) -> dict[str, Any]:
    """MCP preview call: stage the file at a local path. A file this caller already staged with the same bytes (an
    earlier preview) is reused, so repeated previews keep one copy."""
    name, handle = _open_local(store, raw_path, home)
    with handle:
        staged = stage(store, name, iter(lambda: handle.read(CHUNK), b""), owner=owner)
    earlier = find_staged(store, owner=owner, name=staged["name"], size=staged["size"], sha256=staged["sha256"], before=staged["stage_id"])
    if earlier:
        discard(store, staged["stage_id"])
        staged["stage_id"] = earlier
    return staged


def hash_local(store: Any, raw_path: Any, *, home: Path | None = None) -> dict[str, Any]:
    """MCP confirm call: the same checks, and the file's name, size and sha256 now (nothing is written)."""
    name, handle = _open_local(store, raw_path, home)
    digest, size = hashlib.sha256(), 0
    with handle:
        for block in iter(lambda: handle.read(CHUNK), b""):
            size += len(block)
            if size > MAX_FILE_BYTES:
                raise InputError("attachment_too_large", f"a file can be at most {MAX_FILE_BYTES // (1024 * 1024)} MiB")
            digest.update(block)
    return {"name": name, "size": size, "sha256": digest.hexdigest()}


def find_staged(store: Any, *, owner: str, name: str, size: int, sha256: str, before: str = "", include_used: bool = False) -> str | None:
    """The unexpired file this caller staged with exactly these bytes (not ``before``), or None. Unused first;
    include_used (the MCP confirm call) also finds one a hand-off already took, so repeating that same confirmed call
    reaches the backend, whose idempotency key answers it as the same hand-off (another hand-off is refused there)."""
    used = "" if include_used else " AND used_by IS NULL"
    with store.tx() as db:
        row = db.execute("SELECT stage_id FROM staged_files WHERE owner=? AND name=? AND size=? AND sha256=? AND created_at > ?"  # nosec B608 -- used is one of two literals
                         f" AND stage_id != ?{used} ORDER BY used_by IS NOT NULL, created_at LIMIT 1",
                         (owner[:200], name, size, sha256, time.time() - STAGE_TTL_S, before)).fetchone()
    return row["stage_id"] if row else None


def discard(store: Any, stage_id: str) -> None:
    with store.tx() as db:
        row = db.execute("SELECT path FROM staged_files WHERE stage_id=? AND used_by IS NULL", (stage_id,)).fetchone()
        if row:
            if row["path"]:
                Path(row["path"]).unlink(missing_ok=True)
            db.execute("DELETE FROM staged_files WHERE stage_id=?", (stage_id,))


def check_stage_ids(raw: Any) -> list[str]:
    """The stage_ids a request names: a list of up to MAX_FILES distinct ids (an absent or empty list = no files)."""
    if raw in (None, ""):
        return []
    if not isinstance(raw, list) or not all(isinstance(item, str) and STAGE_ID_RE.fullmatch(item) for item in raw):
        raise InputError("attachment_unknown", "stage_ids must be a list of ids returned by the staging call")
    if len(raw) > MAX_FILES:
        raise InputError("attachment_too_many", f"at most {MAX_FILES} files at once")
    if len(set(raw)) != len(raw):
        raise InputError("attachment_unknown", "the same file is named twice")
    return list(raw)


def claim(db: sqlite3.Connection, stage_ids: list[str], *, owner_prefix: str, used_by: str) -> list[dict[str, Any]]:
    """Inside the caller's write transaction: every id exists, belongs to this kind of caller (page / bot), is unused and
    unexpired; the total is within MAX_TOTAL_BYTES. Marks them used_by. Raises InputError, and the caller's transaction
    rolls back."""
    rows = []
    for stage_id in stage_ids:
        row = db.execute("SELECT * FROM staged_files WHERE stage_id=?", (stage_id,)).fetchone()
        if not row or not str(row["owner"]).startswith(owner_prefix):
            raise InputError("attachment_unknown", "a file is not staged (or was staged by another caller)")
        if row["used_by"] is not None:
            raise InputError("attachment_already_used", "a file was already sent with another hand-off or feedback")
        if row["created_at"] < time.time() - STAGE_TTL_S:
            raise InputError("attachment_expired", "a staged file expired; attach it again")
        rows.append(dict(row))
    if sum(row["size"] for row in rows) > MAX_TOTAL_BYTES:
        raise InputError("attachment_total_too_large", f"the files can be at most {MAX_TOTAL_BYTES // (1024 * 1024)} MiB together")
    for row in rows:
        db.execute("UPDATE staged_files SET used_by=?, used_at=? WHERE stage_id=?", (used_by, time.time(), row["stage_id"]))
    return rows


def release(store: Any, used_by: str, *, outcome_unknown: bool = False) -> int:
    """A hand-off or feedback that did not bind the files: they can be sent again. When Multica clearly refused (or
    nothing was sent), an upload already made keeps its multica_attachment_id, so a later send reuses it instead of
    uploading twice. When the outcome is unknown (no answer, a 5xx, an answer the app cannot read, a backend that stopped
    mid-call), the issue or comment may exist and hold those uploads, so they are forgotten: a later send uploads a fresh
    copy from the local file. Never touches a file already bound. Returns how many files were released."""
    forget = ", multica_attachment_id=NULL, markdown_url=NULL" if outcome_unknown else ""
    with store.tx() as db:
        return db.execute(f"UPDATE staged_files SET used_by=NULL, used_at=NULL{forget} WHERE used_by=? AND bound=0",
                          (used_by,)).rowcount


def outcome_unknown(exc: BaseException) -> bool:
    """Whether a failed create or post may still have happened in Multica: anything but a clear 4xx answer."""
    status = getattr(exc, "status", None)
    return not (getattr(exc, "code", None) and isinstance(status, int) and 400 <= status < 500)


def read_verified(row: dict[str, Any]) -> bytes:
    """The staged bytes, checked again against the size and sha256 recorded (and shown) when they were staged."""
    path = Path(row["path"])
    try:
        info = os.lstat(path)
        if not stat.S_ISREG(info.st_mode) or info.st_size != row["size"]:
            raise InputError("attachment_changed", "a staged file changed after it was staged")
        data = path.read_bytes()
    except FileNotFoundError:
        raise InputError("attachment_expired", "a staged file is gone; attach it again") from None
    if hashlib.sha256(data).hexdigest() != row["sha256"]:
        raise InputError("attachment_changed", "a staged file changed after it was staged")
    return data


def consumed(store: Any, used_by: str, *, expected: int | None = None, correlation_id: str | None = None) -> int:
    """Multica holds the files now: the local copies are removed (name, size, sha256 and the Multica id stay). Only the
    rows this send still holds (used_by, not bound yet) are marked; fewer than `expected` is audited, never silent."""
    with store.tx() as db:
        rows = db.execute("SELECT stage_id, path FROM staged_files WHERE used_by=? AND bound=0", (used_by,)).fetchall()
        for row in rows:
            if row["path"]:
                Path(row["path"]).unlink(missing_ok=True)
        count = db.execute("UPDATE staged_files SET path='', bound=1 WHERE used_by=? AND bound=0", (used_by,)).rowcount
        if expected is not None and count != expected:
            store.audit(db, "attachment_bind_mismatch", correlation_id, None, f"expected={expected} bound={count}")
    return count


def cleanup(store: Any, *, now: float | None = None) -> int:
    """Remove unused staged files past STAGE_TTL_S; the local copy of a used file past STAGE_TTL_S too (a hand-off that
    stopped half-way: its row stays); and any file in staged/ no row points to (a crash mid-write) older than an hour.
    Used rows stay (what you attached); their bytes were removed when Multica took them."""
    now = time.time() if now is None else now
    root = staged_root(store.path)
    removed = 0
    with store.tx() as db:
        old = db.execute("SELECT stage_id, path FROM staged_files WHERE path != '' AND created_at < ? AND"
                         " (used_by IS NULL OR used_at < ?)", (now - STAGE_TTL_S, now - STAGE_TTL_S)).fetchall()
        for row in old:
            Path(row["path"]).unlink(missing_ok=True)
            removed += 1
        # an upload Multica holds but nothing bound (a refused hand-off never sent again) is forgotten here: say so,
        # with its Multica id, since Multica may keep it and only its web page can delete it
        for row in db.execute("SELECT stage_id, multica_attachment_id FROM staged_files WHERE used_by IS NULL AND created_at < ?"
                              " AND multica_attachment_id IS NOT NULL", (now - STAGE_TTL_S,)).fetchall():
            store.audit(db, f"attachment_unbound_forgotten:{row['stage_id']}", None, None, f"id={row['multica_attachment_id']}")
        db.execute("DELETE FROM staged_files WHERE used_by IS NULL AND created_at < ?", (now - STAGE_TTL_S,))
        db.execute("UPDATE staged_files SET path='' WHERE path != '' AND used_at < ?", (now - STAGE_TTL_S,))
        live = {row["stage_id"] for row in db.execute("SELECT stage_id FROM staged_files WHERE path != ''")}
    if root.is_dir():
        for entry in root.iterdir():
            stage_id = entry.name.removesuffix(".part")
            try:
                stale = entry.lstat().st_mtime < now - 3600
            except OSError:
                continue
            if stage_id not in live and stale:
                entry.unlink(missing_ok=True)
                removed += 1
    return removed


def markdown_ref(name: str, url: str) -> str:
    """How the issue description shows a file (Multica's own CLI rule, cmd_attachment.go): ![name](url) for an image,
    !file[name](url) for any other file. Names are already free of [ ] ( ) \\ (safe_name)."""
    return f"![{name}]({url})" if extension(name) in IMAGE_EXTENSIONS else f"!file[{name}]({url})"
