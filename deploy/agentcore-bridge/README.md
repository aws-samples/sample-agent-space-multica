# AgentCore bridge for Multica

> **Sample code for demonstration and evaluation only, not for production use.** 仅用于演示和评估，不适用于生产环境。

Licensed under the MIT No Attribution License (MIT-0): see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). Every source
file carries `SPDX-License-Identifier: MIT-0`.

How it works (task flow, model allow-list, what is and is not forwarded, credential boundaries, code guide):
[`HOW_IT_WORKS.md`](HOW_IT_WORKS.md). Reference flow for provisioning: [`DEPLOY.md`](DEPLOY.md).

AgentCore Runtime appears to Multica as one ordinary runtime. A `multica daemon` on the bridge host registers
under the device name `agentcore-<deployment>-rt-<purpose>`. Its `claude` executor is `launcher/agentcore_launcher.py`
(`MULTICA_CLAUDE_PATH`). The launcher speaks Claude Code's stream-json protocol to the daemon and runs the work
as an async job in AgentCore, where `runtime/main.py` drives the real Claude Code CLI on Bedrock with the
runtime's execution role.

**Reference implementation.** The repository provides CloudFormation reference templates and a reference
provisioning script; adapt them to your own needs (accounts, network, naming, models). `DEPLOY.md` describes the
reference flow.

| Path | What |
|---|---|
| `launcher/agentcore_launcher.py` | Bridge side. It builds a self-contained prompt from the issue (read with the task's `mat_`, which stays on the bridge). It then runs `start`/`poll` on session `mtask-<task id>` and relays the inner transcript. Returned files are attached with `multica issue comment add`, and the result ends with `ATTEMPT-RESULT` v2. SQLite `task_id -> session` records enforce two rules: stop before reporting a cancel, and never start an in-doubt session again. Watchdogs: 1h50m without progress, 7h30m hard limit. A model outside the allow-list fails the task (V5). |
| `launcher/requirements.txt` | boto3/botocore pinned with PyPI sha256 hashes (the bridge venv) |
| `runtime/main.py` | AgentCore side. `/ping` (reports `HealthyBusy` while a job runs) and `/invocations` with `start`, `poll` and `selftest`. Claude Code runs with `HOME`/`TMPDIR` under `/tmp/asx`. Deliverables are taken from `outputs/`. |
| `build_runtime_zip.py` | Builds the reproducible direct-code ZIP: `main.py` plus the linux-arm64 `claude` from the `claude-agent-sdk` wheel, checked against PyPI's sha256 |
| `runtime-zip-manifest.json` | The reviewed runtime.zip manifest. `provision.sh a` refuses a rebuilt ZIP whose sha256 differs, unless `SKIP_RUNTIME_MANIFEST_CHECK=yes`; regenerate it with `build_runtime_zip.py --manifest` after a reviewed change |
| `deployment/stack-a-artifacts.yaml`, `stack-b-runtime.yaml` | Reference templates: artifact bucket; execution role, Runtime and an optional invoke/stop inline policy on an existing instance role (leave `BridgeRoleName` empty when the bridge runs on stack C) |
| `deployment/stack-c-bridge.yaml` | Reference template (V7): the bridge on its own EC2. UserData installs the bundle; systemd runs the daemon as `agentcore-<deployment>-rt-<purpose>`; the dedicated owner PAT comes from Secrets Manager; no inbound port, no SSM |
| `deployment/bridge-host/` | `install.sh`, `asx_acb_host.py` (`write-profile`, `share`: V2), the two systemd units |
| `build_bridge_bundle.py` | Reproducible `bridge-bundle.tgz` for stack C |
| `deployment/provision.sh`, `provision.env.example` | Reference provisioning script: check, a, b3, b, b4, c, net, verify; yes before every AWS write |
| `tests/test_bridge.py` | In-process end to end with a fake `claude` and a fake `multica`; no AWS |
| `tests/test_bridge_host.py` | Bridge host helpers, bundle, offline checks of stacks B and C |
| `HOW_IT_WORKS.md` | How the pieces work together, with a sequence diagram and a code guide |
| `LICENSE`, `NOTICE` | MIT-0; third-party components it downloads and their licenses |

Run the tests: `cd apps/agent-space-multica/deploy/agentcore-bridge && python3 -m unittest tests.test_bridge tests.test_bridge_host tests.test_provision`
(`test_provision.py` runs `provision.sh` against a fake `aws` on PATH: no AWS calls).
Reference flow: `DEPLOY.md`.
