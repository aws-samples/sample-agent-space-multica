# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""0.5.4 (LIVE-52): a failed sync records its error code, the type of why Multica could not be reached, and when this run of
failures began (failing_since), so "since when, and what kind" can be answered later. Only codes, a type name and times:
never a response body."""
from __future__ import annotations

import json
import socket
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import runtime  # noqa: E402
from bridge import Bridge, Store  # noqa: E402
from multica_client import MulticaClient, unreachable_kind  # noqa: E402
from test_bridge import TOKEN, FakeMultica  # noqa: E402


def closed_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


class SyncFailureRecord(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.bridge = Bridge(Store(Path(self.tmp.name) / "bridge.sqlite3"))
        self.fake = FakeMultica()

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def sync(self, client: MulticaClient) -> dict:
        with mock.patch.object(runtime, "client_for", lambda _directory: client):
            runtime.sync_once(self.bridge, Path(self.tmp.name), "test", "poll")
        return self.bridge.store.kv_get("last_sync")

    def test_a_stopped_port_forward_is_recorded_with_its_type_and_since_when(self):
        down = MulticaClient(f"http://127.0.0.1:{closed_port()}", TOKEN, "ws-1")  # the real transport, nothing listening
        first = self.sync(down)
        self.assertEqual((first["ok"], first["error"], first["error_type"]), (False, "multica_rest_unreachable", "ConnectionRefusedError"))
        self.assertEqual(first["failing_since"], first["at"])
        self.bridge.store.kv_set("last_sync", {**first, "at": "2026-11-30T08:20:00Z", "failing_since": "2026-11-30T08:20:00Z"})
        second = self.sync(down)
        self.assertEqual(second["failing_since"], "2026-11-30T08:20:00Z")  # the run of failures keeps its start
        self.assertNotEqual(second["at"], "2026-11-30T08:20:00Z")
        back = self.sync(MulticaClient("http://127.0.0.1:18080", TOKEN, "ws-1", transport=self.fake, stream=self.fake.stream))
        self.assertTrue(back["ok"])
        self.assertNotIn("failing_since", back)  # fixed: the next failure starts a new run
        again = self.sync(down)
        self.assertEqual(again["failing_since"], again["at"])

    def test_an_http_error_records_its_code_and_status_never_the_body(self):
        def answers(method, url, headers, body):
            return 500, b'{"error": "db password=hunter2 at row 7"}'
        record = self.sync(MulticaClient("http://127.0.0.1:18080", TOKEN, "ws-1", transport=answers))
        self.assertEqual((record["error"], record["http_status"], record["error_type"]), ("http_error", 500, None))
        self.assertNotIn("hunter2", json.dumps(record))

    def test_not_connected_is_a_failure_with_its_start_too(self):
        with mock.patch.object(runtime, "client_for", lambda _directory: None):
            runtime.sync_once(self.bridge, Path(self.tmp.name), "test", "poll")
        record = self.bridge.store.kv_get("last_sync")
        self.assertEqual((record["error"], record["error_type"], record["failing_since"]), ("not_connected", None, record["at"]))

    def test_the_kind_names_what_a_urlerror_wraps(self):
        self.assertEqual(unreachable_kind(urllib.error.URLError(ConnectionRefusedError(61, "refused"))), "ConnectionRefusedError")
        self.assertEqual(unreachable_kind(urllib.error.URLError(socket.gaierror(8, "nodename nor servname"))), "gaierror")
        self.assertEqual(unreachable_kind(urllib.error.URLError("no reason object")), "URLError")
        self.assertEqual(unreachable_kind(TimeoutError()), "TimeoutError")


if __name__ == "__main__":
    unittest.main()
