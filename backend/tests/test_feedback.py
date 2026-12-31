# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""0.4.10 "continue with feedback" (提意见继续): the one comment the app writes, the next round, only the final round picked up.

Design: reviews/HUMAN_IN_LOOP_CONTINUE_DESIGN.md §3; the user's 2026-11-27 ruling took all six recommendations."""
from __future__ import annotations

import contextlib
import copy
import io
import json
import sys
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import agent_tools  # noqa: E402
from multica_client import ForbiddenWrite, MulticaClient, MulticaError, check_write, feedback_mention, feedback_reminder, feedback_words  # noqa: E402
from test_artifacts import DECK, DECK_FILE, attachment, deliver, url  # noqa: E402
from test_bridge import AGENT  # noqa: E402
from test_live_findings import Harness, v2_line  # noqa: E402

ISSUE_PATH = "/api/issues/00000007-0000-4000-8000-000000000007/comments"


def comment_writes(fake) -> list[dict]:
    return [body for method, path, body in fake.calls if method == "POST" and path.endswith("/comments")]


class AllowlistShape(unittest.TestCase):
    def head(self) -> str:
        return feedback_mention("coder", AGENT)

    def test_only_the_apps_mention_then_plain_words(self):
        check_write("POST", ISSUE_PATH, {"content": self.head() + "Shorten the summary."})
        for content in ("Shorten the summary.",                                       # no mention first
                        self.head() + "and ask @reviewer too",                          # a second @ in the words
                        self.head() + "[@b](mention://agent/0000002a-0000-4000-8000-00000000002a)",
                        self.head() + "/note just for me",                              # a note wakes nobody
                        self.head() + "   ",                                            # nothing to say
                        "[@x](mention://squad/abc)\n\nhi",                              # not an agent mention
                        self.head() + "x" * 4001):
            with self.assertRaises(ForbiddenWrite, msg=content[:60]):
                check_write("POST", ISSUE_PATH, {"content": content})

    def test_no_reply_attachment_steer_or_status(self):
        for extra in ({"parent_id": "c-1"}, {"attachment_ids": ["a"]}, {"steer": True}, {"steer_task_ids": ["t"]}, {"status": "done"}):
            with self.assertRaises(ForbiddenWrite, msg=str(extra)):
                check_write("POST", ISSUE_PATH, {"content": self.head() + "ok", **extra})
        with self.assertRaises(ForbiddenWrite):  # comments on anything but an issue are not allowlisted
            check_write("POST", "/api/tasks/t-1/comments", {"content": self.head() + "ok"})

    def test_the_mention_is_built_from_the_agent_never_from_text(self):
        self.assertEqual(feedback_mention("co[d]er (main) @x", AGENT), f"[@coder main x](mention://agent/{AGENT})\n\n")


class FeedbackBase(Harness):
    def delivered(self) -> str:
        ref = self.launch()["ref"]
        self.sync()
        self.assertEqual(self.code(ref)["status_code"], "needs_confirm")
        return ref

    SECOND = "0000000f-0000-4000-8000-00000000000f"

    def next_round(self, ref: str, *, status: str = "completed", output: str | None = None) -> str:
        """Multica starts the agent's next round from the feedback comment. output: the run's own output (default: a
        result line with this round's own id); "" for a run whose output has no result line."""
        comment = next(row["comment_id"] for row in self.rows("feedbacks"))
        first = self.fake.task_runs[0]
        task = copy.deepcopy(first)
        if output is None:
            output = "Shortened.\n" + v2_line(self.SECOND)
        task.update(id=self.SECOND, status=status, trigger_comment_id=comment,
                    created_at="2026-11-19T09:00:00Z", started_at="2026-11-19T09:00:00Z",
                    completed_at=None if status == "running" else "2026-11-19T09:01:00Z",
                    result={"output": output} if status == "completed" else None,
                    failure_reason="agent_error" if status == "failed" else None, attempt=2, max_attempts=2)
        self.fake.task_runs.append(task)
        self.sync()
        return task["id"]

    def rows(self, table: str) -> list[dict]:
        with self.store.tx() as db:
            return [dict(r) for r in db.execute(f"SELECT * FROM {table}")]  # nosec B608 -- test helper; table names are literals in the tests

    def send(self, ref: str, text: str = "Please shorten the summary to three lines.", **body):
        return self.server.route("POST", "/api/feedback", {"ref": ref, "text": text, "user_confirmed": True, **body})


class Feedback(FeedbackBase):
    # --- the happy path -----------------------------------------------------------------------------------------
    def test_feedback_posts_once_reopens_and_only_the_final_round_is_picked_up(self):
        ref = self.delivered()
        card = self.code(ref)
        first = card["feedback"]["final_task_id"]
        self.assertEqual(card["actions"][:3], ["confirm_result", "add_feedback", "launch_again"])
        self.assertEqual((card["feedback"]["rounds_used"], card["feedback"]["available"]), (0, True))
        out = self.send(ref, final_task_id=first)
        self.assertEqual((out["outcome"], out["rounds_used"]), ("queued", 1))
        [sent] = comment_writes(self.fake)
        self.assertEqual(set(sent), {"content"})  # top level, no reply, no attachment, no steer
        # the app's mention, the user's words, then the app's delivery reminder naming the round it continues from (0.5.1)
        self.assertEqual(sent["content"], feedback_mention("coder", AGENT) + "Please shorten the summary to three lines."
                         + feedback_reminder(first))
        # nothing local keeps the words: not the feedback row, not the audit
        [row] = self.rows("feedbacks")
        self.assertEqual((row["task_id"], row["chars"]), (first, len("Please shorten the summary to three lines.")))
        self.assertNotIn("shorten", json.dumps(self.rows("audit")))
        self.assertNotIn("shorten", json.dumps(self.rows("feedbacks")))
        # the old round is retired: nothing to confirm while the next round is coming, and the launch is open again
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("running", "feedback_waiting"))
        self.assertNotIn("add_feedback", card["actions"])
        with self.assertRaises(ValueError) as stale:
            self.server.BRIDGE.ack_resumption(ref, first, "manual:x")
        self.assertEqual(stale.exception.code, "resumption_feedback_continued")
        # the next round delivers: it is the one to confirm, and its trigger says it came from your feedback
        second = self.next_round(ref)
        card = self.code(ref)
        self.assertEqual(card["status_code"], "needs_confirm")
        self.assertEqual(card["needs_user"][0]["final_task_id"], second)
        self.assertEqual([a["trigger"]["kind"] for a in card["attempts"] if a["task_id"] == second], ["feedback"])
        self.assertEqual(card["feedback"]["rounds_used"], 1)
        acked = self.server.route("POST", "/api/resumptions/ack", {"correlation_id": ref, "final_task_id": second, "local_ref": "manual:ok",
                                                                    "user_confirmed": True})
        self.assertFalse(acked["already_acked"])

    def test_a_failed_next_round_never_falls_back_to_the_retired_result(self):
        ref = self.delivered()
        self.send(ref)
        self.next_round(ref, status="failed")
        card = self.code(ref)
        self.assertEqual(card["status_code"], "failed")
        self.assertIn("add_feedback", card["actions"])  # a failure takes feedback too

    # --- refused before any write ---------------------------------------------------------------------------------
    def test_refusals_send_nothing(self):
        ref = self.delivered()
        for text, code in (("ping @reviewer", "mention_not_allowed"), ("/note later", "feedback_note_prefix"), ("", "feedback_empty"),
                           ("x" * 4001, "feedback_too_long")):
            with self.assertRaises(ValueError) as refused:
                self.send(ref, text)
            self.assertEqual(refused.exception.code, code)
        with self.assertRaises(ValueError) as unconfirmed:
            self.server.route("POST", "/api/feedback", {"ref": ref, "text": "ok"})
        self.assertEqual(unconfirmed.exception.code, "user_confirmation_required")
        with self.assertRaises(ValueError) as stale:
            self.send(ref, final_task_id="0000000e-0000-4000-8000-00000000000e")
        self.assertEqual(stale.exception.code, "feedback_stale")
        self.fake.task_runs.append({**copy.deepcopy(self.fake.task_runs[0]), "id": "0000000d-0000-4000-8000-00000000000d", "status": "queued",
                                    "created_at": "2026-11-19T09:30:00Z", "result": None})
        with self.assertRaises(ValueError) as busy:  # a queued run would swallow the comment (coalesced)
            self.send(ref)
        self.assertEqual(busy.exception.code, "feedback_agent_busy")
        self.assertEqual(comment_writes(self.fake), [])

    def test_off_and_on_again(self):
        ref = self.delivered()
        off_view = self.server.route("POST", "/api/settings", {"feedback_rounds": 0})
        self.assertEqual((off_view["feedback_rounds"], self.board()["connection"]["feedback_rounds"]), (0, 0))
        self.assertEqual((self.code(ref)["feedback"]["reason"], self.code(ref)["feedback"]["rounds_max"]), ("feedback_off", 0))
        self.assertNotIn("add_feedback", self.code(ref)["actions"])
        with self.assertRaises(ValueError) as off:
            self.send(ref)
        self.assertEqual(off.exception.code, "feedback_off")
        self.server.route("POST", "/api/settings", {"feedback_rounds": 1})  # an older page's "1 round": on, and no limit
        self.assertEqual(self.server.route("GET", "/api/settings", {})["sync_interval_s"], 30)  # the interval is untouched
        self.send(ref)
        self.next_round(ref)
        card = self.code(ref)
        self.assertEqual((card["feedback"]["available"], card["feedback"]["reason"]), (True, None))
        for refused in (11, -1, True, "3", None):
            with self.assertRaises(ValueError, msg=repr(refused)) as invalid:
                self.server.route("POST", "/api/settings", {"feedback_rounds": refused})
            self.assertEqual(invalid.exception.code, "invalid_feedback_rounds")

    def test_settings_saved_before_no_limit_keep_working(self):
        """Only a saved 0 is off. A saved number of rounds, nothing at all or something unreadable is on, without a limit."""
        for saved, on in ((None, True), ({}, True), ({"sync_interval_s": 60}, True), ({"feedback_rounds": 0}, False), ({"feedback_rounds": 1}, True),
                          ({"feedback_rounds": 3}, True), ({"feedback_rounds": 10}, True), ({"feedback_rounds": 99}, True),
                          ({"feedback_rounds": "x"}, True), ({"feedback_rounds": None}, True), ({"feedback_rounds": False}, True)):
            self.store.kv_set("settings", saved)
            view = self.server.route("GET", "/api/settings", {})
            self.assertEqual(view["feedback_rounds"] > 0, on, saved)
            # an older page lists 0 to max_feedback_rounds and selects feedback_rounds: always one of its choices
            self.assertIn(view["feedback_rounds"], range(view["max_feedback_rounds"] + 1), saved)
            # an older MCP process or backend reading the same file takes 0-10
            self.assertEqual(self.server.route("POST", "/api/settings", {"feedback_rounds": view["feedback_rounds"]})["feedback_rounds"], view["feedback_rounds"])
            self.assertIn(self.store.kv_get("settings")["feedback_rounds"], range(11), saved)

    def test_running_and_abandoned_take_no_feedback(self):
        ref = self.launch()["ref"]
        self.fake.task_runs[0]["status"] = "running"
        self.fake.active = (200, json.dumps({"tasks": [{"id": self.fake.task_runs[0]["id"]}]}).encode())
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["feedback"]["reason"]), ("running", "feedback_not_now"))
        self.assertNotIn("add_feedback", card["actions"])
        with self.assertRaises(ValueError) as running:
            self.send(ref)
        self.assertEqual(running.exception.code, "feedback_not_now")
        self.fake.task_runs[0]["status"] = "completed"
        self.fake.active = (200, b'{"tasks": []}')
        self.sync()
        self.server.route("POST", "/api/dismiss", {"ref": ref, "user_confirmed": True})  # 放弃（不接回）
        self.assertNotIn("add_feedback", self.code(ref)["actions"])
        with self.assertRaises(ValueError) as gone:
            self.send(ref)
        self.assertEqual(gone.exception.code, "feedback_not_now")
        self.assertEqual(comment_writes(self.fake), [])

    def test_a_comment_that_starts_no_run_is_not_counted(self):
        ref = self.delivered()
        self.fake.comment_outcome = "blocked"
        with self.assertRaises(ValueError) as blocked:
            self.send(ref)
        self.assertEqual(blocked.exception.code, "feedback_blocked")
        self.assertEqual(self.rows("feedbacks"), [])
        self.assertEqual(self.code(ref)["status_code"], "needs_confirm")  # the result still waits; nothing retired
        self.fake.comment_outcome = None  # no outcome at all is refused the same way
        with self.assertRaises(ValueError):
            self.send(ref)
        self.fake.comment_outcome = "queued"
        self.assertEqual(self.send(ref)["rounds_used"], 1)

    # --- the Bot: preview first, the words are not kept once the request ran ---------------------------------------
    def test_mcp_preview_then_send_and_the_queue_forgets_the_words(self):
        ref = self.delivered()
        preview = self.call("add_feedback", ref=ref, text="Make it shorter.")
        self.assertFalse(preview["ok"])
        self.assertEqual(preview["error"], "user_confirmation_required")
        self.assertEqual(preview["preview"]["will_happen"], ["post_comment_as_you", "mention_assignee", "new_run_costs_model_calls",
                                                             "current_result_retired", "comment_cannot_be_unsent"])
        self.assertEqual((preview["preview"]["to_agent"], preview["preview"]["next_round"]), ("coder", 2))
        self.assertNotIn("rounds_max", preview["preview"])  # no total to tell the user
        self.assertEqual(comment_writes(self.fake), [])
        final = preview["preview"]["final_task_id"]
        blocked = self.call("add_feedback", ref=ref, text="ask @someone", final_task_id=final, user_confirmed=True)
        self.assertEqual((blocked["error"], blocked["preview"]["final_task_id"]), ("mention_not_allowed", None))  # nothing to agree to
        sent = self.call("add_feedback", ref=ref, text="Make it shorter.", final_task_id=final, user_confirmed=True)
        self.assertTrue(sent["ok"], sent)
        self.assertNotIn("continue_step", sent)
        self.assertEqual(len(comment_writes(self.fake)), 1)
        self.assertNotIn("Make it shorter", json.dumps(self.rows("agent_requests")))

    # --- #43 recheck B-1: one feedback at a time, even when two requests arrive together ---------------------------
    def test_two_requests_at_once_post_one_comment(self):
        ref = self.delivered()
        self.fake.comment_delay = 0.3  # the first request is still posting when the second one checks
        gate, results = threading.Barrier(2), []

        def send():
            gate.wait()
            try:
                results.append(("ok", self.send(ref)["rounds_used"]))
            except Exception as exc:  # the HTTP status the page would get, and the code it shows
                results.append(("err",) + tuple(self.server.error_response(exc)[i] for i in (0,)) + (getattr(exc, "code", type(exc).__name__),))

        threads = [threading.Thread(target=send) for _ in range(2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(10)
        self.assertEqual(sorted(results), [("err", 400, "feedback_already_pending"), ("ok", 1)])
        self.assertEqual(len(comment_writes(self.fake)), 1)
        self.assertEqual([row["outcome"] for row in self.rows("feedbacks")], ["queued"])

    def test_a_failed_post_frees_the_round(self):
        ref = self.delivered()
        self.fake.comment_status = 500
        with self.assertRaises(Exception):
            self.send(ref)
        self.assertEqual(self.rows("feedbacks"), [])  # the reservation is gone
        self.assertEqual(self.code(ref)["status_code"], "needs_confirm")
        self.fake.comment_status = 201
        self.assertEqual(self.send(ref)["rounds_used"], 1)

    # --- #43 recheck B-2: "feedback sent, the next round never starts" has a way out --------------------------------
    def test_waiting_for_a_round_that_never_starts_can_be_let_go(self):
        ref = self.delivered()
        self.send(ref)
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("running", "feedback_waiting"))
        self.assertEqual(card["actions"], ["dismiss"])  # no cancel: the task the card knows already ended
        writes = [c for c in self.fake.calls if c[0] != "GET"]
        self.server.route("POST", "/api/dismiss", {"ref": ref, "user_confirmed": True})
        self.assertEqual([c for c in self.fake.calls if c[0] != "GET"], writes)  # nothing written to Multica
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"], card["dismissed"]), ("failed", "feedback_given_up", True))
        self.assertNotIn("add_feedback", card["actions"])
        self.assertNotIn("cancel", card["actions"])
        self.assertIn("feedback_wait_given_up", [row["kind"] for row in self.rows("audit")])

    # --- #43 recheck suggestion 6: what a stopped backend left behind ----------------------------------------------
    def test_startup_expires_leftover_feedback_requests_and_reservations(self):
        ref = self.delivered()
        words = "Words that must not stay on disk."
        for state in ("queued", "running"):
            request_id = agent_tools.enqueue(self.store, "feedback", {"ref": ref, "text": words, "user_confirmed": True})
            with self.store.tx() as db:
                db.execute("UPDATE agent_requests SET state=? WHERE request_id=?", (state, request_id))
                db.execute("INSERT OR IGNORE INTO feedbacks(correlation_id,task_id,comment_id,chars,outcome,at) VALUES(?,?,?,?,?,?)",
                           (ref, "t-half-sent", "", 3, "pending", 0))
        self.server.startup_cleanup()
        self.assertEqual({row["state"] for row in self.rows("agent_requests") if row["op"] == "feedback"}, {"expired"})
        self.assertNotIn(words, json.dumps(self.rows("agent_requests")))
        self.assertEqual(self.rows("feedbacks"), [])
        self.assertEqual(self.send(ref)["rounds_used"], 1)  # the round takes feedback again


class ManyRounds(FeedbackBase):
    """No limit on the rounds: the same task goes back with feedback again and again; only the newest round is picked up."""

    @staticmethod
    def round_id(n: int) -> str:
        return f"000000{n:02x}-0000-4000-8000-0000000000aa"

    def deliver_round(self, n: int, *, status: str = "completed") -> str:
        """Multica runs round n from the newest feedback comment, which then shows among the issue's comments."""
        comment = max(self.rows("feedbacks"), key=lambda row: row["at"])["comment_id"]
        sent = comment_writes(self.fake)[-1]
        self.fake.comments.append({"id": comment, "content": sent["content"], "created_at": f"2026-11-19T{8 + n:02d}:00:00Z"})
        task_id = self.round_id(n)
        self.fake.task_runs.append({**copy.deepcopy(self.fake.task_runs[0]), "id": task_id, "status": status, "trigger_comment_id": comment,
                                    "created_at": f"2026-11-19T{8 + n:02d}:00:01Z", "started_at": f"2026-11-19T{8 + n:02d}:00:01Z",
                                    "completed_at": f"2026-11-19T{8 + n:02d}:01:00Z", "attempt": n,
                                    "failure_reason": "agent_error" if status == "failed" else None,
                                    "result": {"output": f"Version {n}.\n{v2_line(task_id)}"} if status == "completed" else None})
        self.sync()
        return task_id

    def run_rounds(self, last: int, *, failed: tuple[int, ...] = ()) -> tuple[str, list[str]]:
        """Rounds 2 to last, each started by feedback on the round before it; returns the ref and every round's task id."""
        ref = self.delivered()
        ids = [self.code(ref)["feedback"]["final_task_id"]]
        for n in range(2, last + 1):
            card = self.code(ref)
            self.assertEqual((card["feedback"]["available"], card["feedback"]["reason"]), (True, None), f"before round {n}")
            self.assertIn("add_feedback", card["actions"], n)
            self.assertLess(card["feedback"]["rounds_used"], card["feedback"]["rounds_max"])  # an older page or reader: never used up
            self.assertEqual(self.send(ref, f"Change number {n}.", final_task_id=ids[-1])["rounds_used"], n - 1)
            with self.assertRaises(ValueError) as twice:  # still one piece of feedback at a time
                self.send(ref, "And one more thing.")
            self.assertIn(twice.exception.code, ("feedback_not_now", "feedback_already_sent"))
            ids.append(self.deliver_round(n, status="failed" if n in failed else "completed"))
        self.assertEqual(len(comment_writes(self.fake)), last - 1)
        return ref, ids

    def assert_only_the_last_is_picked_up(self, ref: str, ids: list[str]) -> None:
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["feedback"]["current_round"]), ("needs_confirm", len(ids)))
        self.assertEqual(card["needs_user"][0]["final_task_id"], ids[-1])
        self.assertEqual(card["result"]["summary"], f"Version {len(ids)}.")
        self.assertEqual([a["feedback_round"] for a in card["attempts"]], [None, *range(2, len(ids) + 1)])
        self.assertEqual(card["feedback"]["retired_task_ids"], ids[:-1])
        for old in ids[:-1]:
            with self.assertRaises((ValueError, LookupError), msg=old):
                self.server.BRIDGE.ack_resumption(ref, old, "manual:x")
        acked = self.server.route("POST", "/api/resumptions/ack", {"correlation_id": ref, "final_task_id": ids[-1], "local_ref": "manual:ok", "user_confirmed": True})
        self.assertFalse(acked["already_acked"])
        self.assertEqual(self.code(ref)["status_code"], "resumed")

    def test_round_4_is_sent_and_picked_up(self):
        self.store.kv_set("settings", {"feedback_rounds": 3})  # saved when 3 was the limit
        self.assert_only_the_last_is_picked_up(*self.run_rounds(4))

    def test_round_12_is_sent_and_picked_up_after_failed_rounds_too(self):
        self.assert_only_the_last_is_picked_up(*self.run_rounds(12, failed=(3, 7)))

    def test_past_20_runs_it_warns_and_still_sends(self):
        ref, ids = self.run_rounds(13)
        extra = [{**copy.deepcopy(self.fake.task_runs[0]), "id": f"000000{n:02x}-0000-4000-8000-0000000000bb", "agent_id": "0000002a-0000-4000-8000-00000000002a"}
                 for n in range(9)]  # another agent's runs count for the warning too
        self.send(ref)
        self.fake.task_runs.extend(extra)
        ids.append(self.deliver_round(14))
        card = self.code(ref)
        self.assertEqual((card["feedback"]["task_count"], card["feedback"]["many_tasks"], card["feedback"]["available"]), (23, True, True))
        self.assertEqual(self.send(ref)["rounds_used"], 14)

    def test_a_bot_sends_round_12_after_a_preview(self):
        ref, _ = self.run_rounds(11)
        preview = self.call("add_feedback", ref=ref, text="Once more.")
        self.assertEqual((preview["error"], preview["preview"]["next_round"], preview["preview"]["blocked_reason"]), ("user_confirmation_required", 12, None))
        self.assertTrue(self.call("add_feedback", ref=ref, text="Once more.", final_task_id=preview["preview"]["final_task_id"], user_confirmed=True)["ok"])

    def test_a_bots_yes_covers_only_the_round_its_preview_showed(self):
        """PR #66 review S-6: with no limit on the rounds, a repeated confirmed call must not start another round."""
        ref = self.delivered()
        words = {"ref": ref, "text": "继续"}
        first = self.call("add_feedback", **words)["preview"]["final_task_id"]

        def refused(code: str, **args) -> None:
            before = len(comment_writes(self.fake))
            out = self.call("add_feedback", **words, user_confirmed=True, **args)
            self.assertEqual((out["ok"], out["error"]), (False, code), args)
            self.assertIn("Nothing was sent", out["hint"])
            self.assertIn("without user_confirmed", out["hint"])  # how to go on: a new preview
            self.assertNotIn(first, json.dumps(out))  # no id to retry with in the refusal itself
            self.assertEqual(len(comment_writes(self.fake)), before)

        refused("final_task_id_required")
        refused("final_task_id_required", final_task_id="")
        refused("feedback_stale", final_task_id="0000000e-0000-4000-8000-00000000000e")
        self.assertTrue(self.call("add_feedback", **words, final_task_id=first, user_confirmed=True)["ok"])
        self.assertEqual(self.call("add_feedback", **words, final_task_id=first, user_confirmed=True)["error"], "feedback_not_now")
        self.deliver_round(2)
        refused("feedback_stale", final_task_id=first)  # the same call again, one round later
        refused("final_task_id_required")
        second = self.call("add_feedback", **words)["preview"]  # the same words after a new preview
        self.assertEqual((second["final_task_id"], second["next_round"]), (self.round_id(2), 3))
        self.assertTrue(self.call("add_feedback", **words, final_task_id=second["final_task_id"], user_confirmed=True)["ok"])
        self.assertEqual(len(comment_writes(self.fake)), 2)

    def test_the_backends_own_stale_answer_also_says_to_preview_again(self):
        """PR #66 second review R2-1: the task moved on after the MCP check, before the backend ran the queued request."""
        ref = self.delivered()
        words = {"ref": ref, "text": "继续"}
        final = self.call("add_feedback", **words)["preview"]["final_task_id"]
        with mock.patch.object(self.tools, "_queued", return_value={"ok": False, "error": "feedback_stale", "detail": "the task moved on"}):
            out = self.call("add_feedback", **words, final_task_id=final, user_confirmed=True)
        self.assertEqual((out["ok"], out["error"]), (False, "feedback_stale"))
        self.assertIn("Nothing was sent", out["hint"])
        self.assertIn("without user_confirmed, show the user the new preview", out["hint"])

    def test_the_security_and_review_notes_explain_the_round_id(self):
        """PR #66 second review: a confirmed add_feedback needs more than user_confirmed, and both notes must say so."""
        for name in ("SECURITY_NOTES.md", "REVIEW_GUIDE_zh.md"):
            text = (Path(__file__).resolve().parents[2] / name).read_text(encoding="utf-8")
            for code in ("final_task_id", "final_task_id_required", "feedback_stale"):
                self.assertIn(f"`{code}`", text, name)

    def test_a_bot_reads_no_number_that_looks_like_a_limit(self):
        """PR #66 review S-1: those numbers are for older pages only."""
        ref, _ = self.run_rounds(4)
        for answer in (self.call("get_task", ref=ref), self.call("list_tasks"), self.call("list_needs_user"),
                       self.call("add_feedback", ref=ref, text="Once more."), self.call("launch_task", title="Another", agent_id=AGENT, user_confirmed=True)):
            for key in ("rounds_max", "feedback_rounds", "9999"):
                self.assertNotIn(key, json.dumps(answer))
        self.assertEqual(self.call("get_task", ref=ref)["task"]["feedback"]["rounds_used"], 3)
        page = self.board()
        self.assertEqual(next(t for t in page["tasks"] if t["ref"] == ref)["feedback"]["rounds_max"], 9999)
        self.assertEqual((page["connection"]["feedback_rounds"], page["connection"]["max_feedback_rounds"]), (10, 10))

    def test_another_connection_never_shares_a_comments_read(self):
        """PR #66 review S-2: a new token (or address, or workspace) must not get the old one's answer, nor its 401."""
        _, ids = self.run_rounds(2)
        bridge, release, reading = self.server.BRIDGE, threading.Event(), threading.Event()
        tokens = ("mul_old_token", "mul_new_token")

        def old_transport(*_args):
            reading.set()
            release.wait(10)
            return 401, b"{}"

        old = MulticaClient("https://multica.example.com", tokens[0], "ws-1", transport=old_transport)
        errors: list[str] = []

        def read_old() -> None:
            try:
                bridge.feedback_text(old, ids[1])
            except MulticaError as exc:
                errors.append(exc.code)

        threads = [threading.Thread(target=read_old) for _ in range(2)]
        for thread in threads:
            thread.start()
        try:
            self.assertTrue(reading.wait(10))
            self.assertFalse([token for token in tokens if token in repr(bridge._comment_reads)])  # the key holds no token
            answer = (200, json.dumps(self.fake.comments).encode())
            for address, token, workspace in (("https://multica.example.com", tokens[1], "ws-1"), ("https://other.example.com", tokens[0], "ws-1"),
                                              ("https://multica.example.com", tokens[0], "ws-2")):
                client = MulticaClient(address, token, workspace, transport=lambda *_args: answer)
                self.assertEqual(bridge.feedback_text(client, ids[1])["text"], "Change number 2.")  # while the old read is still under way
        finally:
            release.set()
            for thread in threads:
                thread.join(10)
        self.assertEqual(errors, ["unauthorized", "unauthorized"])
        self.assertEqual(bridge._comment_reads, {})

    def test_the_words_of_every_round_in_one_read_when_asked_together(self):
        """The page asks for each round's words at once; Multica only answers with the issue's whole comment list."""
        _, ids = self.run_rounds(12)
        real, release, reads = self.server.BRIDGE.feedback_text, threading.Event(), []

        class Slow:
            connection_key = "same"

            def comments(inner, issue_id):  # noqa: N805
                reads.append(issue_id)
                release.wait(10)
                return copy.deepcopy(self.fake.comments)

        out: dict[str, object] = {}
        threads = [threading.Thread(target=lambda task_id=task_id: out.update({task_id: real(Slow(), task_id)["text"]})) for task_id in ids[1:]]
        for thread in threads:
            thread.start()
        time.sleep(0.5)  # every request is in before the one read answers
        release.set()
        for thread in threads:
            thread.join(10)
        self.assertEqual([out[task_id] for task_id in ids[1:]], [f"Change number {n}." for n in range(2, 13)])
        self.assertEqual(len(reads), 1)
        real(Slow(), ids[1])  # nothing kept: the next request reads again
        self.assertEqual(len(reads), 2)

    def test_a_long_issue_is_still_read(self):
        """Every round adds a run, with its whole output, to the issue's task runs; past 2 MiB they used to fail the sync
        (response_too_large), and with it every other task's."""
        ref, ids = self.run_rounds(4)
        self.send(ref)
        for run in self.fake.task_runs:
            run["result"]["output"] = "x" * 768 * 1024 + "\n" + run["result"]["output"]
        ids.append(self.deliver_round(5))
        self.fake.task_runs[-1]["result"]["output"] = f"Version 5.\n{v2_line(ids[-1])}"
        self.sync()
        self.assert_only_the_last_is_picked_up(ref, ids)


class FeedbackRoundResult(FeedbackBase):
    """0.5.1 (LIVE-50): the round a feedback comment started completed, but its result line named the previous round."""

    FIRST_FILE = [{"name": "deck.pptx", "sha256": "a" * 64, "size": 10}]

    def sent_round(self) -> tuple[str, str, str]:
        ref = self.delivered()
        first = self.code(ref)["feedback"]["final_task_id"]
        self.send(ref)
        comment = next(row["comment_id"] for row in self.rows("feedbacks"))
        return ref, first, comment

    def assert_waits_for_you_unchecked(self, ref: str, first: str) -> None:
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("needs_confirm", "feedback_round_stale_attempt_id"))
        self.assertEqual(card["needs_user"][0]["final_task_id"], self.SECOND)
        self.assertEqual(card["feedback"]["current_round"], 2)
        self.assertEqual([row for row in self.rows("artifacts") if row["task_id"] == self.SECOND], [])  # files not checked
        self.assertIn("feedback_round_stale_attempt_id", [row["kind"] for row in self.rows("audit")])
        with self.assertRaises(ValueError) as old:  # the retired round still can't be confirmed
            self.server.BRIDGE.ack_resumption(ref, first, "manual:x")
        self.assertEqual(old.exception.code, "resumption_feedback_continued")
        acked = self.server.route("POST", "/api/resumptions/ack", {"correlation_id": ref, "final_task_id": self.SECOND,
                                                                    "local_ref": "manual:ok", "user_confirmed": True})
        self.assertFalse(acked["already_acked"])

    def test_copied_previous_id_in_the_output_waits_for_you(self):
        ref, first, _ = self.sent_round()
        self.next_round(ref, output="Richer deck attached.\n" + v2_line(first, self.FIRST_FILE))
        self.assert_waits_for_you_unchecked(ref, first)

    def test_copied_previous_id_in_a_reply_after_the_feedback_waits_for_you(self):
        ref, first, comment = self.sent_round()
        self.fake.comments = [
            {"id": comment, "created_at": "2026-11-19T08:59:30Z", "content": "feedback"},
            {"id": "c-reply", "source_task_id": self.SECOND, "created_at": "2026-11-19T09:00:50Z",
             "content": "Richer deck attached.\n" + v2_line(first, self.FIRST_FILE)},
        ]
        self.next_round(ref, output="")
        self.assert_waits_for_you_unchecked(ref, first)

    def test_its_own_id_is_picked_up_as_usual(self):
        ref, _, _ = self.sent_round()
        self.next_round(ref)
        card = self.code(ref)
        self.assertEqual(card["status_code"], "needs_confirm")
        self.assertNotEqual(card["status_detail"]["reason_code"], "feedback_round_stale_attempt_id")
        self.assertEqual((card["needs_user"][0]["final_task_id"], card["feedback"]["current_round"]), (self.SECOND, 2))

    def test_a_reply_older_than_the_feedback_is_not_this_round(self):
        ref, first, comment = self.sent_round()
        self.fake.comments = [  # a line bound to the new run but not provably after the feedback comment
            {"id": "c-old", "source_task_id": self.SECOND, "created_at": "2026-11-19T08:59:00Z", "content": "x\n" + v2_line(first)},
            {"id": comment, "created_at": "2026-11-19T08:59:30Z", "content": "feedback"},
        ]
        self.next_round(ref, output="")
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["failure_code"]), ("failed", "conclusion_attempt_id_mismatch"))

    def test_the_previous_rounds_own_reply_never_becomes_this_rounds_result(self):
        ref, first, comment = self.sent_round()
        self.fake.comments = [{"id": "c-r1", "source_task_id": first, "created_at": "2026-11-19T08:10:00Z", "content": "x\n" + v2_line(first)},
                              {"id": comment, "created_at": "2026-11-19T08:59:30Z", "content": "feedback"}]
        self.next_round(ref, output="")  # round 2 wrote nothing at all
        card = self.code(ref)
        self.assertNotEqual((card["status_code"], (card["needs_user"] or [{}])[0].get("final_task_id")), ("needs_confirm", first))
        self.assertEqual(card["status_code"], "failed")

    def test_another_id_or_a_real_failure_still_fails(self):
        ref, _, _ = self.sent_round()
        self.next_round(ref, output="x\n" + v2_line("00000099-0000-4000-8000-000000000099"))
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["failure_code"]), ("failed", "conclusion_attempt_id_mismatch"))
        self.assertEqual(card["actions"][0], "add_feedback")  # a feedback round that really failed: more feedback first

    def test_a_feedback_round_that_failed_in_multica_leads_with_more_feedback(self):
        ref, _, _ = self.sent_round()
        self.next_round(ref, status="failed")
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["feedback"]["current_round"]), ("failed", 2))
        self.assertEqual(card["actions"][0], "add_feedback")
        self.assertIn(card["actions"][1], ("rerun", "launch_again"))
        [need] = card["needs_user"]
        self.assertEqual((need["kind"], need["primary_action"]), ("decide_failed", "add_feedback"))
        self.assertEqual(need["secondary_actions"], [card["actions"][1], "dismiss"])

    def test_a_first_round_failure_keeps_its_order(self):
        ref = self.launch()["ref"]
        self.fake.task_runs[0].update(status="failed", failure_reason="agent_error", attempt=2, max_attempts=2, result=None)
        self.sync()
        card = self.code(ref)
        self.assertEqual(card["status_code"], "failed")
        self.assertNotEqual(card["actions"][0], "add_feedback")  # round 1: rerun or a new task still leads

    def test_while_the_round_runs_it_says_round_n_from_your_feedback(self):
        ref, _, _ = self.sent_round()
        self.sync()
        self.assertEqual(self.code(ref)["feedback"]["current_round"], 2)  # waiting for it: the coming round
        self.next_round(ref, status="running")
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("running", "feedback_round_running"))
        self.assertEqual(card["feedback"]["current_round"], 2)

    # --- #50 recheck --------------------------------------------------------------------------------------------------
    def add_run(self, task_id: str, *, trigger: str | None, output: str | None, status: str = "completed",
                created: str = "2026-11-19T10:00:00Z", rerun_of: str | None = None) -> None:
        task = copy.deepcopy(self.fake.task_runs[0])
        task.update(id=task_id, status=status, trigger_comment_id=trigger, rerun_of_task_id=rerun_of, created_at=created,
                    started_at=created, completed_at=None if status == "running" else created,
                    result={"output": output} if output is not None else None, failure_reason=None, attempt=1, max_attempts=2)
        self.fake.task_runs.append(task)
        self.sync()

    def test_b1_only_the_newest_bound_result_line_counts(self):
        # the newest bound reply's line is broken; an older bound reply has a well-formed line with the old id: fail closed
        ref, first, comment = self.sent_round()
        self.fake.comments = [
            {"id": comment, "created_at": "2026-11-19T08:59:30Z", "content": "feedback"},
            {"id": "c-a", "source_task_id": self.SECOND, "created_at": "2026-11-19T09:00:40Z", "content": "a\n" + v2_line(first)},
            {"id": "c-b", "source_task_id": self.SECOND, "created_at": "2026-11-19T09:00:50Z",
             "content": "b\n" + v2_line(self.SECOND, [{"name": "x", "sha256": "zz", "size": 1}])},
        ]
        self.next_round(ref, output="")
        card = self.code(ref)
        self.assertEqual(card["status_code"], "failed")
        self.assertNotIn("feedback_round_stale_attempt_id", [row["kind"] for row in self.rows("audit")])

    def test_stale_id_in_the_output_with_another_bad_field_still_fails(self):
        ref, first, _ = self.sent_round()
        self.next_round(ref, output="x\n" + v2_line(first, [{"name": "x", "sha256": "not-hex", "size": 1}]))
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["failure_code"]), ("failed", "conclusion_invalid_files"))

    def test_a_cancelled_round_with_a_stale_id_is_cancelled(self):
        ref, first, comment = self.sent_round()
        self.add_run(self.SECOND, trigger=comment, output="x\n" + v2_line(first), status="cancelled")
        card = self.code(ref)
        self.assertEqual(card["status_code"], "cancelled")
        self.assertNotIn("feedback_round_stale_attempt_id", [row["kind"] for row in self.rows("audit")])

    def third_round(self) -> tuple[str, str, str]:
        """Round 2 delivers with its own id; feedback on it starts round 3."""
        ref, first, _ = self.sent_round()
        self.next_round(ref)
        self.assertEqual(self.code(ref)["feedback"]["final_task_id"], self.SECOND)
        self.send(ref, "Now add a closing slide.")
        writes = [body for method, path, body in self.fake.calls if method == "POST" and path.endswith("/comments")]
        self.assertTrue(writes[-1]["content"].endswith(feedback_reminder(self.SECOND)))  # names round 2, not round 1
        second_comment = [row["comment_id"] for row in self.rows("feedbacks") if row["task_id"] == self.SECOND][0]
        return ref, first, second_comment

    def test_round_3_continues_round_2(self):
        ref, _, comment = self.third_round()
        self.sync()
        self.assertEqual(self.code(ref)["feedback"]["current_round"], 3)  # waiting for round 3
        self.add_run("00000010-0000-4000-8000-000000000010", trigger=comment, output="x\n" + v2_line(self.SECOND))
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"]), ("needs_confirm", "feedback_round_stale_attempt_id"))
        self.assertEqual(card["feedback"]["current_round"], 3)
        self.assertEqual([a["feedback_round"] for a in card["attempts"]], [None, 2, 3])

    def test_s2_only_the_round_this_feedback_continued_from(self):
        # round 3 copies round 1's id: round 1 was continued too, but not by THIS feedback, so it fails closed
        ref, first, comment = self.third_round()
        self.add_run("00000010-0000-4000-8000-000000000010", trigger=comment, output="x\n" + v2_line(first))
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["failure_code"]), ("failed", "conclusion_attempt_id_mismatch"))
        self.assertEqual(card["actions"][0], "add_feedback")

    def test_s1_times_are_compared_as_times(self):
        from bridge import comes_after
        self.assertFalse(comes_after("2026-11-19T09:00:00Z", "b", "2026-11-19T09:00:00.5Z", "a"))  # text order would say after
        self.assertTrue(comes_after("2026-11-19T09:00:00.5Z", "a", "2026-11-19T09:00:00Z", "b"))
        self.assertTrue(comes_after("2026-11-19T09:00:00Z", "0190-b", "2026-11-19T09:00:00.000Z", "0190-a"))  # same instant: ids
        self.assertFalse(comes_after("2026-11-19T09:00:00Z", "0190-a", "2026-11-19T09:00:00Z", "0190-b"))
        self.assertFalse(comes_after("not a time", "z", "2026-11-19T09:00:00Z", "a"))
        self.assertFalse(comes_after(None, "z", "2026-11-19T09:00:00Z", "a"))

    def test_s1_a_reply_in_the_same_second_but_earlier_is_not_this_round(self):
        ref, first, comment = self.sent_round()
        self.fake.comments = [  # text order says the reply is later ("…00Z" > "…00.5Z"); as times it is earlier
            {"id": comment, "created_at": "2026-11-19T09:00:00.5Z", "content": "feedback"},
            {"id": "c-reply", "source_task_id": self.SECOND, "created_at": "2026-11-19T09:00:00Z", "content": "x\n" + v2_line(first)},
        ]
        self.next_round(ref, output="")
        self.assertEqual(self.code(ref)["status_code"], "failed")

    def test_s4_a_rerun_of_round_2_is_still_round_2(self):
        ref, first, _ = self.sent_round()
        self.next_round(ref, status="failed")
        self.server.BRIDGE.rerun(self.client, self.SECOND)  # the user reruns round 2: the launch is followed again
        self.add_run("00000011-0000-4000-8000-000000000011", trigger=None, rerun_of=self.SECOND, output="x\n" + v2_line(first),
                     created="2026-11-19T09:30:00Z")
        card = self.code(ref)
        self.assertEqual(card["feedback"]["current_round"], 2)
        self.assertEqual([a["feedback_round"] for a in card["attempts"]], [None, 2, 2])
        self.assertEqual(card["status_detail"]["reason_code"], "feedback_round_stale_attempt_id")  # the rerun copied round 1's id

    def test_the_reminder_passes_the_allowlist_and_counts_apart_from_the_words(self):
        head = feedback_mention("coder", AGENT)
        reminder = feedback_reminder("0000000a-0000-4000-8000-00000000000a")
        self.assertIn("$MULTICA_TASK_ID", reminder)
        self.assertIn("0000000a-0000-4000-8000-00000000000a", reminder)
        self.assertNotIn("@", reminder)
        check_write("POST", ISSUE_PATH, {"content": head + "x" * 4000 + reminder})  # 4000 words plus the reminder
        for bad in (head + reminder, head + "ok" + reminder + " and @reviewer"):  # no words; text after the reminder
            with self.assertRaises(ForbiddenWrite):
                check_write("POST", ISSUE_PATH, {"content": bad})
        # the same words typed by the user are the user's words: only the one reminder at the very end is the app's, so a
        # copy inside the text still counts toward the 4000 characters
        with self.assertRaises(ForbiddenWrite):
            check_write("POST", ISSUE_PATH, {"content": head + "x" * 3990 + reminder + reminder})
        check_write("POST", ISSUE_PATH, {"content": head + "x" + reminder + reminder})  # short enough: allowed, no @ in it


class FeedbackText(FeedbackBase):
    """0.5.1: the flow's "your feedback" node shows the words, read from Multica by comment id on request, never stored."""
    WORDS = "Please shorten the summary to three lines."

    def round_two(self) -> tuple[str, str, str]:
        ref = self.delivered()
        first = self.code(ref)["feedback"]["final_task_id"]
        self.send(ref, self.WORDS)
        second = self.next_round(ref)
        [sent] = comment_writes(self.fake)
        comment = next(row["comment_id"] for row in self.rows("feedbacks"))
        self.fake.comments = [{"id": comment, "content": sent["content"]}]
        return ref, first, second

    def read(self, task_id: str) -> dict:
        return self.server.route("GET", f"/api/tasks/{task_id}/feedback", {})

    def test_the_words_without_the_apps_mention_and_reminder_and_nothing_kept(self):
        _, _, second = self.round_two()
        before = len(self.fake.calls)
        out = self.read(second)
        self.assertEqual((out["text"], out["reason"], out["truncated"]), (self.WORDS, None, False))
        self.assertEqual([(m, p) for m, p, _ in self.fake.calls[before:]], [("GET", f"/api/issues/{self.fake.issue_id}/comments")])  # one read, no write
        for table in ("feedbacks", "audit", "tasks", "launches", "kv"):
            self.assertNotIn("shorten", json.dumps(self.rows(table)), table)

    def test_deleted_comment_and_multica_down(self):
        _, _, second = self.round_two()
        self.fake.comments = []
        self.assertEqual((self.read(second)["text"], self.read(second)["reason"]), (None, "comment_not_found"))
        self.fake.down = True
        with self.assertRaises(MulticaError):  # the page shows "see it in the Multica issue" with the link
            self.read(second)

    def test_a_malformed_comments_answer_is_a_502_not_comment_not_found(self):
        """0.5.4: Multica answering something other than a list is a failed read the page tries again, never "deleted"."""
        _, _, second = self.round_two()
        self.fake.comments = {"comments": self.fake.comments}
        with self.assertRaises(MulticaError) as failed:
            self.read(second)
        self.assertEqual(failed.exception.code, "invalid_comments_response")
        status, body = self.server.error_response(failed.exception)
        self.assertEqual((status, body["error"]), (502, "invalid_comments_response"))

    def test_a_failed_read_logs_its_reason_code_only(self):
        """0.5.4 (LIVE-52): one backend.log line per failed read: the reason code and 8 characters of the task id. Never
        the words, the comment's id, or Multica's detail; nothing when the words were read."""
        ref, first, second = self.round_two()
        comment = next(row["comment_id"] for row in self.rows("feedbacks"))

        def logged(task_id: str) -> str:
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                try:
                    self.read(task_id)
                except Exception:
                    pass
            return out.getvalue()

        self.assertEqual(logged(second), "")  # read: no line
        cases = []
        self.fake.comments = []
        cases.append((logged(second), "comment_not_found"))
        self.fake.comments = {"oops": True}
        cases.append((logged(second), "invalid_comments_response"))
        self.fake.down = True
        cases.append((logged(second), "multica_rest_unreachable"))
        self.fake.down = False
        cases.append((logged(first), "not_feedback_round"))
        for line, reason in cases:
            self.assertRegex(line, rf"^feedback_text task=[0-9a-f]{{8}} reason={reason}\n$")
            for secret in (self.WORDS, "shorten", comment, second[8:], ref):
                self.assertNotIn(secret, line)

    def test_only_a_run_your_feedback_started(self):
        _, first, _ = self.round_two()
        with self.assertRaises(LookupError) as refused:
            self.read(first)  # the hand-off itself: no feedback comment started it
        self.assertEqual(refused.exception.code, "not_feedback_round")
        with self.assertRaises(LookupError) as unknown:
            self.read("00000099-0000-4000-8000-000000000099")
        self.assertEqual(unknown.exception.code, "unknown_task")

    def test_a_round_someone_elses_comment_started_is_never_read(self):
        """#51 review 5: the assigned agent's run started by a comment this app did not post (another agent's or a
        member's @) is refused, and the issue's comments are not even read."""
        ref = self.delivered()
        self.send(ref, self.WORDS)
        self.next_round(ref, status="running")  # the launch is followed again, so a later run of the agent is synced too
        [sent] = comment_writes(self.fake)
        self.fake.comments = [{"id": next(row["comment_id"] for row in self.rows("feedbacks")), "content": sent["content"]}]
        other = copy.deepcopy(self.fake.task_runs[0])
        other.update(id="00000012-0000-4000-8000-000000000012", trigger_comment_id="c0000009-0000-4000-8000-000000000009",
                     status="running", created_at="2026-11-19T09:10:00Z", started_at="2026-11-19T09:10:00Z", completed_at=None, result=None)
        self.fake.task_runs.append(other)
        self.sync()
        self.fake.comments.append({"id": other["trigger_comment_id"], "content": "someone else's words"})
        before = len(self.fake.calls)
        with self.assertRaises(LookupError) as refused:
            self.read(other["id"])
        self.assertEqual(refused.exception.code, "not_feedback_round")
        self.assertFalse([p for m, p, _ in self.fake.calls[before:] if p.split("?")[0].endswith("/comments")])

    def test_an_edited_comment_shows_what_is_left(self):
        self.assertEqual(feedback_words(feedback_mention("coder", AGENT) + "hi\n" + feedback_reminder("0000000a-0000-4000-8000-00000000000a")), "hi")
        self.assertEqual(feedback_words("edited in Multica"), "edited in Multica")


class OutcomeAndFiles(FeedbackBase):
    """Live test 2026-12-30: succeeded_with_files next to result.files [] and reason_code text_only. That combination is
    round 1's outcome, kept in resumptions[], next to round 2's result and reason_code when round 2 is text only."""

    def got(self, ref: str) -> dict:
        return self.call("get_task", ref=ref)["task"]

    def test_a_declared_file_always_shows_in_its_own_round(self):
        for attachments, reason in (([attachment()], None), ([], "attachment_missing"), ([attachment(uploader_type="member")], "uploader_not_agent")):
            with self.subTest(reason=reason):
                self.setUp()
                self.fake.downloads[url("att-0001")] = (200, None, DECK)
                ref = self.launch()["ref"]
                deliver(self.fake, [DECK_FILE], attachments)
                self.sync()
                card = self.got(ref)
                self.assertEqual([(f["name"], f["reason_code"]) for f in card["result"]["files"]], [("deck.pptx", reason)])
                self.assertEqual(card["status_detail"]["reason_code"], "artifact_rejected" if reason else "files_verified")  # never text_only
                self.assertEqual([r["outcome"] for r in card["resumptions"]], ["succeeded_with_files"])

    def test_an_earlier_rounds_outcome_carries_that_rounds_files(self):
        ref = self.launch()["ref"]
        first = deliver(self.fake, [DECK_FILE], [])  # e.g. the agent lists the input file it read, and attaches nothing
        self.sync()
        self.send(ref)
        second = self.next_round(ref)
        card = self.got(ref)
        self.assertEqual((card["status_detail"]["reason_code"], card["result"]["files"]), ("text_only", []))  # the current round
        self.assertEqual([(r["final_task_id"], r["outcome"], r["superseded"], [(f["name"], f["status"], f["reason_code"]) for f in r["files"]])
                          for r in card["resumptions"]],
                         [(first, "succeeded_with_files", True, [("deck.pptx", "rejected", "attachment_missing")]),
                          (second, "succeeded_text_only", False, [])])


if __name__ == "__main__":
    unittest.main()
