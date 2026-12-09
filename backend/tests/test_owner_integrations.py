# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""PR B: live finding #1 (a hand-off without bot_slug has no owning Bot: say so, infer the slug only where Kiro Crew's own
session key names the Bot, and offer the call that records the owner) and #7 (list_tasks / get_task carry the board's
integrations, status codes only). Multica is the P0 fixture double; no network."""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import mcp_server  # noqa: E402
from test_bridge import AGENT  # noqa: E402
from test_mcp import PAT, McpHarness  # noqa: E402


class SlugFromLabel(unittest.TestCase):
    def test_reads_only_kiro_crews_own_member_session_keys(self):
        cases = {
            "member-build-bot": "build-bot",
            "member-build-bot.memory-member-build-bot-0602aef1": "build-bot",  # a Bot with its own memory store
            "dashboard:member-build-bot": "build-bot",
            "dashboard_member-build-bot.memory-store-1": "build-bot",
            "dashboard:chat-3-1764134400": "",  # a dashboard chat names no Bot
            "member-build-bot.worker-2": "",  # not the .memory- suffix: not a pinned thread, no guess
            "member-Build_Bot": "",
            "member-": "",
            "crew/build-bot/repo": "",
            "": "",
        }
        for label, slug in cases.items():
            self.assertEqual(mcp_server.slug_from_label(label), slug, label)


class OwnerAndIntegrations(McpHarness):
    def session(self, label: str) -> None:
        self.tools = mcp_server.Tools(self.server.BRIDGE, session_label=label, sleep=self._backend_tick, write_wait_s=5)

    def issues_created(self) -> int:
        return sum(1 for method, path, _ in self.fake.calls if method == "POST" and path == "/api/issues")

    def test_memory_store_thread_infers_the_slug_without_any_hint(self):
        self.session("member-build-bot.memory-member-build-bot-0602aef1")
        out = self.launch()
        self.assertTrue(out["ok"], out)
        self.assertEqual(out["bot_slug"], "build-bot")
        self.assertNotIn("warnings", out)
        self.assertNotIn("owner", out)
        self.assertEqual(out["task"]["launched_by"]["via"], "bot")

    def test_dashboard_chat_without_slug_says_what_is_missing_and_the_claim_records_the_owner(self):
        self.session("dashboard:chat-3-1764134400")
        preview = self.call("launch_task", title="P1 bridge probe", description="please implement", agent_id=AGENT)
        self.assertEqual(preview["warnings"], ["bot_slug_unknown"])
        out = self.launch()
        self.assertTrue(out["ok"], out)
        self.assertEqual(out["warnings"], ["bot_slug_unknown"])
        self.assertEqual(out["owner"]["missing"], ["launched_by", "bot_dashboard_row", "bot_wake_up"])
        claim = out["owner"]["claim_with"]
        self.assertEqual(claim["tool"], "launch_task")
        self.assertEqual(claim["arguments"]["idempotency_key"], out["idempotency_key"])
        self.assertIn("bot_slug_unknown", out["next"])
        self.assertEqual(out["task"]["launched_by"]["via"], "unknown")
        got = self.call("get_task", ref=out["ref"])
        self.assertEqual((got["warnings"], got["owner"]["code"]), (["bot_slug_unknown"], "bot_slug_unknown"))
        listed = self.call("list_tasks")
        self.assertEqual((listed["warnings"], listed["unowned_refs"]), (["bot_slug_unknown"], [out["ref"]]))
        # the fix, from the Bot's own thread: the launch's idempotency_key makes it the same hand-off
        self.session("member-build-bot")
        before = self.issues_created()
        claimed = self.call("launch_task", **{**claim["arguments"], "bot_slug": "build-bot"})
        self.assertTrue(claimed["ok"] and claimed["duplicate"], claimed)
        self.assertEqual(claimed["ref"], out["ref"])
        self.assertEqual(self.issues_created(), before)  # nothing new reached Multica
        got = self.call("get_task", ref=out["ref"])
        self.assertEqual(got["task"]["launched_by"]["via"], "bot")
        self.assertNotIn("owner", got)
        self.assertNotIn("unowned_refs", self.call("list_tasks"))

    def test_a_task_with_an_owner_gets_no_hint_and_keeps_its_owner(self):
        out = self.launch(bot_slug="build-bot")
        self.assertNotIn("owner", out)
        got = self.call("get_task", ref=out["ref"])
        self.assertNotIn("warnings", got)
        self.assertNotIn("owner", got)
        listed = self.call("list_tasks")
        self.assertNotIn("warnings", listed)
        self.assertNotIn("unowned_refs", listed)
        # another Bot repeating the same hand-off cannot take it over (launch_owners is INSERT OR IGNORE)
        self.call("launch_task", title="P1 bridge probe", description="please implement", agent_id=AGENT, user_confirmed=True,
                  idempotency_key=out["idempotency_key"], bot_slug="other-bot")
        self.assertEqual(self.call("get_task", ref=out["ref"])["task"]["launched_by"]["bot_slug"], "build-bot")

    def test_list_tasks_and_get_task_carry_the_boards_integrations_and_nothing_secret(self):
        out = self.launch(bot_slug="build-bot")
        self.store.kv_set("integrations", {"bot_wake": {"status": "bot_not_selected", "at": "2026-11-26T07:00:00Z"},
                                           "notifications": {"status": "not_approved", "at": "2026-11-26T07:00:00Z"}})
        board = self.board()["integrations"]
        listed, got = self.call("list_tasks"), self.call("get_task", ref=out["ref"])
        self.assertEqual(listed["integrations"], board)
        self.assertEqual(got["integrations"], board)
        self.assertEqual(set(board), {"approve_at", "items", "last_error"})
        self.assertEqual(board["items"]["bot_wake"]["status"], "bot_not_selected")
        self.assertEqual(board["items"]["notifications"]["status"], "not_approved")
        for payload in (listed, got):
            self.assertNotIn(PAT, json.dumps(payload))


class GatewayUrlScheme(unittest.TestCase):
    def test_only_http_urls_are_opened(self):
        """0.5.3 (security scan finding): the Bot-records transport refuses file:// and custom schemes before urlopen."""
        import bot_records
        for url in ("file:///etc/hosts", "ftp://127.0.0.1/x", "custom://x"):
            with self.assertRaises(ValueError, msg=url):
                bot_records._urllib_http("GET", url, {}, None)


if __name__ == "__main__":
    unittest.main()
