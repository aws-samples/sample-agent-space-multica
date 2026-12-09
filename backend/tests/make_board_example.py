# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Regenerate fixtures/board.example.json from the real derivation (run from backend/: python3 tests/make_board_example.py).

Each status code is produced end to end (launch -> Multica double -> reflow) in a fresh store, exactly as the tests in
test_mcp.BoardStatusCodes do; the snapshot entries are then rendered together by agent_tools.board, the one derivation
every surface uses. Only refs are renamed to stable ids; test_example_fixture_matches_the_contract guards the result.
"""
from __future__ import annotations

import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import agent_tools  # noqa: E402
import mcp_server  # noqa: E402
from test_artifacts import DECK, DECK_FILE, attachment, deliver, url  # noqa: E402
from test_bridge import AGENT, fixture  # noqa: E402
from test_live_findings import v2_line  # noqa: E402
from test_mcp import RUNTIME, McpHarness  # noqa: E402

OUT = Path(__file__).resolve().parent / "fixtures" / "board.example.json"
BOTS = {"fetched": 0, "bots": [{"id": "build-bot", "name": "Build Bot", "status": "idle"}]}
#: A teammate's agent on a cloud runner and an offline AgentCore runtime, so agents[] / runtimes[] / capacity show every kind.
EXTRA_AGENTS = [{"id": "ag-team-reviewer", "name": "team-reviewer", "runtime_id": "rt-ec2-0001", "visibility": "workspace", "owner_id": "user-teammate"}]
EXTRA_RUNTIMES = [
    {"id": "rt-ec2-0001", "name": "Claude (ec2-cloud-runner-1)", "provider": "claude", "status": "online", "daemon_id": "dm-ec2-1",
     "last_seen_at": "2026-11-24T07:59:50Z", "launch_header": "claude (stream-json)"},
    {"id": "rt-ec2-0002", "name": "Kiro (ec2-cloud-runner-1)", "provider": "kiro", "status": "online", "daemon_id": "dm-ec2-1",
     "last_seen_at": "2026-11-24T07:59:50Z", "launch_header": "kiro-cli"},
    {"id": "rt-agentcore-01", "name": "Claude (agentcore-bridge)", "provider": "claude", "status": "offline", "daemon_id": "dm-agentcore-1",
     "last_seen_at": "2026-11-23T22:10:00Z"},
]


class Scenarios(McpHarness):
    def runTest(self) -> None:  # unittest needs one; the scenarios are driven by build()
        pass

    def entry(self, ref: str) -> dict:
        return next(e for e in self.server.BRIDGE.snapshot(include_multica=True)["launches"] if e["correlation_id"] == ref)

    def fresh(self, n: int) -> None:
        self.tearDown(); self.setUp()
        self.fake.issue = dict(self.fake.issue, identifier=f"MUL-{12 + n}")

    def page_launch(self, title: str) -> str:
        return self.server.route("POST", "/api/launch", {"idempotency_key": f"page-{title}", "local_step_id": "page", "title": title,
                                                         "description": "", "agent_id": AGENT, "user_confirmed": True})["ref"]

    def build(self) -> list[dict]:
        entries = []

        def take(n: int, ref: str) -> None:
            entry = json.loads(json.dumps(self.entry(ref)).replace(ref, f"9f0c{n:04d}-0000-4000-8000-{n:012d}"))
            entries.append(entry)

        def launch(title: str, **extra) -> str:
            return self.call("launch_task", title=title, description="done = tests green", agent_id=AGENT, user_confirmed=True, **extra)["ref"]

        self.fresh(0)  # handing_off: recorded locally, no issue yet
        with self.store.tx() as db:
            db.execute("INSERT INTO launches(correlation_id,idempotency_key,local_step_id,title,agent_id,state,created_at,updated_at)"
                       " VALUES('c-h','k-h','bot:build-bot','Package the release notes',?,'recorded',?,?)", (AGENT, time.time(), time.time()))
        agent_tools.set_owner(self.store, "c-h", "build-bot")
        self.sync(); take(0, "c-h")

        self.fresh(1)  # queued, launched over MCP without a Bot slug -> launched_by.via "unknown"
        own, self.tools = self.tools, mcp_server.Tools(self.server.BRIDGE, session_label="", sleep=self._backend_tick, write_wait_s=5)
        ref = launch("Lint the monorepo"); self.tools = own
        self.fake.task_runs = []; self.sync(); take(1, ref)

        self.fresh(2)  # running
        ref = launch("Run the integration suite"); self.fake.task_runs[0]["status"] = "running"; self.sync(); take(2, ref)

        self.fresh(3)  # retrying
        ref = launch("Rebuild the docs site")
        self.fake.task_runs[0].update(status="failed", attempt=1, max_attempts=2, failure_reason="runtime_offline", result=None, error="runtime went away")
        self.sync(); take(3, ref)

        self.fresh(4)  # stalled
        ref = launch("Long build on the cloud runner"); self.fake.task_runs[0].update(status="running", runtime_id="rt-gone"); self.sync(); take(4, ref)

        self.fresh(5)  # needs_confirm
        ref = launch("Write regression tests for P1"); self.sync(); take(5, ref)

        self.fresh(6)  # failed, launched from the App page -> launched_by.via "app"
        ref = self.page_launch("Migrate fixtures to the new schema")
        self.fake.task_runs[0].update(status="failed", attempt=2, max_attempts=2, failure_reason="runtime_reconnect_timeout", result=None)
        self.sync(); take(6, ref)

        self.fresh(7)  # resumed
        ref = launch("Bump the SDK version"); self.sync()
        self.call("confirm_result", ref=ref, local_ref="bot:msg-1", user_confirmed=True); take(7, ref)

        self.fresh(8)  # cancelled
        ref = launch("Profile the cold start")
        self.fake.task_runs = fixture("task_runs_cancelled"); self.fake.task_runs[0]["issue_id"] = self.fake.issue_id
        self.sync(); take(8, ref)

        self.fresh(9)  # needs_confirm, files_verified (0.4.1): a files-only result, deck.pptx downloaded and verified
        ref = launch("Build the quarterly deck (5 slides)")
        self.fake.downloads[url("att-0001")] = (200, None, DECK)
        deliver(self.fake, [DECK_FILE], [attachment()])
        self.sync(); take(9, ref)

        self.fresh(10)  # needs_confirm, artifact_rejected: the bytes do not match the declared sha256, plus an undeclared attachment
        ref = launch("Export the chart pack")
        self.fake.downloads[url("att-0001")] = (200, None, DECK[:-1] + b"!")
        deliver(self.fake, [DECK_FILE], [attachment(), attachment("att-0002", "notes.html", 2048)])
        self.sync(); take(10, ref)

        self.fresh(11)  # needs_confirm, no_structured_result: a real agent answered in a comment without an ATTEMPT-RESULT line
        ref = launch("Summarise the incident timeline")
        task = self.fake.task_runs[0]
        task["result"]["output"] = "Done."
        self.fake.comments = [{"id": "cm-11", "source_task_id": task["id"], "author_type": "agent",
                               "content": "Timeline: 09:12 alarm, 09:20 rollback, 09:41 recovered. Root cause: a bad config push."}]
        self.sync(); take(11, ref)

        self.fresh(12)  # needs_confirm, text_only: a v2 line with "files":[] and no commit, the agent's words only
        ref = launch("Review the rollout checklist")
        deliver(self.fake, [], [])
        self.fake.task_runs[0]["result"]["output"] = self.fake.task_runs[0]["result"]["output"].replace(
            "Deck ready: 5 slides.", "Checklist reviewed: 2 gaps, both noted in the issue.")
        self.sync(); take(12, ref)

        self.fresh(13)  # abandoned (0.4.3): a result came back and the user chose 「放弃（不接回）」, a local mark only
        ref = launch("Draft the launch blog post"); self.sync()
        self.call("dismiss_task", ref=ref, user_confirmed=True); take(13, ref)

        # 0.4.4 (K-10): tasks with two attempts, the shape U-1 and U-2 slipped through without
        self.fresh(14)  # rerun: delivered, the user reran it, the new attempt delivered again -> needs_confirm on attempt 2
        ref = launch("Regenerate the API reference"); self.sync()
        old = self.fake.task_runs[0]
        self.call("rerun_task", ref=ref, user_confirmed=True)
        new = json.loads(json.dumps(old).replace(old["id"], fixture("rerun")["id"]))
        new.update(rerun_of_task_id=old["id"], created_at="2026-11-19T08:06:00Z", started_at="2026-11-19T08:06:05Z", attempt=1)
        self.fake.task_runs = [old, new]; self.sync(); take(14, ref)

        self.fresh(15)  # auto-retried: attempt 1 lost its runtime, Multica retried by itself, attempt 2 is running
        ref = launch("Run the flaky e2e suite")
        first = self.fake.task_runs[0]
        first.update(status="failed", attempt=1, max_attempts=2, failure_reason="runtime_offline", result=None, error="runtime went away")
        second = dict(first, id="00000009-0000-4000-8000-000000000009", status="running", attempt=2, failure_reason=None, error=None,
                      created_at="2026-11-19T08:06:00Z", started_at="2026-11-19T08:06:05Z", completed_at=None)
        self.fake.task_runs = [first, second]; self.sync(); take(15, ref)

        self.fresh(16)  # resumed on the App page, a Bot's task (0.4.4, U-3): bot_pickup pending until the Bot claims it
        ref = launch("Update the changelog"); self.sync()
        final = self.fake.task_runs[0]["id"]
        self.server.route("POST", "/api/resumptions/ack", {"correlation_id": ref, "final_task_id": final, "local_ref": "manual:2026-11-25T06:00:00Z",
                                                           "user_confirmed": True})
        take(16, ref)

        # 0.4.6 (flow): one flow handed off step by step in one store, each step its own issue (LIVE-49 / LIVE-50 shape):
        # step 1 picked up, step 2 waits for your OK, step 3 cancelled, step 4 running. Every ref of the flow is renamed in
        # every one of its entries, because each entry also names the other steps.
        self.fresh(17)
        base_runs, base_issue, base_task = json.dumps(self.fake.task_runs), self.fake.issue_id, self.fake.task_runs[0]["id"]

        def flow_step(n: int, title: str, **extra) -> str:
            issue, task = f"0000{n:04d}-1111-4000-8000-{n:012d}", f"0000{n:04d}-2222-4000-8000-{n:012d}"
            self.fake.issue = dict(self.fake.issue, id=issue, identifier=f"MUL-{12 + n}")
            self.fake.task_runs = json.loads(base_runs.replace(base_issue, issue).replace(base_task, task))
            return launch(title, **extra)

        outline = flow_step(17, "Write the 5-slide outline", flow_title="Agent Space intro pack"); self.sync()
        self.call("confirm_result", ref=outline, local_ref="bot:outline-ok", user_confirmed=True)
        deck = flow_step(18, "Build the 5-slide deck", parent_ref=outline); self.sync()
        # step 3 was cancelled while it ran (the retest's S3), then handed off again as step 4 on the same parent
        dropped = flow_step(19, "Write the speaker notes", parent_ref=deck)
        self.fake.task_runs[0].update(status="running", completed_at=None, result=None); self.sync()
        self.call("cancel_task", ref=dropped, user_confirmed=True)
        self.fake.task_runs[0].update(status="cancelled", completed_at="2026-11-19T08:20:00Z"); self.sync()
        notes = flow_step(20, "Write the speaker notes (5 slides, 2 min each)", parent_ref=deck)
        self.fake.task_runs[0].update(status="running", completed_at=None, result=None); self.sync()
        renamed = {ref: f"9f0c{n:04d}-0000-4000-8000-{n:012d}" for n, ref in ((17, outline), (18, deck), (19, dropped), (20, notes))}
        for ref in (outline, deck, dropped, notes):
            text = json.dumps(self.entry(ref))
            for old, new in renamed.items():
                text = text.replace(old, new)
            entries.append(json.loads(text))

        # 0.4.7 (agent to agent): the agent @mentions the teammate's reviewer agent on the same issue
        def collaboration(n: int, title: str, done: bool) -> str:
            self.fresh(n)
            self.fake.extra_agents = [dict(EXTRA_AGENTS[0], shared_with=[])]  # the teammate's reviewer, as in agents[]
            ref = launch(title)
            first = self.fake.task_runs[0]
            first["result"]["output"] = "Draft v1 ready; asked the reviewer to check it.\n" + v2_line(first["id"])
            ask, answer = f"c000{n:04d}-0000-4000-8000-00000000000a", f"c000{n:04d}-0000-4000-8000-00000000000b"
            self.fake.comments = [{"id": ask, "author_type": "agent", "author_id": AGENT, "content": "Please review the draft."},
                                  {"id": answer, "author_type": "agent", "author_id": "ag-team-reviewer", "content": "Two changes needed."}][:2 if done else 1]
            review = json.loads(json.dumps(first).replace(first["id"], f"0000{n:04d}-3333-4000-8000-{n:012d}"))
            # on the example's one busy runtime and finished at its 08:05:13Z, so every runtime's newest finished task
            # (runtimes[].model, the Agents page) stays what it was before these two cases
            review.update(agent_id="ag-team-reviewer", status="completed" if done else "running",
                          created_at="2026-11-19T08:05:16Z", started_at="2026-11-19T08:05:16Z",
                          completed_at="2026-11-19T08:05:13Z" if done else None, result=None,
                          trigger_comment_id=ask, rerun_of_task_id=None, attribution={"source": "delegation", "evidence": {"kind": "comment", "ref_id": ask}})
            runs = [first, review]
            if done:  # the reviewer @mentioned the agent back; its round 2 is the result
                again = json.loads(json.dumps(first).replace(first["id"], f"0000{n:04d}-4444-4000-8000-{n:012d}"))
                again.update(created_at="2026-11-19T08:05:17Z", started_at="2026-11-19T08:05:17Z", completed_at="2026-11-19T08:05:13Z",
                             trigger_comment_id=answer, rerun_of_task_id=None, attribution={"source": "delegation", "evidence": {"kind": "comment", "ref_id": answer}},
                             result={"output": "Draft v2: both review changes applied.\n" + v2_line(again["id"])})
                runs.append(again)
            else:
                self.fake.active = (200, json.dumps({"tasks": [{"id": review["id"]}]}).encode())
            self.fake.task_runs = runs; self.sync()
            return ref

        take(21, collaboration(21, "Draft the onboarding guide", done=False))  # running / collaborating
        take(22, collaboration(22, "Draft the API migration note", done=True))  # needs_confirm on the agent's round 2
        return entries

    def board(self) -> dict:
        entries = self.build()
        view = self.server.connection_view()
        with self.store.tx() as db:
            runtimes = {row["runtime_id"]: json.loads(row["data"]) for row in db.execute("SELECT runtime_id, data FROM runtimes")}
        runtimes.update({rt["id"]: rt for rt in EXTRA_RUNTIMES})
        agents = (self.store.kv_get("agents_cache") or {}).get("agents") or []
        known = {agent["id"] for agent in agents}  # 0.4.7: the reviewer is in the cache of the collaboration scenarios too
        catalog = agent_tools.directory(agents + [a for a in EXTRA_AGENTS if a["id"] not in known], runtimes, me_id=view.get("me_id"), web_url=view.get("web_url"),
                                        slug=(self.store.kv_get("workspace_meta") or {}).get("slug"), launches=entries)
        out = agent_tools.board({"launches": entries}, view, catalog, agent_tools.integrations_view({}), BOTS)
        # result.files[].local_path is an absolute path on the user's machine; the fixture keeps no machine path
        data_dir = str(self.server.BRIDGE.store.path.parent)
        out = json.loads(json.dumps(out).replace(data_dir, "<app-data-dir>"))
        return {**out, "observed_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}


if __name__ == "__main__":
    case = Scenarios()
    case.setUp()
    try:
        board = case.board()
    finally:
        case.tearDown()
    assert RUNTIME in {rt["id"] for rt in board["runtimes"]}
    OUT.write_text(json.dumps(board, ensure_ascii=False, indent=2) + "\n")
    print(OUT.name, [t["status_code"] for t in board["tasks"]])
