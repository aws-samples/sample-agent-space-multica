# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""0.4.1 output files: ATTEMPT-RESULT schema 2, the read-only streamed download, the attachment checks and what the
board / get_task / the local route expose. Multica is the fake transport from test_bridge (no network)."""
from __future__ import annotations

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import agent_tools  # noqa: E402
import artifacts  # noqa: E402
import conclusion  # noqa: E402
from bridge import DELIVERY_NOTE  # noqa: E402
from multica_client import MAX_DOWNLOAD_BYTES, MENTION_RE, DownloadRejected, MulticaClient, NotFound  # noqa: E402
from test_bridge import AGENT, TOKEN, FakeMultica, Harness, fixture  # noqa: E402

BASE = "http://127.0.0.1:18080"
DECK = b"PK\x03\x04" + b"fake pptx bytes " * 500
DECK_SHA = hashlib.sha256(DECK).hexdigest()


def url(attachment_id: str) -> str:
    return f"{BASE}/api/attachments/{attachment_id}/download"


def attachment(aid: str = "att-0001", name: str = "deck.pptx", size: int = len(DECK), **extra) -> dict:
    return {"id": aid, "filename": name, "content_type": "application/zip", "size_bytes": size,
            "uploader_type": "agent", "uploader_id": AGENT, **extra}


def deliver(fake: FakeMultica, files: list[dict], attachments: list[dict], *, source_task_id: str | None = None, **record) -> str:
    """The agent's v2 result: last line of the task output and of its own comment, files attached to that comment."""
    task = fake.task_runs[0]
    line = "ATTEMPT-RESULT " + json.dumps({"schema_version": 2, "attempt_id": task["id"], "fencing_token": 1, "epoch": 1,
                                           "files": files, **record})
    task["result"]["output"] = "Deck ready: 5 slides.\n" + line
    fake.comments = [{"id": "cm-1", "source_task_id": source_task_id or task["id"], "author_type": "agent",
                      "content": "Deck ready: 5 slides.\n" + line, "attachments": attachments}]
    return task["id"]


DECK_FILE = {"name": "deck.pptx", "sha256": DECK_SHA, "size": len(DECK)}


class SchemaV2(unittest.TestCase):
    def setUp(self) -> None:
        self.task = fixture("task_runs_completed")[0]
        self.tid = self.task["id"]

    def line(self, **record) -> str:
        return "ATTEMPT-RESULT " + json.dumps({"schema_version": 2, "attempt_id": self.tid, "fencing_token": 1, "epoch": 1, **record})

    def test_v1_parses_exactly_as_before(self):
        record = conclusion.from_output(self.task["result"], self.tid)
        self.assertEqual(set(record), {"schema_version", "attempt_id", "commit_sha", "branch", "fencing_token", "epoch"})
        self.assertEqual(record["schema_version"], 1)
        v1 = json.loads(self.task["result"]["output"].splitlines()[-1][len("ATTEMPT-RESULT "):])
        v1.pop("commit_sha")
        with self.assertRaises(conclusion.ConclusionError) as caught:
            conclusion.parse_line("ATTEMPT-RESULT " + json.dumps(v1), self.tid)
        self.assertEqual(caught.exception.code, "missing_fields")  # v1 still requires the commit

    def test_files_only_commit_only_and_neither(self):
        files_only = conclusion.parse_line(self.line(files=[DECK_FILE]), self.tid)
        self.assertEqual((files_only["commit_sha"], files_only["branch"], files_only["files"]), (None, None, [DECK_FILE]))
        commit = conclusion.parse_line(self.line(commit_sha="a" * 40, branch="wi/x"), self.tid)
        self.assertEqual((commit["commit_sha"], commit["files"]), ("a" * 40, []))
        for empty in ({}, {"files": []}):  # conductor ruling: a text-only v2 result parses (needs_confirm / text_only)
            text_only = conclusion.parse_line(self.line(**empty), self.tid)
            self.assertEqual((text_only["files"], text_only["commit_sha"]), ([], None))
        for record, code in (({"files": [DECK_FILE], "commit_sha": "abc"}, "no_sha"),
                             ({"commit_sha": "a" * 40}, "invalid_field"),
                             ({"files": [dict(DECK_FILE, sha256="XYZ")]}, "invalid_files"),
                             ({"files": [dict(DECK_FILE, size=-1)]}, "invalid_files"),
                             ({"files": [DECK_FILE, DECK_FILE]}, "invalid_files"),
                             ({"files": "deck.pptx"}, "invalid_files")):
            with self.subTest(record=record), self.assertRaises(conclusion.ConclusionError) as caught:
                conclusion.parse_line(self.line(**record), self.tid)
            self.assertEqual(caught.exception.code, code)

    def test_fencing_token_and_epoch_are_optional_in_v2_only(self):
        bare = "ATTEMPT-RESULT " + json.dumps({"schema_version": 2, "attempt_id": self.tid, "files": [DECK_FILE]})
        record = conclusion.parse_line(bare, self.tid)
        self.assertEqual((record["fencing_token"], record["epoch"]), (None, None))
        with self.assertRaises(conclusion.ConclusionError) as caught:
            conclusion.parse_line(self.line(files=[DECK_FILE], epoch="1"), self.tid)
        self.assertEqual(caught.exception.code, "invalid_field")  # given, then it must be an integer
        v1 = json.loads(self.task["result"]["output"].splitlines()[-1][len("ATTEMPT-RESULT "):])
        v1.pop("epoch")
        with self.assertRaises(conclusion.ConclusionError) as caught:
            conclusion.parse_line("ATTEMPT-RESULT " + json.dumps(v1), self.tid)
        self.assertEqual(caught.exception.code, "missing_fields")  # v1 unchanged

    def test_a_name_with_a_path_parses_and_is_refused_per_file(self):
        record = conclusion.parse_line(self.line(files=[dict(DECK_FILE, name="../deck.pptx")]), self.tid)
        self.assertEqual(record["files"][0]["name"], "../deck.pptx")


class Names(unittest.TestCase):
    def test_safe_name(self):
        for raw in ("../deck.pptx", "a/b", "a\\b", "..", ".", "", None):
            self.assertIsNone(artifacts.safe_name(raw), raw)
        self.assertEqual(artifacts.safe_name("deck.pptx"), "deck.pptx")
        self.assertEqual(artifacts.safe_name(".bashrc"), "bashrc")  # never a hidden file
        self.assertEqual(artifacts.safe_name("re\u202eport\x07.txt"), "re_port_.txt")  # bidi override, control char
        self.assertEqual(artifacts.safe_name('a:b*?.md'), "a_b__.md")
        self.assertLessEqual(len(artifacts.safe_name("x" * 300 + ".pptx")), artifacts.MAX_NAME)

    def test_same_name_gets_a_suffix(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            self.assertEqual(artifacts.unique_path(directory, "deck.pptx").name, "deck.pptx")
            (directory / "deck.pptx").write_bytes(b"1")
            (directory / "deck-2.pptx").write_bytes(b"2")
            self.assertEqual(artifacts.unique_path(directory, "deck.pptx").name, "deck-3.pptx")


class Download(unittest.TestCase):
    """MulticaClient.download_attachment against the fake stream transport."""

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.part = Path(self.tmp.name) / ".x.part"
        self.fake = FakeMultica()

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def client(self, base: str = BASE) -> MulticaClient:
        return MulticaClient(base, TOKEN, "ws-1", transport=self.fake, stream=self.fake.stream)

    def rejected(self, client: MulticaClient, aid: str = "att-0001", **kw) -> DownloadRejected:
        with self.assertRaises(DownloadRejected) as caught:
            client.download_attachment(aid, self.part, **kw)
        self.assertFalse(self.part.exists())  # never a half-written file left behind
        return caught.exception

    def test_ok_hashes_while_writing(self):
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        got = self.client().download_attachment("att-0001", self.part)
        self.assertEqual(got, {"size": len(DECK), "sha256": DECK_SHA})
        self.assertEqual(self.part.read_bytes(), DECK)
        self.assertEqual(self.part.stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.fake.stream_calls[0][1]["Authorization"], f"Bearer {TOKEN}")

    def test_over_the_cap(self):
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        self.assertEqual(self.rejected(self.client(), max_bytes=1000).reason_code, "too_large")  # by Content-Length
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        original = self.fake.stream

        def no_length(u, h):  # a server that sends no Content-Length: aborted while streaming
            return original(u, h)._replace(length=None)
        self.fake.stream = no_length
        client = MulticaClient(BASE, "p", "ws-1", transport=self.fake, stream=no_length)
        self.assertEqual(self.rejected(client, max_bytes=1000).reason_code, "too_large")
        self.assertEqual(MAX_DOWNLOAD_BYTES, 100 * 1024 * 1024)

    def test_redirect_to_http_or_private_or_twice_is_refused(self):
        for location, code in (("http://cdn.example.com/x", "redirect_not_https"), ("https://10.0.0.5/x", "redirect_not_allowed"),
                               ("https://169.254.169.254/latest", "redirect_not_allowed"), (None, "redirect_without_location"),
                               ("https://user:pw@cdn.example.com/x", "redirect_not_https")):
            with self.subTest(location=location):
                self.fake.downloads[url("att-0001")] = (302, location, b"")
                self.assertEqual(self.rejected(self.client()).reason_code, code)
        self.fake.downloads[url("att-0001")] = (302, "https://cdn.example.com/a", b"")
        self.fake.downloads["https://cdn.example.com/a"] = (302, "https://cdn.example.com/b", b"")
        self.assertEqual(self.rejected(self.client()).reason_code, "too_many_redirects")

    def test_redirect_to_another_host_drops_the_pat(self):
        self.fake.downloads[url("att-0001")] = (302, "https://bucket.s3.amazonaws.com/ws/obj?X-Amz-Signature=s", b"")
        self.fake.downloads["https://bucket.s3.amazonaws.com/ws/obj?X-Amz-Signature=s"] = (200, None, DECK)
        self.assertEqual(self.client().download_attachment("att-0001", self.part)["sha256"], DECK_SHA)
        hop = self.fake.stream_calls[1]
        self.assertNotIn("Authorization", hop[1]); self.assertNotIn("X-Workspace-ID", hop[1])

    def test_same_origin_https_redirect_keeps_the_pat(self):
        base = "https://multica.example.com"
        self.fake.downloads[f"{base}/api/attachments/att-0001/download"] = (302, "/api/attachments/att-0001/signed-download?sig=1", b"")
        self.fake.downloads[f"{base}/api/attachments/att-0001/signed-download?sig=1"] = (200, None, DECK)
        self.client(base).download_attachment("att-0001", self.part)
        self.assertIn("Authorization", self.fake.stream_calls[1][1])

    def test_http_errors(self):
        self.fake.downloads[url("att-0001")] = (503, None, b"")
        self.assertTrue(self.rejected(self.client()).transient)
        self.fake.downloads[url("att-0001")] = (404, None, b"")
        error = self.rejected(self.client())
        self.assertEqual((error.reason_code, error.transient), ("download_http_404", False))


class Flow(Harness):
    """End to end: launch -> v2 result with an attachment -> reflow -> download -> board / get_task view."""

    def card(self) -> dict:
        snapshot = self.bridge.snapshot(include_multica=True)
        return agent_tools.task_card(snapshot["launches"][0])

    def rows(self) -> list[dict]:
        with self.bridge.store.tx() as db:
            return [dict(r) for r in db.execute("SELECT * FROM artifacts")]

    def run_flow(self, files: list[dict], attachments: list[dict], **kw) -> dict:
        self.launch()
        self.task_id = deliver(self.fake, files, attachments, **kw)
        self.bridge.sync(self.client)
        return self.card()

    def test_delivery_note_is_appended_once_before_the_tag(self):
        self.launch()
        description = next(c[2]["description"] for c in self.fake.calls if c[:2] == ("POST", "/api/issues"))
        self.assertTrue(description.startswith("please implement\n\n---\n交付说明（Agent Space）"))
        self.assertEqual(description.count("multica issue comment add"), 2)  # once per language
        self.assertIn('"schema_version":2,"attempt_id":"$MULTICA_TASK_ID"', description)
        self.assertRegex(description.splitlines()[-1], r"^crew\.correlation_id: [0-9a-f-]{36}$")
        self.assertIsNone(MENTION_RE.search(DELIVERY_NOTE))
        stored = self.bridge.snapshot(include_multica=False)["launches"][0]["description"]
        self.assertEqual(stored, "please implement")  # the card shows the user's own words, not the note

    def test_delivery_note_is_short_and_asks_nothing_the_agent_cannot_know(self):
        """Conductor ruling: <= 6 lines per language; result.md, the v2 last line, comment add --attachment; no commit."""
        body = DELIVERY_NOTE.splitlines()[1:]  # after the "---" rule
        split = next(i for i, line in enumerate(body) if line.startswith("Delivery"))
        self.assertLessEqual(split, 6); self.assertLessEqual(len(body) - split, 6)
        for language in (body[:split], body[split:]):
            text = "\n".join(language)
            self.assertIn("result.md", text); self.assertIn("--attachment", text); self.assertIn("$MULTICA_TASK_ID", text)
            self.assertIn("[]", text)  # conductor ruling: no files -> files []
        for guessed in ("fencing_token", "epoch", "commit_sha", "branch"):
            self.assertNotIn(guessed, DELIVERY_NOTE)
        # the template line, with the variable and placeholders filled in, is what the v2 parser accepts
        template = next(line.strip() for line in body if line.strip().startswith("ATTEMPT-RESULT "))
        filled = (template.replace("$MULTICA_TASK_ID", "t-1").replace("<file>", "deck.pptx")
                  .replace("<sha256>", DECK_SHA).replace("<bytes>", str(len(DECK))))
        record = conclusion.parse_line(filled, "t-1")
        self.assertEqual((record["files"], record["fencing_token"], record["epoch"], record["commit_sha"]), ([DECK_FILE], None, None, None))

    def test_normal_download(self):
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        card = self.run_flow([DECK_FILE], [attachment()])
        files = card["result"]["files"]
        self.assertEqual(len(files), 1)
        entry = files[0]
        path = Path(self.tmp.name) / "artifacts" / self.task_id / "deck.pptx"
        self.assertEqual(entry, {"name": "deck.pptx", "size": len(DECK), "sha256": DECK_SHA, "local_path": str(path),
                                 "attachment_id": "att-0001", "status": "downloaded", "reason_code": None,
                                 "href": f"/apps/agent-space-multica/api/artifacts/{self.task_id}/deck.pptx"})
        self.assertEqual(path.read_bytes(), DECK)
        self.assertEqual(list(path.parent.glob(".*.part")), [])
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("needs_confirm", "files_verified"))
        self.assertEqual([a["kind"] for a in card["result"]["artifacts"]], ["multica_issue"])  # no commit claimed: none shown
        self.assertEqual(self.bridge.artifact_file(self.task_id, "deck.pptx"), path)
        # GETs only: the comment list and the download; the write calls are the launch's own two
        self.assertEqual({c[0] for c in self.fake.calls if c[0] != "GET"}, {"POST", "PUT"})
        self.assertEqual(len([c for c in self.fake.calls if c[0] != "GET"]), 2)
        self.bridge.sync(self.client)  # a second sync never downloads again
        self.assertEqual(len(self.fake.stream_calls), 1)

    def test_attachment_of_another_task_or_wrong_uploader_is_refused(self):
        cases = (({}, {"source_task_id": "0000000e-0000-4000-8000-00000000000e"}, "attachment_wrong_task"),
                 ({"uploader_type": "member"}, {}, "uploader_not_agent"),
                 ({"uploader_id": "other-agent"}, {}, "uploader_mismatch"))
        for extra, kw, code in cases:
            with self.subTest(code=code):
                self.tearDown(); self.setUp()
                self.fake.downloads[url("att-0001")] = (200, None, DECK)
                card = self.run_flow([DECK_FILE], [attachment(**extra)], **kw)  # the result line itself comes from the task output
                entry = card["result"]["files"][0]
                self.assertEqual((entry["status"], entry["reason_code"], entry["local_path"]), ("rejected", code, None))
                self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("needs_confirm", "artifact_rejected"))
                self.assertEqual(self.fake.stream_calls, [])  # nothing was downloaded

    def test_missing_attachment_and_another_tasks_copy(self):
        card = self.run_flow([DECK_FILE], [])
        self.assertEqual(card["result"]["files"][0]["reason_code"], "attachment_missing")
        self.tearDown(); self.setUp()
        self.launch()
        self.task_id = deliver(self.fake, [DECK_FILE], [])
        self.fake.comments.append({"id": "cm-2", "source_task_id": "0000000e-0000-4000-8000-00000000000e", "content": "x",
                                   "attachments": [attachment()]})
        self.bridge.sync(self.client)
        entry = self.card()["result"]["files"][0]
        self.assertEqual((entry["reason_code"], entry["attachment_id"]), ("attachment_wrong_task", "att-0001"))
        self.assertEqual(self.fake.stream_calls, [])

    def test_sha256_or_size_mismatch(self):
        self.fake.downloads[url("att-0001")] = (200, None, DECK[:-1] + b"!")
        card = self.run_flow([DECK_FILE], [attachment()])
        entry = card["result"]["files"][0]
        self.assertEqual((entry["status"], entry["reason_code"], entry["local_path"]), ("rejected", "sha256_mismatch", None))
        directory = Path(self.tmp.name) / "artifacts" / self.task_id
        self.assertEqual(list(directory.iterdir()), [])  # .part removed, nothing renamed
        self.tearDown(); self.setUp()
        card = self.run_flow([DECK_FILE], [attachment(size=len(DECK) + 1)])  # Multica's size_bytes disagrees: not even fetched
        self.assertEqual(card["result"]["files"][0]["reason_code"], "size_mismatch")
        self.assertEqual(self.fake.stream_calls, [])

    def test_declared_over_100_mib(self):
        big = dict(DECK_FILE, size=MAX_DOWNLOAD_BYTES + 1)
        card = self.run_flow([big], [attachment(size=MAX_DOWNLOAD_BYTES + 1)])
        self.assertEqual(card["result"]["files"][0]["reason_code"], "too_large")
        self.assertEqual(self.fake.stream_calls, [])

    def test_redirect_to_http_rejects_the_file(self):
        self.fake.downloads[url("att-0001")] = (302, "http://cdn.example.com/deck.pptx", b"")
        card = self.run_flow([DECK_FILE], [attachment()])
        self.assertEqual(card["result"]["files"][0]["reason_code"], "redirect_not_https")
        self.assertEqual(len(self.fake.stream_calls), 1)  # the http target was never requested

    def test_name_with_a_path(self):
        card = self.run_flow([dict(DECK_FILE, name="../deck.pptx")], [attachment(name="../deck.pptx")])
        entry = card["result"]["files"][0]
        self.assertEqual((entry["name"], entry["status"], entry["reason_code"]), ("../deck.pptx", "rejected", "name_has_path"))
        self.assertEqual(self.fake.stream_calls, [])
        self.assertFalse((Path(self.tmp.name) / "deck.pptx").exists())

    def test_undeclared_attachment_is_listed_as_rejected(self):
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        card = self.run_flow([DECK_FILE], [attachment(), attachment("att-0002", "notes.html", 10)])
        by_name = {f["name"]: f for f in card["result"]["files"]}
        self.assertEqual(by_name["deck.pptx"]["status"], "downloaded")
        self.assertEqual((by_name["notes.html"]["status"], by_name["notes.html"]["reason_code"]), ("rejected", "attachment_not_declared"))
        self.assertEqual(len(self.fake.stream_calls), 1)

    def test_transient_failure_is_pending_then_retried_then_given_up(self):
        self.fake.downloads[url("att-0001")] = (503, None, b"")
        card = self.run_flow([DECK_FILE], [attachment()])
        self.assertEqual((card["result"]["files"][0]["status"], card["status_detail"]["reason_code"]), ("pending", "artifact_pending"))
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        self.bridge.sync(self.client)
        self.assertEqual(self.card()["result"]["files"][0]["status"], "downloaded")
        self.tearDown(); self.setUp()
        self.fake.downloads[url("att-0001")] = (503, None, b"")
        self.run_flow([DECK_FILE], [attachment()])
        for _ in range(artifacts.MAX_TRANSIENT_ATTEMPTS):
            self.bridge.sync(self.client)
        entry = self.card()["result"]["files"][0]
        self.assertEqual((entry["status"], entry["reason_code"]), ("rejected", "download_failed"))

    def test_v1_result_downloads_nothing_and_keeps_its_reason(self):
        self.launch(); self.bridge.sync(self.client)
        card = self.card()
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("needs_confirm", "commit_unverified"))
        self.assertEqual(card["result"]["files"], [])
        self.assertEqual([a["kind"] for a in card["result"]["artifacts"]], ["commit", "branch", "multica_issue"])
        self.assertEqual(self.fake.stream_calls, [])

    def unstructured(self, comment: str | None = "I built the deck; it is attached.", output: str = "Done, see the comment.") -> dict:
        """A real agent without ATTEMPT-RESULT: plain task output and (optionally) its own plain comment."""
        self.launch()
        task = self.fake.task_runs[0]
        task["result"]["output"] = output
        self.fake.comments = [{"id": "cm-9", "source_task_id": task["id"], "content": comment}] if comment else []
        self.bridge.sync(self.client)
        return self.card()

    def test_no_structured_result_goes_to_needs_confirm_with_the_comment(self):
        card = self.unstructured()
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("needs_confirm", "no_structured_result"))
        self.assertEqual((card["result"]["summary"], card["result"]["summary_source"]), ("I built the deck; it is attached.", "issue_comment"))
        self.assertIsNone(card["result"]["failure"])
        self.assertEqual(card["result"]["files"], [])
        self.assertEqual(card["needs_user"][0]["reason_code"], "no_structured_result")
        self.assertEqual(card["resumptions"][0]["outcome"], "succeeded_unstructured")
        node = next(n for n in card["timeline"] if n["node"] == "conclusion")
        self.assertEqual((node["state"], node["note"]), ("done", "no_structured_result"))
        self.assertIn("no ATTEMPT-RESULT", agent_tools.next_step(card))
        self.assertEqual(self.fake.stream_calls, [])

    def test_text_only_v2_result(self):
        card = self.run_flow([], [])  # the delivery note's own advice: no files -> "files":[]
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("needs_confirm", "text_only"))
        self.assertEqual((card["result"]["summary"], card["result"]["files"], card["result"]["failure"]), ("Deck ready: 5 slides.", [], None))
        self.assertEqual([a["kind"] for a in card["result"]["artifacts"]], ["multica_issue"])
        self.assertIn("text-only", agent_tools.next_step(card))
        self.assertEqual(self.fake.stream_calls, [])
        # no_structured_result stays for a result with no line at all
        self.tearDown(); self.setUp()
        self.assertEqual(self.unstructured()["status_detail"]["reason_code"], "no_structured_result")

    def test_no_structured_result_falls_back_to_the_output_and_still_fails_without_any_text(self):
        card = self.unstructured(comment=None)
        self.assertEqual((card["status_detail"]["reason_code"], card["result"]["summary"]), ("no_structured_result", "Done, see the comment."))
        self.tearDown(); self.setUp()
        card = self.unstructured(comment=None, output="")
        self.assertEqual((card["status_code"], card["result"]["failure"]["reason_code"]), ("failed", "no_attempt_result"))

    def test_a_malformed_result_line_still_fails_closed(self):
        self.launch()
        task = self.fake.task_runs[0]
        task["result"]["output"] = "done\nATTEMPT-RESULT " + json.dumps({"attempt_id": task["id"], "fencing_token": 1, "epoch": 1,
                                                                        "commit_sha": "nope", "branch": "b"})
        self.bridge.sync(self.client)
        card = self.card()
        self.assertEqual((card["status_code"], card["result"]["failure"]["reason_code"]), ("failed", "no_sha"))

    def test_cancelled_task_without_a_result_line_is_not_resumed(self):
        self.launch()
        self.bridge.mark(self.fake.task_runs[0]["id"], "cancel_requested")
        self.fake.task_runs[0]["result"]["output"] = "partial work"
        self.bridge.sync(self.client)
        self.assertEqual(self.card()["status_code"], "cancelled")

    def test_commit_and_files_together_stay_commit_unverified(self):
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        card = self.run_flow([DECK_FILE], [attachment()], commit_sha="b" * 40, branch="wi/deck")
        self.assertEqual(card["status_detail"]["reason_code"], "commit_unverified")
        self.assertEqual(card["result"]["files"][0]["status"], "downloaded")

    def test_files_stay_visible_when_multica_is_not_live(self):
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        self.run_flow([DECK_FILE], [attachment()])
        offline = agent_tools.task_card(self.bridge.snapshot(include_multica=False)["launches"][0])
        self.assertEqual(offline["result"]["files"][0]["status"], "downloaded")

    def test_local_route_serves_only_verified_files(self):
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        self.run_flow([DECK_FILE], [attachment()])
        root = Path(self.tmp.name) / "artifacts" / self.task_id
        (root / "planted.txt").write_text("not downloaded by the app")
        for task_id, name in ((self.task_id, "planted.txt"), (self.task_id, "../bridge.sqlite3"), (self.task_id, "..%2Fx"),
                              ("../x", "deck.pptx"), ("00000002-0000-4000-8000-000000000002", "deck.pptx")):
            with self.subTest(name=name), self.assertRaises(NotFound):
                self.bridge.artifact_file(task_id, name)


if __name__ == "__main__":
    unittest.main()
