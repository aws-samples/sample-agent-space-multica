# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""0.4.7 agent to agent (research report AGENT_TO_AGENT_RESEARCH.md, option A): another Multica agent works on the same issue.
Shown for what it is (role, how it was started, numbered within its own agent), never controlled from the app, and never the
result. Against the fake Multica of test_bridge / test_mcp (no network)."""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import agent_tools  # noqa: E402
from bridge import DELIVERY_NOTE, trigger_of  # noqa: E402
from multica_client import MENTION_RE, InputError  # noqa: E402
from test_bridge import AGENT  # noqa: E402
from test_mcp import RUNTIME  # noqa: E402
from test_live_findings import Harness, v2_line  # noqa: E402

B = "0000002b-0000-4000-8000-00000000002b"  # another agent: the reviewer
B_TASK = "0000000b-0000-4000-8000-0000000000b1"
B_TASK2 = "0000000b-0000-4000-8000-0000000000b2"
A_ROUND2 = "0000000e-0000-4000-8000-0000000000a2"
A_COMMENT = "c0000001-0000-4000-8000-000000000001"  # A's comment that @mentions B
B_COMMENT = "c0000002-0000-4000-8000-000000000002"  # B's review comment that @mentions A back


def clone(task: dict, new_id: str, **changes) -> dict:
    out = json.loads(json.dumps(task).replace(task["id"], new_id))
    out.update(rerun_of_task_id=None, **changes)
    return out


class Collaboration(Harness):
    def setUp(self) -> None:
        super().setUp()
        self.fake.extra_agents = [{"id": B, "name": "reviewer", "runtime_id": RUNTIME, "visibility": "workspace", "owner_id": "user-me", "shared_with": []}]

    def a_round1(self, text="Outline ready: 5 pages.") -> dict:
        first = self.fake.task_runs[0]
        first["result"]["output"] = text + "\n" + v2_line(first["id"])
        return first

    def b_task(self, first: dict, status: str, output: str = "Review: two changes needed", **changes) -> dict:
        task = clone(first, B_TASK, agent_id=B, status=status, attempt=1, created_at="2026-11-19T08:06:00Z",
                     started_at="2026-11-19T08:06:00Z", completed_at="2026-11-19T08:06:30Z" if status == "completed" else None,
                     result={"output": output + "\n" + v2_line(B_TASK)} if status == "completed" else None,
                     trigger_comment_id=A_COMMENT,
                     attribution={"source": "delegation", "evidence": {"kind": "comment", "ref_id": A_COMMENT}})
        task.update(changes)
        return task

    def comments(self):
        return [{"id": A_COMMENT, "author_type": "agent", "author_id": AGENT, "content": "Please review this."},
                {"id": B_COMMENT, "author_type": "agent", "author_id": B, "content": "Two changes needed."}]

    def runs(self, card):
        return [(n["attempt"], n["role"], (n["trigger"] or {}).get("kind"), (n["trigger"] or {}).get("by_name"), n["state"])
                for n in card["timeline"] if n["node"] == "run"]

    def test_mention_round_trip(self):
        """A delivers round 1 and @mentions B; while B reviews, the card is running/collaborating (and the details say B is
        running, not A completed); B @mentions A back, A's round 2 is the result. Every run is numbered within its agent."""
        ref = self.launch()["ref"]
        first = self.a_round1("Draft v1.")
        self.fake.comments = self.comments()[:1]
        self.fake.task_runs = [first, self.b_task(first, "running")]
        self.fake.active = (200, json.dumps({"tasks": [{"id": B_TASK}]}).encode())
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["stage"], card["status_detail"]["reason_code"]), ("running", "running", "collaborating"))
        self.assertEqual(card["status_detail"]["task_status"], "running")  # B's run the step waits on: no "completed" beside "running"
        self.assertEqual(card["status_detail"]["collaborator"], {"agent_id": B, "name": "reviewer", "task_id": B_TASK})
        self.assertEqual(self.runs(card), [(1, "assignee", "assign", None, "completed"), (1, "collaborator", "mention", "coder", "running")])
        self.assertEqual([(a["agent_name"], a["role"], a["attempt"]) for a in card["attempts"]], [("coder", "assignee", 1), ("reviewer", "collaborator", 1)])
        self.assertEqual(card["rerun_warnings"], ["rerun_after_delivery"])  # A delivered
        self.assertIn("reviewer", agent_tools.next_step(card))
        # the same words on the Bot's Dashboard row
        row = agent_tools.bot_record(self.server.BRIDGE.snapshot(include_multica=True), {ref: "build-bot"}, "build-bot", "connected",
                                     {"agents": [{"id": AGENT, "name": "coder"}, {"id": B, "name": "reviewer"}]})["rows"][0]
        self.assertEqual((row["status_code"], row["collab"]), ("running", "reviewer"))
        # B reviewed and @mentioned A back; A's round 2 delivered v2: the result is A's newest round, never B's words
        self.fake.comments = self.comments()
        a2 = clone(first, A_ROUND2, created_at="2026-11-19T08:07:00Z", trigger_comment_id=B_COMMENT,
                   attribution={"source": "delegation", "evidence": {"kind": "comment", "ref_id": B_COMMENT}},
                   result={"output": "Draft v2 after review.\n" + v2_line(A_ROUND2)})
        self.fake.task_runs = [first, self.b_task(first, "completed"), a2]
        self.fake.active = (200, b'{"tasks": []}')
        self.sync()
        card = self.code(ref)
        self.assertEqual(card["status_code"], "needs_confirm")
        self.assertEqual((card["result"]["raw_ref"]["task_id"], card["result"]["summary"]), (A_ROUND2, "Draft v2 after review."))
        self.assertEqual(self.runs(card), [(1, "assignee", "assign", None, "completed"), (1, "collaborator", "mention", "coder", "completed"),
                                           (2, "assignee", "mention", "reviewer", "completed")])
        self.assertNotIn("collaborator", card["status_detail"])  # only while collaborating
        # B's attachment is never planned for download (artifacts are A's, from A's own task)
        with self.store.tx() as db:
            self.assertFalse(db.execute("SELECT 1 FROM artifacts WHERE task_id=?", (B_TASK,)).fetchone())

    def test_the_comment_author_is_read_once(self):
        ref = self.launch()["ref"]
        first = self.a_round1()
        self.fake.comments = self.comments()[:1]
        self.fake.task_runs = [first, self.b_task(first, "running")]
        self.fake.active = (200, json.dumps({"tasks": [{"id": B_TASK}]}).encode())
        self.sync(); self.sync(); self.sync()
        reads = [path for method, path, _ in self.fake.calls if method == "GET" and path.split("?")[0].endswith("/comments")]
        self.assertEqual(len(reads), 1, reads)
        self.assertEqual(self.runs(self.code(ref))[1][2:4], ("mention", "coder"))

    def test_a_malformed_comments_answer_is_read_again(self):
        """0.5.4: comments that are not a list are not "the comment is gone": the trigger stays unresolved (no author
        concluded), the sync goes on, and the next sync reads the comments again."""
        ref = self.launch()["ref"]
        first = self.a_round1()
        self.fake.comments = {"comments": self.comments()[:1]}
        self.fake.task_runs = [first, self.b_task(first, "running")]
        self.fake.active = (200, json.dumps({"tasks": [{"id": B_TASK}]}).encode())
        self.sync()
        self.assertEqual(self.runs(self.code(ref))[1][2:4], ("mention", None))
        self.fake.comments = self.comments()[:1]
        self.sync(); self.sync()
        reads = [path for method, path, _ in self.fake.calls if method == "GET" and path.split("?")[0].endswith("/comments")]
        self.assertEqual(len(reads), 2, reads)  # the malformed answer, then one good read: then resolved
        self.assertEqual(self.runs(self.code(ref))[1][2:4], ("mention", "coder"))

    def test_a_deleted_trigger_comment_is_read_once_too(self):
        """Review S-1: the comments were read but the triggering one is gone: still "a comment", author unknown, and later
        syncs do not read the comments again for it."""
        ref = self.launch()["ref"]
        first = self.a_round1()
        self.fake.comments = []  # deleted
        self.fake.task_runs = [first, self.b_task(first, "running")]
        self.fake.active = (200, json.dumps({"tasks": [{"id": B_TASK}]}).encode())
        self.sync(); self.sync(); self.sync()
        reads = [path for method, path, _ in self.fake.calls if method == "GET" and path.split("?")[0].endswith("/comments")]
        self.assertEqual(len(reads), 1, reads)
        self.assertEqual(self.runs(self.code(ref))[1][2:4], ("mention", None))

    def test_a_collaborating_card_offers_no_cancel_and_keeps_the_delivered_result(self):
        """Review X-1 (PR25_PROBE_CANCEL): the only button used to be cancel; cancel_task(ref) took the assignee's delivered
        round, marked it cancel_requested, the other agent ran on, and the result was lost as completed_after_cancel."""
        ref = self.launch()["ref"]
        first = self.a_round1("Draft v1.")
        self.fake.comments = self.comments()[:1]
        self.fake.task_runs = [first, self.b_task(first, "running")]
        self.fake.active = (200, json.dumps({"tasks": [{"id": B_TASK}]}).encode())
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("running", "collaborating"))
        # 0.5.1: the only action is rerun, greyed (rerun_blocked) with why; never cancel
        self.assertEqual((card["actions"], card["rerun_blocked"], card["card_action"]), (["rerun"], "rerun_while_collaborating", {"action": "view", "primary": False}))
        self.assertNotIn("cancel_task with user_confirmed", agent_tools.next_step(card))
        self.assertIn("stop it in Multica", agent_tools.next_step(card))
        # a Bot that calls cancel anyway (the ref's task is the delivered round) is refused; nothing is marked or sent
        refused = self.call("cancel_task", ref=ref, user_confirmed=True)
        self.assertEqual((refused["ok"], refused["error"]), (False, "task_finished"))
        with self.assertRaises(InputError) as page:
            self.server.route("POST", f"/api/tasks/{first['id']}/cancel", {"user_confirmed": True})
        self.assertEqual(page.exception.code, "task_finished")
        self.assertFalse([path for method, path, _ in self.fake.calls if method == "POST" and path.endswith("/cancel")])
        with self.store.tx() as db:
            self.assertFalse(db.execute("SELECT 1 FROM local_marks WHERE mark='cancel_requested'").fetchone())
        # the reviewer finishes: the delivered round is the result, never completed_after_cancel
        self.fake.task_runs = [first, self.b_task(first, "completed")]
        self.fake.active = (200, b'{"tasks": []}')
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["result"]["summary"]), ("needs_confirm", "Draft v1."))
        self.assertNotEqual(card["status_detail"]["reason_code"], "completed_after_cancel")

    def test_a_retrying_card_still_cancels(self):
        """Review R-1 (PR25_PROBE_RETRYING): the latest round failed with attempts left (retrying). Its cancel is not the
        collaborating case: it marks the task and asks Multica to stop, as before 0.4.7."""
        ref = self.launch()["ref"]
        first = self.fake.task_runs[0]
        first.update(status="failed", attempt=1, max_attempts=2, failure_reason="runtime_offline", result=None)
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["actions"]), ("retrying", ["cancel"]))
        out = self.call("cancel_task", ref=ref, user_confirmed=True)
        self.assertTrue(out["ok"], out)
        self.assertEqual([path for method, path, _ in self.fake.calls if method == "POST" and path.endswith("/cancel")],
                         [f"/api/tasks/{first['id']}/cancel"])
        with self.store.tx() as db:
            self.assertTrue(db.execute("SELECT 1 FROM local_marks WHERE task_id=? AND mark='cancel_requested'", (first["id"],)).fetchone())

    def test_reassignment(self):
        """A reassigned the issue to B (no result line); B delivered. The result still comes from A only; B shows as reassigned."""
        ref = self.launch()["ref"]
        first = self.fake.task_runs[0]
        first["result"]["output"] = "Not my area, reassigned to the data agent."
        b = self.b_task(first, "completed", "Data pulled: 3 tables.", trigger_comment_id=None,
                        attribution={"source": "delegation", "evidence": {"kind": "issue_assignment", "ref_id": first["issue_id"]}})
        self.fake.task_runs = [first, b]
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("needs_confirm", "no_structured_result"))
        self.assertEqual(card["result"]["raw_ref"]["task_id"], first["id"])
        self.assertEqual(self.runs(card)[1][:3], (1, "collaborator", "reassign"))

    def test_child_done_wakeup(self):
        """A split the work into a sub-issue; when it closed, the platform woke A (child_done) and A delivered: that round is A's."""
        ref = self.launch()["ref"]
        first = self.fake.task_runs[0]
        first["result"]["output"] = "Split into MUL-9 for the reviewer; will finish when it closes."
        a2 = clone(first, A_ROUND2, created_at="2026-11-19T08:30:00Z", attribution={"source": "delegation", "evidence": {"kind": "rule_version"}},
                   result={"output": "Final after MUL-9.\n" + v2_line(A_ROUND2)})
        self.fake.task_runs = [first, a2]
        self.sync()
        card = self.code(ref)
        self.assertEqual(card["result"]["summary"], "Final after MUL-9.")
        self.assertEqual(self.runs(card), [(1, "assignee", "assign", None, "completed"), (2, "assignee", "wakeup", None, "completed")])

    def test_cancel_and_rerun_refuse_another_agents_task(self):
        ref = self.launch()["ref"]
        first = self.a_round1()
        self.fake.comments = self.comments()[:1]
        self.fake.task_runs = [first, self.b_task(first, "running")]
        self.fake.active = (200, json.dumps({"tasks": [{"id": B_TASK}]}).encode())
        self.sync()
        self.assertEqual(self.call("get_task", task_id=B_TASK)["task"]["ref"], ref)  # reading it is fine
        cancelled = self.call("cancel_task", task_id=B_TASK, user_confirmed=True)
        rerun = self.call("rerun_task", task_id=B_TASK, user_confirmed=True)
        preview = self.call("rerun_task", task_id=B_TASK)  # #51 review: the preview answers what the confirmed call answers
        for answer in (cancelled, rerun, preview):
            self.assertFalse(answer["ok"], answer)
            self.assertEqual(answer["error"], "not_assignee_task")
        self.assertFalse([path for method, path, _ in self.fake.calls if method == "POST" and B_TASK in path])
        with self.store.tx() as db:
            self.assertFalse(db.execute("SELECT 1 FROM local_marks WHERE task_id=?", (B_TASK,)).fetchone())  # nothing marked
        # the page's route refuses the same way (the HTTP layer answers the InputError as a 400 with its code)
        for action in ("cancel", "rerun"):
            with self.assertRaises(InputError) as refused:
                self.server.route("POST", f"/api/tasks/{B_TASK}/{action}", {"user_confirmed": True})
            self.assertEqual(refused.exception.code, "not_assignee_task")
        # 0.5.1: the assignee's own task is not rerun either while the other agent still runs (rerun_while_collaborating)
        self.assertEqual(self.call("rerun_task", task_id=first["id"], user_confirmed=True)["error"], "rerun_while_collaborating")

    def test_no_rerun_while_another_agent_still_runs(self):
        """0.5.1 (user ruling 2026-11-30): B is still reviewing round 1; a rerun would start a new round and replace the one B
        reviews. Refused by the page route, the Bot's tool (preview and confirmed alike) and greyed on the card, the same
        judgement as cancel's (another agent on the issue still running); nothing is marked or sent. Once B ends, rerun is back."""
        ref = self.launch()["ref"]
        first = self.a_round1("Draft v1.")
        self.fake.comments = self.comments()[:1]
        self.fake.task_runs = [first, self.b_task(first, "running")]
        self.fake.active = (200, json.dumps({"tasks": [{"id": B_TASK}]}).encode())
        self.sync()
        card = self.code(ref)
        self.assertEqual(card["rerun_blocked"], "rerun_while_collaborating")
        for confirmed in (False, True):
            refused = self.call("rerun_task", ref=ref, user_confirmed=confirmed)
            self.assertEqual((refused["ok"], refused["error"]), (False, "rerun_while_collaborating"))
            self.assertNotIn("preview", refused)
        with self.assertRaises(InputError) as page:
            self.server.route("POST", f"/api/tasks/{first['id']}/rerun", {"user_confirmed": True})
        self.assertEqual(page.exception.code, "rerun_while_collaborating")
        self.assertFalse([path for method, path, _ in self.fake.calls if method == "POST" and path.endswith(("/rerun", "/cancel"))])
        with self.store.tx() as db:
            self.assertFalse(db.execute("SELECT 1 FROM local_marks").fetchone())
        # B ends: the result waits for you and rerun is offered again
        self.fake.task_runs = [first, self.b_task(first, "completed")]
        self.fake.active = (200, b'{"tasks": []}')
        self.sync()
        self.assertEqual((self.code(ref)["status_code"], self.code(ref)["rerun_blocked"]), ("needs_confirm", None))
        self.assertIn("rerun", self.code(ref)["actions"])
        # B is asked in again after the app decided (a decided launch is no longer synced, so the card cannot know): the
        # backend reads the issue's task runs at the rerun and still refuses, before any write
        b2 = self.b_task(first, "running", id=B_TASK2, created_at="2026-11-19T08:08:00Z")
        self.fake.task_runs = [first, self.b_task(first, "completed"), b2]
        refused = self.call("rerun_task", ref=ref, user_confirmed=True)
        self.assertEqual((refused["ok"], refused["error"]), (False, "rerun_while_collaborating"))
        self.assertFalse([path for method, path, _ in self.fake.calls if method == "POST" and path.endswith(("/rerun", "/cancel"))])
        # B's second run ends: rerun is accepted again
        self.fake.task_runs = [first, self.b_task(first, "completed"), {**b2, "status": "completed"}]
        self.assertTrue(self.call("rerun_task", ref=ref, user_confirmed=True)["ok"])

    def test_the_waiting_for_you_row_never_offers_a_refused_rerun(self):
        """#51 review 1: a stalled task while another agent runs: the row (and the Bot's primary_action) leads with waiting,
        not with the rerun the backend would refuse; the card's details keep the greyed rerun."""
        ref = self.launch()["ref"]
        first = self.fake.task_runs[0]
        first.update(status="running", runtime_id="rt-gone", completed_at=None, result=None)
        self.fake.task_runs = [first, self.b_task(first, "running")]
        self.fake.active = (200, json.dumps({"tasks": [{"id": first["id"]}, {"id": B_TASK}]}).encode())
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["rerun_blocked"]), ("stalled", "rerun_while_collaborating"))
        self.assertEqual(card["actions"], ["rerun", "cancel"])
        [need] = card["needs_user"]
        self.assertEqual((need["primary_action"], need["secondary_actions"]), ("wait", ["cancel"]))
        self.assertNotIn("rerun", [b["action"] for b in need["buttons"]])
        self.assertFalse(any(b["primary"] for b in need["buttons"]))
        # a failed task's row leads with a new task instead
        entry = {"correlation_id": ref, "title": "t", "agent_id": AGENT,
                 "tasks": [{"id": "a", "agent_id": AGENT, "status": "failed"}, {"id": "b", "agent_id": B, "status": "running"}]}
        [failed] = agent_tools.needs_user_of(entry, "failed", "agent_error", "a", ["rerun", "dismiss"])
        self.assertEqual((failed["primary_action"], failed["secondary_actions"]), ("launch_again", ["dismiss"]))
        entry["tasks"][1]["status"] = "completed"  # nobody else runs: unchanged
        self.assertEqual(agent_tools.needs_user_of(entry, "failed", "agent_error", "a", ["rerun", "dismiss"])[0]["primary_action"], "rerun")

    def test_rerun_blocked_on_the_card_and_in_the_bots_words(self):
        """0.5.1: the card's rerun_blocked and next_step while another agent runs and the result already waits for you."""
        entry = {"agent_id": AGENT, "tasks": [{"id": "a", "agent_id": AGENT, "status": "completed"}, {"id": "b", "agent_id": B, "status": "running"}]}
        self.assertEqual(agent_tools.rerun_blocked_of(entry), "rerun_while_collaborating")
        entry["tasks"][1]["status"] = "completed"
        self.assertIsNone(agent_tools.rerun_blocked_of(entry))
        self.assertIsNone(agent_tools.rerun_blocked_of({"agent_id": AGENT, "tasks": None}))  # not live: the backend judges
        card = {"status_code": "needs_confirm", "status_detail": {"reason_code": "completed_with_conclusion"}, "actions": ["confirm_result", "rerun"],
                "rerun_blocked": "rerun_while_collaborating"}
        self.assertIn("rerun_while_collaborating", agent_tools.next_step(card))
        self.assertNotIn("rerun_while_collaborating", agent_tools.next_step({**card, "rerun_blocked": None}))

    def test_rerun_warnings_count_the_assignee_only(self):
        ref = self.launch()["ref"]
        first = self.fake.task_runs[0]
        first.update(status="running", completed_at=None, result=None)
        self.fake.comments = self.comments()[:1]
        self.fake.task_runs = [first, self.b_task(first, "completed")]
        self.fake.active = (200, json.dumps({"tasks": [{"id": first["id"]}]}).encode())
        self.sync()
        self.assertEqual(self.code(ref)["rerun_warnings"], [])  # B finishing its part is not a delivery of this task


class TriggerOf(unittest.TestCase):
    names = {AGENT: "coder", B: "reviewer"}

    def test_each_kind(self):
        base = {"id": "t", "agent_id": B}
        cases = [
            ({"trigger_comment_id": "c1"}, {"author_type": "agent", "author_id": AGENT}, ("mention", AGENT, "coder")),
            ({"trigger_comment_id": "c1", "initiator_name": "Ann"}, {"author_type": "member", "author_id": "u1"}, ("mention", None, "Ann")),
            ({"trigger_comment_id": "c1"}, None, ("mention", None, None)),  # the comment is gone: still a comment, author unknown
            ({"attribution_evidence": "issue_assignment"}, None, ("reassign", None, None)),
            ({"attribution_source": "delegation"}, None, ("wakeup", None, None)),
            ({"rerun_of_task_id": "x"}, None, ("rerun", None, None)),
            ({}, None, ("other", None, None)),
        ]
        for extra, comment, want in cases:
            got = trigger_of({**base, **extra}, AGENT, comment, self.names)
            self.assertEqual((got["kind"], got["by_agent_id"], got["by_name"]), want, extra)
        # the assignee's own first run is the hand-off itself
        self.assertEqual(trigger_of({"id": "t", "agent_id": AGENT, "attribution_evidence": "issue_assignment"}, AGENT, None, self.names)["kind"], "assign")
        self.assertEqual(trigger_of({"id": "t", "agent_id": AGENT}, AGENT, None, self.names)["kind"], "assign")


class DeliveryNote(unittest.TestCase):
    def test_parent_for_a_round_started_by_a_comment(self):
        zh, en = DELIVERY_NOTE.split("Delivery (Agent Space)")
        self.assertIn("--parent <触发评论>", zh)
        self.assertIn("--parent <that comment>", en)
        self.assertIsNone(MENTION_RE.search(DELIVERY_NOTE))
        self.assertNotIn("@", DELIVERY_NOTE)  # no @ at all, as check_write asks of any text written to Multica


if __name__ == "__main__":
    unittest.main()
