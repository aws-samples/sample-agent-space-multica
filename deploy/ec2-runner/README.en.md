# EC2 runner (reference implementation)

[中文](README.md) · English

> **Sample code for demonstration and evaluation only, not for production use.** The templates and scripts here are
> examples: review, test and adapt them before you rely on them. What runs in your account is your responsibility
> under the [AWS Shared Responsibility Model](https://aws.amazon.com/compliance/shared-responsibility-model/).

> **Cost.** These resources are billed to your AWS account while they exist: the runner EC2 instance (default
> `t3.medium`) and its EBS volume, the NAT gateway its subnet uses (if you create one for it), the Bedrock model calls
> its tasks make, the S3 artifact bucket, the Secrets Manager secret and the CloudWatch logs. An internal ALB in front
> of Multica adds its own charges. Check the AWS pricing pages for your Region, and run `cleanup` when you are done.

**The app ships CloudFormation reference templates (under `deploy/` in the app directory). Change them to fit your needs.** This EC2 instance runs a plain `multica daemon` and real Claude Code. Claude Code calls Bedrock with the instance role, and the instance role can call only the one inference profile you name. In Multica it shows up as the runtime `Claude (ec2-<deployment>-rt-<purpose>)` (`<deployment>` is the deployment name, `<purpose>` is the purpose). The app recognizes it as a cloud runner by the `ec2-` prefix.

It deploys with the same reference script as AgentCore: `agentcore-bridge/deployment/provision.sh`, with `PLATFORM=ec2` in the parameter file. Both directories are installed with the app. First copy `deploy/agentcore-bridge` and `deploy/ec2-runner` together to `~/agent-space-deploy`, and run all commands there (the command is item 5 of "Prerequisites" in `agentcore-bridge/DEPLOY.en.md`, and step 2 of the wizard gives the same one; for other ways to get the files and which files are required, see the app doc `USER_GUIDE.en.md` §3.6, "Get the deployment files"). The app's "Prepare a runtime → Cloud runner" wizard generates this parameter file (`my-deploy.json`) and the commands to run. For parameters, networking, pre-deploy checks (cfn-lint, cfn-guard, shellcheck, `validate-template`), success criteria and rollback, see `agentcore-bridge/DEPLOY.en.md`. What the two paths share is not repeated here.

## Contents

| File | Purpose |
|---|---|
| `stack-runner.yaml` | The runner stack: one EC2 instance (AL2023 x86_64, IMDSv2, no public IP, EBS encrypted), the instance role, a security group with no inbound rules, and a log group. UserData downloads the runner bundle from the stack A bucket, checks its sha256, then runs `install.sh` |
| `install-runner.sh` | Named `install.sh` in the bundle. UserData runs it as root, and it is safe to run again: installs system packages and creates the `mdaemon` user; downloads the Multica CLI and Claude Code, checking the sha256 of both (Claude Code is the binary bundled in the linux x86_64 wheel of `claude-agent-sdk` on PyPI); creates a venv; installs two systemd units; configures the CloudWatch Agent (lines that look like tokens are dropped) |
| `asx-runner-daemon.service` | Runs `start-runner-daemon.sh --profile runner` as `mdaemon`. `ExecStartPre` runs `asx_acb_host.py write-profile` as root: it reads the PAT from Secrets Manager and writes it to a 0600 profile, refusing any symlink before it writes |
| `asx-runner-share.service` | oneshot: after the runtime registers, it adds the members in `SHARED_WITH` to `shared_with`. It uses the same `asx_acb_host.py share` as the AgentCore bridge: it only adds, never removes, is safe to run again, and the unit shows failed when it fails |
| `start-runner-daemon.sh` | Sets `--device-name ec2-<RUNNER_NAME>`, where `RUNNER_NAME` is `<deployment>-rt-<purpose>` |

Build the runner bundle with `python3 agentcore-bridge/build_bridge_bundle.py --kind runner --out <dir>/runner-bundle.tgz` (`<dir>` is a directory of your choice). `provision.sh a` builds and uploads it for you.

## How it differs from the AgentCore path

| | EC2 runner | AgentCore |
|---|---|---|
| Stacks | A + runner stack | A + B + C |
| Who runs the task | Claude Code on this EC2 instance | An AgentCore microVM (the bridge only forwards) |
| Model calls | Instance role: can call only the one inference profile `MODEL_ID`, and the foundation models behind it only through that profile | Execution role (stack B) |
| Instance role permissions | Read this one secret; Bedrock calls (as above); write its own log group; read this one runner bundle object | Read this one secret; invoke and stop this one Runtime; write logs; read the bundle |
| MCP, skills, `custom_env` | Handled by the Multica daemon, same as a local daemon | Not forwarded (see "Not supported in the pilot" in `agentcore-bridge/DEPLOY.en.md`) |
| Steps | `check → a → b3 → c → net → verify` (no b) | `check → a → b3 → b → c → net → verify` |

## Security points

- The security group has no inbound rules, the instance has no public IP, and there is no SSM.
- Outbound rules: port 443 through NAT to Bedrock, Secrets Manager, Logs, S3, package repositories and git remotes; port 53 to the VPC DNS; plus one optional rule that allows only the security group in front of the Multica API.
- The PAT is kept only in Secrets Manager. It is not in UserData, parameter defaults or stack outputs.
- Claude Code runs as `mdaemon`, and tasks run under `/srv/asx-runner/home`. Agents running on this machine can read and write this directory, so don't put secrets in agents on a shared runtime.
- **Claude Code on the runner can read the owner PAT.** It runs as `mdaemon`, the same user that owns the daemon's 0600 profile holding the PAT, and any process on the instance can get the instance role's credentials through IMDS, and that role may read the PAT secret in Secrets Manager. An agent's task, or a prompt injected into it, can therefore reach the PAT and act in Multica as the runtime owner. This is why the owner must be a dedicated low-privilege member (not a person and not an admin), and why `SHARED_WITH` should hold only people you trust with this machine.

## Before you use it

- [ ] `aws sts get-caller-identity` shows the account you mean to use; `deploy` and `cleanup` also print it at the start and wait for you to type yes.
- [ ] `check` passes: the subnet has a `0.0.0.0/0 → nat-…` route, and `WARN: VPC_DNS_CIDR should be …` does not appear.
- [ ] `MULTICA_SERVER_URL` is an address the runner subnet can reach, not a loopback address: the control plane's `https://<DomainName>` in public mode, or the internal ALB. If the control plane has a WAF allowlist, the public IP of the runner subnet's NAT gateway has been added to `AllowedCidrs`.
- [ ] When you use the internal ALB, you have reviewed and added the inbound rule that `net` prints. If you added it more than about 10 minutes after the instance started, you have rebooted it once with `aws ec2 reboot-instances`.
- [ ] The runner stack reached `CREATE_COMPLETE`. `verify` shows `bootstrap done`, and either `shared runtime …` or `nothing to change`; in Multica, `Claude (ec2-<deployment>-rt-<purpose>)` is online.
- [ ] The runtime owner is a dedicated member account, not a real person's account and not an admin; `SHARED_WITH` contains only the people who should use this machine.
- [ ] You know how to stop it: `cleanup` lists the resources in each stack and what is kept, and deletes only after you type yes. Revoke the PAT in Multica, and delete the secret yourself.

## Security self-check

The tests cited below are the template checks in `agentcore-bridge/tests`. They run only after you install cfn-lint (`python3 -m pip install cfn-lint==1.61.0`). Without it they show `skipped`, and then these items do not count as checked. For how to run them and the pass criteria, see the "Tests" section of `agentcore-bridge/DEPLOY.en.md`.

- [ ] The security group has no inbound rules, the instance has no public IP, IMDSv2 is enforced, EBS is encrypted, and there is no SSM (`test_runner_and_params`, cfn-guard `EC2_INSTANCE_NO_PUBLIC_IP`).
- [ ] The instance role has only one managed policy, owned by this stack: one secret, one inference profile (foundation models can be called only through it), its own log group, and this one runner bundle object (`test_role_is_least_privilege`, cfn-guard `IAM_NO_INLINE_POLICY_CHECK`, `IAM_POLICY_NO_STATEMENTS_WITH_FULL_ACCESS`).
- [ ] The PAT is not in the parameter file, UserData, the template, stack outputs or logs: b3 hides the input and stores it in Secrets Manager through a 0600 temp file; the CloudWatch Agent drops lines that look like tokens.
- [ ] The Multica CLI, Claude Code and the runner bundle are each checked against a pinned sha256 before install.
- [ ] Deployment uses a least-privilege profile (see the permission list in item 0 of "Pre-deployment checks" in `DEPLOY.en.md`), not long-lived root or admin keys.
- [ ] The templates change no security group on the Multica side; that inbound rule allows only the runner's security group, and you add it yourself after review.
- [ ] The pre-deploy checks (cfn-lint, cfn-guard, shellcheck, `validate-template`) all meet the criteria in `DEPLOY.en.md`. You can run the first three in one go with `bash agentcore-bridge/lint.sh`; the templates and scripts in this directory are within its scope.
- [ ] You follow Multica CLI and claude-agent-sdk releases; when a security fix comes out, update the pinned versions and sha256 values in the template.
