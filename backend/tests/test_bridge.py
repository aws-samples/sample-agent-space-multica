# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Targeted unit tests for TK-C2: terminal decision, dedupe/resume-once, source_task_id,
schema fail-closed, no status writes. Fixtures are P0 Multica v0.11.0 responses
(tests/fixtures/p0-*.json, each records its source exchange file)."""
from __future__ import annotations

import copy
import json
import secrets
import sys
import tempfile
import time
import unittest
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

import conclusion  # noqa: E402
import credentials  # noqa: E402
from bridge import Bridge, Store, decide_terminal, latest_task, resume_eligibility, whitelist_task  # noqa: E402
from multica_client import ForbiddenWrite, InputError, MulticaClient, MulticaError, StreamResponse, check_write, normalize_base_url  # noqa: E402

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def fixture(name: str):
    return copy.deepcopy(json.loads((FIXTURES / f"p0-{name}.json").read_text())["response"])


AGENT = "0000001a-0000-4000-8000-00000000001a"
TOKEN = "mul_" + secrets.token_hex(12)  # fake PAT generated per run: no token-shaped literal in source


class FakeMultica:
    """Transport double that serves P0 responses and records every request."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, dict | None]] = []
        self.issue = fixture("create_issue")
        self.task_runs = fixture("task_runs_completed")
        self.issue_id = self.task_runs[0]["issue_id"]
        self.issue["id"] = self.issue_id
        self.active = (200, b'{"tasks": []}')  # live v0.11.0 "nothing running" shape (w2 APP-0.2.1.md)
        self.create_status = 201
        self.comments: list = []
        # 0.4.10: POST /comments answers one trigger outcome for the mentioned agent (None: no outcome at all)
        self.comment_outcome: str | None = "queued"
        self.comment_delay = 0.0  # seconds a comment POST takes (#43 recheck B-1: two requests at once)
        self.comment_status = 201  # e.g. 500: Multica refused the comment
        self.down = False
        # attachment downloads (0.4.1): url -> (status, location, body); every stream request is recorded with its headers
        self.downloads: dict[str, tuple[int, str | None, bytes]] = {}
        self.stream_calls: list[tuple[str, dict]] = []

    def stream(self, url: str, headers: dict):
        self.stream_calls.append((url, dict(headers)))
        if self.down:
            raise MulticaError("multica_rest_unreachable")
        status, location, body = self.downloads.get(url, (404, None, b""))
        return StreamResponse(status, location, len(body) if status == 200 else None,
                              iter([body[i:i + 4096] for i in range(0, len(body), 4096)]))

    def __call__(self, method: str, url: str, headers: dict, body: bytes | None):
        if self.down:
            raise MulticaError("multica_rest_unreachable")
        path = url.split("://", 1)[1].split("/", 1)[1]
        path = "/" + path
        self.calls.append((method, path, json.loads(body) if body else None))
        bare = path.split("?")[0]
        if method == "POST" and bare == "/api/issues":
            if self.create_status == 409:
                return 409, b'{"error":"an issue with this title already exists"}'
            return self.create_status, json.dumps(self.issue).encode()
        if method == "PUT" and bare.startswith("/api/issues/"):
            return 200, json.dumps(fixture("assign_issue")).encode()
        if bare.endswith("/task-runs"):
            return 200, json.dumps(self.task_runs).encode()
        if bare.endswith("/active-task"):
            return self.active[0], self.active[1]
        if method == "POST" and bare.endswith("/comments"):
            time.sleep(self.comment_delay)
            if self.comment_status != 201:
                return self.comment_status, b'{"error":"refused"}'
            sent = json.loads(body)
            mentioned = sent["content"].split("mention://agent/", 1)[1].split(")", 1)[0]
            outcomes = [{"target_type": "agent", "target_id": mentioned, "status": self.comment_outcome,
                         "reason_code": "" if self.comment_outcome != "blocked" else "agent_private"}] if self.comment_outcome else []
            return 201, json.dumps({"id": f"c-feedback-{len(self.calls)}", "content": sent["content"], "trigger_outcomes": outcomes}).encode()
        if bare.endswith("/comments"):
            return 200, json.dumps(self.comments).encode()
        if bare == "/api/runtimes":
            return 200, json.dumps(fixture("runtimes")).encode()
        if "/messages" in bare:
            return 200, json.dumps(fixture("messages")).encode()
        if bare.endswith("/cancel"):
            return 200, json.dumps(fixture("cancel")).encode()
        if bare.endswith("/rerun"):
            return 202, json.dumps(fixture("rerun")).encode()
        return 404, b"{}"


class Harness(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.bridge = Bridge(Store(Path(self.tmp.name) / "bridge.sqlite3"))
        self.fake = FakeMultica()
        self.client = MulticaClient("http://127.0.0.1:18080", TOKEN, "ws-1", transport=self.fake, stream=self.fake.stream)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def launch(self, key: str = "step-1#1"):
        return self.bridge.launch(self.client, idempotency_key=key, local_step_id="step-1", title="P1 bridge probe",
                                  description="please implement", agent_id=AGENT)

    def resumptions(self):
        with self.bridge.store.tx() as db:
            return [dict(row) for row in db.execute("SELECT * FROM resumptions")]


class TerminalDecision(unittest.TestCase):
    def test_latest_by_created_at_in_rerun_chain(self):
        chain = fixture("task_runs_chain")
        self.assertEqual(latest_task(chain, AGENT)["id"], "0000000c-0000-4000-8000-00000000000c")

    def test_terminal_requires_empty_active_task(self):
        tasks = fixture("task_runs_completed")
        self.assertTrue(decide_terminal(tasks, AGENT, "empty")["terminal"])
        self.assertEqual(decide_terminal(tasks, AGENT, "present")["reason"], "active_task_present")
        self.assertEqual(decide_terminal(tasks, AGENT, "unknown")["reason"], "active_task_unknown")

    def test_newer_running_task_blocks_terminal(self):
        chain = fixture("task_runs_chain")
        newer = copy.deepcopy(chain[0]); newer.update(id="0000000f-0000-4000-8000-00000000000f", status="running", created_at="2026-11-19T08:06:00Z")
        decision = decide_terminal(chain + [newer], AGENT, "empty")
        self.assertFalse(decision["terminal"]); self.assertEqual(decision["reason"], "task_active")

    def test_failed_with_retries_left_is_not_terminal(self):
        task = fixture("task_runs_completed")[0]; task.update(status="failed", attempt=1, max_attempts=2, failure_reason="x")
        self.assertEqual(decide_terminal([task], AGENT, "empty")["reason"], "may_auto_retry")
        task.update(attempt=2)
        self.assertTrue(decide_terminal([task], AGENT, "empty")["terminal"])

    def test_other_agent_tasks_ignored_and_unknown_status_fails_closed(self):
        task = fixture("task_runs_completed")[0]
        self.assertEqual(decide_terminal([task], "other-agent", "empty")["reason"], "no_task_yet")
        task["status"] = "mystery"
        self.assertEqual(decide_terminal([task], AGENT, "empty")["reason"], "unknown_status")

    def test_record_only_states(self):
        task = whitelist_task(fixture("task_runs_completed")[0])
        ok = {"ok": True}
        self.assertTrue(resume_eligibility(task, set(), ok)["eligible"])
        self.assertEqual(resume_eligibility(task, {"cancel_requested"}, ok)["reason"], "completed_after_cancel")
        self.assertEqual(resume_eligibility(task, {"superseded"}, ok)["reason"], "superseded")
        self.assertEqual(resume_eligibility({**task, "status": "cancelled"}, set(), ok)["reason"], "cancelled")
        self.assertEqual(resume_eligibility({**task, "status": "failed", "failure_reason": "runtime_offline"}, set(), ok)["reason"], "failed_record_only")
        self.assertEqual(resume_eligibility(task, set(), {"ok": False, "error": "no_sha"})["reason"], "conclusion_no_sha")


class Conclusion(unittest.TestCase):
    def test_output_last_line_from_p0(self):
        task = fixture("task_runs_completed")[0]
        resolved = conclusion.resolve(task, None)
        self.assertTrue(resolved["ok"]); self.assertEqual(resolved["record"]["commit_sha"], "25901a690d3f90eb6b88f7011eff448004f7f1a5")

    def test_unknown_schema_version_fails_closed(self):
        task = fixture("task_runs_completed")[0]
        line = task["result"]["output"].splitlines()[-1]
        record = json.loads(line[len("ATTEMPT-RESULT "):]); record["schema_version"] = 3  # 2 is valid since 0.4.1
        task["result"]["output"] = "done\nATTEMPT-RESULT " + json.dumps(record)
        self.assertEqual(conclusion.resolve(task, []), {"ok": False, "channel": "output_last_line", "error": "unknown_schema_version"})
        record["schema_version"] = "1"
        task["result"]["output"] = "ATTEMPT-RESULT " + json.dumps(record)
        self.assertEqual(conclusion.resolve(task, None)["error"], "unknown_schema_version")

    def test_comment_requires_matching_source_task_id(self):
        comments = fixture("comments_source_task")
        task_id = comments[0]["source_task_id"]
        restricted = {"id": task_id, "status": "completed", "result": None}
        self.assertTrue(conclusion.resolve(restricted, comments)["ok"])
        forged = copy.deepcopy(comments); forged[0]["source_task_id"] = "00000014-0000-4000-8000-000000000014"
        self.assertEqual(conclusion.resolve(restricted, forged)["error"], "no_attempt_result")
        missing = copy.deepcopy(comments); missing[0].pop("source_task_id")
        self.assertFalse(conclusion.resolve(restricted, missing)["ok"])

    def test_attempt_id_must_match_task(self):
        task = fixture("task_runs_completed")[0]; task["id"] = "00000005-0000-4000-8000-000000000005"
        self.assertEqual(conclusion.resolve(task, None)["error"], "attempt_id_mismatch")


class BridgeFlow(Harness):
    def test_launch_writes_local_record_first_and_is_idempotent(self):
        first = self.launch()
        self.assertEqual(first["state"], "assigned")
        self.assertEqual(first["run_outcome"]["status"], "queued")
        again = self.launch()
        self.assertTrue(again["duplicate"]); self.assertEqual(again["correlation_id"], first["correlation_id"])
        creates = [c for c in self.fake.calls if c[0] == "POST" and c[1] == "/api/issues"]
        self.assertEqual(len(creates), 1)

    def test_create_failure_marks_failed_without_retry(self):
        self.fake.down = True
        result = self.launch()
        self.assertEqual(result["state"], "failed")
        self.fake.down = False
        self.bridge.sync(self.client)
        self.assertFalse([c for c in self.fake.calls if c[1] == "/api/issues"])

    def test_stale_recorded_launch_is_never_retried(self):
        with self.bridge.store.tx() as db:
            db.execute("INSERT INTO launches(correlation_id,idempotency_key,local_step_id,title,agent_id,state,created_at,updated_at) VALUES('c-x','k-x','s','t',?, 'recorded', ?, ?)",
                       (AGENT, time.time() - 999, time.time() - 999))
        self.bridge.sync(self.client)
        snapshot = self.bridge.snapshot(include_multica=False)["launches"][0]
        self.assertEqual((snapshot["state"], snapshot["error"]), ("failed", "create_outcome_unknown"))
        self.assertFalse([c for c in self.fake.calls if c[1] == "/api/issues"])

    def test_resume_exactly_once_across_duplicate_reflow_and_restart(self):
        launch = self.launch()
        self.assertEqual(self.bridge.sync(self.client)["resumed"], 1)
        # duplicate reflow: reopen the launch as a restart-time full pull would see it
        with self.bridge.store.tx() as db:
            db.execute("UPDATE launches SET closed=0")
        self.assertEqual(self.bridge.sync(self.client)["resumed"], 0)
        restarted = Bridge(Store(self.bridge.store.path))  # new process, same storage
        with restarted.store.tx() as db:
            db.execute("UPDATE launches SET closed=0")
        self.assertEqual(restarted.sync(self.client)["resumed"], 0)
        rows = self.resumptions()
        self.assertEqual(len(rows), 1)
        self.assertEqual((rows[0]["correlation_id"], rows[0]["final_task_id"]), (launch["correlation_id"], self.fake.task_runs[0]["id"]))
        self.assertIsNone(rows[0]["local_ref"])  # marked but not confirmed yet: it waits, across the restart
        first = restarted.ack_resumption(launch["correlation_id"], rows[0]["final_task_id"], "manual:click")
        second = restarted.ack_resumption(launch["correlation_id"], rows[0]["final_task_id"], "manual:click-again")
        self.assertFalse(first["already_acked"]); self.assertTrue(second["already_acked"])
        self.assertFalse(first["continue_step"] or second["continue_step"])  # the page continues nothing itself

    def test_not_terminal_while_active_task_present(self):
        self.launch()
        self.fake.active = (200, json.dumps({"id": self.fake.task_runs[0]["id"]}).encode())
        self.assertEqual(self.bridge.sync(self.client)["resumed"], 0)
        self.assertEqual(self.resumptions(), [])
        self.fake.active = (404, b"{}")  # unverified shape -> unknown -> fail closed
        self.assertEqual(self.bridge.sync(self.client)["resumed"], 0)

    def test_cancelled_superseded_and_sweeper_failed_do_not_resume(self):
        self.launch()
        task_id = self.fake.task_runs[0]["id"]
        self.fake.task_runs[0]["status"] = "running"
        self.bridge.sync(self.client)
        self.bridge.cancel(self.client, task_id)  # local mark written before the call
        self.fake.task_runs[0]["status"] = "completed"  # late complete after cancel
        self.bridge.sync(self.client)
        self.assertEqual(self.resumptions(), [])
        with self.bridge.store.tx() as db:
            audit = {row["kind"] for row in db.execute("SELECT kind FROM audit")}
        self.assertIn("completed_after_cancel", audit)

        other = Harness("run"); other.setUp()
        try:
            other.launch(); other.fake.task_runs = fixture("task_runs_cancelled")
            other.fake.task_runs[0]["issue_id"] = other.fake.issue_id
            other.bridge.sync(other.client)
            self.assertEqual(other.resumptions(), [])
            failed = fixture("task_runs_completed"); failed[0].update(status="failed", attempt=2, max_attempts=2, failure_reason="runtime_offline", result=None)
            other.fake.task_runs = failed
            with other.bridge.store.tx() as db:
                db.execute("UPDATE launches SET closed=0")
            other.bridge.sync(other.client)
            self.assertEqual(other.resumptions(), [])
        finally:
            other.tearDown()

    def test_rerun_cancels_first_then_marks_superseded(self):
        self.launch()
        task_id = self.fake.task_runs[0]["id"]
        self.fake.task_runs[0]["status"] = "running"
        self.bridge.sync(self.client)
        result = self.bridge.rerun(self.client, task_id)
        writes = [(m, p) for m, p, _ in self.fake.calls if m != "GET"]
        self.assertEqual(writes[-2:], [("POST", f"/api/tasks/{task_id}/cancel"), ("POST", f"/api/tasks/{task_id}/rerun")])
        self.assertEqual(result["new_task_id"], "0000000c-0000-4000-8000-00000000000c")
        self.assertIn("superseded", self.bridge._marks(task_id))

    def test_runtime_offline_alert(self):
        self.launch()
        self.fake.task_runs[0]["status"] = "running"
        self.bridge.sync(self.client)
        with self.bridge.store.tx() as db:
            row = db.execute("SELECT runtime_id, data FROM runtimes").fetchone()
            data = json.loads(row["data"]); data["status"] = "offline"
            db.execute("UPDATE runtimes SET data=?", (json.dumps(data),))
        alerts = self.bridge.snapshot(include_multica=True)["launches"][0]["alerts"]
        self.assertEqual(alerts[0]["code"], "runtime_offline_task_running"); self.assertFalse(alerts[0]["auto_migrate"])

    def test_fail_closed_snapshot_hides_multica_data(self):
        self.launch(); self.bridge.sync(self.client)
        hidden = self.bridge.snapshot(include_multica=False)["launches"][0]
        self.assertNotIn("tasks", hidden); self.assertNotIn("alerts", hidden)

    def test_messages_cache_summary_only(self):
        self.launch(); self.bridge.sync(self.client)
        with self.bridge.store.tx() as db:
            columns = [row[1] for row in db.execute("PRAGMA table_info(messages)")]
        self.assertNotIn("content", columns)


class RedLines(Harness):
    def test_no_status_write_anywhere(self):
        self.launch(); self.bridge.sync(self.client)
        task_id = self.fake.task_runs[0]["id"]
        self.bridge.rerun(self.client, task_id)
        for method, path, body in self.fake.calls:
            if method != "GET":
                self.assertNotIn("status", body or {}, f"{method} {path}")
        self.assertFalse([c for c in self.fake.calls if c[0] != "GET" and c[1].endswith("/comments")])
        with self.assertRaises(ForbiddenWrite):
            check_write("PUT", "/api/issues/abc", {"status": "done"})
        with self.assertRaises(ForbiddenWrite):
            check_write("PUT", "/api/issues/abc", {"assignee_type": "agent", "assignee_id": "x", "stage": "y"})
        with self.assertRaises(ForbiddenWrite):
            check_write("POST", "/api/issues/abc/comments", {"content": "hi"})

    def test_no_mention_in_written_text(self):
        with self.assertRaises(InputError) as refused:
            self.launch_with(description="ping @demo-main-agent please")
        self.assertEqual(refused.exception.code, "mention_not_allowed")  # the UI translates the code, not the message
        with self.assertRaises(ForbiddenWrite):
            check_write("POST", "/api/issues", {"title": "t", "description": "[x](mention://agent/1)"})
        check_write("POST", "/api/issues", {"title": "t", "description": "mail me at dev@example.com"})

    def launch_with(self, description: str):
        return self.bridge.launch(self.client, idempotency_key="k-m", local_step_id="s", title="t", description=description, agent_id=AGENT)

    def test_pat_storage_file_is_0600_and_never_echoed(self):
        directory = Path(self.tmp.name)
        credentials.save(directory, multica_url="https://m.example", workspace_id="ws", pat="mul_secret_value", storage="file", me_name="x")
        secret = directory / "secrets" / "multica-pat"
        self.assertEqual(secret.stat().st_mode & 0o777, 0o600)
        self.assertEqual((directory / "secrets").stat().st_mode & 0o777, 0o700)
        self.assertNotIn("mul_secret_value", (directory / "connection.json").read_text())
        self.assertEqual(credentials.load_pat(directory, "file"), "mul_secret_value")
        secret.chmod(0o644)
        self.assertIsNone(credentials.load_pat(directory, "file"))  # refuses a widened file
        credentials.save(directory, multica_url="https://m.example", workspace_id="ws", pat="mul_mem", storage="memory", me_name="x")
        self.assertFalse(secret.exists())
        self.assertNotIn("mul_secret_value", repr(self.client))

    def test_url_policy(self):
        self.assertEqual(normalize_base_url("https://multica.example.com/"), "https://multica.example.com")
        self.assertEqual(normalize_base_url("http://127.0.0.1:18080"), "http://127.0.0.1:18080")
        for bad in ("http://multica.example.com", "https://u:p@x.example", "ftp://x", "https://x.example/api"):
            with self.assertRaises(InputError) as refused:
                normalize_base_url(bad)
            self.assertEqual(refused.exception.code, "invalid_multica_url")


class ActiveTaskShape(Harness):
    """0.2.2: live v0.11.0 active-task is 200 {"tasks": [...]} (w2 APP-0.2.1.md); 0.2.1 read
    {"tasks": []} as unknown, so a finished task never reflowed."""

    def classify(self, status, body):
        self.fake.active = (status, body if isinstance(body, bytes) else json.dumps(body).encode())
        return self.client.active_task(self.fake.issue_id)

    def test_empty_tasks_list_is_empty(self):
        self.assertEqual(self.classify(200, {"tasks": []}), "empty")

    def test_task_with_id_is_present(self):
        self.assertEqual(self.classify(200, {"tasks": [{"id": "00000017-0000-4000-8000-000000000017", "status": "running",
                                                         "attempt": 1, "max_attempts": 2}]}), "present")

    def test_non_200_is_unknown(self):
        for status in (404, 500, 409):
            self.assertEqual(self.classify(status, {"tasks": []}), "unknown")

    def test_malformed_shapes_are_unknown(self):
        for body in ({"tasks": [{}]}, {"tasks": ["x"]}, {"tasks": [{"id": 7}]}, {"tasks": "none"}, {"task": "x"}, [1], b"not json"):
            self.assertEqual(self.classify(200, body), "unknown", body)

    def test_unreachable_still_raises(self):
        self.fake.down = True
        with self.assertRaises(MulticaError):
            self.client.active_task(self.fake.issue_id)

    def test_live_shapes_drive_reflow(self):
        self.launch()
        task_id = self.fake.task_runs[0]["id"]
        self.fake.active = (200, json.dumps({"tasks": [{"id": task_id, "status": "running"}]}).encode())
        self.assertEqual(self.bridge.sync(self.client)["resumed"], 0)
        self.fake.active = (200, b'{"tasks":[]}')
        self.assertEqual(self.bridge.sync(self.client)["resumed"], 1)
        self.assertEqual(self.resumptions()[0]["final_task_id"], task_id)

    def test_sweeper_chain_with_live_shape_is_terminal_failed_record_only(self):
        first = fixture("task_runs_completed")[0]
        first.update(status="failed", attempt=1, max_attempts=2, failure_reason="runtime_offline", error="runtime went offline", result=None)
        self.assertEqual(decide_terminal([first], AGENT, self.classify(200, {"tasks": []}))["reason"], "may_auto_retry")
        second = copy.deepcopy(first)
        second.update(id="00000010-0000-4000-8000-000000000010", attempt=2, parent_task_id=first["id"], created_at="2026-11-19T09:00:00Z",
                      failure_reason="runtime_reconnect_timeout", error="runtime did not reconnect within the configured grace period")
        decision = decide_terminal([first, second], AGENT, self.client.active_task(self.fake.issue_id))
        self.assertEqual((decision["terminal"], decision["reason"], decision["task_id"]), (True, "failed", second["id"]))
        self.assertEqual(resume_eligibility(second, set(), {"ok": False})["reason"], "failed_record_only")


class DuplicateTitle(Harness):
    def test_409_on_create_fails_closed_with_duplicate_title(self):
        self.fake.create_status = 409
        result = self.launch()
        self.assertEqual((result["state"], result["error"]), ("failed", "duplicate_title"))
        snapshot = self.bridge.snapshot(include_multica=False)["launches"][0]
        self.assertEqual((snapshot["state"], snapshot["error"], snapshot["closed"]), ("failed", "create_issue_duplicate_title", 1))
        self.assertFalse([c for c in self.fake.calls if c[0] == "PUT"])  # nothing assigned
        self.bridge.sync(self.client)
        self.assertEqual(len([c for c in self.fake.calls if c[1] == "/api/issues"]), 1)  # never retried
        self.assertTrue(self.launch()["duplicate"])  # same idempotency_key stays idempotent, no new call
        self.assertEqual(len([c for c in self.fake.calls if c[1] == "/api/issues"]), 1)


class UiBackendRouteContract(unittest.TestCase):
    """Regression for FIX_BACKEND_NOT_READY: the gateway proxies /apps/<name>/api/{path}
    to the backend as /api/{path}, so every UI call `${API}/<p>` must hit backend route /api/<p>."""

    def test_every_ui_path_maps_to_a_backend_route(self):
        import re
        # 0.4.5 (K-7): App.tsx is split; every UI file that calls the backend counts
        app_tsx = "".join(path.read_text() for path in sorted((BACKEND.parent / "ui" / "src").glob("*.tsx")))
        server_py = (BACKEND / "server.py").read_text()
        ui_paths = set(re.findall(r"`\$\{API\}(/[^`]*)`", app_tsx))
        self.assertTrue(ui_paths)
        # v0.1.2: the restored disconnect button must be reachable through the proxy
        self.assertIn("/connection/disconnect", ui_paths)
        # 0.6.0: GET /api/board takes ?locale=, so route() matches its path without the query
        exact = set(re.findall(r'(?:target|path) == "(/api/[^"]+)"', server_py))
        # attachments phase 1: POST /api/files/stage is the server's STAGE_ROUTE, matched before route()
        self.assertIn('STAGE_ROUTE = "/api/files/stage"', server_py)
        self.assertIn("path == STAGE_ROUTE", server_py)
        exact.add("/api/files/stage")
        # 0.5.1: GET /api/tasks/<id>/feedback (the words of your feedback, read from Multica) is the server's _FEEDBACK_TEXT_ROUTE
        self.assertIn('rf"^/api/tasks/({ID_PATTERN})/feedback$"', server_py)
        task_route = re.compile(r"^/api/tasks/[^/]+/(cancel|rerun|feedback)$")
        for ui_path in ui_paths:
            self.assertFalse(ui_path.startswith("/api/"), f"UI path repeats /api: {ui_path}")
            # 0.4.0 UI: the cancel/rerun call is one template whose action is 'cancel' | 'rerun' at that point (App.tsx Consent)
            for action in (("cancel", "rerun") if "${asked.action}" in ui_path else ("",)):
                backend_target = "/api" + ui_path.split("?", 1)[0].replace("${encodeURIComponent(taskId)}", "00000003-0000-4000-8000-000000000003").replace("${asked.action}", action)
                self.assertTrue(backend_target in exact or task_route.match(backend_target), f"no backend route for {ui_path} ({action})")


class LaunchColumnsCheck(Harness):
    def test_set_refuses_an_unknown_column(self):
        """0.5.3 (security scan finding): the column check is an explicit raise, not an assert that python -O would drop."""
        ref = self.launch()["correlation_id"]
        with self.assertRaises(ValueError):
            self.bridge._set(ref, state="failed", not_a_column="x")
        with self.bridge.store.tx() as db:  # nothing was written: the valid column in the same call is unchanged too
            self.assertEqual(db.execute("SELECT state FROM launches WHERE correlation_id=?", (ref,)).fetchone()["state"], "assigned")


if __name__ == "__main__":
    unittest.main()
