# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Attachments phase 1: files go with a hand-off (launch) or with feedback, staged locally, uploaded only after the user's yes.

Design: docs/agent-space-multica/ATTACHMENT_UPLOAD_RESEARCH.md §5-§6, the user's rulings of 2026-12-22 (20 MiB / 5 files /
50 MiB, a type allowlist, AgentCore only warned, MCP files as local paths, no delete from the app)."""
from __future__ import annotations

import io
import json
import os
import re
import shutil
import sys
import tempfile
import time
import unittest
import zipfile
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import attachments  # noqa: E402
import bridge  # noqa: E402
import mcp_server  # noqa: E402
import test_feedback  # noqa: E402  (modules, not classes: their own tests are not collected here a second time)
import test_http  # noqa: E402
from bridge import Bridge, Store  # noqa: E402
from multica_client import (FEEDBACK_FILES_HEAD, ForbiddenWrite, InputError, MulticaClient, check_write,  # noqa: E402
                            feedback_mention, feedback_reminder, feedback_words)
from test_bridge import AGENT  # noqa: E402
from test_mcp import BACKEND, AgentsFake  # noqa: E402

ISSUE_PATH = test_feedback.ISSUE_PATH

def plain_tmpdir() -> str:
    """A temporary directory whose real path has no hidden component (the MCP path refuses those, e.g. a TMPDIR under
    ~/.kiro); /tmp otherwise. Every test removes what it made."""
    base = os.path.realpath(tempfile.gettempdir())
    return tempfile.mkdtemp(dir=base if not any(p.startswith(".") for p in Path(base).parts[1:]) else "/tmp")


PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
PDF = b"%PDF-1.7\n" + b"x" * 64


def docx_bytes(main: str = "word/document.xml") -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr(main, "<doc/>")
    return buffer.getvalue()


class UploadFake(AgentsFake):
    """The Multica double, plus POST /api/upload-file: the multipart body is checked (one field, file) and recorded."""
    upload_status = 201

    def __call__(self, method, url, headers, body):
        if url.split("?")[0].endswith("/api/upload-file"):
            boundary = headers["Content-Type"].split("boundary=", 1)[1]
            parts = [p for p in body.split(b"--" + boundary.encode()) if p not in (b"", b"--\r\n")]
            assert len(parts) == 1, "one multipart field only"
            head, _, data = parts[0].partition(b"\r\n\r\n")
            name = re.search(rb'name="file"; filename="([^"]*)"', head).group(1).decode()
            self.calls.append((method, "/api/upload-file", {"filename": name, "size": len(data) - 2}))
            if self.upload_status != 201:
                return self.upload_status, b'{"error":"refused"}'
            n = sum(1 for c in self.calls if c[1] == "/api/upload-file")
            return 201, json.dumps({"id": f"00000a{n:02d}-0000-4000-8000-0000000000aa", "filename": name,
                                    "markdown_url": f"https://files.example/a/{n}", "download_url": "https://short-lived"}).encode()
        return super().__call__(method, url, headers, body)


# --- the write allowlist ---------------------------------------------------------------------------------------------

class Allowlist(unittest.TestCase):
    ID1, ID2 = "00000a01-0000-4000-8000-0000000000aa", "00000a02-0000-4000-8000-0000000000aa"

    def test_upload_is_one_file_field_and_never_bound_by_itself(self):
        check_write("POST", "/api/upload-file", {"file": "report.pdf"})
        for extra in ({"issue_id": "i"}, {"comment_id": "c"}, {"task_id": "t"}, {"chat_session_id": "s"}):
            with self.assertRaises(ForbiddenWrite, msg=str(extra)):
                check_write("POST", "/api/upload-file", {"file": "report.pdf", **extra})
        with self.assertRaises(ForbiddenWrite):
            check_write("POST", "/api/upload-file", {"file": "hi @someone.pdf"})
        with self.assertRaises(ForbiddenWrite):  # no delete, no other attachment write
            check_write("DELETE", f"/api/attachments/{self.ID1}", None)

    def test_issue_attachment_ids_are_a_short_list_of_ids(self):
        check_write("POST", "/api/issues", {"title": "t", "description": "d", "attachment_ids": [self.ID1, self.ID2]})
        for bad in ([], ["x y"], [self.ID1, self.ID1], [f"0000000{i}" for i in range(6)], "a", [1]):
            with self.assertRaises(ForbiddenWrite, msg=str(bad)):
                check_write("POST", "/api/issues", {"title": "t", "description": "d", "attachment_ids": bad})

    def test_comment_files_must_be_the_ones_the_reminder_lists(self):
        head = feedback_mention("coder", AGENT) + "Use the new numbers."
        prev = "0000000e-0000-4000-8000-00000000000e"
        listed = head + feedback_reminder(prev, [(self.ID1, "numbers v2.xlsx"), (self.ID2, "chart.png")])
        check_write("POST", ISSUE_PATH, {"content": listed, "attachment_ids": [self.ID1, self.ID2]})
        for content, ids in ((listed, [self.ID1]),                                   # one file not sent
                             (listed, [self.ID2, self.ID1]),                         # another order
                             (head + feedback_reminder(prev), [self.ID1]),           # files without a listing
                             (listed + "\n- extra", [self.ID1, self.ID2])):          # anything after the listing
            with self.assertRaises(ForbiddenWrite, msg=str(ids)):
                check_write("POST", ISSUE_PATH, {"content": content, "attachment_ids": ids})
        with self.assertRaises(ForbiddenWrite):  # a listing without attachment_ids
            check_write("POST", ISSUE_PATH, {"content": listed})
        self.assertEqual(feedback_words(listed), "Use the new numbers.")  # the user's words only
        self.assertIn("multica attachment download", FEEDBACK_FILES_HEAD)
        for name in ("a@b.pdf", "<img src=x>.png"):  # a name the listing cannot carry
            with self.assertRaises(InputError, msg=name):
                feedback_reminder(prev, [(self.ID1, name)])

    def test_a_raw_payload_goes_to_the_upload_route_only(self):  # #65 review S-5
        sent = []
        client = MulticaClient("http://127.0.0.1:18080", "pat", "ws-1", transport=lambda *call: sent.append(call) or (201, b"{}"))
        with self.assertRaises(ForbiddenWrite):
            client._call("POST", "/api/issues", {"title": "t", "description": "d"}, payload=("text/plain", b"x"))
        self.assertEqual(sent, [])


# --- staging: names, types, sizes, paths -----------------------------------------------------------------------------

class Staging(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.store = Store(self.root / "data" / "bridge.sqlite3")

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def stage(self, name: str, data: bytes, owner: str = "page") -> dict:
        return attachments.stage(self.store, name, [data], owner=owner)

    def staged_files(self) -> list[str]:
        root = attachments.staged_root(self.store.path)
        return sorted(p.name for p in root.iterdir()) if root.is_dir() else []

    def refused(self, code: str, name: str, data: bytes) -> None:
        with self.assertRaises(InputError, msg=name) as caught:
            self.stage(name, data)
        self.assertEqual(caught.exception.code, code, name)
        self.assertEqual(self.staged_files(), [], "a refused file leaves nothing behind")

    def test_allowed_types_by_extension_and_content(self):
        for name, data in (("a.png", PNG), ("b.pdf", PDF), ("c.jpg", b"\xff\xd8\xff\xe0" + b"0" * 9), ("d.gif", b"GIF89a....."),
                           ("e.webp", b"RIFF\x00\x00\x00\x00WEBPVP8 "), ("f.docx", docx_bytes()), ("g.xlsx", docx_bytes("xl/workbook.xml")),
                           ("h.md", "# 标题\n正文".encode()), ("i.csv", b"a,b\n1,2\n"), ("j.json", b'{"a": 1}'), ("k.yaml", b"a: 1\n")):
            got = self.stage(name, data)
            self.assertEqual((got["name"], got["size"]), (name, len(data)))
            self.assertRegex(got["sha256"], r"^[0-9a-f]{64}$")
            self.assertEqual(set(got), {"stage_id", "name", "size", "sha256"})  # never a path
        mode = os.stat(attachments.staged_root(self.store.path) / got["stage_id"]).st_mode & 0o777
        self.assertEqual(mode, 0o600)

    def test_refused_types(self):
        for name in ("page.html", "page.htm", "logo.svg", "run.sh", "tool.exe", "x.js", "bundle.zip", "a.tar.gz", "noext"):
            self.refused("attachment_type_not_allowed", name, b"plain")
        self.refused("attachment_content_mismatch", "fake.png", b"not a png")
        self.refused("attachment_content_mismatch", "fake.pdf", PNG)
        self.refused("attachment_content_mismatch", "zip.docx", zipfile_bytes())  # a zip that is not an Office file
        self.refused("attachment_content_mismatch", "page.txt", b"  <!DOCTYPE html><script>x</script>")
        self.refused("attachment_content_mismatch", "page.md", b"<svg onload=x>")
        self.refused("attachment_content_mismatch", "data.json", b"<?xml version='1.0'?><x/>")
        self.refused("attachment_content_mismatch", "bin.txt", b"abc\x00def")
        self.refused("attachment_content_mismatch", "latin1.txt", "café".encode("latin-1"))
        self.refused("attachment_empty", "empty.txt", b"")

    def test_names(self):
        self.assertEqual(attachments.safe_name("../../etc/report.pdf"), "report.pdf")
        self.assertEqual(attachments.safe_name("C:\\Users\\x\\a@b (1).pdf"), "a_b _1_.pdf")
        self.assertEqual(attachments.safe_name("bad\nname`[x].pdf"), "badname__x_.pdf")
        self.assertEqual(attachments.safe_name("<img src=x onerror=y>.png"), "_img src=x onerror=y_.png")  # no html tag
        long = attachments.safe_name("x" * 300 + ".pdf")
        self.assertEqual((len(long), long[-4:]), (200, ".pdf"))
        for bad in ("", ".env", "/a/b/", None):
            with self.assertRaises(InputError):
                attachments.safe_name(bad)

    def test_size_limits(self):
        big = b"a" * (attachments.MAX_FILE_BYTES + 1)
        self.refused("attachment_too_large", "big.txt", big)
        with self.assertRaises(InputError) as caught:
            attachments.check_stage_ids([f"{i:032x}" for i in range(attachments.MAX_FILES + 1)])
        self.assertEqual(caught.exception.code, "attachment_too_many")
        ids = [self.stage(f"f{i}.txt", b"a" * (attachments.MAX_FILE_BYTES - 1))["stage_id"] for i in range(3)]
        with self.assertRaises(InputError) as caught, self.store.tx() as db:
            attachments.claim(db, ids, owner_prefix="page", used_by="launch-x")
        self.assertEqual(caught.exception.code, "attachment_total_too_large")  # 3 x ~20 MiB > 50 MiB
        with self.store.tx() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM staged_files WHERE used_by IS NOT NULL").fetchone()[0], 0)

    def test_claim_checks_owner_use_and_expiry(self):
        page = self.stage("a.txt", b"a")["stage_id"]
        bot = self.stage("b.txt", b"b", owner="bot:member-x")["stage_id"]
        for ids, prefix, code in (([bot], "page", "attachment_unknown"), ([page], "bot:", "attachment_unknown"),
                                  (["0" * 32], "page", "attachment_unknown")):
            with self.assertRaises(InputError) as caught, self.store.tx() as db:
                attachments.claim(db, ids, owner_prefix=prefix, used_by="l")
            self.assertEqual(caught.exception.code, code)
        with self.store.tx() as db:
            attachments.claim(db, [page], owner_prefix="page", used_by="l1")
        with self.assertRaises(InputError) as caught, self.store.tx() as db:
            attachments.claim(db, [page], owner_prefix="page", used_by="l2")
        self.assertEqual(caught.exception.code, "attachment_already_used")
        attachments.release(self.store, "l1")
        with self.store.tx() as db:
            db.execute("UPDATE staged_files SET created_at=?", (time.time() - attachments.STAGE_TTL_S - 1,))
        with self.assertRaises(InputError) as caught, self.store.tx() as db:
            attachments.claim(db, [page], owner_prefix="page", used_by="l3")
        self.assertEqual(caught.exception.code, "attachment_expired")

    def test_changed_bytes_are_never_uploaded(self):
        got = self.stage("a.txt", b"hello")
        path = attachments.staged_root(self.store.path) / got["stage_id"]
        with self.store.tx() as db:
            row = dict(db.execute("SELECT * FROM staged_files").fetchone())
        self.assertEqual(attachments.read_verified(row), b"hello")
        path.write_bytes(b"jello")
        with self.assertRaises(InputError) as caught:
            attachments.read_verified(row)
        self.assertEqual(caught.exception.code, "attachment_changed")

    def test_cleanup_removes_expired_and_orphaned_files_only(self):
        old = self.stage("old.txt", b"old")["stage_id"]
        fresh = self.stage("fresh.txt", b"fresh")["stage_id"]
        used = self.stage("used.txt", b"used")["stage_id"]
        root = attachments.staged_root(self.store.path)
        (root / "deadbeef.part").write_bytes(b"crash")
        os.utime(root / "deadbeef.part", (time.time() - 7200, time.time() - 7200))
        with self.store.tx() as db:
            attachments.claim(db, [used], owner_prefix="page", used_by="launch-1")
            db.execute("UPDATE staged_files SET created_at=? WHERE stage_id IN (?,?)", (time.time() - attachments.STAGE_TTL_S - 1, old, used))
        attachments.cleanup(self.store)
        with self.store.tx() as db:
            left = {r["stage_id"] for r in db.execute("SELECT stage_id FROM staged_files")}
        self.assertEqual(left, {fresh, used})  # the used row stays: what you attached
        self.assertEqual(self.staged_files(), sorted([fresh, used]))  # used only an hour ago: its copy stays for a retry

    def test_cleanup_says_which_upload_it_forgets(self):  # #65 review S-8
        kept = self.stage("kept.txt", b"kept")["stage_id"]
        with self.store.tx() as db:
            db.execute("UPDATE staged_files SET multica_attachment_id='00000a07-0000-4000-8000-0000000000aa', created_at=?",
                       (time.time() - attachments.STAGE_TTL_S - 1,))
        attachments.cleanup(self.store)
        with self.store.tx() as db:
            audit = [(r["kind"], r["detail"]) for r in db.execute("SELECT kind, detail FROM audit")]
        self.assertIn((f"attachment_unbound_forgotten:{kept}", "id=00000a07-0000-4000-8000-0000000000aa"), audit)

    def test_consumed_marks_only_the_rows_it_still_holds_and_says_when_short(self):  # #65 review M-4
        held = self.stage("a.txt", b"a")["stage_id"]
        other = self.stage("b.txt", b"b")["stage_id"]
        with self.store.tx() as db:
            attachments.claim(db, [held], owner_prefix="page", used_by="l1")
        self.assertEqual(attachments.consumed(self.store, "l1", expected=2, correlation_id="l1"), 1)
        self.assertEqual(attachments.consumed(self.store, "l1", expected=1, correlation_id="l1"), 0)  # never twice
        with self.store.tx() as db:
            rows = {r["stage_id"]: (r["used_by"], r["bound"]) for r in db.execute("SELECT * FROM staged_files")}
            kinds = [r["kind"] for r in db.execute("SELECT kind FROM audit")]
        self.assertEqual(rows, {held: ("l1", 1), other: (None, 0)})
        self.assertEqual(kinds.count("attachment_bind_mismatch"), 2)
        self.assertEqual(attachments.release(self.store, "l1"), 0)  # a bound file is never freed again


def zipfile_bytes() -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("readme.txt", "hi")
    return buffer.getvalue()


class LocalPaths(unittest.TestCase):
    """The MCP path: a local file the Bot names. Absolute, regular, no link on the way, nothing hidden or sensitive."""

    def setUp(self) -> None:
        self.root = Path(os.path.realpath(plain_tmpdir()))
        self.addCleanup(shutil.rmtree, self.root, True)
        self.home = self.root / "home"
        (self.home / "docs").mkdir(parents=True)
        self.store = Store(self.root / "appdata" / "bridge.sqlite3")
        self.file = self.home / "docs" / "spec.pdf"
        self.file.write_bytes(PDF)

    def refused(self, path, code: str) -> None:
        with self.assertRaises(InputError, msg=str(path)) as caught:
            attachments.stage_local(self.store, str(path), owner="bot:x", home=self.home)
        self.assertEqual(caught.exception.code, code, str(path))

    def test_a_plain_file_is_staged(self):
        got = attachments.stage_local(self.store, str(self.file), owner="bot:x", home=self.home)
        self.assertEqual((got["name"], got["size"]), ("spec.pdf", len(PDF)))
        again = attachments.stage_local(self.store, str(self.file), owner="bot:x", home=self.home)
        self.assertEqual(again["stage_id"], got["stage_id"])  # a repeated preview keeps one copy
        self.assertEqual(attachments.hash_local(self.store, str(self.file), home=self.home),
                         {"name": "spec.pdf", "size": len(PDF), "sha256": got["sha256"]})

    def test_refused_paths(self):
        (self.home / ".ssh").mkdir()
        (self.home / ".ssh" / "notes.txt").write_text("secret")
        (self.home / "Library" / "Keychains").mkdir(parents=True)
        (self.home / "Library" / "Keychains" / "k.txt").write_text("k")
        (self.home / "link.pdf").symlink_to(self.file)
        (self.home / "linkdir").symlink_to(self.home / "docs")
        (self.store.path.parent / "secrets.txt").write_text("pat")
        self.refused("docs/spec.pdf", "attachment_path_invalid")                       # relative
        self.refused(self.home / "docs" / ".." / "docs" / "spec.pdf", "attachment_path_invalid")
        self.refused(self.home / ".ssh" / "notes.txt", "attachment_path_denied")       # hidden folder
        self.refused(self.home / "Library" / "Keychains" / "k.txt", "attachment_path_denied")
        self.refused(self.store.path.parent / "secrets.txt", "attachment_path_denied")  # the app's own data
        self.refused(self.home / "link.pdf", "attachment_symlink")
        self.refused(self.home / "linkdir" / "spec.pdf", "attachment_symlink")          # a link in the middle
        self.refused(self.home / "docs", "attachment_not_regular_file")
        self.refused(self.home / "missing.pdf", "attachment_not_found")
        (self.home / "docs" / "run.sh").write_text("echo")
        self.refused(self.home / "docs" / "run.sh", "attachment_type_not_allowed")
        self.assertEqual(list((self.store.path.parent).glob("staged/*")), [])

    def test_letter_case_never_gets_past_the_sensitive_places(self):  # #65 review B-2
        support = self.home / "Library" / "Application Support" / "SomeApp"
        support.mkdir(parents=True)
        (support / "token.json").write_text('{"t": 1}')
        self.refused(support / "token.json", "attachment_path_denied")
        lower = Path(str(support / "token.json").replace("Library/Application Support", "library/application support"))
        if lower.exists():  # a case-insensitive file system (macOS, Windows by default): the same file, another spelling
            self.refused(lower, "attachment_path_denied")
        # the comparison itself is case- and normalization-blind on any file system, and matches by inode as well
        places = [self.home / "Library" / "Application Support"]
        self.assertTrue(attachments.in_denied_place(self.home / "library" / "APPLICATION SUPPORT" / "SomeApp" / "token.json", places))
        self.assertTrue(attachments.in_denied_place(Path("/PRIVATE/ETC/hosts.txt"), [Path("/private/etc")]))
        self.assertTrue(attachments.in_denied_place(self.home / "AppData" / "Roaming" / "x.json", [self.home / "appdata"]))
        self.assertTrue(attachments.in_denied_place(support / "token.json", [self.home / "docs" / ".." / "Library" / "Application Support"]))
        self.assertFalse(attachments.in_denied_place(self.home / "Library" / "Application Supporter" / "x.txt", places))
        self.assertFalse(attachments.in_denied_place(self.file, places))


# --- end to end through the routes and the MCP tools -----------------------------------------------------------------

class Flows(test_feedback.FeedbackBase):
    def setUp(self) -> None:
        super().setUp()
        with self.store.tx() as db:
            db.execute("DELETE FROM staged_files")
        shutil.rmtree(attachments.staged_root(self.store.path), ignore_errors=True)
        self.fake = UploadFake()
        self.client = MulticaClient("http://127.0.0.1:18080", self.client._pat, "ws-1", transport=self.fake, stream=self.fake.stream)
        self.files = Path(os.path.realpath(plain_tmpdir()))
        self.addCleanup(shutil.rmtree, self.files, True)

    def page_stage(self, name: str = "spec.pdf", data: bytes = PDF) -> dict:
        return self.server.stage_file(f"name={name}", data)

    def page_launch(self, stage_ids, key="page-files-1", **extra):
        return self.server.route("POST", "/api/launch", {"idempotency_key": key, "title": "With files", "description": "see the spec",
                                                          "agent_id": AGENT, "user_confirmed": True, "stage_ids": stage_ids, **extra})

    def uploads(self):
        return [c for c in self.fake.calls if c[1] == "/api/upload-file"]

    def staged(self):
        return self.rows("staged_files")

    def test_page_launch_uploads_then_binds_before_assigning(self):
        a, b = self.page_stage(), self.page_stage("chart.png", PNG)
        self.assertEqual(self.uploads(), [])  # staging is local only
        result = self.page_launch([a["stage_id"], b["stage_id"]])
        self.assertEqual(result["state"], "assigned")
        order = [p for m, p, _ in self.fake.calls if m != "GET"]
        self.assertEqual(order[:4], ["/api/upload-file", "/api/upload-file", "/api/issues", order[3]])
        self.assertTrue(order[3].startswith("/api/issues/"))  # the assign comes last
        issue = next(body for m, p, body in self.fake.calls if p == "/api/issues")
        ids = issue["attachment_ids"]
        self.assertEqual(len(ids), 2)
        for needle in ("!file[spec.pdf](https://files.example/a/1)", "![chart.png](https://files.example/a/2)",
                       f"- {ids[0]} · spec.pdf · {len(PDF)} 字节 · sha256 {a['sha256']}", "multica attachment download <attachment id>"):
            self.assertIn(needle, issue["description"])
        self.assertLess(issue["description"].index("附件（Agent Space）"), issue["description"].index("交付说明"))
        self.assertEqual(self.uploads()[0][2], {"filename": "spec.pdf", "size": len(PDF)})
        self.assertTrue(all(row["bound"] == 1 and row["path"] == "" for row in self.staged()))  # local copies gone
        self.assertEqual(list(attachments.staged_root(self.store.path).iterdir()), [])
        card = self.code(result["ref"])
        self.assertEqual([(f["via"], f["name"], f["attachment_id"]) for f in card["attached_files"]],
                         [("launch", "spec.pdf", ids[0]), ("launch", "chart.png", ids[1])])

    def test_nothing_is_uploaded_without_the_users_yes_and_refusals_send_nothing(self):
        a = self.page_stage()
        with self.assertRaises(InputError):
            self.server.route("POST", "/api/launch", {"idempotency_key": "k", "title": "t", "agent_id": AGENT, "stage_ids": [a["stage_id"]]})
        bot = attachments.stage(self.store, "b.txt", [b"b"], owner="bot:member-x")["stage_id"]
        for ids, code in (([bot], "attachment_unknown"), (["f" * 32], "attachment_unknown"), ("x", "attachment_unknown")):
            with self.assertRaises(InputError) as caught:
                self.page_launch(ids, key=f"k-{code}-{ids}")
            self.assertEqual(caught.exception.code, code)
        self.assertEqual([c for c in self.fake.calls if c[0] != "GET"], [])
        self.assertEqual(self.rows("launches"), [])  # a refusal rolls the local record back too

    def test_a_failed_upload_fails_the_hand_off_and_frees_the_files(self):
        a = self.page_stage()
        self.fake.upload_status = 500
        result = self.page_launch([a["stage_id"]])
        self.assertEqual((result["state"], result["error"]), ("failed", "attachment_upload_failed"))
        self.assertEqual(self.rows("launches")[0]["error"], "create_issue_attachment_upload_failed")
        self.assertFalse([p for m, p, _ in self.fake.calls if p == "/api/issues"])  # no issue without its files
        self.assertEqual([(r["used_by"], r["multica_attachment_id"]) for r in self.staged()], [(None, None)])
        self.fake.upload_status = 201
        self.assertEqual(self.page_launch([a["stage_id"]], key="page-files-2")["state"], "assigned")  # the same files again

    def test_a_refused_issue_keeps_the_upload_for_the_next_try(self):
        a = self.page_stage()
        self.fake.create_status = 409
        self.assertEqual(self.page_launch([a["stage_id"]])["error"], "duplicate_title")
        self.assertEqual(len(self.uploads()), 1)
        row = self.staged()[0]
        self.assertEqual((row["used_by"], row["bound"]), (None, 0))
        self.fake.create_status = 201
        self.assertEqual(self.page_launch([a["stage_id"]], key="page-files-2")["state"], "assigned")
        self.assertEqual(len(self.uploads()), 1)  # reused, never uploaded twice
        issue = [body for m, p, body in self.fake.calls if p == "/api/issues"][-1]
        self.assertEqual(issue["attachment_ids"], [row["multica_attachment_id"]])

    def test_a_sync_during_slow_uploads_never_gives_up_on_the_hand_off(self):  # #65 review B-1, the reviewer's probe
        a, b = self.page_stage(), self.page_stage("chart.png", PNG)
        real = self.client.upload_file

        def slow(*args, **kwargs):  # the upload outlasts RECORDED_STALE_S and the sync thread runs meanwhile
            with self.store.tx() as db:
                db.execute("UPDATE launches SET updated_at=0")
            self.server.BRIDGE.sync(self.client)
            return real(*args, **kwargs)
        self.client.upload_file = slow
        result = self.page_launch([a["stage_id"], b["stage_id"]])
        self.client.upload_file = real
        self.assertEqual(result["state"], "assigned")
        launch = self.rows("launches")[0]
        self.assertEqual((launch["state"], launch["closed"], launch["error"]), ("assigned", 0, None))  # still followed
        self.assertEqual([(r["used_by"], r["bound"], r["path"]) for r in self.staged()], [(launch["correlation_id"], 1, "")] * 2)
        self.assertEqual(len(self.code(result["ref"])["attached_files"]), 2)
        with self.assertRaises(InputError) as caught:
            self.page_launch([a["stage_id"]], key="page-files-2")
        self.assertEqual(caught.exception.code, "attachment_already_used")  # never taken by a second hand-off

    def test_a_hand_off_another_process_recovered_mid_upload_sends_nothing_more(self):  # B-1 / M-4
        a, b = self.page_stage(), self.page_stage("chart.png", PNG)
        other = Bridge(self.store)  # e.g. the catch-up sync in another process: it knows nothing of this hand-off
        real = self.client.upload_file

        def slow(*args, **kwargs):
            got = real(*args, **kwargs)
            with self.store.tx() as db:
                db.execute("UPDATE launches SET updated_at=0")
            other.sync(self.client)
            return got
        self.client.upload_file = slow
        result = self.page_launch([a["stage_id"], b["stage_id"]])
        self.client.upload_file = real
        # N-1: this process never asked for the issue, so it says there is none instead of "unclear"
        self.assertEqual((result["state"], result["error"]), ("failed", "launch_interrupted_before_issue"))
        self.assertEqual(len(self.uploads()), 1)  # the second file is not uploaded
        self.assertFalse([p for m, p, _ in self.fake.calls if p == "/api/issues"])  # no issue
        launch = self.rows("launches")[0]
        self.assertEqual((launch["state"], launch["closed"], launch["error"]), ("failed", 1, "launch_interrupted_before_issue"))
        self.assertEqual(self.code(launch["correlation_id"])["status_detail"]["reason_code"], "launch_interrupted_before_issue")  # the card too
        # the upload's id is never written onto the freed row, so no later send reuses it
        self.assertEqual([(r["used_by"], r["bound"], r["multica_attachment_id"]) for r in self.staged()], [(None, 0, None)] * 2)
        self.assertIn(f"attachment_released:{a['stage_id']}", [r["kind"] for r in self.rows("audit")])
        self.assertEqual(self.page_launch([a["stage_id"], b["stage_id"]], key="page-files-2")["state"], "assigned")  # trying again works

    def test_a_bot_is_told_that_an_interrupted_hand_off_left_no_issue(self):  # N-1
        for error, says in (("launch_interrupted_before_issue", "No issue exists"), ("create_outcome_unknown", "look in Multica first")):
            with self.subTest(error), mock.patch.object(self.tools, "_queued", return_value={
                    "ok": True, "correlation_id": "0000000c-0000-4000-8000-00000000000c", "state": "failed", "error": error}):
                out = self.call("launch_task", title="With files", agent_id=AGENT, user_confirmed=True)
            self.assertEqual((out["ok"], out["error"], out["reason_code"]), (False, "launch_failed", error))
            self.assertIn(says, out["hint"])
            self.assertIn("new idempotency_key", out["hint"])
            self.assertNotIn("refused", out["hint"])

    def test_a_slow_upload_keeps_its_hand_off_fresh_for_other_processes(self):  # N-2
        a = self.page_stage()
        other = Bridge(self.store)
        real = self.client.upload_file

        def slow(*args, **kwargs):  # the record looks stale; the next beat touches it before the other process syncs
            with self.store.tx() as db:
                db.execute("UPDATE launches SET updated_at=0")
            deadline = time.monotonic() + 10
            while self.rows("launches")[0]["updated_at"] == 0 and time.monotonic() < deadline:
                time.sleep(0.01)
            other.sync(self.client)
            return real(*args, **kwargs)
        self.client.upload_file = slow
        with mock.patch.object(bridge, "UPLOAD_BEAT_S", 0.02):
            result = self.page_launch([a["stage_id"]])
        self.assertEqual(result["state"], "assigned")
        self.assertEqual(len(self.uploads()), 1)
        self.assertLess(bridge.UPLOAD_BEAT_S * 2, bridge.RECORDED_STALE_S)

    def test_a_hand_off_without_files_sends_what_it_always_did(self):
        self.page_launch([])
        issue = next(body for m, p, body in self.fake.calls if p == "/api/issues")
        self.assertEqual(set(issue), {"title", "description"})
        self.assertNotIn("附件", issue["description"])

    def test_feedback_with_files(self):
        ref = self.delivered()
        a = self.page_stage("numbers.csv", b"a,b\n1,2\n")
        out = self.send(ref, stage_ids=[a["stage_id"]])
        self.assertEqual([f["name"] for f in out["attachments"]], ["numbers.csv"])
        comment = [body for m, p, body in self.fake.calls if m == "POST" and p.endswith("/comments")][-1]
        self.assertEqual(comment["attachment_ids"], [out["attachments"][0]["attachment_id"]])
        self.assertIn(f"\n- {comment['attachment_ids'][0]} numbers.csv", comment["content"])
        self.assertEqual(feedback_words(comment["content"]), "Please shorten the summary to three lines.")
        self.assertEqual(self.staged()[0]["bound"], 1)
        self.assertEqual([f["via"] for f in self.code(ref)["attached_files"]], ["feedback"])

    def test_a_refused_feedback_frees_its_files_and_its_round(self):
        ref = self.delivered()
        a = self.page_stage("numbers.csv", b"a,b\n1,2\n")
        self.fake.comment_status = 422  # a clear refusal: no comment exists
        with self.assertRaises(Exception):
            self.send(ref, stage_ids=[a["stage_id"]])
        self.assertEqual(self.rows("feedbacks"), [])
        self.assertEqual((self.staged()[0]["used_by"], self.staged()[0]["bound"]), (None, 0))
        self.fake.comment_status = 201
        self.assertEqual(len(self.send(ref, stage_ids=[a["stage_id"]])["attachments"]), 1)
        self.assertEqual(len(self.uploads()), 1)  # the first try's upload is reused

    # --- outcome unknown: the files are never marked used, and an upload Multica may have bound is never reused ------
    def test_outcome_unknown_is_anything_but_a_clear_4xx(self):
        from multica_client import MulticaError
        self.assertFalse(attachments.outcome_unknown(MulticaError("duplicate_title", 409)))
        self.assertFalse(attachments.outcome_unknown(MulticaError("http_error", 422)))
        for exc in (MulticaError("multica_rest_unreachable"), MulticaError("http_error", 502), MulticaError("invalid_issue_response"),
                    KeyboardInterrupt()):
            self.assertTrue(attachments.outcome_unknown(exc), exc)

    def test_a_create_with_no_answer_frees_the_files_and_uploads_fresh_copies_next_time(self):
        from multica_client import MulticaError
        a = self.page_stage()
        real = self.client.create_issue

        def lost(*args, **kwargs):
            raise MulticaError("multica_rest_unreachable")
        self.client.create_issue = lost
        self.assertEqual(self.page_launch([a["stage_id"]])["error"], "multica_rest_unreachable")
        row = self.staged()[0]
        self.assertEqual((row["used_by"], row["bound"], row["multica_attachment_id"], row["markdown_url"]), (None, 0, None, None))
        self.assertTrue(Path(row["path"]).is_file())  # the local copy stays for the next try
        self.assertIn("attachment_outcome_unknown", [r["kind"] for r in self.rows("audit")])
        self.client.create_issue = real
        self.assertEqual(self.page_launch([a["stage_id"]], key="page-files-2")["state"], "assigned")
        self.assertEqual(len(self.uploads()), 2)
        issue =[body for m, p, body in self.fake.calls if p == "/api/issues"][-1]
        self.assertEqual(issue["attachment_ids"], [self.staged()[0]["multica_attachment_id"]])
        self.assertNotIn("00000a01-0000-4000-8000-0000000000aa", issue["attachment_ids"])  # never the first, maybe-bound upload

    def test_a_backend_that_stopped_mid_create_frees_the_files(self):
        a = self.page_stage()
        real = self.client.create_issue

        def crash(*args, **kwargs):
            raise KeyboardInterrupt
        self.client.create_issue = crash
        with self.assertRaises(KeyboardInterrupt):
            self.page_launch([a["stage_id"]])
        self.client.create_issue = real
        self.assertIsNotNone(self.staged()[0]["used_by"])  # claimed, outcome unknown
        with self.store.tx() as db:
            db.execute("UPDATE launches SET updated_at=0")
        self.server.BRIDGE.sync(self.client)
        self.assertEqual(self.rows("launches")[0]["error"], "create_outcome_unknown")
        row = self.staged()[0]
        self.assertEqual((row["used_by"], row["bound"], row["multica_attachment_id"]), (None, 0, None))
        self.assertEqual(self.page_launch([a["stage_id"]], key="page-files-2")["state"], "assigned")
        self.assertEqual(len(self.uploads()), 2)

    def test_a_feedback_post_with_no_clear_answer_frees_the_files_and_reuploads(self):
        ref = self.delivered()
        a = self.page_stage("numbers.csv", b"a,b\n1,2\n")
        self.fake.comment_status = 500  # Multica may have taken the comment before it failed
        with self.assertRaises(Exception):
            self.send(ref, stage_ids=[a["stage_id"]])
        self.assertEqual(self.rows("feedbacks"), [])
        row = self.staged()[0]
        self.assertEqual((row["used_by"], row["bound"], row["multica_attachment_id"]), (None, 0, None))
        self.fake.comment_status = 201
        out = self.send(ref, stage_ids=[a["stage_id"]])
        self.assertEqual(len(self.uploads()), 2)
        self.assertEqual(out["attachments"][0]["attachment_id"], "00000a02-0000-4000-8000-0000000000aa")

    def test_a_feedback_left_pending_by_a_stopped_backend_frees_its_files(self):
        ref = self.delivered()
        a = self.page_stage("numbers.csv", b"a,b\n1,2\n")
        launch = self.rows("launches")[0]
        with self.store.tx() as db:
            attachments.claim(db, [a["stage_id"]], owner_prefix="page", used_by=f"feedback:{launch['correlation_id']}:t-1")
            db.execute("UPDATE staged_files SET multica_attachment_id='00000a09-0000-4000-8000-0000000000aa', markdown_url='u'")
            db.execute("INSERT INTO feedbacks(correlation_id,task_id,comment_id,chars,outcome,at) VALUES(?,?,?,?,?,?)",
                       (launch["correlation_id"], "t-1", "", 3, "pending", time.time()))
        self.assertEqual(self.server.BRIDGE.clear_pending_feedback(), 1)
        row = self.staged()[0]
        self.assertEqual((row["used_by"], row["bound"], row["multica_attachment_id"], row["markdown_url"]), (None, 0, None, None))
        self.assertTrue(ref)

    # --- the MCP path ------------------------------------------------------------------------------------------------
    def test_mcp_preview_stages_only_and_the_confirmed_call_sends_the_same_bytes(self):
        path = self.files / "brief.md"
        path.write_text("# Brief\n")
        preview = self.call("launch_task", title="T files", description="d", agent_id=AGENT, files=[str(path)])
        self.assertEqual(preview["error"], "user_confirmation_required")
        self.assertEqual([f["name"] for f in preview["preview"]["files"]], ["brief.md"])
        self.assertEqual(set(preview["preview"]["files"][0]), {"path", "name", "size", "sha256"})  # #65 review M-2
        self.assertEqual(preview["preview"]["files"][0]["path"], os.path.realpath(path))
        self.assertIn("upload_files_to_multica", preview["preview"]["will_happen"])
        self.assertIn("delete it in the Multica web page", preview["preview"]["files_note"])
        self.assertEqual([c for c in self.fake.calls if c[0] != "GET"], [])  # nothing left the computer
        self.assertEqual(self.staged()[0]["owner"], "bot:member-build-bot")
        path.write_text("# Brief, edited after the preview\n")
        changed = self.call("launch_task", title="T files", description="d", agent_id=AGENT, files=[str(path)], user_confirmed=True)
        self.assertEqual(changed["error"], "attachment_not_previewed")
        self.assertEqual(self.uploads(), [])
        again = self.call("launch_task", title="T files", description="d", agent_id=AGENT, files=[str(path)])
        done = self.call("launch_task", title="T files", description="d", agent_id=AGENT, files=[str(path)], user_confirmed=True)
        self.assertTrue(done["ok"], done)
        self.assertEqual(done["files"], again["preview"]["files"])
        self.assertEqual(len(self.uploads()), 1)
        repeat = self.call("launch_task", title="T files", description="d", agent_id=AGENT, files=[str(path)], user_confirmed=True)
        self.assertTrue(repeat["duplicate"])  # the same confirmed call again is the same hand-off
        self.assertNotIn("files", repeat)  # these files did not go with it (#65 review S-9)
        self.assertEqual(len(self.uploads()), 1)

    def test_mcp_refuses_sensitive_paths_before_anything_is_staged(self):
        hidden = self.files / ".secret"
        hidden.mkdir()
        (hidden / "notes.txt").write_text("x")
        out = self.call("launch_task", title="T", agent_id=AGENT, files=[str(hidden / "notes.txt")])
        self.assertEqual(out["error"], "attachment_path_denied")
        self.assertIn("not allowed to be attached", out["hint"])
        self.assertIn("ask the user to put the file in a folder that is not hidden themselves", out["hint"])
        self.assertIn("Never copy a file out of a hidden or sensitive folder yourself", out["hint"])
        self.assertNotIn("Copy the file", out["hint"])
        out = self.call("launch_task", title="T", agent_id=AGENT, files=["relative.pdf"])
        self.assertEqual(out["error"], "attachment_path_invalid")
        self.assertEqual(self.staged(), [])
        (hidden / "notes.txt").unlink()
        hidden.rmdir()

    def test_mcp_feedback_with_files_and_the_agentcore_warning(self):
        ref = self.delivered()
        path = self.files / "fix.txt"
        path.write_text("use v2")
        preview = self.call("add_feedback", ref=ref, text="Use the attached numbers.", files=[str(path)])
        self.assertEqual(preview["preview"]["files"][0]["name"], "fix.txt")
        self.assertIn("files_cannot_be_deleted_by_app", preview["preview"]["will_happen"])
        sent = self.call("add_feedback", ref=ref, text="Use the attached numbers.", files=[str(path)],
                         final_task_id=preview["preview"]["final_task_id"], user_confirmed=True)
        self.assertTrue(sent["ok"], sent)
        self.assertEqual(len(self.uploads()), 1)
        self.assertIn("files_warning", mcp_server.Tools._files_preview([], "agentcore", "ws-1"))
        self.assertNotIn("files_warning", mcp_server.Tools._files_preview([], "ec2_runner", "ws-1"))

    def test_the_mcp_process_still_never_touches_the_network(self):
        source = (BACKEND / "attachments.py").read_text()
        for forbidden in ("import credentials", "import runtime", "load_pat", "MulticaClient(", "urllib.request", "http.client", "socket"):
            self.assertNotIn(forbidden, source)


class StageRoute(test_http.HttpHarness):
    """POST /api/files/stage over HTTP: its own 20 MiB cap, the gateway's signature still first, no path in the answer."""

    def test_stage_over_http(self):
        response, data = self.request("POST", "/api/files/stage?name=spec.pdf", PDF)
        body = json.loads(data)
        self.assertEqual(response.status, 200, body)
        self.assertEqual((body["name"], body["size"]), ("spec.pdf", len(PDF)))
        self.assertEqual(set(body), {"stage_id", "name", "size", "sha256"})
        response, data = self.request("POST", "/api/files/stage?name=page.html", b"<html>")
        self.assertEqual((response.status, json.loads(data)["error"]), (400, "attachment_type_not_allowed"))
        response, _ = self.request("POST", "/api/files/stage?name=spec.pdf", PDF, signed=False)
        self.assertEqual(response.status, 401)

    def test_over_the_cap_is_refused_before_it_is_read(self):
        response, data = self.request("POST", "/api/files/stage?name=big.txt", b"x",
                                      headers={"Content-Length": str(attachments.MAX_FILE_BYTES + 1)})
        self.assertEqual((response.status, json.loads(data)["error"]), (413, "attachment_too_large"))
        self.assertEqual(self.seen, [])  # refused before the signature check read anything
        response, data = self.request("POST", "/api/launch", b"x" * (self.server.MAX_REQUEST_BYTES + 1))
        self.assertEqual(response.status, 413)  # every other route keeps the 64 KiB cap


if __name__ == "__main__":
    unittest.main()
