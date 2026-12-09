# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""The 2026-11-26 live-test findings (docs/agent-space-multica/reviews/TEST_FINDINGS_FIX_CHANGES.md), PR A: #2, #3, #4, #5
and #6. Each class reproduces what the hand-off note recorded against the fake Multica from test_bridge (no network)."""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_bridge import AGENT, fixture  # noqa: E402
from test_mcp import McpHarness  # noqa: E402

SECOND = "0000000e-0000-4000-8000-00000000000e"


def v2_line(task_id: str, files: list | None = None) -> str:
    return "ATTEMPT-RESULT " + json.dumps({"schema_version": 2, "attempt_id": task_id, "files": files or []})


class Harness(McpHarness):
    def code(self, ref):
        return next(t for t in self.board()["tasks"] if t["ref"] == ref)

    def node(self, card, name):
        return next(n for n in card["timeline"] if n["node"] == name)

    def first_round_delivers(self) -> dict:
        """Round 1 hands back a v2 result (text only) in its output, as the delivery note asks."""
        first = self.fake.task_runs[0]
        first["result"]["output"] = "Outline ready: 5 pages.\n" + v2_line(first["id"])
        return first

    def second_round(self, first: dict, **changes) -> dict:
        """A second task Multica started on the same issue by itself (not a rerun from the app: no rerun_of_task_id)."""
        second = json.loads(json.dumps(first).replace(first["id"], SECOND))
        second.update(created_at="2026-11-19T08:06:00Z", started_at="2026-11-19T08:06:00Z", completed_at="2026-11-19T08:06:30Z",
                      rerun_of_task_id=None)
        second.update(changes)
        self.fake.task_runs = [first, second]
        return second


class LaterRoundWithoutResult(Harness):
    """#2 (LIVE-41): round 1 delivered, Multica ran the issue once more, round 2 wrote no ATTEMPT-RESULT, and the app
    judged the task on round 2: failed with conclusion_no_attempt_result."""

    def assert_round_one_stands(self, ref, first):
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("needs_confirm", "text_only"))
        self.assertEqual(card["needs_user"][0]["final_task_id"], first["id"])
        self.assertEqual([r["final_task_id"] for r in card["resumptions"]], [first["id"]])
        self.assertEqual(card["result"]["summary"], "Outline ready: 5 pages.")
        self.assertEqual(self.node(card, "conclusion")["state"], "done")
        self.assertEqual([n.get("task_id") for n in card["timeline"] if n["node"] == "run"], [first["id"], SECOND])  # both rounds shown
        self.assertIsNone(card["failure_code"])
        return card

    def test_an_empty_second_round_does_not_fail_the_task(self):
        ref = self.launch()["ref"]
        first = self.first_round_delivers()
        self.second_round(first, result={"output": ""})
        self.sync()
        self.assert_round_one_stands(ref, first)

    def test_a_second_round_that_only_says_already_done_does_not_replace_the_result(self):
        ref = self.launch()["ref"]
        first = self.first_round_delivers()
        self.second_round(first, result={"output": "Already done, see the comment above."})
        self.fake.comments = [{"id": "cm-2", "source_task_id": SECOND, "content": "Confirmed: the outline is already attached."}]
        self.sync()
        self.assert_round_one_stands(ref, first)

    def test_a_malformed_comments_answer_decides_nothing(self):
        """0.5.4: comments that are not a list are Multica misbehaving, not "no comments": the sync fails and is tried again,
        and the task is not judged (closed) on a read it could not make."""
        from multica_client import MulticaError
        ref = self.launch()["ref"]
        first = self.first_round_delivers()
        self.second_round(first, result={"output": "Already done, see the comment above."})
        self.fake.comments = {"comments": [{"id": "cm-2", "source_task_id": SECOND, "content": "Confirmed."}]}
        with self.assertRaises(MulticaError) as failed:
            self.sync()
        self.assertEqual(failed.exception.code, "invalid_comments_response")
        with self.store.tx() as db:
            self.assertEqual(db.execute("SELECT closed FROM launches WHERE correlation_id=?", (ref,)).fetchone()["closed"], 0)
            self.assertFalse(db.execute("SELECT 1 FROM tasks WHERE conclusion IS NOT NULL").fetchone())
        self.fake.comments = [{"id": "cm-2", "source_task_id": SECOND, "content": "Confirmed: the outline is already attached."}]
        self.sync()  # Multica answers properly again: judged as before
        self.assert_round_one_stands(ref, first)

    def test_a_failed_second_round_does_not_fail_the_task(self):
        ref = self.launch()["ref"]
        first = self.first_round_delivers()
        self.second_round(first, status="failed", result=None, attempt=2, max_attempts=2, failure_reason="agent_error")
        self.sync()
        self.assert_round_one_stands(ref, first)

    def test_a_rerun_from_the_app_still_replaces_the_old_result(self):
        # 0.4.3 C-1 holds: a rerun the user asked for is the attempt that counts, even when it hands back nothing
        ref = self.launch()["ref"]
        first = self.first_round_delivers()
        self.sync()
        self.assertTrue(self.call("rerun_task", ref=ref, user_confirmed=True)["ok"])
        self.second_round(first, result={"output": ""}, rerun_of_task_id=first["id"])
        self.sync()
        card = self.code(ref)
        self.assertEqual(card["status_code"], "failed")
        self.assertEqual([r["superseded"] for r in card["resumptions"]], [True])

    def test_a_malformed_result_line_in_the_second_round_still_fails_closed(self):
        ref = self.launch()["ref"]
        first = self.first_round_delivers()
        self.second_round(first, result={"output": "ATTEMPT-RESULT {not json"})
        self.sync()
        self.assertEqual(self.code(ref)["status_code"], "failed")

    def test_the_app_itself_never_starts_a_second_round(self):
        # the trigger side: the only writes are the launch's create + assign; a sync, a confirm and a re-read add none
        ref = self.launch()["ref"]
        self.first_round_delivers()
        for _ in range(3):
            self.sync()
        self.call("confirm_result", ref=ref, local_ref="bot:msg-1", user_confirmed=True)
        self.sync()
        writes = [(m, p.split("/")[2]) for m, p, _ in self.fake.calls if m != "GET"]
        self.assertEqual(writes, [("POST", "issues"), ("PUT", "issues")])


class CancelledConclusionNode(Harness):
    """#3 (LIVE-47): the card said cancelled while the flow's conclusion said failed / no_attempt_result. Fixed in 0.4.3
    (CancelledConclusion043 in test_mcp covers a running cancel, completed-after-cancel and a pre-0.4.3 record); these are
    the cancel paths that suite does not walk. Every surface must say cancelled, never failed."""

    def assert_cancelled(self, ref):
        for card in (self.code(ref), self.card(ref)):  # the board (page) and get_task (MCP) derive it once
            node = self.node(card, "conclusion")
            self.assertEqual((card["status_code"], node["state"]), ("cancelled", "cancelled"))
            self.assertNotIn("no_attempt_result", json.dumps(card))
            self.assertIsNone(card["failure_code"])

    def test_cancelled_while_queued(self):
        ref = self.launch()["ref"]
        run = self.fake.task_runs[0]
        run.update(status="queued", result=None, started_at=None, completed_at=None)
        self.sync()
        self.call("cancel_task", ref=ref, user_confirmed=True)
        run.update(status="cancelled")
        self.sync()
        self.assert_cancelled(ref)

    def test_cancelled_then_the_runtime_reports_its_last_attempt_failed(self):
        ref = self.launch()["ref"]
        run = self.fake.task_runs[0]
        run.update(status="running", result=None, completed_at=None)
        self.sync()
        self.call("cancel_task", ref=ref, user_confirmed=True)
        run.update(status="failed", attempt=2, max_attempts=2, failure_reason="agent_error", completed_at="2026-11-25T05:10:00Z")
        self.sync()
        self.assert_cancelled(ref)

    def test_new_cancels_never_store_no_attempt_result(self):
        # new data: what 0.4.3+ stores for a user cancel carries no parse error at all
        ref = self.launch()["ref"]
        run = self.fake.task_runs[0]
        run.update(status="running", result=None, completed_at=None)
        self.sync()
        self.call("cancel_task", ref=ref, user_confirmed=True)
        run.update(status="cancelled")
        self.sync()
        with self.store.tx() as db:
            stored = db.execute("SELECT t.conclusion, l.decision FROM tasks t JOIN launches l USING (correlation_id)").fetchone()
        self.assertNotIn("no_attempt_result", stored["conclusion"] + stored["decision"])

    def test_a_full_pre_043_record_shows_cancelled_live_and_not_live(self):
        # historical data: LIVE-47 as 0.4.2 stored it, in tasks.conclusion AND launches.decision; nothing is migrated
        ref = self.launch()["ref"]
        self.fake.task_runs = fixture("task_runs_cancelled"); self.fake.task_runs[0]["issue_id"] = self.fake.issue_id
        self.sync()
        old = {"ok": False, "channel": "output_last_line", "error": "no_attempt_result"}
        with self.store.tx() as db:
            task_id = db.execute("SELECT task_id FROM tasks").fetchone()["task_id"]
            db.execute("UPDATE tasks SET conclusion=?", (json.dumps({**old, "excerpt": {"reason": "no_text"}}),))
            db.execute("UPDATE launches SET decision=?", (json.dumps({"terminal": True, "reason": "cancelled", "task_id": task_id,
                                                                      "conclusion": old, "eligibility": {"eligible": False, "reason": "cancelled"}}),))
        self.assert_cancelled(ref)
        self.store.kv_set("last_sync", {"at": "2020-01-01T00:00:00Z", "ok": True})  # Multica not live: the local record alone
        card = self.code(ref)
        self.assertEqual((card["truth"], card["status_code"], self.node(card, "conclusion")["state"]), ("local_record", "cancelled", "cancelled"))
        self.assertNotIn("no_attempt_result", json.dumps(card))

    def test_cancelled_second_round(self):
        ref = self.launch()["ref"]
        first = self.fake.task_runs[0]
        second = self.second_round(first, status="running", result=None, completed_at=None)
        self.sync()
        self.call("cancel_task", ref=ref, user_confirmed=True)
        second.update(status="cancelled", completed_at="2026-11-19T08:07:00Z")
        self.sync()
        self.assert_cancelled(ref)


class CancelledIssueStillTodo(Harness):
    """#4 (LIVE-47): after a cancel the Multica issue still shows todo. Multica's own behaviour; the app explains it and
    still never writes issue status (the UI copy is checked in ui/tests/copy.test.ts)."""

    def test_the_bot_is_told_and_nothing_writes_the_issue(self):
        ref = self.launch()["ref"]
        run = self.fake.task_runs[0]
        run.update(status="running", result=None, completed_at=None)
        self.sync()
        self.call("cancel_task", ref=ref, user_confirmed=True)
        run.update(status="cancelled")
        self.sync()
        got = self.call("get_task", ref=ref)
        self.assertEqual(got["task"]["status_code"], "cancelled")
        self.assertIn("still shows todo", got["next"])
        issue_writes = [(m, p) for m, p, _ in self.fake.calls if m == "PUT"]
        self.assertEqual(len(issue_writes), 1)  # the launch's own assign; the cancel wrote only POST /api/tasks/<id>/cancel
        self.assertNotIn("status", json.dumps([b for m, _, b in self.fake.calls if m == "PUT"]))


class PickupIsThePageConfirmsHandBack(Harness):
    """#5 (LIVE-49 vs LIVE-48): a Bot's task confirmed with the confirm_result tool had bot_pickup null, the same task
    confirmed on the App page had bot_pickup pending. That difference is the 0.4.4 U-3 design (CHANGES_0.4.4.md:
    bot_pickup exists only when the confirm came from the page); it was not said where a Bot reads, so the tool description
    and the skill now say it. The behaviour is pinned here, unchanged."""

    def test_the_tool_confirm_has_no_pickup_and_says_who_confirmed(self):
        ref = self.launch()["ref"]; self.sync()  # session member-build-bot: owned by build-bot
        final = self.code(ref)["needs_user"][0]["final_task_id"]
        self.assertTrue(self.call("confirm_result", ref=ref, local_ref="bot:msg-1", user_confirmed=True)["continue_step"])
        for card in (self.code(ref), self.card(ref)):
            self.assertEqual(card["status_code"], "resumed")
            self.assertIsNone(card["bot_pickup"])
            self.assertEqual([(r["final_task_id"], r["local_ref"], r["confirmed"]) for r in card["resumptions"]], [(final, "bot:msg-1", True)])

    def test_the_tool_description_and_skill_explain_the_null(self):
        import mcp_server
        description = next(t["description"] for t in mcp_server.TOOLS if t["name"] == "confirm_result")
        self.assertIn("bot_pickup stays null", description)
        skill = (Path(__file__).resolve().parents[2] / "skills" / "agent-space-tasks" / "SKILL.md").read_text()
        self.assertIn("`bot_pickup` stays `null`", skill)

    def test_the_page_confirm_is_pending_until_the_bot_claims_it(self):
        ref = self.launch()["ref"]; self.sync()
        final = self.code(ref)["needs_user"][0]["final_task_id"]
        self.server.route("POST", "/api/resumptions/ack", {"correlation_id": ref, "final_task_id": final, "local_ref": "manual:x",
                                                           "user_confirmed": True})
        self.assertEqual(self.code(ref)["bot_pickup"]["state"], "pending")
        self.call("confirm_result", ref=ref, local_ref="bot:msg-1", user_confirmed=True)
        self.assertEqual(self.code(ref)["bot_pickup"], {"state": "done", "final_task_id": final, "bot_slug": "build-bot", "bot_ref": "bot:msg-1"})

    def test_a_done_pickup_never_wakes_the_bot_or_asks_it_to_continue(self):
        ref = self.launch()["ref"]; self.sync()
        self.call("confirm_result", ref=ref, local_ref="bot:msg-1", user_confirmed=True)
        self.assertIn("do not continue", self.call("get_task", ref=ref)["next"])
        again = self.call("confirm_result", ref=ref, final_task_id=self.fake.task_runs[0]["id"], local_ref="bot:msg-2", user_confirmed=True)
        self.assertFalse(again["continue_step"])

    def test_a_task_no_bot_owns_has_no_pickup_on_either_path(self):
        self.tools = __import__("mcp_server").Tools(self.server.BRIDGE, session_label="dashboard:chat-1", sleep=self._backend_tick, write_wait_s=5)
        ref = self.launch()["ref"]; self.sync()  # no bot_slug and none inferable: no owner (#1 is PR B)
        self.call("confirm_result", ref=ref, local_ref="bot:msg-1", user_confirmed=True)
        self.assertIsNone(self.code(ref)["bot_pickup"])


class ResumptionOutcome(Harness):
    """#6 (LIVE-42, 44, 48): a v2 result with verified files was stored as outcome=succeeded_sha_unverified while the same
    card said reason_code=files_verified and the file downloaded. No commit sha was claimed, so the outcome was wrong."""

    def outcome(self, ref):
        return [r["outcome"] for r in self.card(ref)["resumptions"]]

    def test_verified_files_are_not_called_an_unverified_sha(self):
        from test_artifacts import DECK, DECK_FILE, attachment, deliver, url
        ref = self.launch()["ref"]
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        deliver(self.fake, [DECK_FILE], [attachment()])
        self.sync()
        card = self.card(ref)
        self.assertEqual((card["status_detail"]["reason_code"], card["result"]["files"][0]["status"]), ("files_verified", "downloaded"))
        self.assertEqual(self.outcome(ref), ["succeeded_with_files"])
        with self.store.tx() as db:
            self.assertEqual(db.execute("SELECT outcome FROM resumptions").fetchone()["outcome"], "succeeded_with_files")

    def test_each_kind_of_result_has_its_own_outcome(self):
        ref = self.launch()["ref"]; self.sync()  # the P0 fixture: a v1 line with a commit sha
        self.assertEqual(self.outcome(ref), ["succeeded_sha_unverified"])
        self.assertEqual(self.card(ref)["status_detail"]["reason_code"], "commit_unverified")
        with self.store.tx() as db:
            db.execute("DELETE FROM launches"); db.execute("DELETE FROM resumptions"); db.execute("DELETE FROM tasks")
        ref = self.call("launch_task", title="text only", description="please outline", agent_id=AGENT, user_confirmed=True)["ref"]
        self.first_round_delivers()  # v2, files []
        self.sync()
        self.assertEqual((self.outcome(ref), self.card(ref)["status_detail"]["reason_code"]), (["succeeded_text_only"], "text_only"))

    def test_a_row_stored_before_the_fix_reads_right(self):
        from test_artifacts import DECK, DECK_FILE, attachment, deliver, url
        ref = self.launch()["ref"]
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        deliver(self.fake, [DECK_FILE], [attachment()])
        self.sync()
        with self.store.tx() as db:  # what 0.4.1-0.4.5 wrote for every result with an ATTEMPT-RESULT line
            db.execute("UPDATE resumptions SET outcome='succeeded_sha_unverified'")
        self.assertEqual(self.outcome(ref), ["succeeded_with_files"])


if __name__ == "__main__":
    unittest.main()
