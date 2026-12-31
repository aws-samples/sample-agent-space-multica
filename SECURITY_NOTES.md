# Security notes: scanner findings and our choices

This file explains what static scanners report on this repository and why some findings are left as they are.
It covers bandit, semgrep, gitleaks, cfn_nag and checkov, as run by an internal scan of the repository in
November 2026 (version 0.5.3).

- **Every suppression carries its reason.** Inline ones: `# nosec <id> -- <reason>`, `# nosemgrep: <rule> -- <reason>`
  (`// nosemgrep: …` in TypeScript). In CloudFormation, in the resource's `Metadata`:
  `cfn_nag: rules_to_suppress` (with `reason`) and `checkov: skip` (with `comment`), next to the `guard:
  SuppressedRules` the templates already had.
- **Fixed in 0.5.3.** `backend/bridge.py` checks launch column names with an explicit `raise` instead of an `assert`.
  `backend/bot_records.py` opens only `http(s)` URLs. `deploy/agentcore-bridge/build_runtime_zip.py` downloads a
  wheel only from `https://files.pythonhosted.org/`. A test no longer carries a raw U+202E character. `ui/dev/shot.sh`
  quotes its variables. Each of the three code checks has a unit test.

## 1. Files that are not changed, and why

### 1.1 `deploy/agentcore-bridge/runtime/main.py` (no suppression comments either)

Its sha256 is pinned in `deploy/agentcore-bridge/runtime-zip-manifest.json` (`main_py_sha256`).
`deploy/agentcore-bridge/deployment/provision.sh` builds the runtime zip and refuses to deploy one that does not
match the reviewed manifest. Changing even one byte, a comment included, means rebuilding the ~180 MB zip and
reviewing a new manifest. So the findings on this file are explained here instead. (0.5.6 changed only its license
header, to the copyright line plus `SPDX-License-Identifier: MIT-0`; the manifest was regenerated with
`build_runtime_zip.py` in the same change, and only `main_py_sha256` and the `zip` fields moved. The line numbers
below are 0.5.6's.)

| Finding | Why it stays |
|---|---|
| bandit B108 (line 32): default work root `/tmp/asx` | The file runs inside an Amazon Bedrock AgentCore Runtime microVM, one session per microVM. `ASX_WORK_ROOT` overrides the path. |
| bandit B104 (line 306): binds `0.0.0.0:8080` | The AgentCore Runtime contract: the container listens on port 8080, and AgentCore's own authentication sits in front of it. |
| semgrep dangerous-subprocess-use-audit / -tainted-env-args (lines 87, 88, 205) | Argument lists, no shell. The model name is checked against `ASX_ALLOWED_MODELS` before it is used; the environment is built by the code. `--permission-mode bypassPermissions` is deliberate: the microVM is the sandbox. See 1.2 for what that mode can reach. |
| semgrep arbitrary-sleep (line 136) | A 0.2 s wait so the reader threads drain the pipes after the process exits. |

### 1.2 What an agent can reach, and why per-call approval should stay on

- **An agent in `bypassPermissions` mode can reach the internet.** On AgentCore, Claude Code runs every tool without
  asking, and the Runtime uses `NetworkMode: PUBLIC` (`deploy/agentcore-bridge/deployment/stack-b-runtime.yaml`), so a
  task, or a prompt injected into what it reads, can fetch from and send to any internet address. Its execution role
  may call only the one Bedrock model you chose, and no Multica token enters the microVM. The EC2 runner also has
  outbound HTTPS through NAT, and Claude Code there can read the owner PAT (`deploy/ec2-runner/README.en.md`, Security
  points). Give these runtimes only work and data you would accept leaving through that path.
- **Keep Kiro Crew's per-call approval on for the app's MCP tools.** `launch_task`, `confirm_result`, `cancel_task`,
  `rerun_task`, `add_feedback` and `dismiss_task` refuse to act unless the call carries `user_confirmed: true`
  (`backend/mcp_server.py`, for example `_consent`). That flag is set by the Bot, so the app cannot tell whether you really said
  yes. Kiro Crew's own approval prompt for each tool call is what puts a person in front of these actions; do not
  auto-approve the `agent-space` MCP server.
- **One yes to feedback starts one round.** A confirmed `add_feedback` must also carry the `final_task_id` its preview
  returned, the id of the round the user was shown. Without it (`final_task_id_required`), or once the task has moved
  on to another round (`feedback_stale`), nothing is sent and the Bot is told to preview again and ask again. So a Bot
  cannot reuse one yes to start round after round. Like `user_confirmed`, the id does not prove that a person agreed;
  the per-call approval above still does that.
- **A Bot can send local files out as attachments.** `launch_task` and `add_feedback` take absolute paths in `files`.
  The preview shows each file's full path, name, size and sha256, and nothing is uploaded before the confirmed call.
  Symlinks, hidden files and folders, system locations and the app's own data are refused (`backend/attachments.py`).
  Read the paths before you approve the call: an ordinary document is not refused, whatever it contains.

## 2. CloudFormation choices (suppressed with a reason in each template)

### 2.1 Encryption keys: AWS managed keys, not customer keys

- **Secrets Manager** secrets (`multica-control-plane/template.yaml`, cfn_nag W77, checkov CKV_AWS_149) are encrypted
  with the AWS managed key `aws/secretsmanager`.
- **CloudWatch Logs** log groups (`agentcore-bridge/deployment/stack-c-bridge.yaml`, `ec2-runner/stack-runner.yaml`,
  W84, CKV_AWS_158) are encrypted at rest with service keys.
- The **EBS** data volume (`multica-control-plane/template.yaml`, W37) has `Encrypted: true`, with the AWS managed
  EBS key.

A customer managed key adds a monthly cost per key and a key policy that the instance roles must match. A wrong
policy stops the control plane from reading its secrets at boot. The log groups are retained after the stack is
deleted, so their key would have to outlive the stack. If you need customer keys, add a `KmsKeyId` in your copy of
the template and grant the instance or runtime role `kms:Decrypt` on it.

### 2.2 Access logs and flow logs: off by default

- **S3** server access logs for the artifact bucket (`stack-a-artifacts.yaml`, W35, CKV_AWS_18). The bucket only
  holds this deployment's bundles. Access logs would need a second bucket, which fails the same rule. Use CloudTrail
  S3 data events at the account level to audit reads.
- **ALB** access logs (`multica-control-plane/template.yaml`, public mode only, W52). They need a log bucket with an
  Elastic Load Balancing bucket policy, which is left to the operator.
- **VPC** flow logs (`multica-control-plane/template.yaml`, W60). This is a single-instance control plane, and flow
  logs are billed per GB. Enable them at the account level if you need them.

### 2.3 Fixed IAM role names

`agentcore-bridge/deployment/stack-b-runtime.yaml` (`<DeploymentId>-exec`), `stack-c-bridge.yaml`
(`<DeploymentId>-bridge`) and `ec2-runner/stack-runner.yaml` (`<DeploymentId>-runner`) name their roles (cfn_nag
W28). The names are documented in `deploy/agentcore-bridge/DEPLOY.md`, so operators can find and audit each role,
which is also why deployments pass `CAPABILITY_NAMED_IAM`. Each name is prefixed with the deployment id, so two
deployments do not clash. Renaming a role replaces it.

### 2.4 Network rules that look open

- **Egress** (W5 on the instance, bridge and runner security groups). Traffic to 0.0.0.0/0 is TCP 443 through the NAT
  gateway, to AWS endpoints, package and image registries, and a public Multica API. DNS is allowed only inside the VPC.
  Two optional rules:
  - On the control-plane instance, `InstanceSmtpEgress` opens the SMTP port to 0.0.0.0/0, so Multica can send mail
    through your mail server. It exists only when `SmtpHost` is set; it is off by default.
  - On the bridge and runner, the rule for a private Multica API targets that API's security group on
    `MulticaApiPort`, not the internet.
- **ALB ingress from anywhere** (W2, W9): public mode only. The ALB listens on 443, plus 80, which only redirects to
  HTTPS (W56). The instance accepts traffic only from this ALB. Limit client IPs with the `AllowedCidrs` WAF
  parameter.
- **WAF without the Log4j rule** (CKV_AWS_192): Multica is written in Go and has no Log4j, so the
  `AWSManagedRulesKnownBadInputsRuleSet` group is not added.

### 2.5 Not suppressed: checkov CKV_SECRET_6 on `multica-control-plane/template.yaml`

checkov's high-entropy check matches `printf` format strings in the `ControlPlane` instance's UserData (the
`JWT_SECRET=%s` line), not a secret. The secret values are read at boot from Secrets Manager through the instance
role. A suppression comment would have to go
inside UserData, and changing UserData restarts the instance on a stack update, so this one is only explained here.

## 3. Code findings suppressed inline (summary)

| Pattern | Where | Why it is safe |
|---|---|---|
| SQL built with f-strings or `.format` (bandit B608, semgrep sqlalchemy-execute-raw-query / formatted-sql-query) | `backend/bridge.py`, `deploy/agentcore-bridge/launcher/agentcore_launcher.py`, two test helpers | Only code constants are interpolated: fixed column names, the fixed `IN (SELECT value FROM json_each(?))` clause, table names written in the tests. Every value is a bound `?` parameter. The database is the app's local SQLite file; SQLAlchemy is not used. |
| `urllib.request.urlopen` (bandit B310, semgrep dynamic-urllib-use-detected) | `backend/bot_records.py`, `deploy/agentcore-bridge/build_runtime_zip.py`, `deploy/agentcore-bridge/deployment/bridge-host/asx_acb_host.py`, `backend/tests/test_web_login.py` | The host gateway origin (scheme checked), fixed PyPI URLs (host checked), the deployment's Multica API URL, or a loopback callback in a test. |
| subprocess (semgrep dangerous-subprocess-use-audit) | `agentcore_launcher.py` | An argument list, no shell; the binary path is deployment configuration. |
| Strings split over lines (semgrep string-concat-in-list) | `bridge.py`, `agentcore_launcher.py` | One SQL statement or prompt paragraph split over lines on purpose. |
| `ipaddress` attributes (semgrep is-function-without-parentheses) | `backend/multica_client.py` | `is_loopback`, `is_private` and the others are properties. |
| `os.chmod(…, 0o700)` (semgrep insecure-file-permissions) | `backend/credentials.py` | It restricts the token directory to its owner. |
| Polling sleeps (semgrep arbitrary-sleep) | `backend/server.py` | The request loop polls once a second. |
| React (react-props-in-state, react-props-spreading, jsx-not-internationalized) | `ui/src/*.tsx` | Props seed a form's initial state, which the user then edits. The spread is the component's own handlers. "Agent Farm" is the product name. |
| Template strings (html-in-template-string, missing-template-string-indicator) | `ui/src/fromZeroPlan.ts`, `ui/dev/server.mjs` | Shell commands for the user to copy (profile and Region are validated by pattern; `<instance-id>` is a placeholder; `{…}` is JSON), and a path placeholder in the local mock server. None of it is rendered as HTML. |
| Regular expressions (detect-redos) | `ui/src/fromZeroPlan.ts`, `ui/src/wizardPlan.ts` | `^[a-z]{2}(-[a-z]+)+-\d$`: each group starts with `-` and contains no `-`, so matching is linear. The input is a short Region name. |
| `JSON.stringify` key order (no-stringify-keys) | `ui/src/wizardPlan.ts` | It serialises progress for storage and is never compared or hashed. |

## 4. Secret scanning

gitleaks' `generic-api-key` rule matched three lines. None is a secret:

- `deploy/agentcore-bridge/tests/test_runner_and_params.py` and `ui/tests/deploywizard.test.ts`: the key `apiSgId`
  with the placeholder security group id `sg-0123456789abcdef0` from the AWS documentation.
- `backend/tests/fixtures/p0-comments_source_task.json`, in an older revision: the key `author_id` with a UUID. The
  current file uses a low-entropy placeholder id, and it no longer matches.

The two current matches are listed in `.gitleaksignore`, in the `gitleaks dir` fingerprint form
(`<path>:<rule>:<line>`).

## 5. Considered and not done

- **A column allowlist in `agentcore_launcher.py`'s session store.** The column names are keyword names written in
  that file, so the SQL findings are suppressed with that reason instead. A missing column in an allowlist would stop
  AgentCore tasks.
- **The `AWSManagedRulesKnownBadInputsRuleSet` WAF group.** It could block legitimate requests in public mode, and
  there is no Log4j to protect (2.4).
