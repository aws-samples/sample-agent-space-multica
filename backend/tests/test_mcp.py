# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""0.4.0 Bot integration: the MCP tools, the request queue they write, the backend drain that
runs each request through server.route, and the Bot Dashboard record. Multica is the P0
fixture double from test_bridge; the backend drain runs inside the MCP tool's wait loop
(injected sleep), so every test is deterministic and needs no network or gateway."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import shutil
import sys
import tempfile
import time
import types
import unittest
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import agent_tools  # noqa: E402
import bridge  # noqa: E402
import credentials  # noqa: E402
import mcp_server  # noqa: E402
from bot_records import BotRecords  # noqa: E402
from bridge import Bridge, Store  # noqa: E402
from multica_client import MulticaClient  # noqa: E402
from test_bridge import AGENT, FakeMultica, fixture  # noqa: E402

PAT = "mul_" + secrets.token_hex(12)  # fake PAT generated per run: no token-shaped literal in source
RUNTIME = fixture("runtimes")[0]["id"]
_TMP = tempfile.TemporaryDirectory()


def _import_server():
    """server.py imports the gateway's proxy_auth; a stub is enough because no HTTP request is made."""
    if "server" in sys.modules:
        return sys.modules["server"]
    stub = types.ModuleType("kiro_crew.apps.proxy_auth")
    stub.PROXY_NONCE_HEADER, stub.PROXY_V2_HEADER = "X-Nonce", "X-Proxy"
    stub.ProxyPrincipalReplayCache = lambda **_kw: None
    stub.verify_proxy_request_v2 = lambda *_a, **_kw: False
    for name in ("kiro_crew", "kiro_crew.apps"):
        sys.modules.setdefault(name, types.ModuleType(name))
    sys.modules.setdefault("kiro_crew.apps.proxy_auth", stub)
    previous = os.environ.get("KIROCREW_APP_DATA_DIR")
    os.environ["KIROCREW_APP_DATA_DIR"] = _TMP.name
    try:
        import server  # noqa: E402
    finally:
        if previous is None:
            os.environ.pop("KIROCREW_APP_DATA_DIR", None)
        else:
            os.environ["KIROCREW_APP_DATA_DIR"] = previous
    return server


class AgentsFake(FakeMultica):
    #: Multica v0.11.0 GetMe -> userToResponse: {"id": <user id>, "name", "email", ...} (server/internal/handler/auth.go)
    me = {"id": "user-me", "name": "Demo User", "email": "demo@example.com"}
    extra_agents: list = []

    def __call__(self, method, url, headers, body):
        if url.split("?")[0].endswith("/api/me"):
            self.calls.append((method, "/api/me", None))
            return 200, json.dumps(self.me).encode()
        if url.split("?")[0].endswith("/api/agents") and self.extra_agents:
            self.calls.append((method, "/api/agents", None))
            return 200, json.dumps([{"id": AGENT, "name": "coder", "runtime_id": RUNTIME, "visibility": "workspace", "owner_id": "user-me",
                                     "shared_with": []}] + self.extra_agents).encode()
        if url.split("?")[0].endswith("/api/workspaces/ws-1"):
            self.calls.append((method, "/api/workspaces/ws-1", None))
            return 200, json.dumps({"id": "ws-1", "name": "Live B2", "slug": "demo"}).encode()
        if url.split("?")[0].endswith("/api/agents"):
            self.calls.append((method, "/api/agents", None))
            return 200, json.dumps([{"id": AGENT, "name": "coder", "runtime_id": RUNTIME, "visibility": "workspace", "owner_id": "user-me", "shared_with": []}]).encode()
        return super().__call__(method, url, headers, body)


class McpHarness(unittest.TestCase):
    def setUp(self) -> None:
        self.server = _import_server()
        self.store = self.server.BRIDGE.store
        with self.store.tx() as db:
            for table in ("launches", "tasks", "local_marks", "messages", "resumptions", "runtimes", "audit", "kv", "agent_requests", "launch_owners", "app_launches", "artifacts", "dismissals", "bot_pickups", "assign_failures", "feedbacks"):
                db.execute(f"DELETE FROM {table}")  # nosec B608 -- test setup; table names are a literal list
        shutil.rmtree(self.server.BRIDGE.artifacts_root, ignore_errors=True)
        credentials.save(self.server.DATA_DIR, multica_url="http://127.0.0.1:18080", workspace_id="ws-1", pat=PAT, storage="file",
                         me_name="Demo User", me_id="user-me")
        self.fake = AgentsFake()
        self.client = MulticaClient("http://127.0.0.1:18080", PAT, "ws-1", transport=self.fake, stream=self.fake.stream)
        self._orig_require = self.server.require_client
        self.server.require_client = lambda: self.client
        agent_tools.heartbeat(self.store)
        self.tools = mcp_server.Tools(self.server.BRIDGE, session_label="member-build-bot", sleep=self._backend_tick, write_wait_s=5)
        self.results: list[dict] = []

    def tearDown(self) -> None:
        self.server.require_client = self._orig_require
        credentials.clear(self.server.DATA_DIR)

    def _backend_tick(self, _seconds: float) -> None:
        agent_tools.drain(self.store, self.server.perform_queued, on_launch=self.server._record_owner)

    def call(self, name: str, **args):
        response = mcp_server.handle({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": args}}, lambda: self.tools)
        payload = json.loads(response["result"]["content"][0]["text"])
        self.results.append(payload)
        return payload

    def sync(self):
        self.server.BRIDGE.sync(self.client)

    def launch(self, **extra):
        return self.call("launch_task", title="P1 bridge probe", description="please implement", agent_id=AGENT, user_confirmed=True, **extra)

    def card(self, ref):
        return self.call("get_task", ref=ref)["task"]

    def board(self):
        return self.server.route("GET", "/api/board", {})


class Protocol(unittest.TestCase):
    def test_initialize_list_and_unknown(self):
        init = mcp_server.handle({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}}, lambda: None)
        self.assertEqual(init["result"]["serverInfo"]["name"], "agent-space")
        names = {tool["name"] for tool in mcp_server.handle({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}, lambda: None)["result"]["tools"]}
        self.assertEqual(names, {"list_agents", "launch_task", "list_tasks", "get_task", "list_needs_user", "confirm_result", "cancel_task", "rerun_task", "dismiss_task",
                                 "add_feedback"})  # 0.4.10
        self.assertIsNone(mcp_server.handle({"jsonrpc": "2.0", "method": "notifications/initialized"}, lambda: None))
        self.assertEqual(mcp_server.handle({"jsonrpc": "2.0", "id": 3, "method": "nope"}, lambda: None)["error"]["code"], -32601)
        bad = mcp_server.handle({"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "connect", "arguments": {}}}, lambda: None)
        self.assertEqual(bad["error"]["code"], -32602)

    def test_mcp_server_never_touches_credentials_or_network(self):
        # 0.4.5 (K-7): agent_tools is a package; every module of it runs in the MCP process
        modules = sorted((BACKEND / "agent_tools").glob("*.py"))
        self.assertGreaterEqual(len(modules), 6)
        source = (BACKEND / "mcp_server.py").read_text() + "".join(path.read_text() for path in modules)
        for forbidden in ("import credentials", "import runtime", "load_pat", "MulticaClient(", "urllib.request", "http.client", "socket", "multica-pat"):
            self.assertNotIn(forbidden, source)


class Queue(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.store = Store(Path(self.tmp.name) / "bridge.sqlite3")

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_only_allowlisted_ops_and_task_ids(self):
        for op in ("connect", "disconnect", "login", "state"):
            with self.assertRaises(ValueError):
                agent_tools.enqueue(self.store, op, {})
        with self.assertRaises(ValueError):
            agent_tools.request_target("cancel", {"task_id": "../connection"})
        method, target, body = agent_tools.request_target("launch", {"title": "t", "bot_slug": "x", "pat": "p", "status": "done"})
        self.assertEqual((method, target, body), ("POST", "/api/launch", {"title": "t"}))

    def test_expired_request_is_never_run(self):
        request_id = agent_tools.enqueue(self.store, "agents", {})
        with self.store.tx() as db:
            db.execute("UPDATE agent_requests SET created_at=?", (time.time() - agent_tools.REQUEST_TTL_S - 1,))
        ran = []
        agent_tools.drain(self.store, lambda *a: ran.append(a) or (True, {}))
        self.assertEqual(ran, [])
        self.assertEqual(agent_tools.read_request(self.store, request_id)["state"], "expired")


class Tools(McpHarness):
    def test_list_agents_goes_through_backend(self):
        before = self.call("list_agents")["agents"][0]  # no workspace slug before the first sync
        self.assertEqual((before["chat_url"], before["settings_url"]), (None, None))
        self.sync()
        result = self.call("list_agents")
        self.assertTrue(result["ok"])
        agent = result["agents"][0]
        self.assertEqual((agent["id"], agent["name"], agent["owner"], agent["shared"], agent["mine"]), (AGENT, "coder", "user-me", True, True))
        self.assertEqual(set(agent), {"id", "name", "owner", "shared", "mine", "model", "runtime", "recent_task_ref", "chat_url", "settings_url"})
        self.assertEqual(agent["chat_url"], f"http://127.0.0.1:18080/demo/chat?agent={AGENT}")
        # Multica v0.11.0 paths.agentDetail + ?view=general (agent-detail-page.tsx viewFromParams / isAdvancedSection)
        self.assertEqual(agent["settings_url"], f"http://127.0.0.1:18080/demo/agents/{AGENT}?view=general")
        self.assertEqual(set(agent["runtime"]), {"id", "name", "kind", "status"})
        self.assertEqual(agent["runtime"]["status"], "online")
        self.assertIn("links", result)

    def test_launch_is_idempotent_records_the_bot_and_returns_a_link(self):
        first = self.launch()
        self.assertTrue(first["ok"]); self.assertEqual(first["state"], "assigned"); self.assertEqual(first["bot_slug"], "build-bot")
        self.assertEqual(first["link"], f"/apps/agent-space-multica?task={first['ref']}")
        self.assertEqual(first["task"]["status_code"], "unreachable")  # nothing synced yet: no Multica facts shown
        again = self.launch()
        self.assertTrue(again["duplicate"]); self.assertEqual(again["ref"], first["ref"])
        self.assertEqual(len([c for c in self.fake.calls if c[:2] == ("POST", "/api/issues")]), 1)
        self.assertEqual(agent_tools.owners(self.store), {first["ref"]: "build-bot"})

    def test_get_task_returns_the_downloaded_files(self):
        from test_artifacts import DECK, DECK_FILE, attachment, deliver, url
        ref = self.launch()["ref"]
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        deliver(self.fake, [DECK_FILE], [attachment()])
        self.sync()
        out = self.call("get_task", ref=ref)
        files = out["task"]["result"]["files"]
        self.assertEqual([(f["name"], f["status"], f["sha256"]) for f in files], [("deck.pptx", "downloaded", DECK_FILE["sha256"])])
        self.assertTrue(Path(files[0]["local_path"]).is_file())
        self.assertEqual(out["task"]["status_detail"]["reason_code"], "files_verified")
        self.assertIn("result.files", out["next"]); self.assertIn("do not open", out["next"])
        board_files = next(t for t in self.board()["tasks"] if t["ref"] == ref)["result"]["files"]
        self.assertEqual(board_files, files)  # one derivation: board and MCP say the same

    def test_launch_previews_first_and_sends_nothing_without_consent(self):
        self.sync()  # agent cache, so the preview can name the agent and its runtime
        preview = self.call("launch_task", title="P1 bridge probe", description="please implement", agent_id=AGENT)
        self.assertEqual(preview["error"], "user_confirmation_required")
        p = preview["preview"]
        self.assertEqual((p["workspace_id"], p["signed_in_as"], p["title"], p["description"]), ("ws-1", "Demo User", "P1 bridge probe", "please implement"))
        self.assertEqual((p["agent"]["name"], p["agent"]["runtime"]["status"]), ("coder", "online"))
        self.assertIn("create_multica_issue", p["will_happen"])
        self.assertIn("[OPTIONS:", preview["hint"])
        self.assertFalse([c for c in self.fake.calls if c[:2] == ("POST", "/api/issues")])
        with self.store.tx() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM agent_requests").fetchone()[0], 0)
        self.assertEqual(self.call("launch_task", title="P1 bridge probe", agent_id=AGENT, user_confirmed=False)["error"], "user_confirmation_required")
        confirmed = self.launch()
        self.assertTrue(confirmed["ok"]); self.assertEqual(confirmed["idempotency_key"], preview["idempotency_key"])  # same key across the two calls

    def test_guardrails_still_apply(self):
        mention = self.call("launch_task", title="ping @alice", agent_id=AGENT, user_confirmed=True)
        self.assertEqual((mention["ok"], mention["error"]), (False, "mention_not_allowed"))
        self.assertFalse([c for c in self.fake.calls if c[0] != "GET"])
        unknown = self.call("cancel_task", task_id="0000-not-ours", user_confirmed=True)
        self.assertEqual(unknown["error"], "unknown_task")
        bad_slug = self.call("launch_task", title="t", agent_id=AGENT, bot_slug="Not A Slug", user_confirmed=True)
        self.assertEqual(bad_slug["error"], "invalid_arguments")

    def test_backend_down_queues_nothing(self):
        self.store.kv_set(agent_tools.HEARTBEAT_KEY, {"at": "2020-01-01T00:00:00Z"})
        result = self.launch()
        self.assertEqual(result["error"], "backend_not_running")
        with self.store.tx() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM agent_requests").fetchone()[0], 0)

    def test_result_confirm_once_with_explicit_consent(self):
        ref = self.launch()["ref"]
        self.sync()
        got = self.call("get_task", ref=ref)
        task = got["task"]
        self.assertEqual((task["status_code"], task["stage"], task["terminal"]), ("needs_confirm", "needs_confirm", True))
        self.assertEqual(task["agent"]["name"], "coder")
        self.assertEqual(task["chain"][0]["status"], "completed")
        result = task["result"]
        self.assertEqual(result["summary"], "P0 stub completed task.")  # the agent's words, ATTEMPT-RESULT line removed
        kinds = {a["kind"]: a for a in result["artifacts"]}
        self.assertEqual(kinds["commit"], {"kind": "commit", "value": "25901a690d3f90eb6b88f7011eff448004f7f1a5", "checked": False})
        self.assertEqual(kinds["branch"]["value"], "agent/e1a-00000002")
        self.assertIsNone(result["failure"])
        self.assertEqual([n["node"] for n in task["timeline"]], ["local", "issue", "dispatch", "run", "conclusion", "resume"])
        self.assertEqual(task["timeline"][-1]["state"], "waiting")
        self.assertNotIn("watch", got)
        self.assertIn("user_confirmed=true", got["next"])
        needs = self.call("list_needs_user")["needs_you"]
        self.assertEqual([(n["kind"], n["task_ref"], n["reason_code"]) for n in needs], [("confirm_result", ref, "commit_unverified")])
        refused = self.call("confirm_result", ref=ref, local_ref="bot:msg-1", user_confirmed=False)
        self.assertEqual(refused["error"], "user_confirmation_required")
        missing = self.call("confirm_result", ref=ref, local_ref="bot:msg-1")
        self.assertEqual(missing["error"], "user_confirmation_required")
        self.assertEqual(self.card(ref)["status_code"], "needs_confirm")
        first = self.call("confirm_result", ref=ref, local_ref="bot:msg-1", user_confirmed=True)
        second = self.call("confirm_result", ref=ref, final_task_id=task["resumptions"][0]["final_task_id"], local_ref="bot:msg-2", user_confirmed=True)
        self.assertFalse(first["already_acked"]); self.assertTrue(second["already_acked"])
        self.assertEqual(self.card(ref)["status_code"], "resumed")
        self.assertEqual(self.call("list_tasks", open_only=True)["tasks"], [])
        self.assertEqual(self.call("list_needs_user")["needs_you"], [])

    def test_cancel_and_rerun_need_consent_and_resolve_the_task_from_ref(self):
        ref = self.launch()["ref"]
        task_id = self.fake.task_runs[0]["id"]
        self.fake.task_runs[0]["status"] = "running"
        self.sync()
        got = self.call("get_task", ref=ref)
        self.assertEqual(got["task"]["status_code"], "running"); self.assertEqual(got["watch"]["check_with"]["tool"], "get_task")
        self.assertEqual(got["task"]["result"]["reason"], "not_finished")
        writes_before = len([c for c in self.fake.calls if c[0] != "GET"])
        self.assertEqual(self.call("rerun_task", ref=ref)["error"], "user_confirmation_required")
        self.assertEqual(self.call("cancel_task", ref=ref, user_confirmed=False)["error"], "user_confirmation_required")
        self.assertEqual(len([c for c in self.fake.calls if c[0] != "GET"]), writes_before)  # nothing sent without consent
        rerun = self.call("rerun_task", ref=ref, user_confirmed=True)
        self.assertTrue(rerun["ok"]); self.assertEqual(rerun["old_task_id"], task_id)
        writes = [(m, p) for m, p, _ in self.fake.calls if m != "GET"]
        self.assertEqual(writes[-2:], [("POST", f"/api/tasks/{task_id}/cancel"), ("POST", f"/api/tasks/{task_id}/rerun")])
        self.assertTrue(self.call("cancel_task", task_id=task_id, user_confirmed=True)["ok"])

    def test_no_pat_in_any_result(self):
        self.call("list_agents"); ref = self.launch()["ref"]; self.sync()
        self.call("get_task", ref=ref); self.call("list_tasks"); self.call("list_needs_user")
        with self.store.tx() as db:
            queue = [dict(row) for row in db.execute("SELECT * FROM agent_requests")]
        self.assertNotIn(PAT, json.dumps(self.results) + json.dumps(queue) + json.dumps(self.server.route("GET", "/api/board", {})))


class BoardStatusCodes(McpHarness):
    """Every status code of UX_REDESIGN_0.4.md section 5 derived end to end (launch -> reflow -> board)."""

    def board(self):
        return self.server.route("GET", "/api/board", {})

    def code(self, ref):
        return next(t for t in self.board()["tasks"] if t["ref"] == ref)

    def test_handing_off(self):
        with self.store.tx() as db:
            db.execute("INSERT INTO launches(correlation_id,idempotency_key,local_step_id,title,agent_id,state,created_at,updated_at)"
                       " VALUES('c-h','k-h','s','t',?,'recorded',?,?)", (AGENT, time.time(), time.time()))
        self.sync()
        card = self.code("c-h")
        self.assertEqual((card["status_code"], card["stage"], card["needs_user"]), ("handing_off", "handing_off", []))

    def test_queued(self):
        ref = self.launch()["ref"]
        self.fake.task_runs = []
        self.sync()
        self.assertEqual(self.code(ref)["status_code"], "queued")

    def test_running_with_attempt(self):
        ref = self.launch()["ref"]
        self.fake.task_runs[0]["status"] = "running"
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["attempt"], card["max_attempts"], card["actions"]), ("running", 1, 2, ["cancel"]))

    def test_retrying_then_failed(self):
        ref = self.launch()["ref"]
        run = self.fake.task_runs[0]
        run.update(status="failed", attempt=1, max_attempts=2, failure_reason="runtime_offline", result=None, error="runtime went away")
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["status_detail"]["failure_reason"]), ("retrying", "runtime_offline"))
        self.assertEqual(card["result"]["failure"], {"reason_code": "runtime_offline", "raw": "runtime went away"})
        self.assertEqual(card["needs_user"], [])
        run.update(attempt=2)
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["stage"]), ("failed", "ended"))
        self.assertEqual((card["needs_user"][0]["kind"], card["needs_user"][0]["primary_action"]), ("decide_failed", "rerun"))
        self.assertEqual(card["actions"], ["rerun", "add_feedback", "dismiss"])  # 0.4.10: a failure takes feedback too
        # 「不再处理」: refused without consent, then a local mark that removes it from needs_you; nothing written to Multica
        writes_before = [c for c in self.fake.calls if c[0] != "GET"]
        self.assertEqual(self.call("dismiss_task", ref=ref)["error"], "user_confirmation_required")
        with self.assertRaises(ValueError):
            self.server.route("POST", "/api/dismiss", {"ref": ref})
        self.assertTrue(self.call("dismiss_task", ref=ref, user_confirmed=True)["dismissed"])
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["stage"], card["dismissed"], card["needs_user"], card["actions"]), ("failed", "ended", True, [], ["rerun"]))
        self.assertNotIn(ref, [n["task_ref"] for n in self.board()["needs_you"]])
        self.assertEqual([c for c in self.fake.calls if c[0] != "GET"], writes_before)
        self.assertTrue(self.call("dismiss_task", ref=ref, user_confirmed=True)["already_dismissed"])

    def test_stalled(self):
        ref = self.launch()["ref"]
        self.fake.task_runs[0].update(status="running", runtime_id="rt-gone")
        self.sync()
        card = self.code(ref)
        self.assertEqual(card["status_code"], "stalled")
        self.assertEqual(card["needs_user"][0]["kind"], "decide_stalled")
        self.assertEqual(card["timeline"][3]["state"], "stalled")
        self.assertEqual(card["actions"], ["rerun", "cancel"])

    def test_needs_confirm_and_resumed(self):
        ref = self.launch()["ref"]
        self.sync()
        self.assertEqual(self.code(ref)["status_code"], "needs_confirm")
        self.call("confirm_result", ref=ref, local_ref="bot:1", user_confirmed=True)
        self.assertEqual(self.code(ref)["status_code"], "resumed")

    def test_a_running_task_cannot_be_let_go(self):
        ref = self.launch()["ref"]
        self.fake.task_runs[0]["status"] = "running"
        self.sync()
        result = self.call("dismiss_task", ref=ref, user_confirmed=True)
        self.assertEqual(result["error"], "not_dismissable")
        self.assertEqual(self.code(ref)["status_code"], "running")

    def test_card_agent_is_merged_even_when_not_live(self):
        ref = self.launch()["ref"]; self.sync()
        self.assertEqual(self.code(ref)["agent"], {"id": AGENT, "name": "coder", "owner": "user-me", "shared": True, "mine": True, "runtime_kind": "unknown"})
        self.store.kv_set("last_sync", {"at": "2020-01-01T00:00:00Z", "ok": True})
        card = self.code(ref)
        self.assertEqual((card["agent"]["name"], card["status_code"]), ("coder", "needs_confirm"))  # identity stays, Multica state hidden
        self.assertEqual(self.board()["agents"], [])

    def test_launch_returns_ref_description_and_issue_link(self):
        page = self.server.route("POST", "/api/launch", {"idempotency_key": "page-2", "local_step_id": "page", "title": "From the page",
                                                         "description": "  done = all green  ", "agent_id": AGENT, "user_confirmed": True})
        self.assertEqual(page["ref"], page["correlation_id"])
        self.assertEqual(page["link"], f"/apps/agent-space-multica?task={page['ref']}")
        self.sync()
        card = self.code(page["ref"])
        self.assertEqual(card["description"], "done = all green")
        self.assertEqual(card["truth"], "live")
        identifier = card["multica"]["identifier"]
        self.assertTrue(identifier)
        self.assertEqual(card["multica"]["issue_url"], f"http://127.0.0.1:18080/demo/issues/{identifier}")
        mcp = self.call("get_task", ref=page["ref"])["task"]
        self.assertEqual((mcp["description"], mcp["multica"]["issue_url"]), (card["description"], card["multica"]["issue_url"]))

    def test_launched_by_app_bot_or_unknown(self):
        self.store.kv_set("crew_bots", {"fetched": time.time(), "bots": [{"id": "build-bot", "name": "Build Bot", "status": "idle"}]})
        bot = self.launch()["ref"]  # MCP launch_task from the Bot's own thread member-build-bot
        self.fake.issue = dict(self.fake.issue, id="iss-page", identifier="MUL-901")  # each launch gets its own issue
        page = self.server.route("POST", "/api/launch", {"idempotency_key": "page-3", "local_step_id": "page", "title": "From the page",
                                                         "description": "", "agent_id": AGENT, "user_confirmed": True})["ref"]
        self.server.route("POST", "/api/launch", {"idempotency_key": "page-3", "local_step_id": "page", "title": "From the page",
                                                  "description": "", "agent_id": AGENT, "user_confirmed": True})  # a retry stays one record
        anonymous = mcp_server.Tools(self.server.BRIDGE, session_label="", sleep=self._backend_tick, write_wait_s=5)
        self.tools, own = anonymous, self.tools
        self.fake.issue = dict(self.fake.issue, id="iss-anon", identifier="MUL-902")
        no_slug = self.launch()["ref"]  # MCP without a slug: nobody to credit
        self.tools = own
        with self.store.tx() as db:  # a launch recorded before 0.4.0 has neither record
            db.execute("INSERT INTO launches(correlation_id,idempotency_key,local_step_id,title,agent_id,state,created_at,updated_at)"
                       " VALUES('c-old','k-old','s','t',?,'recorded',?,?)", (AGENT, time.time(), time.time()))
        self.sync()
        cards = {c["ref"]: c for c in self.board()["tasks"]}
        self.assertEqual(cards[bot]["launched_by"], {"via": "bot", "bot_slug": "build-bot", "bot_name": "Build Bot"})
        self.assertEqual(cards[page]["launched_by"], {"via": "app", "bot_slug": None, "bot_name": None})
        self.assertEqual(cards[no_slug]["launched_by"], {"via": "unknown", "bot_slug": None, "bot_name": None})
        self.assertEqual(cards["c-old"]["launched_by"]["via"], "unknown")
        self.assertEqual(self.call("get_task", ref=bot)["task"]["launched_by"], cards[bot]["launched_by"])
        self.assertEqual({t["ref"]: t["launched_by"] for t in self.call("list_tasks")["tasks"]}, {r: c["launched_by"] for r, c in cards.items()})
        self.assertEqual(agent_tools.owners(self.store), {bot: "build-bot"})  # only the Bot's launch is woken / on its Dashboard
        self.store.kv_set("crew_bots", {"fetched": time.time(), "bots": []})  # Bot no longer ticked: slug stays, name unknown
        self.assertEqual(self.code(bot)["launched_by"], {"via": "bot", "bot_slug": "build-bot", "bot_name": None})

    def test_attempts_carry_their_messages_and_connection_storage(self):
        ref = self.launch()["ref"]; self.sync()
        card = self.code(ref)
        attempt = card["attempts"][0]
        self.assertEqual(set(attempt), {"task_id", "attempt", "status", "failure_reason", "started_at", "completed_at", "superseded_by",
                                        "runtime_status", "runtime_id", "messages",
                                        "agent_id", "agent_name", "role", "trigger",  # 0.4.7: whose run, and how it started
                                        "feedback_round"})  # 0.5.1: round N when the user's feedback started it
        self.assertEqual((attempt["task_id"], attempt["status"]), (card["result"]["raw_ref"]["task_id"], "completed"))
        self.assertTrue(attempt["messages"])
        self.assertEqual(set(attempt["messages"][0]), {"seq", "type", "summary", "created_at"})
        self.assertLessEqual(len(attempt["messages"]), agent_tools.ATTEMPT_MESSAGES)
        self.assertEqual(self.call("get_task", ref=ref)["task"]["attempts"], card["attempts"])
        self.assertEqual((self.board()["connection"]["storage"], self.call("list_tasks")["connection"]["storage"]), ("file", "file"))
        self.store.kv_set("last_sync", {"at": "2020-01-01T00:00:00Z", "ok": True})
        self.assertEqual(self.code(ref)["attempts"], [])  # not live: no Multica facts

    def test_disconnected_keeps_what_the_local_record_settles(self):
        failed = self.launch()["ref"]
        self.fake.task_runs[0].update(status="failed", attempt=2, max_attempts=2, failure_reason="runtime_offline", result=None)
        self.sync()
        with self.store.tx() as db:
            db.execute("INSERT INTO launches(correlation_id,idempotency_key,local_step_id,title,agent_id,state,created_at,updated_at)"
                       " VALUES('c-hand2','k-hand2','s','t',?,'recorded',?,?)", (AGENT, time.time(), time.time()))
        self.store.kv_set("last_sync", {"at": "2020-01-01T00:00:00Z", "ok": True})  # not live any more
        board = self.board()
        cards = {c["ref"]: c for c in board["tasks"]}
        self.assertEqual((cards[failed]["status_code"], cards[failed]["truth"]), ("failed", "local_record"))
        self.assertEqual(cards[failed]["needs_user"][0]["kind"], "decide_failed")
        self.assertEqual((cards["c-hand2"]["status_code"], cards["c-hand2"]["truth"]), ("handing_off", "local_record"))
        # an open launch whose Multica state is unknown stays unreachable
        with self.store.tx() as db:
            db.execute("INSERT INTO launches(correlation_id,idempotency_key,local_step_id,title,agent_id,state,issue_id,created_at,updated_at)"
                       " VALUES('c-open','k-open','s','t',?,'assigned','iss-open',?,?)", (AGENT, time.time(), time.time()))
        self.assertEqual((self.code("c-open")["status_code"], self.code("c-open")["agent"]["name"]), ("unreachable", "coder"))

    def test_sync_interval_setting(self):
        self.assertEqual(self.server.route("GET", "/api/settings", {})["sync_interval_s"], 30)  # default
        for value in (10, 30, 60, 300):
            self.assertEqual(self.server.route("POST", "/api/settings", {"sync_interval_s": value})["sync_interval_s"], value)
        for bad in (15, 0, "30", True, None, 30.0):
            with self.assertRaises(ValueError) as caught:
                self.server.route("POST", "/api/settings", {"sync_interval_s": bad})
            self.assertEqual(caught.exception.code, "invalid_sync_interval")
        status, body = self.server.error_response(caught.exception)
        self.assertEqual((status, body["error"]), (400, "invalid_sync_interval"))
        self.assertEqual(agent_tools.sync_interval(Store(self.store.path)), 300)  # persisted: a fresh Store (restart) reads it back
        self.assertFalse([c for c in self.fake.calls if c[0] != "GET"])  # local only, nothing written to Multica

    def test_board_connection_sync_fields_and_slow_interval_not_stale(self):
        self.server.route("POST", "/api/settings", {"sync_interval_s": 300})
        self.store.kv_set("next_sync", {"at": "2026-11-24T08:05:00Z"})
        stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - 400))  # older than 300 s, younger than 2 passes
        self.store.kv_set("last_sync", {"at": stamp, "ok": True})
        conn = self.board()["connection"]
        self.assertEqual((conn["sync_interval_s"], conn["last_sync_at"], conn["next_sync_at"], conn["status"]),
                         (300, stamp, "2026-11-24T08:05:00Z", "connected"))
        self.assertEqual(self.call("list_tasks")["connection"]["sync_interval_s"], 300)
        self.server.route("POST", "/api/settings", {"sync_interval_s": 10})
        self.assertEqual(self.board()["connection"]["status"], "not_available")  # 400 s old is stale for a 10 s interval

    def test_cancelled(self):
        ref = self.launch()["ref"]
        self.fake.task_runs = fixture("task_runs_cancelled")
        self.fake.task_runs[0]["issue_id"] = self.fake.issue_id
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["actions"]), ("cancelled", ["rerun"]))
        self.assertEqual(card["timeline"][-1], {"node": "resume", "state": "skipped", "at": None, "note": "cancelled"})

    def test_unreachable_hides_multica_but_keeps_local_needs_confirm(self):
        running = self.launch()["ref"]
        self.fake.task_runs[0]["status"] = "running"
        self.sync()
        self.store.kv_set("last_sync", {"at": "2020-01-01T00:00:00Z", "ok": True})
        board = self.board()
        self.assertEqual((board["connection"]["status"], board["connection"]["truth"]), ("not_available", "local_record"))
        self.assertEqual(self.code(running)["status_code"], "unreachable")
        self.assertFalse(self.code(running)["multica"]["available"])
        self.assertEqual(board["counts"]["agents_online"], None)
        self.assertEqual(board["needs_you"][0]["kind"], "reconnect")
        mcp = self.call("get_task", ref=running)
        self.assertEqual(mcp["task"]["status_code"], "unreachable"); self.assertEqual(mcp["task"]["chain"], [])

    def test_reconnect_sign_in_when_token_rejected(self):
        self.store.kv_set("last_sync", {"ok": False, "error": "unauthorized", "at": None})
        needs = self.call("list_needs_user")["needs_you"]
        self.assertEqual((needs[0]["kind"], needs[0]["reason_code"], needs[0]["primary_action"]), ("reconnect", "unauthorized", "sign_in"))

    def test_board_contract_and_counts(self):
        ref = self.launch()["ref"]; self.sync()
        board = self.board()
        self.assertEqual(set(board), {"connection", "counts", "needs_you", "tasks", "agents", "runtimes", "capacity", "links", "aws_layer", "integrations", "crew_agents", "device_prefixes", "observed_at"})
        conn = board["connection"]
        self.assertEqual((conn["status"], conn["truth"], conn["workspace_id"], conn["me_name"]), ("connected", "live", "ws-1", "Demo User"))
        self.assertEqual(board["counts"]["by_status"]["needs_confirm"], 1)
        self.assertEqual((board["counts"]["agents_online"], board["counts"]["agents_total"], board["counts"]["needs_you"]), (1, 1, 1))
        card = board["tasks"][0]
        for key in ("ref", "title", "agent", "status_code", "stage", "attempt", "max_attempts", "started_at", "updated_at",
                    "elapsed_s", "result", "timeline", "actions", "multica"):
            self.assertIn(key, card)
        self.assertEqual(set(card["agent"]), {"id", "name", "owner", "shared", "mine", "runtime_kind"})
        self.assertTrue({"summary", "artifacts", "failure"} <= set(card["result"]))
        self.assertEqual(set(board["needs_you"][0]) >= {"task_ref", "kind", "reason_code", "primary_action", "secondary_actions"}, True)
        for task in board["tasks"]:
            del task["feedback"]["rounds_max"]  # the one difference: a number for older pages only, never for a Bot
        self.assertEqual(self.call("list_tasks")["tasks"], board["tasks"])  # MCP and the page render the same derivation

    def test_agents_runtimes_and_native_new_agent_links(self):
        ref = self.launch()["ref"]; self.sync()
        board = self.board()
        agent = board["agents"][0]
        self.assertEqual((agent["id"], agent["recent_task_ref"], agent["runtime"]["id"], agent["runtime"]["status"]), (AGENT, ref, RUNTIME, "online"))
        self.assertEqual(board["links"]["new_agent"], "http://127.0.0.1:18080/demo/agents/new")
        self.assertEqual(board["runtimes"][0]["new_agent_url"], f"http://127.0.0.1:18080/demo/agents/new?runtime={RUNTIME}")
        self.assertEqual(self.call("list_agents")["agents"], board["agents"])  # MCP list_agents = the board's agents[]
        # Section 14 ruling: the app never calls a create-agent write; the allowlist is unchanged.
        self.assertFalse([c for c in self.fake.calls if c[0] != "GET" and "agent" in c[1] and "issues" not in c[1]])
        from multica_client import ForbiddenWrite, check_write
        with self.assertRaises(ForbiddenWrite):
            check_write("POST", "/api/agents", {"name": "x"})

    def test_runtimes_providers_and_capacity_for_discovery(self):
        ref = self.launch()["ref"]; self.sync()
        board = self.board()
        rt = board["runtimes"][0]
        self.assertEqual(set(rt), {"id", "name", "kind", "kind_source", "device_name", "status", "last_seen_at", "created_at", "providers",
                                   "machine_id", "new_agent_url", "model"})
        # fixture task completed on this runtime; agent "coder" has no model set -> the CLI default
        self.assertEqual(rt["model"], {"provider": "claude", "model_id": "default", "auth": "unknown", "last_invoke_ok": True,
                                       "checked_at": self.fake.task_runs[0]["completed_at"], "last_failure_reason": None})
        self.assertEqual((rt["device_name"], rt["kind"], rt["kind_source"]), ("build-host", "unknown", "none"))
        self.assertEqual((board["aws_layer"]["available"], board["aws_layer"]["reason"]), (False, "not_in_this_version"))
        self.assertEqual(board["aws_layer"]["alternatives"][0]["kind"], "personal_device")
        self.assertEqual(rt["providers"][0]["provider"], "claude")
        self.assertEqual(board["capacity"]["unknown"], {"online": 1, "total": 1})
        self.assertEqual(set(board["capacity"]), {"ec2_runner", "personal_device", "agentcore", "unknown"})
        self.assertEqual(self.call("list_agents")["capacity"], board["capacity"])
        # one machine with two providers counts once; online if any of its runtimes is online
        links = agent_tools.links_for("http://w", "s")
        rts = {"a": {"id": "a", "name": "Claude (ec2-r1)", "daemon_id": "d1", "provider": "claude", "status": "online"},
               "b": {"id": "b", "name": "Kiro (ec2-r1)", "daemon_id": "d1", "provider": "kiro", "status": "offline"},
               "c": {"id": "c", "name": "Claude (agentcore-t)", "daemon_id": "d2", "provider": "claude", "status": "offline"}}
        entries = [agent_tools.runtime_entry(rt, links, list(rts.values())) for rt in rts.values()]
        self.assertEqual([p["provider"] for p in entries[1]["providers"]], ["kiro", "claude"])
        cap = agent_tools.capacity_of(entries)
        self.assertEqual((cap["ec2_runner"], cap["agentcore"], cap["personal_device"]), ({"online": 1, "total": 1}, {"online": 0, "total": 1}, {"online": 0, "total": 0}))
        self.store.kv_set("last_sync", {"at": "2020-01-01T00:00:00Z", "ok": True})
        self.assertIsNone(self.board()["capacity"])  # not live: no stale capacity

    def test_no_aws_or_cloudformation_anywhere_in_the_backend(self):
        import re
        for path in [*BACKEND.glob("*.py"), *BACKEND.glob("agent_tools/*.py")]:  # 0.4.5 (K-7): the package too
            text = path.read_text()
            self.assertFalse(re.search(r"\bboto3\b|botocore|cloudformation|CreateStack|ExecuteChangeSet|amazonaws\.com", text, re.I), path.name)

    def test_runtime_kind_priority_native_then_naming_convention_then_clues(self):
        kind = agent_tools.runtime_kind_and_source
        # real v0.11.0 shape: name = "<Provider> (<device name>)", device_info = "<device name> · <version>"
        self.assertEqual(kind({"name": "Claude (ec2-demo-rt-main)", "device_info": "ec2-demo-rt-main · 2.1.0 (Claude Code)"}), ("ec2_runner", "device_name"))
        self.assertEqual(kind({"name": "Kiro (agentcore-01)"}), ("agentcore", "device_name"))
        self.assertEqual(kind({"name": "Claude (device-demo-mbp)"}), ("personal_device", "device_name"))
        self.assertEqual(kind({"name": "Claude ([ec2] runner-2)"}), ("ec2_runner", "device_name"))
        self.assertEqual(kind({"name": "x", "device_info": "agentcore_bridge · 2.1.0"}), ("agentcore", "device_name"))
        # custom_name is what the Multica picker shows first, so it wins over the device name
        self.assertEqual(kind({"name": "Claude (ec2-a)", "custom_name": "device · Wen laptop"}), ("personal_device", "custom_name"))
        # a native field (none in v0.11.0) beats every convention
        self.assertEqual(kind({"name": "Claude (ec2-a)", "kind": "agentcore"}), ("agentcore", "native"))
        # other clues only after the convention: MULTICA_LAUNCHED_BY, then the whole name
        self.assertEqual(kind({"name": "Claude (demo-rt-main)", "launched_by": "ec2"}), ("ec2_runner", "launched_by"))
        self.assertEqual(kind({"name": "ec2 · cloud-runner-1"}), ("ec2_runner", "name"))
        # no marker, no guess: "Claude (demo-rt-main)" and a device name that merely contains the word stay unknown
        self.assertEqual(kind({"name": "Claude (demo-rt-main)", "device_info": "demo-rt-main · 2.1.0"}), ("unknown", "none"))
        self.assertEqual(kind({"name": "Claude (my-ec2box)"}), ("unknown", "none"))
        self.assertEqual(kind({"name": "Claude (devicefarm)"}), ("unknown", "none"))
        self.assertEqual(agent_tools.device_name({"name": "Claude (build-host)"}), "build-host")

    def test_model_last_invoke_from_failure_reason(self):
        rt = {"id": "r1", "provider": "claude"}
        agents = [{"id": "a", "runtime_id": "r1", "model": "jp.anthropic.claude-sonnet-4-6"}]
        def launch(status, reason=None, at="2026-11-24T01:00:00Z"):
            return {"tasks": [{"runtime_id": "r1", "status": status, "failure_reason": reason, "completed_at": at}]}
        m = agent_tools.model_of(rt, agents, [launch("failed", "agent_error.provider_auth_or_access")])
        self.assertEqual((m["model_id"], m["auth"], m["last_invoke_ok"], m["last_failure_reason"]),
                         ("jp.anthropic.claude-sonnet-4-6", "unknown", False, "agent_error.provider_auth_or_access"))
        self.assertIsNone(agent_tools.model_of(rt, agents, [launch("failed", "runtime_offline")])["last_invoke_ok"])  # not about the model
        newest = agent_tools.model_of(rt, agents, [launch("failed", "agent_error.missing_config", "2026-11-24T01:00:00Z"),
                                                   launch("completed", None, "2026-11-24T02:00:00Z")])
        self.assertTrue(newest["last_invoke_ok"])
        self.assertIsNone(agent_tools.model_of(rt, agents + [{"id": "b", "runtime_id": "r1", "model": "other"}], [])["model_id"])

    def test_crew_agents_from_the_bots_the_owner_ticked(self):
        def http(method, url, headers, body):
            if url.endswith("/token"):
                return 200, b'{"token": "t", "expires_in": 300}'
            if url.endswith("/api/members") and method == "GET":
                return 200, json.dumps({"object": "list", "data": [{"id": "build-bot", "name": "Build Bot", "status": "idle"},
                                                                     {"id": "../x", "name": "bad"}]}).encode()
            return 200, b"{}"
        BotRecords(env=DashboardRecord._env(self), http=http).run(self.server.BRIDGE)
        board = self.board()
        self.assertEqual(board["crew_agents"], [{"id": "build-bot", "name": "Build Bot", "status": "idle",
                                                 "open_chat_ref": {"kind": "member_thread", "slot_key": "member-build-bot"}}])
        self.assertEqual(board["integrations"]["items"]["crew_bots"]["status"], "ok")

    def test_runtime_kind_from_name_and_missing_slug(self):
        self.assertEqual([agent_tools.runtime_kind({"name": n}) for n in ("Claude (ec2-runner-1)", "AgentCore · demo", "Claude (device-demo-mbp)", "Claude (p0)")],
                         ["ec2_runner", "agentcore", "personal_device", "unknown"])
        self.assertEqual(agent_tools.runtime_kind({"name": "x", "kind": "agentcore"}), "agentcore")
        self.assertEqual(agent_tools.links_for("http://h", None)["new_agent_reason"], "workspace_slug_unknown")
        self.assertIsNone(agent_tools.links_for(None, "s")["new_agent"])

    def test_example_fixture_matches_the_contract(self):
        example = json.loads((Path(__file__).resolve().parent / "fixtures" / "board.example.json").read_text())
        ref = self.launch()["ref"]; self.sync()
        live = self.board()
        self.assertEqual(set(example), set(live))
        self.assertEqual(set(example["connection"]), set(live["connection"]))
        self.assertEqual(set(example["counts"]), set(live["counts"]))
        self.assertEqual(set(example["counts"]["by_status"]), set(agent_tools.STAGE_OF))
        self.assertEqual({key for agent in example["agents"] for key in agent}, set(live["agents"][0]))
        self.assertEqual({key for task in example["tasks"] for key in task["launched_by"]}, set(live["tasks"][0]["launched_by"]))
        self.assertEqual({t["launched_by"]["via"] for t in example["tasks"]}, {"app", "bot", "unknown"})
        live_keys = set(live["tasks"][0])
        for task in example["tasks"]:
            self.assertEqual(set(task) - {"chain"}, live_keys, task["status_code"])
            self.assertIn(task["status_code"], agent_tools.STAGE_OF)
        self.assertEqual({t["status_code"] for t in example["tasks"]} | {"unreachable"}, set(agent_tools.STAGE_OF))
        # 0.4.1 result.files[]: both a verified and a rejected file, the documented keys, and no machine path
        files = [f for task in example["tasks"] for f in task["result"]["files"]]
        self.assertEqual({f["status"] for f in files}, {"downloaded", "rejected"})
        self.assertEqual({key for f in files for key in f},
                         {"name", "size", "sha256", "local_path", "attachment_id", "status", "reason_code", "href"})
        self.assertNotRegex(json.dumps(example), r"/Users/|/home/|/var/folders/|/private/")


class LiveFixes042(McpHarness):
    """0.4.2: the three problems the 11-24 live run (LIVE-41 / LIVE-42) showed."""

    def writes(self):
        return [(m, p) for m, p, _ in self.fake.calls if m != "GET"]

    def test_dashboard_chat_bot_must_pass_its_slug_and_a_repeat_with_it_records_the_owner(self):
        # Live: the Bot ran in a dashboard chat, so the only identity Kiro Crew gave was KIROCREW_SESSION_LABEL=dashboard:chat-...
        self.tools = mcp_server.Tools(self.server.BRIDGE, session_label="dashboard:chat-134-1795505405", sleep=self._backend_tick, write_wait_s=5)
        preview = self.call("launch_task", title="P1 bridge probe", description="please implement", agent_id=AGENT)
        self.assertEqual((preview["error"], preview["bot_slug"], preview["warnings"]), ("user_confirmation_required", None, ["bot_slug_unknown"]))
        self.assertIn("bot_slug", preview["hint"])
        bare = self.launch()
        self.assertTrue(bare["ok"]); self.assertEqual(bare["warnings"], ["bot_slug_unknown"])
        self.assertEqual(agent_tools.owners(self.store), {})  # what the live run recorded: no owner
        self.assertEqual(self.card(bare["ref"])["launched_by"]["via"], "unknown")
        # the slug is not part of the idempotency key: the same ask with bot_slug is the same hand-off, and it fills the owner in
        named_preview = self.call("launch_task", title="P1 bridge probe", description="please implement", agent_id=AGENT, bot_slug="build-bot")
        self.assertEqual((named_preview["warnings"], named_preview["idempotency_key"]), ([], preview["idempotency_key"]))
        named = self.launch(bot_slug="build-bot")
        self.assertTrue(named["duplicate"]); self.assertEqual(named["ref"], bare["ref"]); self.assertNotIn("warnings", named)
        self.assertEqual(len([w for w in self.writes() if w == ("POST", "/api/issues")]), 1)
        self.assertEqual(agent_tools.owners(self.store), {bare["ref"]: "build-bot"})
        self.assertEqual(self.card(bare["ref"])["launched_by"], {"via": "bot", "bot_slug": "build-bot", "bot_name": None})

    def test_member_thread_still_infers_the_slug(self):
        preview = self.call("launch_task", title="P1 bridge probe", description="please implement", agent_id=AGENT)
        self.assertEqual((preview["bot_slug"], preview["warnings"]), ("build-bot", []))

    def test_rerun_after_delivery_is_warned_and_no_comment_is_written(self):
        ref = self.launch()["ref"]; self.sync()  # completed: needs_confirm
        card = self.card(ref)
        self.assertEqual(card["rerun_warnings"], ["rerun_after_delivery"])
        self.assertEqual(next(t for t in self.board()["tasks"] if t["ref"] == ref)["rerun_warnings"], card["rerun_warnings"])
        self.assertIn("launch_task", self.call("get_task", ref=ref)["next"])
        before = self.writes()
        preview = self.call("rerun_task", ref=ref)
        self.assertEqual((preview["error"], preview["warnings"]), ("user_confirmation_required", ["rerun_after_delivery"]))
        self.assertIn("launch_task", preview["hint"])
        self.assertEqual((preview["preview"]["ref"], preview["preview"]["attempts"]), (ref, 1))
        self.assertEqual(self.writes(), before)  # the preview sends nothing
        rerun = self.call("rerun_task", ref=ref, user_confirmed=True)
        self.assertTrue(rerun["ok"]); self.assertEqual(rerun["warnings"], ["rerun_after_delivery"])
        self.assertEqual(self.writes()[len(before):], [("POST", f"/api/tasks/{card['result']['raw_ref']['task_id']}/rerun")])
        self.assertFalse([w for w in self.writes() if "/comments" in w[1]])
        from multica_client import WRITE_ALLOWLIST
        # 0.4.10: the one comment entry is the top-level feedback comment (attachments phase 1: plus the files it carries);
        # a rerun never writes a comment
        self.assertEqual([(m, keys) for m, p, keys in WRITE_ALLOWLIST if "comment" in p.pattern], [("POST", frozenset({"content", "attachment_ids"}))])

    def test_no_rerun_warning_before_a_delivery(self):
        ref = self.launch()["ref"]
        self.fake.task_runs[0]["status"] = "running"
        self.sync()
        self.assertEqual(self.card(ref)["rerun_warnings"], [])
        self.assertEqual(self.call("rerun_task", ref=ref)["warnings"], [])

    def test_status_comes_from_tasks_not_the_stale_launch_row(self):
        ref = self.launch()["ref"]
        self.fake.task_runs = []
        self.sync()
        card = self.code(ref)
        self.assertEqual(card["status_code"], "queued")
        self.assertEqual(card["timeline"][2], {"node": "dispatch", "state": "done", "at": None, "note": "queued"})  # no task yet: the assign answer
        self.fake.task_runs = fixture("task_runs_completed")
        self.sync()
        self.call("confirm_result", ref=ref, local_ref="bot:1", user_confirmed=True)
        with self.store.tx() as db:
            row = db.execute("SELECT state, run_outcome FROM launches WHERE correlation_id=?", (ref,)).fetchone()
        self.assertEqual((row["state"], json.loads(row["run_outcome"])["status"]), ("assigned", "queued"))  # hand-off stage, by design
        card = self.code(ref)
        self.assertEqual(card["status_code"], "resumed")
        self.assertEqual(card["timeline"][2]["note"], None)  # never a stale "queued" once tasks exist
        self.assertNotIn("launch_state", card["status_detail"])
        self.assertNotIn("launch_state", json.dumps(self.board()) + json.dumps(self.call("get_task", ref=ref)))

    def code(self, ref):
        return next(t for t in self.board()["tasks"] if t["ref"] == ref)


class ReleaseFixes042(McpHarness):
    """0.4.2 release wrap-up: optional local step, node times, each attempt's own runtime."""

    def code(self, ref):
        return next(t for t in self.board()["tasks"] if t["ref"] == ref)

    def test_local_step_is_optional_on_every_path(self):
        page = self.server.route("POST", "/api/launch", {"idempotency_key": "page-x", "title": "From the page", "description": "", "agent_id": AGENT, "user_confirmed": True})
        self.assertTrue(page["ref"])
        self.assertEqual(self.code(page["ref"])["local_step_id"], bridge.DEFAULT_LOCAL_STEP)
        self.fake.issue = dict(self.fake.issue, id="iss-blank", identifier="MUL-903")
        blank = self.server.BRIDGE.launch(self.client, idempotency_key="k-blank", local_step_id="   ", title="t", description="", agent_id=AGENT)
        self.assertEqual(self.code(blank["correlation_id"])["local_step_id"], "page")
        with self.assertRaises(bridge.InputError) as caught:
            self.server.BRIDGE.launch(self.client, idempotency_key="k-long", local_step_id="s" * 201, title="t", description="", agent_id=AGENT)
        self.assertEqual(caught.exception.code, "missing_field")
        with self.assertRaises(bridge.InputError):  # the title stays required
            self.server.BRIDGE.launch(self.client, idempotency_key="k-none", title=" ", description="", agent_id=AGENT)
        self.fake.issue = dict(self.fake.issue, id="iss-mcp", identifier="MUL-904")
        mcp = self.launch()  # launch_task without local_step_id: the Bot's own id
        self.assertEqual(self.code(mcp["ref"])["local_step_id"], "bot:build-bot")
        schema = next(t for t in mcp_server.TOOLS if t["name"] == "launch_task")["inputSchema"]
        self.assertNotIn("local_step_id", schema["required"])

    def test_run_and_conclusion_times_are_the_attempts_own(self):
        # P2-4: the run node shows when that attempt started (not when the app last saw the runtime), the conclusion when it ended.
        self.fake.task_runs[0].update(created_at="2026-11-24T07:46:00Z", started_at="2026-11-24T07:46:09Z", completed_at="2026-11-24T07:46:37Z")
        ref = self.launch()["ref"]; self.sync()
        with self.store.tx() as db:
            observed = db.execute("SELECT observed_at FROM runtimes").fetchone()["observed_at"]
        card = self.code(ref)
        run = next(n for n in card["timeline"] if n["node"] == "run")
        self.assertEqual(run["at"], "2026-11-24T07:46:09Z")
        self.assertNotEqual(run["at"], observed)
        self.assertEqual(next(n for n in card["timeline"] if n["node"] == "conclusion")["at"], "2026-11-24T07:46:37Z")
        self.assertEqual((card["attempts"][0]["started_at"], card["attempts"][0]["completed_at"]), ("2026-11-24T07:46:09Z", "2026-11-24T07:46:37Z"))

    def test_each_attempt_carries_its_own_runtime(self):
        first = self.fake.task_runs[0]
        rerun = dict(first, id="0000000b-0000-4000-8000-00000000000b", runtime_id="rt-other", attempt=1,  # live: a rerun is attempt 1 again
                     created_at="2026-11-24T09:08:40Z", started_at="2026-11-24T09:08:40Z", completed_at="2026-11-24T09:08:53Z")
        self.fake.task_runs = [first, rerun]
        ref = self.launch()["ref"]; self.sync()
        attempts = self.code(ref)["attempts"]
        self.assertEqual([a["runtime_id"] for a in attempts], [RUNTIME, "rt-other"])
        self.assertEqual(self.card(ref)["attempts"], attempts)


class Fixes043(McpHarness):
    """0.4.3 (REVIEW_0.4.2 §4 items 1-4 and 10, plus cancel / abandon for everything waiting on the user)."""

    def code(self, ref):
        return next(t for t in self.board()["tasks"] if t["ref"] == ref)

    def writes(self):
        return [(m, p) for m, p, _ in self.fake.calls if m != "GET"]

    def rerun_attempt(self, old: dict, status: str) -> dict:
        """The task Multica creates on rerun (p0-rerun's id), as task-runs reports it: same issue, rerun_of_task_id = old."""
        new_id = fixture("rerun")["id"]
        task = json.loads(json.dumps(old).replace(old["id"], new_id))  # its own ATTEMPT-RESULT line names its own id
        task.update(status=status, rerun_of_task_id=old["id"], created_at="2026-11-19T08:06:00Z", attempt=1)
        if status != "completed":
            task.update(result=None, completed_at=None)
        return task

    def test_rerun_from_needs_confirm_supersedes_the_old_result_and_confirm_lands_on_the_new_one(self):
        # PX-1 / C-1, reproduced first: needs_confirm -> rerun -> the card must move on, and confirming must ack the new result.
        ref = self.launch()["ref"]; self.sync()
        old = self.fake.task_runs[0]
        self.assertEqual(self.code(ref)["status_code"], "needs_confirm")
        self.assertTrue(self.call("rerun_task", ref=ref, user_confirmed=True)["ok"])
        self.fake.task_runs = [old, self.rerun_attempt(old, "running")]
        self.sync()
        card = self.code(ref)
        self.assertEqual(card["status_code"], "running")  # 0.4.2: stuck on needs_confirm with the old result
        self.assertEqual(card["needs_user"], [])
        self.assertEqual([r["superseded"] for r in card["resumptions"]], [True])
        self.assertEqual(self.call("confirm_result", ref=ref, local_ref="bot:old", user_confirmed=True)["error"], "nothing_to_confirm")
        with self.assertRaises(ValueError) as caught:  # the page's ack of the superseded result is refused by the backend too
            self.server.route("POST", "/api/resumptions/ack", {"correlation_id": ref, "final_task_id": old["id"], "local_ref": "manual:x", "user_confirmed": True})
        self.assertEqual(caught.exception.code, "resumption_superseded")
        new = self.rerun_attempt(old, "completed")
        self.fake.task_runs = [old, new]
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["result"]["raw_ref"]["task_id"]), ("needs_confirm", new["id"]))
        self.assertEqual(card["needs_user"][0]["final_task_id"], new["id"])
        acked = self.call("confirm_result", ref=ref, local_ref="bot:new", user_confirmed=True)
        self.assertFalse(acked["already_acked"])
        with self.store.tx() as db:
            rows = {r["final_task_id"]: r["local_ref"] for r in db.execute("SELECT final_task_id, local_ref FROM resumptions")}
        self.assertEqual(rows, {old["id"]: None, new["id"]: "bot:new"})
        self.assertEqual(self.code(ref)["status_code"], "resumed")

    def test_delivered_task_leads_with_a_new_task_not_a_rerun(self):
        # PX-1 (2) / PX-3: after a delivery the list and the details offer "hand off a new task"; rerun is the details' last button.
        ref = self.launch()["ref"]; self.sync()
        card = self.code(ref)
        need = card["needs_user"][0]
        # 0.4.10: confirm first, continue with feedback second, a new task third
        self.assertEqual((need["primary_action"], need["secondary_actions"]), ("confirm_result", ["add_feedback", "launch_again", "abandon"]))
        self.assertEqual(card["actions"], ["confirm_result", "add_feedback", "launch_again", "abandon", "rerun"])
        self.assertEqual([b["primary"] for b in card["buttons"]], [True, False, False, False, False])
        self.assertEqual(self.call("get_task", ref=ref)["task"]["needs_user"], card["needs_user"])  # MCP = page
        with self.store.tx() as db:  # a rejected file: confirming is no longer the lead, a new task is
            db.execute("INSERT INTO artifacts(task_id,name,correlation_id,status,reason_code,updated_at) VALUES(?,?,?,?,?,?)",
                       (card["result"]["raw_ref"]["task_id"], "deck.pptx", ref, "rejected", "sha256_mismatch", time.time()))
        card = self.code(ref)
        self.assertEqual(card["status_detail"]["reason_code"], "artifact_rejected")
        self.assertEqual(card["needs_user"][0]["primary_action"], "launch_again")
        self.assertEqual(card["actions"][:2], ["launch_again", "confirm_result"])

    def test_every_derived_view_comes_from_the_backend(self):
        # PX-2: one derivation for buttons, failure code, "your call" and the column counts.
        ref = self.launch()["ref"]
        self.fake.task_runs[0].update(status="running", runtime_id="rt-gone")
        self.sync()
        board = self.board()
        card = self.code(ref)
        self.assertEqual(card["status_code"], "stalled")
        self.assertEqual((card["needs_user"][0]["primary_action"], card["needs_user"][0]["secondary_actions"]), ("rerun", ["cancel", "wait"]))
        self.assertEqual(card["actions"], ["rerun", "cancel"])
        self.assertEqual((card["decision_pending"], card["failure_code"], card["card_action"]), (True, "runtime_offline_task_running", {"action": "decide", "primary": True}))
        self.assertEqual(board["counts"]["by_stage"], {"handing_off": 0, "running": 1, "needs_confirm": 0, "resumed": 0, "ended": 0, "unknown": 0})
        self.assertEqual(self.call("list_tasks")["counts"], board["counts"])
        self.assertEqual(self.call("list_needs_user")["needs_you"], board["needs_you"])

    def test_launch_task_reports_a_failed_hand_off(self):
        # PX-5 / C-2: Multica refused the issue (409 same title): the Bot must not be told it was handed off.
        self.fake.create_status = 409
        result = self.launch()
        self.assertEqual((result["ok"], result["error"], result["reason_code"]), (False, "launch_failed", "create_issue_duplicate_title"))
        self.assertNotIn("next", result)
        self.assertIn("title", result["hint"])
        again = self.launch()  # the same arguments are the same (failed) hand-off: still not ok
        self.assertEqual((again["ok"], again["error"], again["duplicate"]), (False, "launch_failed", True))
        self.assertEqual(len([w for w in self.writes() if w == ("POST", "/api/issues")]), 1)

    def test_bot_records_failure_does_not_hide_the_board(self):
        # C-3: a broken side path (gateway answers 200 with no JSON) leaves last_sync ok.
        self.launch()
        records = BotRecords(env=DashboardRecord._env(self), http=lambda m, u, h, b: (200, b'{"token": "t", "expires_in": 300}' if u.endswith("/token")
                                                                                     else b"<html>not json</html>"))
        original, client_for = self.server.BOT_RECORDS, self.server.runtime.client_for
        self.server.BOT_RECORDS, self.server.runtime.client_for = records, (lambda _dir: self.client)
        try:
            self.server.sync_pass("poll")
        finally:
            self.server.BOT_RECORDS, self.server.runtime.client_for = original, client_for
        self.assertTrue(self.store.kv_get("last_sync")["ok"])
        self.assertEqual(self.board()["connection"]["status"], "connected")
        self.assertEqual(self.store.kv_get("crew_bots")["error"], "error_invalid_json")
        self.store.kv_set("bot_records_error", None)
        broken = BotRecords(env=DashboardRecord._env(self), http=lambda *a: (200, b"{}"))
        broken.push_all = lambda _bridge, _view=None: 1 / 0  # any step raising stays inside run()
        broken.run(self.server.BRIDGE)
        # 0.4.5 (K-8): run() names each step itself, so a replaced step is still recorded under its own name
        self.assertEqual(self.store.kv_get("bot_records_error"), {**self.store.kv_get("bot_records_error"), "step": "push_all", "error": "internal_ZeroDivisionError"})

    def test_every_write_route_needs_user_confirmed_and_records_the_caller(self):
        # C-4: the backend itself refuses a write without user_confirmed, from the page and from a queued Bot request.
        for target, body in (("/api/launch", {"idempotency_key": "k", "title": "t", "agent_id": AGENT}), ("/api/dismiss", {"ref": "x"}),
                             ("/api/resumptions/ack", {"correlation_id": "x", "final_task_id": "y", "local_ref": "z"}),
                             ("/api/tasks/abc/cancel", {}), ("/api/tasks/abc/rerun", {})):
            with self.assertRaises(ValueError) as caught:
                self.server.route("POST", target, body)
            self.assertEqual(caught.exception.code, "user_confirmation_required", target)
        ok, out = self.server.perform_queued("POST", "/api/tasks/abc/cancel", {})
        self.assertEqual((ok, out["error"]), (False, "user_confirmation_required"))
        self.assertFalse(self.writes())
        ref = self.launch()["ref"]
        with self.store.tx() as db:
            detail = db.execute("SELECT detail FROM audit WHERE kind='user_confirmed:launch' AND correlation_id=?", (ref,)).fetchone()["detail"]
        self.assertEqual(detail, "via=bot requester=member-build-bot")

    def test_cancel_or_abandon_for_everything_waiting_on_the_user(self):
        # User ask (0.4.3): running / queued / retrying / stalled -> cancel (Multica); finished, waiting for the user -> abandon
        # (local only, the task moves to ended); failed -> dismiss. Each needs the user's yes.
        ref = self.launch()["ref"]; self.sync()  # needs_confirm
        writes = self.writes()
        preview = self.call("dismiss_task", ref=ref)
        self.assertEqual((preview["error"], preview["preview"]["action"]), ("user_confirmation_required", "abandon"))
        out = self.call("dismiss_task", ref=ref, user_confirmed=True)
        self.assertTrue(out["dismissed"])
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["stage"], card["terminal"], card["needs_user"], card["actions"]), ("abandoned", "ended", True, [], ["launch_again"]))
        self.assertEqual(self.writes(), writes)  # nothing written to Multica
        self.assertEqual(self.call("confirm_result", ref=ref, local_ref="bot:late", user_confirmed=True)["error"], "nothing_to_confirm")
        with self.assertRaises(ValueError) as caught:
            self.server.route("POST", "/api/resumptions/ack", {"correlation_id": ref, "final_task_id": card["resumptions"][0]["final_task_id"],
                                                               "local_ref": "manual:x", "user_confirmed": True})
        self.assertEqual(caught.exception.code, "task_abandoned")
        for status in ("running", "queued"):
            self.fake.issue = dict(self.fake.issue, id=f"iss-{status}", identifier=f"MUL-{status}")
            other = self.call("launch_task", title=f"t-{status}", agent_id=AGENT, user_confirmed=True)["ref"]
            self.fake.task_runs = [dict(fixture("task_runs_completed")[0], id=f"task-{status}", status=status, issue_id=f"iss-{status}", result=None)]
            self.fake.issue_id = f"iss-{status}"
            self.sync()
            self.assertIn("cancel", self.code(other)["actions"], status)
            self.assertEqual(self.call("dismiss_task", ref=other, user_confirmed=True)["error"], "not_dismissable")


class CancelledConclusion043(McpHarness):
    """0.4.3, live LIVE-47 (AgentCore): cancelled by the user, the card said cancelled but the flow's conclusion said
    failed / no_attempt_result, because the conclusion of a cancelled task was parsed like a finished one."""

    def code(self, ref):
        return next(t for t in self.board()["tasks"] if t["ref"] == ref)

    def conclusion_node(self, ref):
        return next(n for n in self.code(ref)["timeline"] if n["node"] == "conclusion")

    def audit_kinds(self, ref):
        with self.store.tx() as db:
            return [r["kind"] for r in db.execute("SELECT kind FROM audit WHERE correlation_id=?", (ref,))]

    def test_user_cancel_shows_cancelled_and_never_no_attempt_result(self):
        ref = self.launch()["ref"]
        run = self.fake.task_runs[0]
        run.update(status="running", result=None, completed_at=None)
        self.sync()
        self.assertTrue(self.call("cancel_task", ref=ref, user_confirmed=True)["ok"])
        run.update(status="cancelled", completed_at="2026-11-25T05:10:00Z")  # what Multica reports after the cancel (LIVE-47)
        comments_before = len([c for c in self.fake.calls if c[1].endswith("/comments")])
        self.sync()
        card = self.code(ref)
        self.assertEqual(card["status_code"], "cancelled")
        self.assertEqual(self.conclusion_node(ref), {"node": "conclusion", "state": "cancelled", "at": "2026-11-25T05:10:00Z", "note": "cancelled"})
        self.assertEqual((card["result"]["reason"], card["result"]["failure"], card["failure_code"]), ("cancelled", None, None))
        self.assertFalse([k for k in self.audit_kinds(ref) if k.startswith("conclusion_")])
        self.assertNotIn("no_attempt_result", json.dumps(card) + json.dumps(self.call("get_task", ref=ref)))
        self.assertEqual(len([c for c in self.fake.calls if c[1].endswith("/comments")]), comments_before)  # nothing looked up

    def test_completed_after_cancel_is_cancelled_too(self):
        ref = self.launch()["ref"]
        run = self.fake.task_runs[0]
        run.update(status="running")
        self.sync()
        self.call("cancel_task", ref=ref, user_confirmed=True)
        run.update(status="completed", result={"output": "done anyway, no result line"})  # it finished before the cancel landed
        self.sync()
        self.assertEqual((self.code(ref)["status_code"], self.conclusion_node(ref)["state"], self.conclusion_node(ref)["note"]),
                         ("cancelled", "cancelled", "completed_after_cancel"))
        self.assertFalse([k for k in self.audit_kinds(ref) if k.startswith("conclusion_")])

    def test_a_record_stored_before_043_still_reads_cancelled(self):
        # LIVE-47's own local record: tasks.conclusion = {"ok": false, "error": "no_attempt_result"} on a cancelled task
        ref = self.launch()["ref"]
        self.fake.task_runs = fixture("task_runs_cancelled"); self.fake.task_runs[0]["issue_id"] = self.fake.issue_id
        self.sync()
        with self.store.tx() as db:
            db.execute("UPDATE tasks SET conclusion=? WHERE correlation_id=?",
                       (json.dumps({"ok": False, "error": "no_attempt_result", "excerpt": {"reason": "no_text"}}), ref))
        node = self.conclusion_node(ref)
        self.assertEqual((node["state"], node["note"]), ("cancelled", "cancelled"))
        self.assertEqual(self.code(ref)["result"]["reason"], "cancelled")


class Fixes044(McpHarness):
    """0.4.4 (REVIEW_0.4.3 section 5 items 1-5 and 8-10)."""

    def code(self, ref):
        return next(t for t in self.board()["tasks"] if t["ref"] == ref)

    def gateway(self, wake_status=202):
        calls = []

        def http(method, url, headers, body):
            calls.append((url.split("5476", 1)[1], json.loads(body) if body else None))
            if url.endswith("/token"):
                return 200, b'{"token": "app-tok", "expires_in": 300}'
            return (wake_status if "/wake" in url else 200), b"{}"
        return BotRecords(env=DashboardRecord._env(self), http=http), calls

    @staticmethod
    def wakes(calls):
        return [body for path, body in calls if path.endswith("/wake")]

    def rerun(self, ref):
        self.assertTrue(self.call("rerun_task", ref=ref, user_confirmed=True)["ok"])

    def attempt(self, old, status):
        """Multica's new attempt after a rerun (same issue, rerun_of_task_id = old), in `status`, then one sync."""
        new = json.loads(json.dumps(old).replace(old["id"], fixture("rerun")["id"]))
        new.update(status=status, rerun_of_task_id=old["id"], created_at="2026-11-19T08:06:00Z", attempt=1)
        if status != "completed":
            new.update(result=None, completed_at=None)
        self.fake.task_runs = [old, new]
        self.sync()
        return new

    def test_a_rerun_that_needs_the_user_again_wakes_the_bot_again(self):
        # U-2, reproduced first (REVIEW_0.4.3 probe 2): the bell rang twice, the Bot was woken once.
        records, calls = self.gateway()
        ref = self.launch()["ref"]; self.sync()
        old = self.fake.task_runs[0]
        records.follow_up(self.server.BRIDGE)
        self.assertEqual(len(self.wakes(calls)), 1)
        self.rerun(ref); self.attempt(old, "running")
        records.follow_up(self.server.BRIDGE)  # running: nothing to wake, and the old entry is forgotten
        new = self.attempt(old, "completed")
        self.assertEqual(self.code(ref)["status_code"], "needs_confirm")
        records.follow_up(self.server.BRIDGE)
        self.assertEqual(self.wakes(calls), [{"ref": ref}, {"ref": ref}])
        self.assertEqual(len([p for p, _ in calls if p == "/api/notifications/push"]), 2)  # bell and wake agree
        records.follow_up(self.server.BRIDGE)
        self.assertEqual(len(self.wakes(calls)), 2)  # still once per entry
        self.assertEqual(list(self.store.kv_get("woken")), [f"{ref}:needs_confirm:{new['id']}"])

    def test_same_state_again_without_a_pass_in_between_still_wakes_and_old_keys_do_not(self):
        records, calls = self.gateway()
        ref = self.launch()["ref"]; self.sync()
        old = self.fake.task_runs[0]
        # a 0.4.3 store: this Bot was already woken for needs_confirm under the old key; upgrading must not wake it twice
        self.store.kv_set("woken", {f"{ref}:needs_confirm": 1e18})
        records.follow_up(self.server.BRIDGE)
        self.assertEqual(self.wakes(calls), [])
        self.rerun(ref); self.attempt(old, "running"); self.attempt(old, "completed")  # no follow-up while it ran
        records.follow_up(self.server.BRIDGE)
        self.assertEqual(self.wakes(calls), [{"ref": ref}])

    def test_confirmed_on_the_page_wakes_the_bot_to_continue_once(self):
        # U-3 / F-1, user ruling: a Bot's task confirmed on the App page wakes that Bot, which continues its step exactly once.
        records, calls = self.gateway()
        ref = self.launch()["ref"]; self.sync()
        records.follow_up(self.server.BRIDGE)  # needs_confirm: the first wake
        final = self.code(ref)["needs_user"][0]["final_task_id"]
        page = self.server.route("POST", "/api/resumptions/ack", {"correlation_id": ref, "final_task_id": final,
                                                                  "local_ref": "manual:2026-11-25T06:00:00Z", "user_confirmed": True})
        self.assertEqual((page["already_acked"], page["continue_step"]), (False, False))  # the page continues nothing itself
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["bot_pickup"]["state"], card["bot_pickup"]["final_task_id"]), ("resumed", "pending", final))
        records.follow_up(self.server.BRIDGE)
        self.assertEqual(self.wakes(calls), [{"ref": ref}, {"ref": ref}])
        got = self.call("get_task", ref=ref)
        self.assertIn("continue_step=true", got["next"]); self.assertIn("confirmed this result on the Agent Farm page", got["next"])
        claim = self.call("confirm_result", ref=ref, local_ref="bot:msg-7", user_confirmed=True)
        self.assertEqual((claim["ok"], claim["already_acked"], claim["continue_step"]), (True, True, True))
        self.assertEqual(self.call("confirm_result", ref=ref, local_ref="bot:msg-8", user_confirmed=True)["error"], "nothing_to_confirm")
        again = self.call("confirm_result", ref=ref, final_task_id=final, local_ref="bot:msg-8", user_confirmed=True)
        self.assertEqual((again["already_acked"], again["continue_step"]), (True, False))  # already picked up: never twice
        card = self.card(ref)
        self.assertEqual((card["bot_pickup"]["state"], card["bot_pickup"]["bot_ref"]), ("done", "bot:msg-7"))
        self.assertIn("do not continue", self.call("get_task", ref=ref)["next"])
        records.follow_up(self.server.BRIDGE)
        self.assertEqual(len(self.wakes(calls)), 2)  # nothing pending: no third wake

    def test_a_bot_that_confirms_itself_continues_once_and_a_page_task_has_no_pickup(self):
        ref = self.launch()["ref"]; self.sync()
        first = self.call("confirm_result", ref=ref, local_ref="bot:msg-1", user_confirmed=True)
        self.assertEqual((first["already_acked"], first["continue_step"]), (False, True))
        self.assertFalse(self.call("confirm_result", ref=ref, final_task_id=self.fake.task_runs[0]["id"], local_ref="bot:msg-2",
                                   user_confirmed=True)["continue_step"])
        self.assertIsNone(self.code(ref)["bot_pickup"])  # the Bot confirmed it itself: nothing to pick up
        self.fake.issue = dict(self.fake.issue, id="iss-page", identifier="MUL-905"); self.fake.issue_id = "iss-page"
        self.fake.task_runs = [dict(json.loads(json.dumps(self.fake.task_runs[0]).replace(self.fake.task_runs[0]["id"], "task-page")), issue_id="iss-page")]
        page = self.server.route("POST", "/api/launch", {"idempotency_key": "page-p", "title": "From the page", "description": "",
                                                         "agent_id": AGENT, "user_confirmed": True})["ref"]
        self.sync()
        self.server.route("POST", "/api/resumptions/ack", {"correlation_id": page, "final_task_id": "task-page", "local_ref": "manual:x",
                                                           "user_confirmed": True})
        self.assertIsNone(self.code(page)["bot_pickup"])  # no Bot owns it: recorded as picked up, nothing continues
        self.assertIn("do not continue", self.call("get_task", ref=page)["next"])

    def test_assigning_that_keeps_failing_ends_as_failed_with_its_reason(self):
        # U-4: before 0.4.4 the task stayed "handing off" forever, retried every sync, with no button.
        from multica_client import MulticaError

        def refuse(_issue_id, _agent_id):
            raise MulticaError("forbidden", 403)
        self.client.assign_agent = refuse
        ref = self.launch()["ref"]
        self.assertEqual((self.code(ref)["status_code"], self.code(ref)["status_detail"]["reason_code"]), ("handing_off", "assign_forbidden"))
        for _ in range(bridge.ASSIGN_MAX_ATTEMPTS - 2):
            self.sync()
        self.assertEqual(self.code(ref)["status_code"], "handing_off")  # 4 refusals so far
        self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["status_detail"]["reason_code"], card["failure_code"]), ("failed", "assign_forbidden", "assign_forbidden"))
        self.assertEqual((card["actions"], card["needs_user"][0]["kind"]), (["launch_again", "dismiss"], "decide_failed"))
        puts = len([c for c in self.fake.calls if c[0] == "PUT"])
        self.sync()
        self.assertEqual(len([c for c in self.fake.calls if c[0] == "PUT"]), puts)  # closed: never retried again

        def unreachable(_issue_id, _agent_id):
            raise MulticaError("multica_rest_unreachable")
        self.client.assign_agent = unreachable
        self.fake.issue = dict(self.fake.issue, id="iss-2", identifier="MUL-906")
        other = self.call("launch_task", title="t-2", agent_id=AGENT, user_confirmed=True)["ref"]
        for _ in range(bridge.ASSIGN_MAX_ATTEMPTS + 1):
            self.server.BRIDGE._assign(self.client, other, "iss-2", AGENT)
        self.assertEqual(self.code(other)["status_code"], "handing_off")  # Multica not answering is not a refusal

    def test_a_stalled_task_leads_with_rerun_even_after_a_delivery(self):
        # U-5: "hand off a new task" left the lost run waiting and running; a rerun cancels it first.
        ref = self.launch()["ref"]; self.sync()
        old = self.fake.task_runs[0]
        self.assertTrue(self.call("rerun_task", ref=ref, user_confirmed=True)["ok"])
        new = json.loads(json.dumps(old).replace(old["id"], fixture("rerun")["id"]))
        new.update(status="running", rerun_of_task_id=old["id"], created_at="2026-11-19T08:06:00Z", result=None, completed_at=None, runtime_id="rt-gone")
        self.fake.task_runs = [old, new]; self.sync()
        card = self.code(ref)
        self.assertEqual((card["status_code"], card["rerun_warnings"]), ("stalled", ["rerun_after_delivery"]))
        self.assertEqual(card["actions"], ["rerun", "cancel"])
        self.assertEqual((card["needs_user"][0]["primary_action"], card["needs_user"][0]["secondary_actions"]), ("rerun", ["cancel", "wait"]))

    def test_side_path_errors_from_the_request_loop_are_shown_and_cleared(self):
        # U-9 / F-3: request_loop swallowed every error; nothing read bot_records_error.
        self.launch(); self.sync()
        failing = BotRecords(env=DashboardRecord._env(self), http=lambda *a: (200, b"{}"))
        failing.run = lambda _bridge: 1 / 0
        original = self.server.BOT_RECORDS
        self.server.BOT_RECORDS = failing
        try:
            agent_tools.enqueue(self.store, "agents", {})
            self.server.request_pass()
        finally:
            self.server.BOT_RECORDS = original
        error = self.board()["integrations"]["last_error"]
        self.assertEqual((error["step"], error["error"]), ("run", "internal_ZeroDivisionError"))
        self.assertTrue(error["at"])
        self.assertEqual(self.call("list_tasks")["connection"]["status"], self.board()["connection"]["status"])
        records, _ = self.gateway()
        records.run(self.server.BRIDGE)  # a clean pass
        self.assertIsNone(self.board()["integrations"]["last_error"])

    def test_page_and_bot_judge_the_connection_the_same_way(self):
        # K-5: a sync without a time was fresh for the page (or 0) and stale for the Bot (or 10**9).
        self.launch(); self.sync()
        for last_sync in ({"ok": True}, {"ok": True, "at": "2020-01-01T00:00:00Z"}, {"ok": False, "error": "unauthorized", "at": None}):
            self.store.kv_set("last_sync", last_sync)
            page, bot = self.board()["connection"], self.call("list_tasks")["connection"]
            self.assertEqual((page["status"], page["reason"]), (bot["status"], bot["reason"]), last_sync)
            self.assertNotEqual(page["status"], "connected")
        credentials.save(self.server.DATA_DIR, multica_url="http://127.0.0.1:18080", workspace_id="ws-1", pat=PAT, storage="memory", me_name="Demo User")
        credentials._MEMORY.pop("pat", None)  # memory mode after a restart: the token is gone
        self.assertEqual((self.board()["connection"]["status"], self.board()["connection"]["reason"]), ("not_connected", "pat_unavailable"))

    def test_dead_code_and_payload_are_gone(self):
        # K-1, K-2, K-6
        self.assertNotIn("sync", agent_tools.OPS)
        self.assertFalse(hasattr(agent_tools, "WRITE_OPS") or hasattr(self.server.BRIDGE, "requeue_unacked"))
        with self.assertRaises(LookupError):
            self.server.route("GET", "/api/state", {})
        ref = self.launch()["ref"]; self.sync()
        card = self.code(ref)
        self.assertEqual(set(card["status_detail"]), {"reason_code", "task_status", "failure_reason", "runtime_status"})
        self.assertNotIn("pat_present", self.server.connection_view())
        self.assertEqual(self.board()["connection"]["workspace_slug"], "demo")
        self.assertEqual(self.board()["device_prefixes"]["ec2_runner"], "ec2-")


class Fixes045(McpHarness):
    """0.4.5 (REVIEW_0.4.3 section 5 "later": K-7, K-8, F-4)."""

    def old_launches(self, count, *, base, closed=1, state="failed"):
        with self.store.tx() as db:
            for index in range(count):
                db.execute("INSERT INTO launches(correlation_id,idempotency_key,local_step_id,title,agent_id,state,closed,created_at,updated_at)"
                           " VALUES(?,?,?,?,?,?,?,?,?)", (f"old-{base}-{index}", f"k-{base}-{index}", "page", f"old {index}", AGENT, state,
                                                         closed, base + index, base + index))

    def test_an_unfinished_task_stays_on_the_board_past_the_newest_100(self):
        # K-8: the 101st launch used to vanish from the board and from find(), so its result could no longer be confirmed
        ref = self.launch()["ref"]; self.sync()
        self.assertEqual(self.code(ref)["status_code"], "needs_confirm")
        with self.store.tx() as db:
            db.execute("UPDATE launches SET created_at=1 WHERE correlation_id=?", (ref,))
        self.old_launches(1, base=2)  # an older finished one: drops off once 100 newer exist
        self.old_launches(bridge.SNAPSHOT_LAUNCHES, base=1000)
        refs = [task["ref"] for task in self.board()["tasks"]]
        self.assertEqual(len(refs), bridge.SNAPSHOT_LAUNCHES + 1)
        self.assertIn(ref, refs)
        self.assertNotIn("old-2-0", refs)
        self.assertEqual(self.call("get_task", ref=ref)["task"]["status_code"], "needs_confirm")
        self.assertEqual(self.call("confirm_result", ref=ref, local_ref="bot:step-1", user_confirmed=True)["continue_step"], True)
        self.assertNotIn(ref, [task["ref"] for task in self.board()["tasks"]])  # picked up: finished, so the 100 limit applies again

    def test_the_snapshot_reads_only_the_chosen_launches_rows(self):
        ref = self.launch()["ref"]; self.sync()
        snapshot = self.server.BRIDGE.snapshot(include_multica=True)
        entry = agent_tools.find(snapshot, correlation_id=ref)
        self.assertTrue(entry["tasks"] and entry["resumptions"])
        with self.store.tx() as db:  # rows of a launch that is not on the board are never joined onto one that is
            db.execute("INSERT INTO resumptions(correlation_id,final_task_id,outcome,conclusion,marked_at) VALUES('gone','t','ok','{}',1)")
        self.assertEqual(self.server.BRIDGE.snapshot(include_multica=True), snapshot)

    def test_each_task_keeps_its_newest_50_messages(self):
        class Client:
            def __init__(self, items):
                self.items = items

            def messages(self, _task_id, since):
                return [item for item in self.items if item["seq"] > since]

        task_id = "00000004-0000-4000-8000-000000000004"
        self.server.BRIDGE._pull_messages(Client([{"seq": seq, "type": "text", "content": f"m{seq}"} for seq in range(1, 121)]), task_id)
        with self.store.tx() as db:
            seqs = [row["seq"] for row in db.execute("SELECT seq FROM messages WHERE task_id=? ORDER BY seq", (task_id,))]
        self.assertEqual(seqs, list(range(71, 121)))
        self.server.BRIDGE._pull_messages(Client([{"seq": 121, "type": "text", "content": "m121"}]), task_id)
        with self.store.tx() as db:
            seqs = [row["seq"] for row in db.execute("SELECT seq FROM messages WHERE task_id=? ORDER BY seq", (task_id,))]
        self.assertEqual((len(seqs), seqs[0], seqs[-1]), (bridge.MESSAGES_KEPT, 72, 121))

    def test_one_side_path_pass_reads_the_board_once(self):
        # K-8: push_all and follow_up used to build the snapshot twice per pass
        self.launch(); self.sync()
        self.assertTrue(agent_tools.owners(self.store))  # so push_all does not return early
        records = BotRecords(env=DashboardRecord._env(self), http=lambda m, u, h, b: (200, b'{"token": "t", "expires_in": 300}'))
        original, reads = self.server.BRIDGE.snapshot, []
        self.server.BRIDGE.snapshot = lambda **kw: reads.append(kw) or original(**kw)
        try:
            records.run(self.server.BRIDGE)
        finally:
            self.server.BRIDGE.snapshot = original
        self.assertEqual(len(reads), 1)
        self.assertIsNone(self.store.kv_get("bot_records_error"))

    def test_a_result_without_a_commit_never_mentions_one(self):
        # F-4: the fallback reason was commit_unverified even when no commit was claimed
        entry = {"artifacts": []}
        self.assertEqual(agent_tools.confirm_reason(entry, {"conclusion": {"ok": True, "record": {}}}), "result_unverified")
        self.assertEqual(agent_tools.confirm_reason(entry, {"conclusion": {"ok": True, "record": {"commit_sha": "a" * 40}}}), "commit_unverified")
        self.assertEqual(agent_tools.confirm_reason(entry, {"conclusion": {"ok": True, "record": {"schema_version": 2}}}), "text_only")

    def test_agent_tools_is_a_package_with_the_same_names(self):
        # K-7: structure only; callers keep importing agent_tools
        self.assertTrue(Path(agent_tools.__file__).match("agent_tools/__init__.py"))
        for name in ("board", "task_card", "next_step", "enqueue", "drain", "connection_view", "directory_from_cache", "bot_record",
                     "integrations_view", "STAGE_OF", "OPS", "SIDE_PATH_ERROR_KEY", "_now_iso"):
            self.assertTrue(hasattr(agent_tools, name), name)
        manifest = json.loads((BACKEND.parent / "app.json").read_text())
        self.assertEqual((manifest["backend"]["entryPoint"], manifest["mcpServers"]["agent-space"]["args"]), ("backend/server.py", ["backend/mcp_server.py"]))

    def code(self, ref):
        return next(t for t in self.board()["tasks"] if t["ref"] == ref)


class CredentialMask043(unittest.TestCase):
    """0.4.3 (REVIEW_0.4.2 C-5, conductor ruling): the manifest masks the PAT directory from every sandboxed process."""

    def test_manifest_masks_the_directory_that_holds_the_pat(self):
        manifest = json.loads((BACKEND.parent / "app.json").read_text())
        self.assertEqual(manifest["credentialMasks"], ["secrets/"])
        # a directory entry (one segment ending in "/"), because credentials.py rewrites the PAT with os.replace,
        # which would detach a per-file mask from running sessions
        for entry in manifest["credentialMasks"]:
            self.assertRegex(entry, r"^[A-Za-z0-9._-]+/$")
        with tempfile.TemporaryDirectory() as tmp:
            pat = credentials._secret_path(Path(tmp)).relative_to(Path(tmp)).as_posix()
        self.assertTrue(pat.startswith("secrets/"), pat)
        # what the MCP process must keep reading stays outside the mask
        self.assertFalse(any("bridge.sqlite3".startswith(entry) for entry in manifest["credentialMasks"]))


class MineJudgement(McpHarness):
    """UX_0.4.0 section 5 item 12: connection.me_known, the read-only /api/me backfill, and mine = owner is me only."""

    def reconnect_without_me(self):
        credentials.save(self.server.DATA_DIR, multica_url="http://127.0.0.1:18080", workspace_id="ws-1", pat=PAT, storage="file",
                         me_name="Demo User")  # a connection made before 0.4.0 stored me_id

    def agent(self, agent_id=AGENT):
        return next(a for a in self.board()["agents"] if a["id"] == agent_id)

    def test_me_known_and_backfill_without_a_new_sign_in(self):
        import runtime
        self.reconnect_without_me(); self.sync()
        self.assertFalse(self.board()["connection"]["me_known"])
        self.assertIsNone(self.agent()["mine"])  # unknown, not "not mine"
        self.assertTrue(runtime.backfill_me(self.client, self.server.DATA_DIR))
        self.assertEqual([c for c in self.fake.calls if c[1] == "/api/me"], [("GET", "/api/me", None)])  # one read, nothing written
        self.assertEqual(credentials.load_connection(self.server.DATA_DIR)["me_id"], "user-me")
        self.assertEqual(credentials.load_pat(self.server.DATA_DIR, "file"), PAT)  # the token file is untouched
        board = self.board()
        self.assertTrue(board["connection"]["me_known"])
        self.assertTrue(self.agent()["mine"])
        self.assertTrue(self.call("list_tasks")["connection"]["me_known"])  # MCP reads the same connection shape
        self.assertFalse(runtime.backfill_me(self.client, self.server.DATA_DIR))  # known now: no second /api/me
        self.assertEqual(len([c for c in self.fake.calls if c[1] == "/api/me"]), 1)

    def test_backfill_never_writes_onto_a_changed_connection(self):
        self.reconnect_without_me()
        stale = credentials.load_connection(self.server.DATA_DIR)
        credentials.save(self.server.DATA_DIR, multica_url="http://127.0.0.1:18080", workspace_id="ws-2", pat=PAT, storage="file", me_name="Other")
        self.assertFalse(credentials.set_me(self.server.DATA_DIR, expected=stale, me_id="user-me"))
        self.assertEqual(credentials.load_connection(self.server.DATA_DIR)["me_id"], "")

    def test_mine_is_ownership_only(self):
        self.fake.me = {"id": "user-me", "name": "Demo User", "role": "owner"}  # workspace owner/admin: still not everyone's agents
        self.fake.extra_agents = [{"id": "ag-teammate", "name": "reviewer", "runtime_id": RUNTIME, "visibility": "workspace", "owner_id": "user-teammate"},
                                  {"id": "ag-orphan", "name": "legacy", "runtime_id": RUNTIME, "visibility": "workspace", "owner_id": None}]
        self.sync()
        self.assertTrue(self.board()["connection"]["me_known"])
        self.assertEqual((self.agent()["mine"], self.agent("ag-teammate")["mine"], self.agent("ag-orphan")["mine"]), (True, False, False))


class DashboardRecord(McpHarness):
    def _env(self, origin="http://127.0.0.1:5476", secret="s3cret", proof=None):
        proof = proof if proof is not None else hmac.new(secret.encode(), origin.encode(), hashlib.sha256).hexdigest()
        return {"KIROCREW_APP_NAME": "agent-space-multica", "KIROCREW_PROXY_SECRET": secret,
                "KIROCREW_GATEWAY_ORIGIN": origin, "KIROCREW_GATEWAY_ORIGIN_PROOF": proof}

    def test_push_shape_dedupe_and_refusals(self):
        calls = []

        def http(method, url, headers, body):
            calls.append((method, url, headers, json.loads(body) if body else None))
            if url.endswith("/token"):
                return 200, b'{"token": "app-tok", "expires_in": 300}'
            return 200, b'{"ok": true}'

        records = BotRecords(env=self._env(), http=http)
        self.assertTrue(records.enabled)
        launched = self.launch(); self.sync()
        out = records.push_all(self.server.BRIDGE)
        self.assertEqual(out["results"], {"build-bot": 200})
        post = [c for c in calls if "/api/member-records/" in c[1]][0]
        self.assertTrue(post[1].endswith("/api/member-records/build-bot"))
        self.assertEqual(post[2]["Cookie"], "mc_token_5476=app-tok")
        self.assertEqual(post[3]["type"], "tasks")
        row = post[3]["data"]["rows"][0]
        self.assertEqual((row["correlation_id"], row["status_code"], row["needs"]), (launched["ref"], "needs_confirm", "confirm_result"))
        self.assertEqual(post[3]["data"]["needs_you"], 1)
        self.assertEqual(row["agent"], "coder")
        self.assertFalse({"stage", "runtime_kind"} & set(row))  # 0.4.4 (K-6): the template never read them
        self.assertNotIn(PAT, json.dumps(calls))
        records.push_all(self.server.BRIDGE)  # unchanged -> not resent
        self.assertEqual(len([c for c in calls if "/api/member-records/" in c[1]]), 1)

    def test_unverified_origin_disables_and_403_is_recorded(self):
        self.assertFalse(BotRecords(env=self._env(proof="forged"), http=lambda *a: (200, b"{}")).enabled)
        self.assertFalse(BotRecords(env={}, http=lambda *a: (200, b"{}")).enabled)
        records = BotRecords(env=self._env(), http=lambda m, u, h, b: (200, b'{"token":"t","expires_in":300}') if u.endswith("/token") else (403, b"{}"))
        self.launch(); self.sync()
        self.assertEqual(records.push_all(self.server.BRIDGE)["results"], {"build-bot": 403})
        self.assertEqual(self.store.kv_get("bot_records")["results"], {"build-bot": 403})
        self.assertEqual(records.push_all(self.server.BRIDGE)["results"], {})  # backs off instead of retrying every pass

    def test_bell_and_wake_once_per_needs_you_item(self):
        calls = []

        def http(method, url, headers, body):
            calls.append((url.split("5476", 1)[1], json.loads(body) if body else None))
            if url.endswith("/token"):
                return 200, b'{"token": "app-tok", "expires_in": 300}'
            return (202 if "/wake" in url else 200), b"{}"

        records = BotRecords(env=self._env(), http=http)
        ref = self.launch()["ref"]; self.sync()
        records.follow_up(self.server.BRIDGE)
        bells = [b for p, b in calls if p == "/api/notifications/push"]
        wakes = [(p, b) for p, b in calls if p.endswith("/wake")]
        self.assertEqual(len(bells), 1)
        self.assertEqual((bells[0]["channel"], bells[0]["url"], bells[0]["title"]), ("needs-you", f"/apps/agent-space-multica?task={ref}", "P1 bridge probe"))
        # 0.6.0: one language, the page's; English before the page has said which
        self.assertIn("Needs your confirmation", bells[0]["body"]); self.assertNotIn("待你确认", bells[0]["body"])
        self.assertEqual(wakes, [("/api/members/build-bot/wake", {"ref": ref})])  # the ref only, never task text
        records.follow_up(self.server.BRIDGE)
        self.assertEqual(len([p for p, _ in calls if p == "/api/notifications/push"]), 1)
        self.assertEqual(len([p for p, _ in calls if p.endswith("/wake")]), 1)
        self.assertNotIn(PAT, json.dumps(calls))

    def test_bell_speaks_the_page_language_and_says_not_set_up(self):
        # 0.6.0 (App store review): before setup the bell says "not set up yet", in the language the page last reported
        calls = []

        def http(method, url, headers, body):
            calls.append((url.split("5476", 1)[1], json.loads(body) if body else None))
            return (200, b'{"token": "t", "expires_in": 300}') if url.endswith("/token") else (200, b"{}")

        records = BotRecords(env=self._env(), http=http)
        self.server.route("GET", "/api/board?locale=zh-CN", {})
        self.assertEqual(self.store.kv_get("ui_locale"), "zh-CN")
        credentials.clear(self.server.DATA_DIR)
        records.follow_up(self.server.BRIDGE)
        bells = [b for p, b in calls if p == "/api/notifications/push"]
        self.assertEqual([b["body"] for b in bells], [self.server.bot_records.NOTE_BODY["setup"]["zh-CN"]])
        self.assertNotIn("unreachable", bells[0]["body"])

    def test_bot_list_waits_for_the_page_after_a_refusal(self):
        # 0.6.0 (App store review): a refused GET /api/members is not retried every 5 minutes, only after the page opens.
        # The host refuses an app without permissions.bots "read" with 404 (members_access), a held-back path with 403.
        for refusal in (404, 403):
            with self.subTest(refusal=refusal):
                self.store.kv_set("crew_bots", None)
                self.store.kv_set(self.server.bot_records.CREW_BOTS_WANTED_KEY, None)
                calls, now = [], [1000.0]

                def http(method, url, headers, body, refusal=refusal, calls=calls):
                    calls.append(url)
                    return (200, b'{"token": "t", "expires_in": 3600}') if url.endswith("/token") else (refusal, b"{}")

                records = BotRecords(env=self._env(), http=http, clock=lambda now=now: now[0])
                members = lambda calls=calls: len([u for u in calls if u.endswith("/api/members")])  # noqa: E731
                self.assertEqual(records.refresh_crew_bots(self.server.BRIDGE), refusal)
                now[0] += 3 * self.server.bot_records.CREW_BOTS_REFRESH_S
                self.assertEqual(records.refresh_crew_bots(self.server.BRIDGE), "waiting_for_approval")
                self.assertEqual(members(), 1)
                self.server.route("GET", "/api/board", {})  # the owner opens the app page, where approving happens
                self.assertEqual(records.refresh_crew_bots(self.server.BRIDGE), refusal)
                self.assertEqual(members(), 2)

    def test_bot_list_keeps_refreshing_after_other_failures(self):
        # only "not approved yet" waits for the page; a gateway that is down (500) is asked again after the refresh window
        calls, now = [], [1000.0]

        def http(method, url, headers, body):
            calls.append(url)
            return (200, b'{"token": "t", "expires_in": 3600}') if url.endswith("/token") else (500, b"{}")

        records = BotRecords(env=self._env(), http=http, clock=lambda: now[0])
        self.assertEqual(records.refresh_crew_bots(self.server.BRIDGE), 500)
        now[0] += 2 * self.server.bot_records.CREW_BOTS_REFRESH_S
        self.assertEqual(records.refresh_crew_bots(self.server.BRIDGE), 500)
        self.assertEqual(len([u for u in calls if u.endswith("/api/members")]), 2)

    def test_wake_not_allowed_backs_off(self):
        calls = []
        records = BotRecords(env=self._env(), http=lambda m, u, h, b: calls.append(u) or ((200, b'{"token":"t","expires_in":300}') if u.endswith("/token") else ((404, b"{}") if "/wake" in u else (200, b"{}"))))
        self.launch(); self.sync()
        self.assertEqual(list(records.follow_up(self.server.BRIDGE)["woken"].values()), [404])
        self.assertEqual(records.follow_up(self.server.BRIDGE)["woken"], {})

    def test_app_page_launch_rings_the_bell_but_wakes_no_bot(self):
        calls = []

        def http(method, url, headers, body):
            calls.append(url.split("5476", 1)[1])
            return (200, b'{"token": "t", "expires_in": 300}') if url.endswith("/token") else (200, b"{}")

        records = BotRecords(env=self._env(), http=http)
        ref = self.server.route("POST", "/api/launch", {"idempotency_key": "page-1", "local_step_id": "page", "title": "From the page",
                                                        "description": "", "agent_id": AGENT, "user_confirmed": True})["correlation_id"]
        self.sync()
        self.assertEqual(agent_tools.owners(self.store), {})  # launched from the App page: no Bot owns it
        records.follow_up(self.server.BRIDGE)
        self.assertIn("/api/notifications/push", calls)
        self.assertFalse([c for c in calls if c.endswith("/wake")])
        self.assertEqual(self.board()["tasks"][0]["ref"], ref)

    def test_integrations_status_for_the_first_run_guide(self):
        def http(method, url, headers, body):
            if url.endswith("/token"):
                return 200, b'{"token": "t", "expires_in": 300}'
            if url.endswith("/api/notifications/push"):
                return 403, b"{}"
            return (404 if url.endswith("/wake") else 200), b"{}"

        board = self.board()
        self.assertEqual(board["integrations"]["approve_at"], "/apps/detail/agent-space-multica")
        self.assertEqual({k: v["status"] for k, v in board["integrations"]["items"].items()},
                         {"notifications": "unknown", "bot_wake": "unknown", "bot_dashboard": "unknown", "crew_bots": "unknown"})
        self.launch(); self.sync()
        BotRecords(env=self._env(), http=http).run(self.server.BRIDGE)
        items = self.board()["integrations"]["items"]
        self.assertEqual((items["notifications"]["status"], items["bot_wake"]["status"], items["bot_dashboard"]["status"]),
                         ("not_approved", "bot_not_selected", "ok"))
        self.assertEqual(self.call("list_tasks")["counts"], self.board()["counts"])
        BotRecords(env={}, http=http).run(self.server.BRIDGE)
        self.assertEqual(self.board()["integrations"]["items"]["notifications"]["status"], "unavailable")

    def test_record_stays_under_gateway_cap(self):
        snapshot = {"launches": [{"correlation_id": f"c{i}", "title": "x" * 200, "agent_id": AGENT, "local_step_id": "s", "state": "assigned",
                                  "issue_identifier": "MUL-1", "issue_id": "i", "error": None, "closed": 0, "resumptions": [], "tasks": None,
                                  "decision": None, "created_at": time.time(), "updated_at": time.time()}
                                 for i in range(40)]}
        data = agent_tools.bot_record(snapshot, {f"c{i}": "b" for i in range(40)}, "b", "connected")
        self.assertLessEqual(len(json.dumps(data, ensure_ascii=False).encode()), 8 * 1024)
        self.assertEqual(data["total"], 40)


class DashboardTemplate(unittest.TestCase):
    def test_template_binds_exactly_its_manifest_fields(self):
        root = BACKEND.parent / "dashboard" / "panel-templates" / "agent-space-tasks"
        manifest = json.loads((root / "manifest.json").read_text())
        html = (root / "template.html").read_text()
        import re
        bound = set(re.findall(r'data-dashboard-field="([a-z][a-z0-9_]*)"', html))
        self.assertEqual(bound, set(manifest["fields"]))
        self.assertEqual(manifest["source"], "user")
        for spec in manifest["fields"].values():
            self.assertEqual(spec["source"]["fold"], "custom")
            self.assertTrue(spec["source"]["path"].startswith("latest.agent_space_multica__tasks."))


if __name__ == "__main__":
    unittest.main()
