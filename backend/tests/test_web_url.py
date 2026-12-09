# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""0.4.7: the Multica web address links open. Live finding: with "Multica web address" left empty at connect, links fell
back to the API address (a port-forward on 127.0.0.1:18080) instead of the web page (127.0.0.1:3000), and there was no way
to change it without disconnecting. Covers POST /api/connection/web_url (check, consent, PAT untouched, links at once),
the fallback rule and when the page shows the hint."""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import agent_tools  # noqa: E402
import credentials  # noqa: E402
from agent_tools.connection import web_url_hint, web_url_of  # noqa: E402
from multica_client import InputError, MulticaError  # noqa: E402
from test_mcp import PAT, McpHarness  # noqa: E402

API = "http://127.0.0.1:18080"  # what McpHarness connects to, saved without a web address
WEB = "http://127.0.0.1:3000"


class FallbackAndHint(unittest.TestCase):
    def test_links_fall_back_to_the_api_address_only_when_no_web_address_is_set(self):
        self.assertEqual(web_url_of({"multica_url": API, "web_url": ""}), API)
        self.assertEqual(web_url_of({"multica_url": API}), API)
        self.assertEqual(web_url_of({"multica_url": API, "web_url": WEB}), WEB)
        self.assertIsNone(web_url_of({}))

    def test_hint_only_for_a_loopback_api_with_no_separate_web_address(self):
        cases = [
            ({"multica_url": API, "web_url": ""}, True),                     # left empty at connect
            ({"multica_url": API, "web_url": API}, True),                    # web sign-in saved the API address as web_url
            ({"multica_url": "http://localhost:8080"}, True),
            ({"multica_url": "http://[::1]:8080", "web_url": ""}, True),
            ({"multica_url": API, "web_url": WEB}, False),                   # set separately: links are right
            ({"multica_url": "https://multica.example.com", "web_url": "https://multica.example.com"}, False),  # public one-origin
            ({"multica_url": "https://multica.example.com", "web_url": ""}, False),
            ({}, False),
        ]
        for meta, expected in cases:
            self.assertIs(web_url_hint(meta), expected, meta)


class SetWebUrl(McpHarness):
    def set(self, web_url: str, **extra):
        return self.server.route("POST", "/api/connection/web_url", {"web_url": web_url, "user_confirmed": True, **extra})

    def slugged_board(self):
        self.store.kv_set("workspace_meta", {"slug": "demo"})
        return self.board()

    def test_before_any_change_links_use_the_api_address_and_the_page_hints(self):
        conn = self.slugged_board()["connection"]
        self.assertEqual((conn["web_url"], conn["web_url_hint"]), (None, True))  # None: not set (the page says so)
        self.assertEqual(self.slugged_board()["links"]["new_agent"], f"{API}/demo/agents/new")

    def test_change_applies_to_links_at_once_and_touches_nothing_else(self):
        before = credentials.load_connection(self.server.DATA_DIR)
        self.assertEqual(self.set(WEB + "/"), {"web_url": WEB, "web_url_hint": False})  # normalized: trailing slash dropped
        after = credentials.load_connection(self.server.DATA_DIR)
        self.assertEqual({key: value for key, value in after.items() if key != "web_url"}, {key: value for key, value in before.items() if key != "web_url"})
        self.assertEqual(credentials.load_pat(self.server.DATA_DIR, "file"), PAT)  # the token and the sign-in stay as they were
        board = self.slugged_board()
        self.assertEqual((board["connection"]["web_url"], board["connection"]["web_url_hint"]), (WEB, False))
        self.assertEqual(board["links"]["new_agent"], f"{WEB}/demo/agents/new")
        self.assertEqual(board["links"]["multica_agents"], f"{WEB}/demo/agents")
        self.assertNotIn(PAT, json.dumps(board))

    def test_empty_goes_back_to_the_api_address(self):
        self.set(WEB)
        self.assertEqual(self.set("  "), {"web_url": None, "web_url_hint": True})
        self.assertEqual(self.slugged_board()["links"]["new_agent"], f"{API}/demo/agents/new")

    def test_same_check_as_at_connect(self):
        self.set(WEB)
        for bad in ("http://multica.example.com", "ftp://127.0.0.1:3000", "https://multica.example.com/app", "https://u:p@multica.example.com",
                    "https://multica.example.com/?x=1", "not a url"):
            with self.assertRaises(InputError, msg=bad) as caught:
                self.set(bad)
            self.assertEqual(caught.exception.code, "invalid_multica_url")
        self.assertEqual(credentials.load_connection(self.server.DATA_DIR)["web_url"], WEB)  # a refused value changes nothing
        self.assertEqual(self.set("https://multica.example.com")["web_url"], "https://multica.example.com")

    def test_needs_the_users_yes_and_leaves_an_audit_row(self):
        with self.assertRaises(InputError) as caught:
            self.server.route("POST", "/api/connection/web_url", {"web_url": WEB})
        self.assertEqual(caught.exception.code, "user_confirmation_required")
        self.set(WEB)
        with self.store.tx() as db:
            kinds = [row[0] for row in db.execute("SELECT kind FROM audit")]
        self.assertIn("user_confirmed:set_web_url", kinds)

    def test_not_connected(self):
        credentials.clear(self.server.DATA_DIR)
        with self.assertRaises(MulticaError) as caught:
            self.set(WEB)
        self.assertEqual(caught.exception.code, "not_connected")

    def test_connecting_with_a_pasted_token_saves_the_web_address(self):
        # Live finding (root cause): the paste form dropped the web address; POST /api/connection takes it.
        test = self

        class Me:
            def __init__(self, url, pat, workspace_id):
                test.assertEqual((url, pat, workspace_id), (API, PAT, "ws-1"))

            def me(self):
                return {"name": "Demo User", "id": "user-me"}

        original = self.server.MulticaClient
        self.server.MulticaClient = Me
        try:
            for given, saved in ((WEB + "/", WEB), ("", None)):
                self.server.route("POST", "/api/connection", {"multica_url": API, "workspace_id": "ws-1", "pat": PAT, "storage": "file", "web_url": given})
                self.assertEqual(credentials.load_connection(self.server.DATA_DIR)["web_url"] or None, saved, given)
                self.assertEqual(self.board()["connection"]["web_url"], saved)
            with self.assertRaises(InputError):
                self.server.route("POST", "/api/connection", {"multica_url": API, "workspace_id": "ws-1", "pat": PAT, "storage": "file", "web_url": "http://multica.example.com"})
        finally:
            self.server.MulticaClient = original

    def test_bots_cannot_queue_it(self):
        self.assertNotIn("/api/connection/web_url", json.dumps(agent_tools.OPS))


if __name__ == "__main__":
    unittest.main()
