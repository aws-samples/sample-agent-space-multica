# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""The MCP answers stay under MAX_RESULT_CHARS however many tasks and rounds there are, and say what they leave out.

Live test 2026-12-30: 5 tasks were enough for list_tasks to answer result_too_large and show none of them. The rows are
written straight into the local store (what a sync would have cached); the cards come from the real derivation."""
from __future__ import annotations

import json
import sys
import time
import unittest
import uuid
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import mcp_server  # noqa: E402
from test_bridge import AGENT  # noqa: E402
from test_live_findings import Harness  # noqa: E402
from test_mcp import RUNTIME  # noqa: E402

LIMIT = mcp_server.MAX_RESULT_CHARS
ZH = "把第三部分改短，补上来源，并核对每一个数字；保留“结论先行”的结构。\n"


def uid(*parts) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "/".join(str(p) for p in parts)))


class SizeBase(Harness):
    def setUp(self) -> None:
        super().setUp()
        with self.store.tx() as db:
            for table in ("staged_files", "launch_details"):
                db.execute(f"DELETE FROM {table}")  # nosec B608 -- test setup; table names are a literal list
        self.sync()  # so the board is live

    def seed(self, name: str, *, rounds: int = 1, status: str = "completed", messages: int = 20, description: str = ZH * 20,
             summary: str = ZH * 40, sent: int = 1, returned: int = 1, title: str = "", flow: str = "", owner: str = "build-bot",
             acked: bool = False, files_in: dict[int, int] | None = None, file_name: str = "第{n}轮报告-{i}.docx", reviewer: bool = False) -> str:
        """One launch with this many rounds of the assigned agent, each started by the user's feedback on the one before.
        returned: files per round, files_in: {round: files} where one differs. reviewer: another agent still runs on the issue."""
        ref, base = uid(name), time.time() - 86400 + int(uid(name)[:4], 16)
        runs = [uid(name, "run", n) for n in range(rounds)]
        final_status = status
        with self.store.tx() as db:
            decision = {"terminal": final_status in ("completed", "failed"), "reason": final_status, "task_id": runs[-1],
                        "eligibility": {"eligible": final_status == "completed", "reason": "failed_record_only" if final_status == "failed" else ""}}
            db.execute("INSERT INTO launches(correlation_id,idempotency_key,local_step_id,title,agent_id,state,issue_id,issue_identifier,closed,"
                       "decision,created_at,updated_at,flow_id,flow_title) VALUES(?,?,?,?,?,'assigned',?,?,?,?,?,?,?,?)",
                       (ref, f"key-{name}", "bot:build-bot", title or f"整理季度报告 {name}", AGENT, uid(name, "issue"), f"MUL-{name}",
                        int(decision["terminal"]), json.dumps(decision), base, base, flow or ref, "报告流程" if flow else None))
            db.execute("INSERT INTO launch_details(correlation_id,description) VALUES(?,?)", (ref, description))
            if owner:
                db.execute("INSERT INTO launch_owners(correlation_id,bot_slug,session_label,at) VALUES(?,?,'',?)", (ref, owner, base))
            for n, run in enumerate(runs):
                last = n == rounds - 1
                stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(base + n * 600))
                state = final_status if last else "completed"
                files = [{"name": file_name.format(n=n + 1, i=i), "sha256": f"{n:064x}", "size": 48213} for i in range((files_in or {}).get(n + 1, returned))]
                conclusion = {"ok": True, "channel": "issue_comment", "excerpt": {"text": summary[:1500], "source": "output", "links": []},
                              "record": {"schema_version": 2, "attempt_id": run, "commit_sha": None, "branch": None, "files": files}}
                data = {"id": run, "agent_id": AGENT, "runtime_id": RUNTIME, "issue_id": uid(name, "issue"), "status": state, "attempt": 1,
                        "max_attempts": 2, "created_at": stamp, "started_at": stamp, "completed_at": None if state == "running" else stamp,
                        "failure_reason": "agent_error" if state == "failed" else None,
                        "trigger_comment_id": uid(name, "comment", n) if n else None, "trigger": {"kind": "mention"}}
                db.execute("INSERT INTO tasks(task_id,correlation_id,data,conclusion,observed_at) VALUES(?,?,?,?,?)",
                           (run, ref, json.dumps(data), json.dumps(conclusion) if state == "completed" else None, stamp))
                for seq in range(1, messages + 1):
                    db.execute("INSERT INTO messages(task_id,seq,type,summary,created_at) VALUES(?,?,?,?,?)",
                               (run, seq, "assistant", (ZH.strip() * 6)[:160] + "…", stamp))
                if state == "completed":
                    db.execute("INSERT INTO resumptions(correlation_id,final_task_id,outcome,conclusion,marked_at,local_ref) VALUES(?,?,?,?,?,?)",
                               (ref, run, "succeeded_with_files", json.dumps(conclusion), base + n * 600 + 1, "manual:ok" if last and acked else None))
                    for item in files:
                        db.execute("INSERT INTO artifacts(task_id,name,correlation_id,attachment_id,size,sha256,status,local_path,updated_at)"
                                   " VALUES(?,?,?,?,?,?,'downloaded',?,?)", (run, item["name"], ref, uid(run, item["name"]), item["size"],
                                                                            item["sha256"], f"/data/artifacts/{run}/{item['name']}", base))
                if not last:
                    db.execute("INSERT INTO feedbacks(correlation_id,task_id,comment_id,chars,outcome,at) VALUES(?,?,?,?,?,?)",
                               (ref, run, uid(name, "comment", n + 1), 40, "queued", base + n * 600 + 2))
                for i in range(sent):
                    used_by = f"feedback:{ref}:{runs[n - 1]}" if n else ref
                    db.execute("INSERT INTO staged_files(stage_id,owner,name,size,sha256,content_type,path,created_at,multica_attachment_id,used_by,"
                               "used_at,bound) VALUES(?,?,?,?,?,'text/markdown','',?,?,?,?,1)",
                               (uid(run, "sent", i), "page", f"补充材料-{n + 1}-{i}.md", 1200, f"{i:064x}", base, uid(run, "att", i), used_by, base + n * 600))
            if reviewer:
                other = {"id": uid(name, "reviewer"), "agent_id": uid("reviewer"), "runtime_id": RUNTIME, "issue_id": uid(name, "issue"), "status": "running",
                         "attempt": 1, "max_attempts": 2, "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(base + rounds * 600))}
                db.execute("INSERT INTO tasks(task_id,correlation_id,data,observed_at) VALUES(?,?,?,?)", (other["id"], ref, json.dumps(other), other["created_at"]))
        return ref

    def confirm(self, refs: list[str]) -> None:
        """The user confirmed these results (what confirm_result writes)."""
        with self.store.tx() as db:
            for ref in refs:
                db.execute("UPDATE resumptions SET local_ref='bot:ok' WHERE correlation_id=?", (ref,))

    def raw(self, name: str, **args) -> str:
        response = mcp_server.handle({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": args}}, lambda: self.tools)
        return response["result"]["content"][0]["text"]


class ListTasks(SizeBase):
    def listed(self, **args) -> dict:
        text = self.raw("list_tasks", **args)
        self.assertLessEqual(len(text), LIMIT)
        out = json.loads(text)
        self.assertTrue(out["ok"], out)
        return out

    def assert_what_matters_is_kept(self, out: dict) -> None:
        """Every listed card against the board's own: state, ref, issue and what the user can do are never cut."""
        board = {card["ref"]: card for card in self.board()["tasks"]}
        for card in out["tasks"]:
            whole = board[card["ref"]]
            for key in ("status_code", "stage", "terminal", "actions"):
                self.assertEqual(card[key], whole[key])
            self.assertEqual(card["multica"]["identifier"], whole["multica"]["identifier"])
            self.assertEqual(card["status_detail"]["reason_code"], whole["status_detail"]["reason_code"])
            self.assertEqual(len(card["needs_user"]), len(whole["needs_user"]))
            for mine, theirs in zip(card["needs_user"], whole["needs_user"]):
                for key in ("kind", "reason_code", "task_id", "final_task_id", "primary_action", "secondary_actions"):
                    self.assertEqual(mine.get(key), theirs.get(key))

    def test_five_tasks_with_many_rounds_are_all_listed(self):
        for rounds in (1, 5, 6, 12):
            with self.subTest(rounds=rounds):
                self.setUp()
                refs = {self.seed(f"t{i}", rounds=rounds, sent=5, returned=2) for i in range(5)}
                self.assertGreater(len(json.dumps(self.board()["tasks"], ensure_ascii=False)), LIMIT)  # the whole cards do not fit
                for args in ({}, {"limit": 50}, {"open_only": True}):
                    out = self.listed(**args)
                    self.assertEqual({card["ref"] for card in out["tasks"]}, refs)
                    self.assertEqual((out["total"], out["counts"]["needs_you"], out["shortened"]["count"]), (5, 5, 5))
                    self.assertNotIn("not_listed", out)
                    self.assert_what_matters_is_kept(out)
                for card in out["tasks"]:  # what is left out is named, never shown as empty; get_task has it
                    self.assertNotIn("attempts", card)
                    self.assertGreater(card["shortened"]["attempts"], 1000)
                    self.assertTrue(card["result"]["summary"].endswith("…"))
                    self.assertGreater(card["shortened"]["result.summary"], 1000)
                    self.assertEqual(len(card["result"]["files"]), 2)

    def test_fifty_tasks_are_all_listed_and_the_rest_is_announced(self):
        states = ("completed", "running", "failed")
        for i in range(60):
            self.seed(f"n{i}", rounds=3, status=states[i % 3], title="题" * 200)
        out = self.listed(limit=50)
        self.assertEqual((len(out["tasks"]), out["total"], out["counts"]["needs_you"]), (50, 60, 40))
        self.assert_what_matters_is_kept(out)
        self.assertEqual((out["not_listed"]["count"], out["not_listed"]["next_offset"]), (10, 50))
        rest = self.listed(limit=50, offset=50)
        self.assertNotIn("not_listed", rest)
        self.assertEqual(out["not_listed"]["needs_user"], sum(bool(card["needs_user"]) for card in rest["tasks"]))
        self.assertEqual([card["ref"] for card in out["tasks"] + rest["tasks"]], [card["ref"] for card in self.board()["tasks"]])
        # the tasks waiting on the user get the longer cards first
        longer = [card for card in out["tasks"] if "all_other_fields" not in card["shortened"]]
        self.assertTrue(longer and all(card["needs_user"] for card in longer))
        self.assertEqual(self.listed(offset=60)["tasks"], [])

    def test_a_limit_alone_also_says_what_is_not_listed(self):
        for i in range(3):
            self.seed(f"s{i}", messages=1, summary="好", description="")
        out = self.listed(limit=2)
        self.assertEqual((len(out["tasks"]), out["not_listed"]["count"], out["not_listed"]["next_offset"]), (2, 1, 2))
        self.assertNotIn("shortened", out)  # these fit, so they are the page's own cards
        self.assertIn("attempts", out["tasks"][0])

    def test_acting_between_two_pages_is_announced_on_the_last_page_too(self):  # PR #68 review B1
        refs = {self.seed(f"p{i}", messages=0) for i in range(30)}
        first = self.listed(open_only=True)
        self.assertIn("offset=0", first["not_listed"]["hint"])
        self.assertNotIn("page_note", first)
        done = [card["ref"] for card in first["tasks"][:5]]
        self.confirm(done)
        second = self.listed(open_only=True, offset=first["not_listed"]["next_offset"])
        self.assertNotIn("not_listed", second)
        missed = refs - set(done) - {card["ref"] for card in first["tasks"] + second["tasks"]}
        self.assertEqual(len(missed), 5)  # the reviewer's case: five tasks still wait and are on neither page
        self.assertIn("offset=0", second["page_note"])
        self.assertIn("offset=0", self.listed(open_only=True, offset=40)["page_note"])  # past the end as well
        self.assertEqual({card["ref"] for card in self.listed(open_only=True, limit=50)["tasks"]}, refs - set(done))  # what the note asks for

    def test_an_answer_just_under_the_limit_is_not_shortened(self):  # PR #68 review, minor 1
        for i in range(4):
            self.seed(f"j{i}", messages=5)
        pad = self.board()["tasks"][0]["ref"]  # this task's description fills the answer up to the target
        for limit, target in ((20, LIMIT - 500), (20, LIMIT), (3, LIMIT)):
            with self.subTest(limit=limit, target=target):
                with self.store.tx() as db:
                    db.execute("UPDATE launch_details SET description='' WHERE correlation_id=?", (pad,))
                room = target - len(self.raw("list_tasks", limit=limit))
                with self.store.tx() as db:
                    db.execute("UPDATE launch_details SET description=? WHERE correlation_id=?", ("x" * room, pad))
                text = self.raw("list_tasks", limit=limit)
                self.assertEqual((len(text), "shortened" in json.loads(text)), (target, False))

    def test_the_shortest_card_says_what_must_not_be_missed(self):  # PR #68 review S2 and minor 4
        waiting = {self.seed(f"q{i}", rounds=3, reviewer=True) for i in range(40)}
        confirmed = {self.seed(f"c{i}", rounds=3, acked=True, flow=uid("pickup flow")) for i in range(10)}
        out = self.listed(limit=50)
        self.assertEqual(len(out["tasks"]), 50)
        board = {card["ref"]: card for card in self.board()["tasks"]}
        brief = [card for card in out["tasks"] if "all_other_fields" in card.get("shortened", {})]
        self.assertTrue({card["ref"] for card in brief} & waiting)
        for card in out["tasks"]:
            whole = board[card["ref"]]
            self.assertEqual((card.get("bot_pickup"), card.get("rerun_blocked")), (whole["bot_pickup"], whole["rerun_blocked"]))
            self.assertEqual((card.get("flow") or {}).get("step"), (whole["flow"] or {}).get("step"))
            if card["ref"] in confirmed:  # resumed, but the Bot's own step has not continued: not done yet
                self.assertEqual((card["status_code"], card["bot_pickup"]["state"]), ("resumed", "pending"))
        self.assertTrue(all(card["rerun_blocked"] == "rerun_while_collaborating" for card in brief if card["ref"] in waiting))
        # a waiting pick-up has no needs_user to speak for it, so it gets a longer card first
        self.assertTrue(any(card["ref"] in confirmed for card in out["tasks"] if "all_other_fields" not in card["shortened"]))

    def test_a_long_flow_is_listed_step_by_step(self):
        flow = uid("flow")
        for i in range(50):
            self.seed(f"w{i}", flow=flow, title="步" * 200)
        out = self.listed(limit=50, flow_id=flow)
        self.assertEqual(len(out["tasks"]), 50)
        self.assert_what_matters_is_kept(out)
        lean = next(card for card in out["tasks"] if "flow.steps" in card["shortened"])
        self.assertEqual((lean["flow"]["total_known"], "steps" in lean["flow"]), (50, False))
        self.assertEqual([card["flow"]["step"] for card in out["tasks"]], list(range(1, 51)))

    def test_text_that_grows_when_escaped(self):
        for i in range(50):
            self.seed(f"e{i}", description='"\\\n\x01' * 2000, summary='"\\\x01' * 500, title='"\\' * 100, owner="")
        out = self.listed(limit=50)
        self.assertEqual((len(out["tasks"]), len(out["unowned_refs"])), (50, 50))
        self.assert_what_matters_is_kept(out)

    def test_the_page_still_gets_whole_cards(self):
        ref = self.seed("page", rounds=30)
        self.listed()
        card = self.code(ref)
        self.assertEqual((len(card["attempts"]), len(card["resumptions"]), len(card["attached_files"])), (30, 30, 30))
        self.assertNotIn("shortened", card)
        self.assertNotIn("files", card["resumptions"][0])


class OneTask(SizeBase):
    def got(self, ref: str, **args) -> dict:
        text = self.raw("get_task", ref=ref, **args)
        self.assertLessEqual(len(text), LIMIT)
        out = json.loads(text)
        self.assertTrue(out["ok"], out)
        return out

    def test_many_rounds_are_read_page_by_page_without_a_gap(self):
        for rounds in (8, 40):
            with self.subTest(rounds=rounds):
                ref = self.seed(f"r{rounds}", rounds=rounds, sent=5, returned=3)
                whole = self.tools._card(ref=ref)[2]
                out = self.got(ref)
                self.assertEqual(out["task"]["attempts"][-1], whole["attempts"][-1])  # the current round is always there
                for key in ("needs_user", "actions", "buttons", "result", "multica", "description"):
                    self.assertEqual(out["task"][key], whole[key])
                self.assertEqual([n["node"] for n in out["task"]["timeline"] if n["node"] != "run"], [n["node"] for n in whole["timeline"] if n["node"] != "run"])
                self.assertEqual(out["shortened"]["shown"]["attempts"], f"{len(out['task']['attempts'])} of {rounds}")
                seen = {key: [] for key in ("attempts", "chain", "resumptions", "attached_files")}
                calls = 0
                while True:
                    calls += 1
                    for key in seen:
                        seen[key] = out["task"][key] + seen[key]
                    more = out["shortened"]["next_history_offset"]
                    if more is None:
                        break
                    out = self.got(ref, history_offset=more)
                self.assertEqual(seen, {key: whole[key] for key in seen})
                self.assertLess(calls, 100)

    def walk(self, ref: str) -> list[dict]:
        """Every answer from the newest round on, following next_history_offset; each shows a summary and says what it cut."""
        whole = self.tools._card(ref=ref)[2]
        totals = {row["final_task_id"]: len(row["files"]) for row in whole["resumptions"]}
        pages, offset, runs = [], 0, []
        while offset is not None:
            out = self.got(ref, history_offset=offset) if offset else self.got(ref)
            pages.append(out)
            card, shown = out["task"], out["shortened"]["shown"]
            self.assertTrue(card["result"]["summary"])
            if card["result"]["summary"] != whole["result"]["summary"]:
                self.assertIn("result.summary", shown)
            have, total = len(card["result"]["files"]), len(whole["result"]["files"])
            self.assertEqual(shown.get("result.files"), None if have == total else f"{have} of {total}")
            for row in card["resumptions"]:
                have, total = len(row["files"]), totals[row["final_task_id"]]
                self.assertEqual(row.get("files_shown"), None if have == total else f"{have} of {total}")
            self.assertEqual("resumptions[].files" in shown, any("files_shown" in row for row in card["resumptions"]))
            runs = [row["task_id"] for row in card["attempts"]] + runs
            after = out["shortened"]["next_history_offset"]
            self.assertTrue(after is None or after > offset)
            offset = after
        self.assertEqual(runs, [row["task_id"] for row in whole["attempts"]])  # back to round 1, no gap, none twice
        return pages

    def test_one_round_with_hundreds_of_files_never_hides_the_result_or_the_older_rounds(self):  # PR #68 review S1
        name = "截图-第{i}页-最终版本.png"
        for crowded in (1, 2, 3, 4):
            for count in (180, 220, 1000):
                with self.subTest(round=crowded, files=count):
                    self.setUp()
                    ref = self.seed("crowd", rounds=4, returned=1, files_in={crowded: count}, file_name=name)
                    pages = self.walk(ref)
                    self.assertTrue(pages[0]["task"]["result"]["files"])
                    self.assertEqual(pages[0]["task"]["result"]["summary"], (ZH * 40)[:1500])
                    self.assert_only_a_round_alone_is_cut(pages)
                    if crowded < 4:  # the current round is small: nothing of it is cut on the first page
                        whole = self.tools._card(ref=ref)[2]
                        for key in ("result", "description", "needs_user", "actions"):
                            self.assertEqual(pages[0]["task"][key], whole[key], key)
                        self.assertNotIn("files_shown", pages[0]["task"]["resumptions"][-1])

    def assert_only_a_round_alone_is_cut(self, pages: list[dict]) -> None:
        for out in pages:
            rows = out["task"]["resumptions"]
            if any("files_shown" in row for row in rows):
                self.assertEqual(len(rows), 1, out["shortened"])

    def test_the_rounds_in_the_middle_keep_all_their_files(self):  # PR #68 second review N1
        for rounds in (5, 6, 8):
            for count in (3, 10, 16):
                with self.subTest(rounds=rounds, files=count):
                    self.setUp()
                    ref = self.seed("mid", rounds=rounds, returned=count, file_name="报告-{i:02d}.docx")
                    whole = self.tools._card(ref=ref)[2]
                    pages = [self.got(ref)] if "shortened" not in self.got(ref) else self.walk(ref)
                    self.assertEqual([row for out in reversed(pages) for row in out["task"]["resumptions"]], whole["resumptions"])
                    self.assertEqual(pages[0]["task"]["result"], whole["result"])

    def test_a_crowded_current_round_leaves_the_older_pages_to_the_older_rounds(self):
        ref = self.seed("now", rounds=6, returned=16, files_in={6: 1000})
        pages = self.walk(ref)
        self.assert_only_a_round_alone_is_cut(pages)
        self.assertGreater(len(pages[0]["task"]["result"]["files"]), 50)  # as many as fit, not just the first five
        self.assertTrue(all(len(row["files"]) == 16 for out in pages[1:] for row in out["task"]["resumptions"]))
        self.assertLess(len(pages), 5)  # several rounds on a page, not one by one

    def test_an_older_round_gets_its_files_before_the_current_ones_are_repeated(self):  # PR #69 review N-1
        ref = self.seed("old", rounds=6, returned=16, file_name="图" * 148 + "{n}-{i}.png", description="说" * 8000, summary="摘" * 1500)
        out = self.got(ref, history_offset=2)
        self.assertNotIn("resumptions[].files", out["shortened"]["shown"])
        self.assertEqual([len(row["files"]) for row in out["task"]["resumptions"]], [16])
        self.assertLess(len(out["task"]["result"]["files"]), 16)  # what gives way is what the first page has
        self.assertEqual((len(out["task"]["description"]), len(out["task"]["result"]["summary"])), (8000, 1500))  # the texts do not
        for page in self.walk(ref)[1:]:
            self.assertNotIn("resumptions[].files", page["shortened"]["shown"])

    def test_long_file_names_and_texts_that_grow_when_escaped_keep_the_result(self):  # PR #68 review S1, the other input
        ref = self.seed("esc", rounds=3, returned=16, file_name="图" * 148 + "{n}-{i}.png", summary="\x01" * 1500, description="\x01" * 8000,
                        title="\x01" * 200)
        first = self.walk(ref)[0]["shortened"]["shown"]
        self.assertEqual((first["description"], first["result.summary"]), ("first 1000 of 8000 characters", "first 500 of 1500 characters"))

    def test_no_card_is_too_big_to_page_through(self):
        ref = self.seed("tiny", rounds=5, returned=3)
        with mock.patch.object(mcp_server, "MAX_RESULT_CHARS", 6_000):  # not even one shortened round fits
            offset, pages = None, 0
            while pages == 0 or offset is not None:
                text = self.raw("get_task", ref=ref, **({"history_offset": offset} if offset else {}))
                self.assertLessEqual(len(text), 6_000)
                out = json.loads(text)
                self.assertTrue(out["task"]["result"]["summary"])
                self.assertEqual(out["task"]["actions"], self.code(ref)["actions"])
                offset, pages = out["shortened"]["next_history_offset"], pages + 1
        self.assertEqual(pages, 5)

    def test_a_card_that_fits_is_unchanged(self):
        ref = self.seed("small", rounds=2)
        out = self.got(ref)
        self.assertNotIn("shortened", out)
        self.assertEqual(len(out["task"]["attempts"]), 2)

    def test_long_texts_many_files_and_a_long_flow(self):
        flow = uid("big flow")
        for i in range(120):
            self.seed(f"b{i}", flow=flow, title="步" * 200, messages=0)
        ref = self.seed("big", rounds=3, flow=flow, description='"\\\n\x01' * 2000, returned=60)
        out = self.got(ref)
        self.assertEqual((out["task"]["ref"], out["task"]["status_code"], out["task"]["needs_user"][0]["kind"]), (ref, "needs_confirm", "confirm_result"))
        self.assertRegex(out["shortened"]["shown"]["result.files"], r"^\d+ of 60$")
        self.assertRegex(out["shortened"]["shown"]["flow.steps"], r"^\d+ of 121$")
        self.walk(ref)

    def test_a_repeated_launch_returns_the_card_of_a_task_with_many_rounds(self):
        ref = self.seed("again", rounds=30)
        text = self.raw("launch_task", title="x", agent_id=AGENT, idempotency_key="key-again", bot_slug="build-bot", user_confirmed=True)
        self.assertLessEqual(len(text), LIMIT)
        out = json.loads(text)
        self.assertEqual((out["ok"], out.get("duplicate"), out["ref"], out["task"]["ref"]), (True, True, ref, ref))
        self.assertIn("next_history_offset", out["shortened"])


class NeedsUser(SizeBase):
    def test_what_does_not_fit_is_counted(self):
        for i in range(130):
            self.seed(f"u{i}", messages=0, title="题" * 200)
        text = self.raw("list_needs_user")
        self.assertLessEqual(len(text), LIMIT)
        out = json.loads(text)
        self.assertEqual((out["ok"], len(out["needs_you"]) + out["not_listed"]["count"]), (True, 130))
        seen, offset = set(), 0
        while offset is not None:  # and the way it names reaches all of them
            page = json.loads(self.raw("list_tasks", open_only=True, limit=50, offset=offset))
            seen |= {card["ref"] for card in page["tasks"] if card["needs_user"]}
            offset = page.get("not_listed", {}).get("next_offset")
        self.assertEqual(len(seen), 130)
        self.assertIn("offset=0", out["not_listed"]["hint"])

    def test_items_just_under_the_limit_are_all_there(self):
        self.seed("only", messages=0, title="x")
        room = LIMIT - 200 - len(self.raw("list_needs_user"))
        with self.store.tx() as db:
            db.execute("UPDATE launches SET title=?", ("x" * room,))
        out = json.loads(self.raw("list_needs_user"))
        self.assertEqual((len(out["needs_you"]), "not_listed" in out), (1, False))


if __name__ == "__main__":
    unittest.main()
