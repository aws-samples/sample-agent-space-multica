# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""0.4.6 flow grouping: launches.parent_ref / flow_id / flow_title, the migration of a 0.4.5 database, the flow_id rule,
an unknown parent_ref, launch_task's parent_ref and flow_title, and the flow fields on cards, list_tasks and the Bot record.
Multica is the P0 fixture double from test_bridge; no network."""
from __future__ import annotations

import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import agent_tools  # noqa: E402
from bridge import Bridge, Store  # noqa: E402
from multica_client import NotFound  # noqa: E402
from test_bridge import AGENT, Harness  # noqa: E402
from test_mcp import McpHarness  # noqa: E402

#: The launches table exactly as 0.4.5 created it (before parent_ref / flow_id / flow_title).
LAUNCHES_045 = """CREATE TABLE launches (
  correlation_id TEXT PRIMARY KEY, idempotency_key TEXT NOT NULL UNIQUE, local_step_id TEXT NOT NULL, title TEXT NOT NULL,
  agent_id TEXT NOT NULL, state TEXT NOT NULL, issue_id TEXT UNIQUE, issue_identifier TEXT, run_outcome TEXT, error TEXT,
  closed INTEGER NOT NULL DEFAULT 0, decision TEXT, created_at REAL NOT NULL, updated_at REAL NOT NULL)"""


def _columns(path: Path) -> list[str]:
    db = sqlite3.connect(path)
    try:
        return [row[1] for row in db.execute("PRAGMA table_info(launches)")]
    finally:
        db.close()


class Migration(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / "bridge.sqlite3"

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_045_database_gains_the_columns_and_old_rows_read_as_before(self):
        db = sqlite3.connect(self.path)
        db.execute(LAUNCHES_045)
        db.execute("INSERT INTO launches(correlation_id,idempotency_key,local_step_id,title,agent_id,state,issue_id,issue_identifier,"
                   "closed,created_at,updated_at) VALUES('old-1','k1','bot:b','Old task',?,'assigned','i-1','LIVE-41',1,1.0,1.0)", (AGENT,))
        db.commit()
        db.close()
        bridge = Bridge(Store(self.path))
        self.assertEqual(_columns(self.path)[-3:], ["parent_ref", "flow_id", "flow_title"])
        with bridge.store.tx() as tx:
            row = dict(tx.execute("SELECT * FROM launches WHERE correlation_id='old-1'").fetchone())
        self.assertEqual((row["flow_id"], row["parent_ref"], row["flow_title"]), ("old-1", None, None))
        entry = bridge.snapshot(include_multica=False)["launches"][0]
        self.assertEqual((entry["title"], entry["issue_identifier"], entry["flow_id"], entry["flow"]), ("Old task", "LIVE-41", "old-1", None))
        self.assertIsNone(agent_tools.task_card(entry)["flow"])
        # opening it again (the cron backstop, the MCP process) changes nothing and does not fail
        Store(self.path)
        Store(self.path)
        self.assertEqual(_columns(self.path).count("flow_id"), 1)

    def test_new_database_has_the_columns(self):
        Store(self.path)
        self.assertEqual(_columns(self.path)[-3:], ["parent_ref", "flow_id", "flow_title"])


class FlowRule(Harness):
    def step(self, key: str, issue: str, **flow):
        self.fake.issue = {**self.fake.issue, "id": f"issue-{issue}", "identifier": f"LIVE-{issue}"}
        return self.bridge.launch(self.client, idempotency_key=key, local_step_id="", title=f"Step {issue}",
                                  description="do it", agent_id=AGENT, **flow)

    def row(self, ref: str) -> dict:
        with self.bridge.store.tx() as db:
            return dict(db.execute("SELECT parent_ref, flow_id, flow_title FROM launches WHERE correlation_id=?", (ref,)).fetchone())

    def test_without_parent_the_launch_is_its_own_flow_and_answers_as_before(self):
        out = self.step("k1", "49")
        self.assertEqual(set(out), {"correlation_id", "duplicate", "state", "run_outcome"})
        self.assertEqual(self.row(out["correlation_id"]), {"parent_ref": None, "flow_id": out["correlation_id"], "flow_title": None})
        create = next(body for method, path, body in self.fake.calls if method == "POST" and path == "/api/issues")
        self.assertNotIn("flow", json.dumps(create))  # nothing about a flow reaches Multica
        entry = self.bridge.snapshot(include_multica=False)["launches"][0]
        self.assertIsNone(entry["flow"])

    def test_parent_ref_joins_the_parent_flow_and_steps_count_in_hand_off_order(self):
        first = self.step("k1", "49", flow_title="Intro pack")["correlation_id"]
        second = self.step("k2", "50", parent_ref=first)["correlation_id"]
        third = self.step("k3", "51", parent_ref=second, flow_title="")["correlation_id"]
        self.assertEqual(self.row(second), {"parent_ref": first, "flow_id": first, "flow_title": "Intro pack"})
        self.assertEqual(self.row(third)["flow_id"], first)
        entries = {e["correlation_id"]: e for e in self.bridge.snapshot(include_multica=False)["launches"]}
        flow = entries[third]["flow"]
        self.assertEqual((flow["id"], flow["title"]), (first, "Intro pack"))
        self.assertEqual([(s["ref"], s["step"], s["parent_ref"]) for s in flow["steps"]], [(first, 1, None), (second, 2, first), (third, 3, second)])
        cards = [agent_tools.task_card(e) for e in entries.values()]
        agent_tools.link_flows(cards)
        by_ref = {c["ref"]: c["flow"] for c in cards}
        self.assertEqual([by_ref[r]["step"] for r in (first, second, third)], [1, 2, 3])
        self.assertEqual({by_ref[r]["total_known"] for r in (first, second, third)}, {3})
        self.assertEqual(by_ref[second]["parent_ref"], first)
        self.assertTrue(all(s["status_code"] for s in by_ref[first]["steps"]))

    def test_unknown_parent_ref_is_refused_before_anything_is_recorded_or_sent(self):
        with self.assertRaises(NotFound) as raised:
            self.step("k1", "49", parent_ref="no-such-ref")
        self.assertEqual(raised.exception.code, "unknown_parent_ref")
        self.assertEqual(self.bridge.snapshot(include_multica=False)["launches"], [])
        self.assertFalse(any(path == "/api/issues" for _, path, _ in self.fake.calls))

    def test_a_named_first_step_is_a_one_step_flow(self):
        ref = self.step("k1", "49", flow_title="Intro pack")["correlation_id"]
        flow = self.bridge.snapshot(include_multica=False)["launches"][0]["flow"]
        self.assertEqual((flow["id"], flow["title"], len(flow["steps"])), (ref, "Intro pack", 1))


class FlowTools(McpHarness):
    def step(self, issue: str, **extra):
        self.fake.issue = {**self.fake.issue, "id": f"issue-{issue}", "identifier": f"LIVE-{issue}"}
        return self.call("launch_task", title=f"Step {issue}", description="do it", agent_id=AGENT, user_confirmed=True, **extra)

    def test_unknown_parent_ref_fails_in_the_preview_and_queues_nothing(self):
        out = self.call("launch_task", title="Step 2", agent_id=AGENT, parent_ref="LIVE-49")
        self.assertEqual((out["ok"], out["error"]), (False, "unknown_parent_ref"))
        out = self.call("launch_task", title="Step 2", agent_id=AGENT, parent_ref="LIVE-49", user_confirmed=True)
        self.assertEqual(out["error"], "unknown_parent_ref")
        with self.store.tx() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM agent_requests").fetchone()[0], 0)

    def test_without_flow_arguments_preview_and_card_are_unchanged(self):
        preview = self.call("launch_task", title="Step 1", agent_id=AGENT)
        self.assertNotIn("flow", preview["preview"])
        out = self.step("49")
        self.assertTrue(out["ok"])
        self.assertIsNone(out["task"]["flow"])
        with self.store.tx() as db:
            args = json.loads(db.execute("SELECT args FROM agent_requests").fetchone()[0])
        self.assertFalse({"parent_ref", "flow_title"} & set(args))

    def test_second_step_with_parent_ref_shows_as_step_two_everywhere(self):
        first = self.step("49", flow_title="Intro pack", bot_slug="build-bot")["ref"]
        preview = self.call("launch_task", title="Step 50", description="do it", agent_id=AGENT, parent_ref=first)
        self.assertEqual(preview["preview"]["flow"], {"parent_ref": first, "flow_id": first, "flow_title": "Intro pack", "starts_new_flow": False})
        second = self.step("50", parent_ref=first, bot_slug="build-bot")
        self.assertTrue(second["ok"], second)
        flow = second["task"]["flow"]
        self.assertEqual((flow["id"], flow["step"], flow["total_known"], flow["parent_ref"], flow["title"]), (first, 2, 2, first, "Intro pack"))
        self.assertEqual([s["status_code"] is not None for s in flow["steps"]], [True, True])
        self.step("90")  # a standalone task stays outside the flow
        listed = self.call("list_tasks", flow_id=first)
        self.assertEqual([t["flow"]["step"] for t in listed["tasks"]], [1, 2])
        self.assertEqual(self.card(first)["flow"]["total_known"], 2)
        board = self.board()
        self.assertEqual(sum(1 for t in board["tasks"] if t["flow"]), 2)
        record = agent_tools.bot_record(self.server.BRIDGE.snapshot(include_multica=True), agent_tools.owners(self.store), "build-bot", "connected")
        grouped = [r for r in record["rows"] if r.get("flow_id")]
        self.assertEqual(sorted((r["flow_step"], r["flow_total"], r["flow_title"]) for r in grouped), [(1, 2, "Intro pack"), (2, 2, "Intro pack")])
        self.assertEqual({r["flow_id"] for r in grouped}, {first})
        alone = [r for r in record["rows"] if not r.get("flow_id")]  # the standalone task: no flow keys at all (PR #14 review, 建议 2)
        self.assertEqual([r["title"] for r in alone], ["Step 90"])
        self.assertFalse({"flow_id", "flow_step", "flow_total", "flow_title"} & set(alone[0]))

    def test_a_later_steps_flow_title_does_not_rename_the_flow_and_the_preview_says_so(self):
        # PR #14 review, 应修 1: step 1 "A", step 2 passes "B". The preview must name the flow as the board does: "A".
        first = self.step("49", flow_title="A")["ref"]
        preview = self.call("launch_task", title="Step 50", description="do it", agent_id=AGENT, parent_ref=first, flow_title="B")
        self.assertEqual(preview["preview"]["flow"]["flow_title"], "A")
        second = self.step("50", parent_ref=first, flow_title="B")
        self.assertEqual(second["task"]["flow"]["title"], "A")
        self.assertEqual(self.card(first)["flow"]["title"], "A")
        # a flow with no name yet takes the later step's flow_title, in the preview and on the board alike
        root = self.step("60")["ref"]
        preview = self.call("launch_task", title="Step 61", description="do it", agent_id=AGENT, parent_ref=root, flow_title="C")
        self.assertEqual(preview["preview"]["flow"]["flow_title"], "C")
        self.assertEqual(self.step("61", parent_ref=root, flow_title="C")["task"]["flow"]["title"], "C")

    def test_the_same_ask_with_parent_ref_is_a_new_hand_off_not_the_standalone_one(self):
        # PR #14 review, 建议 1: parent_ref is part of the derived idempotency key, only when it is set
        first = self.step("49")
        again = self.step("49")
        self.assertTrue(again["duplicate"])
        self.assertEqual(again["idempotency_key"], first["idempotency_key"])  # keys without parent_ref are unchanged
        self.fake.issue = {**self.fake.issue, "id": "issue-49b", "identifier": "LIVE-49b"}
        joined = self.call("launch_task", title="Step 49", description="do it", agent_id=AGENT, user_confirmed=True, parent_ref=first["ref"])
        self.assertNotEqual(joined["idempotency_key"], first["idempotency_key"])
        self.assertEqual(joined["task"]["flow"]["step"], 2)


if __name__ == "__main__":
    unittest.main()
