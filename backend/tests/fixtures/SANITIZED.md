# These fixtures are synthetic

The `p0-*.json` files began as Multica v0.11.0 API exchanges recorded during the P0 live test (2026-11-19) against a
self-hosted test instance. `board.example.json` is generated from them by `../make_board_example.py`.

On 2026-11-26 every identifier and environment name in them was replaced with a neutral placeholder, so this
directory can be published. The replacement was applied consistently across the fixtures, the backend and UI tests,
the UI mock backend (`ui/dev/server.mjs`) and source comments: one old value always became one new value, so the
links between files (a task's issue, a runtime's owner, a rerun's parent) still hold. After the change,
`make_board_example.py` reproduces `board.example.json` exactly except for timestamps, and all tests pass. Treat the
data as synthetic; it no longer identifies any real workspace, account, runtime or machine.

The old values are not recorded anywhere in this repository.

## IDs

Every replacement UUID has the form `0000NNNN-0000-4000-8000-0000000000NN` (version 4, same `NN` in both places).
`NN` follows the sort order of the old values, so anything ordered by ID keeps its order.

| Category | New values (`NN`) |
|---|---|
| Multica workspace ID | `1b` |
| User account (the signed-in user, issue creator) | `1c` |
| Runtime owner | `1e` |
| Agent (issue assignee) | `1a` |
| Runtime | `1d` |
| Daemon | `01` |
| Issues | `06`, `07`, `08`, `11`, `15` |
| Tasks (runs, attempts, reruns, the task a comment came from) | `09`, `0a`, `0c`, `0d`, `0e`, `12`, `16` |
| Comment | `13` |
| Test-only IDs written in tests or the mock backend that reused a real ID's prefix | `02`–`05`, `0b`, `0f`, `10`, `14`, `17`, `18`, `19` |

Fragments of an old ID that appeared on their own (the 12-hex suffix in a daemon `work_dir`, the 8-hex prefix in an
example in `BOT_INTEGRATION_0.4.0.md`) were replaced with the matching part of the new ID.

Task refs `9f0c00NN-0000-4000-8000-0000000000NN` were already synthetic and are unchanged.

## Other fields

| What | Now |
|---|---|
| `source` (path of the recording in the source repository's evidence folder) | Removed from every `p0-*.json`; no test read it |
| Machine and runtime names | `build-host`, `agentcore-bridge`, `agentcore-01`, `demo-rt-main`, `demo-rt-sweep`, `ec2-demo-rt-main`; personal devices `device-demo-macbook`, `device-demo-mbp` |
| Agent names | `demo-main-agent`, `demo-reviewer`, `demo-docs-writer`, `demo-laptop-agent` |
| Workspace slug | `demo` |
| User names and e-mail | `Demo User`, `demo-user` / `demo-user@example.com`, `demo-owner`, `demo@example.com` |
| Branch prefix | `agent/` |
| Daemon `work_dir` | `/srv/multica/mdaemon/workspaces/demo-<suffix>/task-<n>-<suffix>/workdir` |

Unchanged on purpose: the loopback Multica address `http://127.0.0.1:18080` (a local test port, not an identifier;
the mock backend's `demo` scenario shows `https://multica.example.com` instead), issue keys `MUL-NN`, commit SHAs in
recorded results, and timestamps.
