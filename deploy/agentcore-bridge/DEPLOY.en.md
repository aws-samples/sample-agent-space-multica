# AgentCore runtime deployment guide (reference implementation)

[中文](DEPLOY.md) · English

> **Sample code for demonstration and evaluation only, not for production use.** The templates and scripts here are
> examples: review, test and adapt them before you rely on them. What runs in your account is your responsibility
> under the [AWS Shared Responsibility Model](https://aws.amazon.com/compliance/shared-responsibility-model/).

> **Cost.** These resources are billed to your AWS account while they exist: the bridge EC2 instance and its EBS
> volume, the NAT gateway its subnet uses (if you create one for it), the AgentCore Runtime while it runs tasks, the
> Bedrock model calls those tasks make, the S3 artifact bucket, the Secrets Manager secret and the CloudWatch logs. An
> internal ALB, or AWS Private CA for the HTTPS listener below, adds its own charges. Check the AWS pricing pages for
> your Region, and run `cleanup` (see "Rollback and deletion") when you are done.

**The app ships CloudFormation reference templates (under `deploy/` in the app folder). Adapt them to your own needs.** The steps below are a reference flow: the platform owner, in their own terminal and with their own AWS credentials, provisions an AgentCore runtime so that it shows up in Multica. Choose the account, network, naming and model for your own environment. Every `<...>` in this guide is a placeholder. The app takes no part in provisioning: it only explains these steps in the "Prepare a runtime → AgentCore" wizard, and discovers the runtime once it is online (`kind=agentcore`).

You run every command. When the reference script `provision.sh` deploys a stack, it first creates a **preview-only change set** (it creates or changes no resources), lists the changes, and runs it only after you type `yes`. On any other answer, the script deletes the preview change set and runs nothing. For a new stack, the stack stays in `REVIEW_IN_PROGRESS` with no resources in it; running the step again reuses it, and the script also prints the cleanup command. Uploading objects and writing the secret also need `yes` first. The script does not use SSM, does not read credentials files, and does not print the PAT.

For how it works (how a task goes from Multica to AgentCore and back, the model allow-list, which settings are forwarded, credential boundaries, a code walkthrough), see [`HOW_IT_WORKS.md`](HOW_IT_WORKS.md) (Chinese). The code is provided under MIT-0; see [`LICENSE`](LICENSE).

## Components

| Part | File | What it creates |
|---|---|---|
| stack A | `deployment/stack-a-artifacts.yaml` | A private, versioned, SSE-S3, TLS-only artifact bucket that holds `runtime.zip` and `bridge-bundle.tgz` |
| stack B | `deployment/stack-b-runtime.yaml` | The AgentCore execution role + `AWS::BedrockAgentCore::Runtime` (a generic Claude Code inside). When the bridge uses stack C, `BridgeRoleName` is left empty, and **no policy is attached to any existing instance role** |
| stack C (new) | `deployment/stack-c-bridge.yaml` | A separate bridge EC2. UserData installs the bridge and starts `multica daemon` with systemd, with the device name `agentcore-<deployment>-rt-<purpose>` |
| bridge bundle | `build_bridge_bundle.py` packs `launcher/` and `deployment/bridge-host/` | `install.sh` (installs packages, creates the user, installs the launcher and venv, writes the units), `asx_acb_host.py` (fetches the PAT, shares the runtime after registration), two systemd units |
| Provisioning script | `deployment/provision.sh` + `provision.env.example` | Runs check → a → b3 → b → b4 → c → net → verify, in that order |
| Offline check | `lint.sh` | Creates nothing: one command runs the first three items of "Pre-deployment checks" |

**Why a separate stack C instead of extending stack B:** the bridge host and the Runtime have different lifecycles. Changing the bridge's instance type or subnet, or rebuilding the host, should not touch the Runtime or its execution role. The other way round, changing the model list means changing the Runtime, and that should not force a rebuild of the host. With them split, the bridge's invoke permission sits on stack C's own role, and stack B no longer needs to know which machine the bridge runs on.

**Why the bridge bundle lives in S3:** EC2 UserData is limited to 16 KB, and the launcher alone is a 32 KB file. So UserData only downloads the bundle, checks its sha256, and runs `install.sh`. The bundle contains no secrets. It is stored in stack A's private bucket, and the instance role can read only that one object.

## Prerequisites

1. **AWS**: a profile that can create CloudFormation stacks, IAM roles, EC2 and Secrets Manager secrets (after `aws sso login`, put its name in `AWS_PROFILE`). Your machine needs AWS CLI v2 and python3. The role names are fixed (`<DEPLOYMENT_ID>-exec`, `-bridge`, `-runner`), so every change set carries `CAPABILITY_NAMED_IAM`. For the permissions this identity needs (including `iam:CreatePolicy`), see item 0 of "Pre-deployment checks" below.
2. **Region**: the region must support Bedrock AgentCore and be able to call the `MODEL_ID` inference profile.
3. **Network**:
   - **The host (bridge EC2 or EC2 runner) must connect to the Multica API at an address the host itself can reach, never `127.0.0.1` or `localhost`.** The script rejects these loopback addresses. There are two common options:
     - A control plane built with the "No Multica yet?" guide on the app's Connect page (the app's own `deploy/multica-control-plane`), in **public mode**: `MULTICA_SERVER_URL=https://<DomainName>`, leave `MULTICA_API_SG_ID` empty. Traffic goes over 443 and no inbound rule is needed. If the control plane has the WAF allowlist on, add the public IP (`/32`) of the NAT gateway of the host's subnet to its `AllowedCidrs`: `net` looks up this IP read-only and prints it. Put it in `AllowedCidrs` in `~/multica-control-plane/multica-params.json` (comma-separated for several), then run the control plane's `deploy` there once (it waits for you to type yes before it updates). If the host sits in the control plane's own VPC (its `VpcId` / `PrivateSubnetId` outputs), the egress is the control plane's NAT gateway, and what you add is its `NatPublicIp` output. The control plane's private mode is reachable only from the one computer with the SSM port forward open; cloud runtimes cannot connect to it;
     - An internal ALB (see "Network" below). Review the ALB security group's inbound rules for your own network and add them yourself;
   - Put the host in a **private subnet with a NAT route** (`<subnet-id>`). It reaches the internet through NAT;
   - Values to prepare: the Multica API address (`<multica-url>`); for an internal ALB, also the security group in front of it (`<alb-security-group-id>`); the VPC and private subnet (`<vpc-id>`, `<subnet-id>`);
   - The reference templates change no settings on the Multica host or on the entry point in front of it.
4. **Multica**:
   - The workspace id;
   - **A dedicated low-privilege member account** to be the owner of this runtime. Do not use the workspace owner, and do not reuse another runtime's token;
   - With this account, generate a PAT (`mul_…`) in the Multica web app. b3 stores it in Secrets Manager;
   - Who to share with: their Multica user ids, comma-separated. To share with nobody, enter `none`.
5. **Deployment files**: the templates and scripts install with the app, under `deploy/` in the app folder. You do not need to clone the repository. First copy them to your own folder `~/agent-space-deploy`, and run all later commands there, so app updates do not touch your parameter files and state files. AgentCore needs only `agentcore-bridge`; an EC2 runner also needs `ec2-runner` (`provision.sh` and stack A are in `agentcore-bridge`):

   ```
   mkdir -p ~/agent-space-deploy && cp -R "${KIROCREW_HOME:-$HOME/.kiro/crew}/apps/agent-space-multica/deploy/agentcore-bridge" "${KIROCREW_HOME:-$HOME/.kiro/crew}/apps/agent-space-multica/deploy/ec2-runner" ~/agent-space-deploy/ && cd ~/agent-space-deploy
   ```

   Step 2 of the app's wizard gives the same command (the AgentCore version copies only `agentcore-bridge`). Copying again later updates the templates and scripts, but keeps `my-deploy.json` and the state files under `agentcore-bridge/deployment/live/`.

   If you have not installed the app, or the app is older than 0.4.7 (older versions had no `deploy/`), see §3.6 "Get the deployment files" in the app doc `USER_GUIDE.en.md` for other ways to get the files and the files each folder needs.

## Parameters

Use either of these. The key names are exactly the same, and you pass the file to the script as its first argument:

- The JSON file generated by the app's "Prepare a runtime" wizard (`my-deploy.json`);
- A copy of `deployment/provision.env.example` that you fill in yourself.

The file contains no secrets. If a value still has a `<...>` placeholder, the script stops before it calls AWS. It also stops if the JSON has a key name the script does not know (for example, a typo).

| Parameter | Purpose | stack C / runner stack parameter |
|---|---|---|
| `PLATFORM` | `agentcore` (stacks A, B, C) or `ec2` (stack A + the EC2 runner stack; see `ec2-runner/README.en.md`) | — |
| `AWS_PROFILE` | A profile name from your own `~/.aws/config`. Every AWS call the script makes uses only this profile; it does not read credentials files | — |
| `REGION` | Region of the Runtime and the host | `Region` |
| `EXPECTED_ACCOUNT`, `EXPECTED_CALLER_ARN` | Checks the caller before every write: the account must match. The ARN is optional; if set, it must match exactly | — |
| `OWNER_TAG` | The `Owner` tag on every stack | — |
| `DEPLOYMENT_NAME`, `PURPOSE` | Device name `agentcore-<DEPLOYMENT_NAME>-rt-<PURPOSE>` (`ec2-…` for an EC2 runner), for example `agentcore-demo-rt-main` | `DeploymentName`, `Purpose` |
| `EXPIRES_DAYS` | Only sets the `ExpiresAt` tag. Nothing is deleted automatically | `ExpiresAt` |
| `MULTICA_SERVER_URL`, `MULTICA_APP_URL` | The Multica addresses as seen from the host's subnet. They cannot be loopback addresses (`127.0.0.1`, `localhost`, `[::1]`, `0.0.0.0`): both the script and the app reject them | `MulticaServerUrl`, `MulticaAppUrl` |
| `MULTICA_WORKSPACE_ID` | The workspace | `MulticaWorkspaceId` |
| `PAT_SECRET_NAME`, `PAT_SECRET_ARN` | The secret that holds the dedicated owner's PAT: b3 creates it by name, or rotates an existing one by ARN. The template gets only the ARN, never the value | `OwnerPatSecretArn` |
| `SHARED_WITH` | Members to add to `shared_with` after registration | `SharedWith` |
| `MODEL_ID` | The only inference profile the runtime can call: for AgentCore, in stack B's execution role and the bridge's allow-list; for an EC2 runner, in the instance role | `AllowedModels` (stack C) / `ModelId` (runner) |
| `FOUNDATION_MODEL_ID` | The foundation model behind the inference profile. The role allows it in any region, but only when called through the `MODEL_ID` inference profile (the `bedrock:InferenceProfileArn` condition). So it works whether the inference profile routes to two, three or more regions. `check` prints which regions it routes to, for reference only | `FoundationModelId` in stack B / runner |
| `VPC_ID`, `SUBNET_ID`, `VPC_DNS_CIDR` | Where the host goes | `VpcId`, `SubnetId`, `VpcDnsCidr` |
| `MULTICA_API_SG_ID`, `MULTICA_API_PORT` | The security group and port in front of the Multica API. The template only adds one outbound rule towards it, on the host's own SG, and does not change that security group | `MulticaApiSecurityGroupId`, `MulticaApiPort` |
| `INSTANCE_TYPE` | Default `t3.small` for the bridge; default `t3.medium` for an EC2 runner. Not limited to a fixed list: any x86_64 instance type works (in the usual format, such as `t3.large` or `m6i.xlarge`); at least 2 GiB of memory is recommended. A malformed value is refused by CloudFormation before the stack is created. An ARM (Graviton) type such as `t4g`, `m7g` or `c7g` does not match the x86_64 AMI: EC2 refuses to launch it and the stack rolls back. Types that need a Dedicated Host (`mac*.metal` and the like) pass the format check, but deploying them fails | `InstanceType` |
| `STATE_FILE` | Optional: where the facts passed between steps (no secrets) are written. Default `deployment/live/<PLATFORM>-<deployment>-<purpose>.env` | — |

The script fills in a few more stack C parameters itself: `RuntimeArn` (stack B's output), `ArtifactBucket`, `BridgeBundleKey`, `BridgeBundleVersionId`, `BridgeBundleSha256` (produced by step a), and `MulticaCliUrl`, `MulticaCliSha256` (by default, the Multica CLI v0.11.0 linux-amd64 release package and its sha256).

## Network

**Reference approach: reach Multica through an internal ALB.** The bridge EC2 sits in a private subnet with a NAT route and reaches the internet through NAT. It reaches the Multica API through port 80 of the internal ALB. Review the ALB security group's inbound rules for your own network and add them yourself.

> **Plain HTTP on port 80, no TLS.** On this path the daemon sends the owner PAT and every task's token to the ALB over HTTP, unencrypted inside the VPC. We recommend HTTPS on 443 instead: either add an HTTPS listener to the internal ALB (with an ACM private certificate), set `MULTICA_SERVER_URL` to `https://…` and `MULTICA_API_PORT` to `443`, or use option (c) below. See also "Known limits" under Security.

**Switching this path to HTTPS on 443 (recommended).** The templates keep `MulticaApiPort` at `80` by default because
the internal ALB is yours, not the templates', and HTTPS on it needs a certificate only you can issue: a private
certificate that the host must also trust. The reference templates install no CA certificate on the host. The steps:

1. Issue a certificate for the name the host will use (the ALB's DNS name, or a private DNS name you point at it)
   with ACM and AWS Private CA. AWS Private CA is billed per CA per month; see its pricing page.
2. Add an HTTPS listener on 443 to the internal ALB with that certificate, forwarding to the same target as the
   port-80 listener.
3. Make the host trust your private CA: add the CA certificate to the host's system trust store (for example in an
   AMI you build, or in your own copy of the UserData). Without this, the Multica CLI refuses the certificate and the
   daemon does not connect.
4. Set `MULTICA_SERVER_URL=https://<that name>` and `MULTICA_API_PORT=443`, run `c` again (the change set updates the
   bridge's one egress rule to 443), then `net`, and add the inbound rule it prints for port 443.
5. Once the runtime shows online, remove the port-80 inbound rule from the ALB's security group and, when nothing else
   uses it, the port-80 listener.

If you cannot issue a private certificate, option (c) gives you TLS with a public certificate instead.

The bridge EC2's security group has **no inbound rules at all**, and the instance gets no public IP. There are only three kinds of outbound traffic:

- 443 to `0.0.0.0/0`, out through NAT: AgentCore, Secrets Manager, CloudWatch Logs, S3, the dnf repositories, PyPI, GitHub release pages;
- 53 to the VPC DNS (`<vpc-dns-ip>/32`, that is, the base address of the VPC CIDR + 2);
- 80 to the ALB's security group (`MULTICA_API_SG_ID`, `MULTICA_API_PORT=80`). This is an outbound rule on the bridge's own SG, and it is the only one the template adds.

**Why an internal ALB**: a common setup for the Multica backend is to listen only on the local loopback address (for example, a Docker Compose port bound to `127.0.0.1:8080`). A separate bridge EC2 cannot connect to it directly. The internal ALB is also the entry point for EC2 runners in the same VPC (`ARCHITECTURE.md` (Chinese), "the runner is in the same VPC"). The bridge uses the same entry point, so it is built the same way as the runner, and the Multica host needs no changes.

| Parameter | Value in the reference approach |
|---|---|
| `VPC_ID`, `SUBNET_ID` | `<vpc-id>`, `<subnet-id>`: a private subnet with a NAT route (`check` verifies that the subnet has a `0.0.0.0/0 → nat-…` route) |
| `MULTICA_SERVER_URL` | `http://<internal-alb-dns-name>` |
| `MULTICA_API_SG_ID` | `<alb-security-group-id>` |
| `MULTICA_API_PORT` | `80` |
| `VPC_DNS_CIDR` | `<vpc-dns-ip>/32` |

### Alternatives

| Option | What to do | Pros | Cons |
|---|---|---|---|
| (b) Connect directly to the Multica host's private address | Make the Multica backend listen on a private address (for example, change the compose port binding); add an inbound rule from the bridge SG on the Multica host's SG; set `MULTICA_API_SG_ID` to the Multica host's SG and `MULTICA_API_PORT` to the backend port | No ALB needed, one hop fewer, and no ALB cost | You must change the control plane itself (listen address and SG); the backend is exposed directly inside the VPC, with no ALB path routing and no break-glass rule to cut it off together with the rest; the entry point differs from the runner's |
| (c) Public HTTPS entry point on 443 (for example, the ALB of the app's own `deploy/multica-control-plane` in public mode) | Set `MULTICA_SERVER_URL` to `https://<DomainName>` and leave `MULTICA_API_SG_ID` empty (outbound 443 already covers it). No inbound rule and no reboot needed. If the entry point has a WAF allowlist (`AllowedCidrs`), add the public IP of the host subnet's NAT gateway as a `/32`; `net` prints this IP and the control plane's update command (see item 3 of "Prerequisites") | TLS all the way; the bridge can sit anywhere with internet access, not necessarily in the same VPC as Multica | Traffic inside the VPC goes out to the internet and back; you must maintain the WAF allowlist; the token passes through a public entry point, so the attack surface is larger |

### Inbound rule on the Multica side (you review it and add it by hand)

The reference templates **do not change** the ALB, the Multica host, or any other security group on the Multica side. Once stack C is created, `provision.sh <params> net` prints the one inbound rule needed on the ALB SG. Check it, then run it yourself:

```
aws ec2 authorize-security-group-ingress --group-id <MULTICA_API_SG_ID> \
  --ip-permissions 'IpProtocol=tcp,FromPort=80,ToPort=80,UserIdGroupPairs=[{GroupId=<BridgeSecurityGroupId output of stack C>,Description=asx-agentcore-<deployment>-<purpose>}]'
```

The only source is the bridge's SG, and the only port is `MULTICA_API_PORT`. To revoke it, change the command to `revoke-security-group-ingress` with the same parameters.

**Until this rule is added**, the daemon cannot reach Multica. It restarts every 60 seconds and stops retrying after 10 failures, and the unit goes to failed. In other words, it stops about 10 minutes after the instance boots. share also fails after waiting 15 minutes. The instance has no SSM and you cannot log in, so if you add the rule after that point, **reboot the instance once** after adding it, and both units start again. `net` and `verify` both print the full command with the instance ID:

```
aws ec2 reboot-instances --profile <your-profile> --region <region> --instance-ids <HOST_INSTANCE_ID>
```

When you use HTTPS 443 (`MULTICA_API_SG_ID` left empty), you need neither this rule nor the reboot.

## Commands to run

Run these in `~/agent-space-deploy` (see item 5 of "Prerequisites"). `P=my-agentcore.env`:

| Step | Command | Writes to AWS? | What it does | How to tell it worked |
|---|---|---|---|---|
| 0 | `bash agentcore-bridge/deployment/provision.sh $P check` | No | Prints `sts get-caller-identity` and checks the account; checks that the Multica address is not a loopback address; checks the subnet, VPC and routes; works out the VPC DNS resolver from the VPC's CIDR; checks the Multica SG and the secret's metadata; prints which regions the model routes to (any partition: `aws`, `aws-cn`, `aws-us-gov`); lists the status of each stack. `check` is read-only and does not set `DEPLOYMENT_ID`; before anything is deployed it only says "no deployment yet" | The identity is correct; the subnet has `0.0.0.0/0 → nat-…`; there is no `WARN: VPC_DNS_CIDR should be …` (if there is, change it to the value it gives) |
| 0a | Confirm the host subnet can reach the Multica API | No | Prerequisite: a control plane in public mode (`https://<DomainName>`), or an internal ALB (the asx-addon template can serve as a reference); never a loopback address | You have the Multica API address (for an internal ALB, also the id of the security group in front of it) and have put it in the parameter file |
| 0b | The four items of "Pre-deployment checks" below: cfn-lint, cfn-guard, shellcheck, `validate-template`. `bash agentcore-bridge/lint.sh` runs the first three in one go | No (the first three are local checks; `validate-template` is a read-only call) | Checks the four templates and four scripts | Every item meets its criteria below |
| A | `… $P a` | Yes (3 yes prompts) | On the first run, sets `DEPLOYMENT_ID`, `RUNTIME_NAME` and `EXPIRES_AT` (today plus `EXPIRES_DAYS` days) and writes them to the state file. b3, b, c, net, verify and cleanup all need it first; without it they stop and tell you to run a (or deploy) first. Then creates stack A and uploads `runtime.zip` (first checked by sha256 against the reviewed manifest `runtime-zip-manifest.json`; on a mismatch it stops: review again and regenerate the manifest, or explicitly set `SKIP_RUNTIME_MANIFEST_CHECK=yes` to skip the check) and `bridge-bundle.tgz` | Prints the bucket name and two VersionIds |
| B3 | `… $P b3` | Yes (1 yes prompt) | Must run after a: when it creates a new secret, the secret's `DeploymentId` tag uses the `DEPLOYMENT_ID` that a set. If a has not run yet, this step stops and tells you to run a first. Reads the dedicated owner's PAT with hidden input and stores it in Secrets Manager (default `aws/secretsmanager` key). The PAT passes only through a 0600 temp file. It never goes into command-line arguments or shell history, and is never shown on screen | Prints the secret ARN. Put it in `PAT_SECRET_ARN` in the parameter file |
| B | `… $P b` | Yes (1 yes prompt) | Creates stack B: the execution role and the Runtime. `BridgeRoleName` is empty | Runtime `READY` |
| B4 | `… $P b4` | No | A note only: B4 used to mean installing python3's venv and pip by hand on the bridge host. Stack C's `install.sh` now installs them | — |
| C | `… $P c` | Yes (1 yes prompt) | Creates stack C: the bridge EC2 | `CREATE_COMPLETE` (meaning the host is installed and `install.sh` returned 0); prints the InstanceId and SG |
| N | `… $P net` | No (read-only) | For an internal ALB: prints the one inbound rule to add on the Multica side, and the reboot command with the instance ID. For HTTPS 443: says no rule is needed, looks up the public IP of the host subnet's NAT gateway read-only, and prints the `/32` to add to the control plane's `AllowedCidrs` and the control plane's update command | You review the rule and run it yourself; if you add it more than about 10 minutes after the instance booted, reboot the instance once |
| V | `… $P verify` | No | Reads the instance status and three log streams in CloudWatch: bootstrap, share and daemon. At the end, prints two troubleshooting commands: read the boot console output (`get-console-output`), and reboot the instance | See "Success criteria" below |
| All at once | `… $P deploy` | Yes | Before calling AWS, first checks every parameter that a, b3, b and c need (if one is missing, or the Multica address is a loopback address, it stops here, so nothing is left half-built). Then prints the result of `aws sts get-caller-identity` and waits for you to confirm the account. Then runs a, b3 (when there is no `PAT_SECRET_ARN` yet), b (AgentCore only), c and net in order, still asking for yes before each write. It does the same thing as running the steps one by one; pick one of the two ways | Same criteria as running the steps one by one |
| Cleanup | `… $P cleanup` | Yes | First prints the identity and waits for you to confirm. Lists the stacks this script created for this `DEPLOYMENT_ID` (only stacks tagged `CreatedBy=asx-provision` and `DeploymentId` count), **plus every resource in each stack** (logical ID, type, physical ID: instances, roles, managed policies, security groups and so on), and the things it cannot delete that you must handle yourself (retained buckets, log groups, secrets, inbound rules you added by hand). After you type yes, it deletes them in the order C → B → A | Each stack prints `deleted` |

`P` can also be the app-generated `my-deploy.json`. With `PLATFORM=ec2` there is no step b, and c deploys the EC2 runner stack; see `ec2-runner/README.en.md`.

To rotate the PAT: generate a new PAT in the Multica web app, run `… $P b3` (when the parameter file already has `PAT_SECRET_ARN`, this step writes a new version), then reboot the instance. The daemon reads the secret again every time it starts.

### Pre-deployment checks (you run them)

`agentcore-bridge/tests/` has a set of offline checks (`test_bridge_host.py`, `test_runner_and_params.py`; see "Tests"), but **they do not replace the four items below**. Before deploying, run all four in your own terminal, in `~/agent-space-deploy`. The first three are local checks and do not call AWS. First set the four templates as positional parameters (works in both bash and zsh):

```
set -- agentcore-bridge/deployment/stack-a-artifacts.yaml agentcore-bridge/deployment/stack-b-runtime.yaml agentcore-bridge/deployment/stack-c-bridge.yaml ec2-runner/stack-runner.yaml
```

The maintainers ran the first three items with these tool versions, and the results are written into the criteria: cfn-lint 1.61.0, shellcheck 0.11.0 (these two installed in one venv with `pip install cfn-lint==1.61.0 shellcheck-py==0.11.0.1`), cfn-guard 3.4.0.

**One command runs the first three items**: `agentcore-bridge/lint.sh`, used the same way as the control plane's `multica-control-plane/lint.sh`. Install the three tools as in items 1 and 2 below, download the rules file and check its sha256 as in item 2, then run this in `~/agent-space-deploy` (if a tool is not on your `PATH`, set its variable to the tool's full path):

```
CFN_LINT=cfn-lint CFN_GUARD=cfn-guard GUARD_RULES=output/wa-Security-Pillar.guard SHELLCHECK=shellcheck bash agentcore-bridge/lint.sh
```

- It checks exactly the four templates and four scripts from items 1–3, so `ec2-runner` must sit next to `agentcore-bridge` (the copy command in prerequisite 5 copies both folders).
- It does not call AWS and downloads nothing. If a tool is not found, `GUARD_RULES` is not set, the rules file does not exist, or there is no `ec2-runner` next to it, it reports what is missing and exits with exit 2, without checking anything.
- Criteria:
  - It prints the versions of cfn-lint, cfn-guard and shellcheck, and the sha256 of the rules file. For version 1.0.2, `wa-Security-Pillar.guard` is `61a3ec20378293c9531edc00cfbc96b5b4c761d92d1ed3f14685e6e1cb402302`. For any other version it prints `WARN`, and the criteria below may not apply;
  - Each of the four templates has one `Status = PASS` line;
  - The last line is `lint: all checks passed`, exit 0.
- Any failure gives exit 1. When cfn-guard fails, it still checks all four templates, then lists the failed templates and the failed rules.
- Item 4, `validate-template`, calls AWS, so it is not part of this command. Run it separately as described below.

0. **The deployer's permissions**: first make sure the `AWS_PROFILE` identity has the permissions below. This list is a reference worked out from the templates and scripts; it has not been verified one by one in an account. If one is missing, the change set or stack fails on the matching resource, and the error message names the missing action.
   - General: `sts:GetCallerIdentity`, plus `cloudformation:CreateChangeSet`, `DescribeChangeSet`, `ExecuteChangeSet`, `DeleteChangeSet`, `DescribeStacks`, `DescribeStackEvents`, `DescribeStackResources`, `DeleteStack`.
   - IAM:
     - The role names are fixed, so `CAPABILITY_NAMED_IAM` is required;
     - **`iam:CreatePolicy`**: the role permissions of stack B, stack C and the runner stack are each a customer managed policy that the stack creates itself;
     - Managed policies: `DeletePolicy`, `GetPolicy`, `CreatePolicyVersion`, `DeletePolicyVersion`, `ListPolicyVersions`, `AttachRolePolicy`, `DetachRolePolicy`;
     - Roles: `CreateRole`, `DeleteRole`, `GetRole`, `TagRole`, `UntagRole`;
     - Instance profiles: `CreateInstanceProfile`, `DeleteInstanceProfile`, `AddRoleToInstanceProfile`, `RemoveRoleFromInstanceProfile`;
     - `iam:PassRole` on these roles (passed to EC2 and AgentCore).
   - stack A: `s3:CreateBucket`, plus `s3:Put*` and `s3:Get*` for the bucket's versioning, encryption, public access block, ownership, bucket policy and tags; uploading also needs `s3:PutObject`.
   - b3: `secretsmanager:CreateSecret`, `PutSecretValue`, `DescribeSecret`, `TagResource`.
   - stack B: create, read, update and delete for `bedrock-agentcore` Runtimes.
   - stack C and the runner stack:
     - EC2: `ec2:RunInstances`, `TerminateInstances`, `CreateSecurityGroup`, `DeleteSecurityGroup`, `AuthorizeSecurityGroupEgress`, `RevokeSecurityGroupEgress`, `CreateTags`, `Describe*`;
     - AMI parameter: `ssm:GetParameters`;
     - Log groups: `logs:CreateLogGroup`, `DeleteLogGroup`, `PutRetentionPolicy`, `TagResource`.
   - `check`, `net`, `verify`, `cleanup` (the read-only parts):
     - EC2: `ec2:DescribeSubnets`, `DescribeVpcs`, `DescribeRouteTables`, `DescribeNatGateways`, `DescribeSecurityGroups`, `DescribeInstanceStatus`, `GetConsoleOutput`;
     - Bedrock: `bedrock:GetInferenceProfile`;
     - Logs: `logs:FilterLogEvents`, `DescribeLogStreams`.

1. **cfn-lint** (if it is not installed, install it in your own environment first, for example `pip install cfn-lint==1.61.0`):

   ```
   cfn-lint "$@"
   ```

   Criteria: no output at all (no error, warning or info).

2. **cfn-guard**, with the general rule set `wa-Security-Pillar.guard` (Well-Architected Security Pillar, 45 rules) from version 1.0.2 of the official AWS [guard rules registry](https://github.com/aws-cloudformation/aws-guard-rules-registry). Download the cfn-guard binary for your platform from the [cloudformation-guard 3.4.0 release page](https://github.com/aws-cloudformation/cloudformation-guard/releases/tag/3.4.0), and check it against the sha256 given on that page (for example, macOS arm64's `cfn-guard-v3-aarch64-macos-latest.tar.gz` is `57c5e97c7305aaaa89f070b526f75e7cdce28d012ef21f1007014e3f53e154c0`). Then:

   ```
   curl -fsSLO https://github.com/aws-cloudformation/aws-guard-rules-registry/releases/download/1.0.2/ruleset-build-v1.0.2.zip
   echo "dc21aaad601c673843c299191d864cd9b9db32475b1937d930d6069ddde73296  ruleset-build-v1.0.2.zip" | shasum -a 256 -c -
   unzip -o ruleset-build-v1.0.2.zip output/wa-Security-Pillar.guard
   for f in "$@"; do cfn-guard validate --data "$f" --rules output/wa-Security-Pillar.guard --show-summary fail; done
   ```

   Criteria: all four templates are `Status = PASS`. Five rules are suppressed on specific resources with `Metadata.guard.SuppressedRules`, and each one has its reason written in a template comment:
   - stack A's bucket: `S3_BUCKET_LOGGING_ENABLED`. The bucket holds only this deployment's install packages. Turning on access logging would need another bucket, and that bucket would trigger the same rule. If you need to audit object reads, turn on CloudTrail S3 data events at the account level.
   - stack A's bucket policy: `S3_BUCKET_SSL_REQUESTS_ONLY`, a false positive. The policy denies every non-TLS request, but the rule accepts only a byte-for-byte identical form (no Sid, `Resource: "*"`).
   - The instances in stack C and the runner stack: `EC2_INSTANCES_IN_VPC`, a false positive. The subnet is set in `NetworkInterfaces[0].SubnetId`, but the rule only looks at the top-level `SubnetId`. The top-level `SubnetId` cannot be used together with `NetworkInterfaces`, and not assigning a public IP depends on the setting on the network interface.
   - The log groups in stack C and the runner stack:
     - `CW_LOGGROUP_RETENTION_PERIOD_CHECK`: the retention period comes from the parameter `LogRetentionDays`, which allows only 7, 14, 30 or 90 days. These are all valid values, but Guard cannot resolve `Ref`.
     - `CLOUDWATCH_LOG_GROUP_ENCRYPTED`: the reference templates' log groups keep the CloudWatch Logs default server-side encryption (service key), not a customer managed KMS key. Token-like lines are dropped before they are written to the logs. **Customers who need their own key** can add `KmsKeyId` (the KMS key ARN) to `LogGroup` in both templates and remove this suppression. If you do, note:
       - The key must outlive the log groups. The log groups are `DeletionPolicy: Retain`, so they remain after the stack is deleted. Once the key is disabled or deleted, the logs already in the log group can no longer be read, and new logs cannot be written. So the key must not live in the same stack and be deleted with it. Before you schedule the key for deletion, delete or export these log groups first;
       - The key policy must allow `logs.<region>.amazonaws.com` to use the key (`kms:Encrypt*`, `kms:Decrypt*`, `kms:ReEncrypt*`, `kms:GenerateDataKey*`, `kms:Describe*`), limited to this log group with the `kms:EncryptionContext:aws:logs:arn` condition;
       - KMS keys are billed per key per month.

   If anything else fails, stop here.

3. **shellcheck**:

   ```
   shellcheck agentcore-bridge/deployment/provision.sh agentcore-bridge/deployment/bridge-host/install.sh ec2-runner/install-runner.sh ec2-runner/start-runner-daemon.sh
   ```

   Criteria: no output at all.

4. **validate-template** (a read-only call, with your profile):

   ```
   for f in "$@"; do aws cloudformation validate-template --profile <your-profile> --template-body "file://$f"; done
   ```

   Criteria: each call returns `Parameters` (stack B, stack C and the runner stack also return `CAPABILITY_NAMED_IAM`), with no error.

If any item reports an error, stop here and give the output to the maintainers.

## Success criteria

Provisioning is complete only when all of these hold:

1. The bootstrap stream from `verify` has `install: done` and `bootstrap done`.
2. The daemon stream (`daemon.log`, `multica-daemon`) has a record of successful registration, and no persistent `401` or connection errors.
3. The share stream has `shared runtime <id>: visibility=private shared_with=[…]`. If `SHARED_WITH=none`, or the members are already on the list, it is `nothing to change (…)`.
4. On the runtimes page of the Multica web app you can see `Claude (agentcore-<deployment>-rt-<purpose>)`, with status online, the dedicated account as owner, and the members you listed in its access scope.
5. In the last step of the app's "Prepare a runtime → AgentCore" wizard, this runtime shows as discovered (`kind=agentcore`).
6. The members it is shared with can pick this runtime when they use "New agent" in the Multica web app.

When something fails:

- **share fails**: the log has `FAILED: …`, the unit status is failed, and `/var/lib/asx-acb/share-status.json` has `"state": "failed"`. Common causes: the daemon has not registered yet (the network rule was not added), or the PAT is not the runtime owner's (`HTTP 403`). After fixing it, reboot the instance.
- **daemon fails**: the daemon stream has the reason. After 10 failures the unit goes to failed; rebooting the instance tries again.
- **stack C rolls back**: `install.sh` failed, or no signal arrived within 25 minutes. The log group is set to retain, so the bootstrap stream is still there after the rollback. CloudFormation generates the log group name (in the form `<stack>-LogGroup-<suffix>`). You can find it on the stack's "Resources" tab (logical ID `LogGroup`), then read it with `aws logs tail <log-group-name>` (the log group name you found). A rolled-back stack must be deleted before you can run `c` again.

## Rollback and deletion

The reference script's `cleanup` step deletes the stacks this script created, in the order below, and lists the resources that are kept (you type yes before it deletes). When you delete by hand in the console or CLI, delete in the reverse order of creation. Every step is destructive, so first confirm it is the deployment you mean:

1. In the Multica web app, move the agents bound to this runtime to another runtime, or archive them. The runtime itself goes offline when the daemon stops.
2. Revoke the inbound rule on the Multica side (the command `net` printed, with `authorize` changed to `revoke`).
3. `aws cloudformation delete-stack --stack-name <DEPLOYMENT_ID>-bridge`: deletes the EC2, the role and the SG. CloudFormation generates the log group name (in the form `<stack>-LogGroup-<suffix>`). You can find it on stack C's "Resources" tab (logical ID `LogGroup`) or in the `LogGroupName` output. It is set to retain and expires at the end of its retention period. To delete it right away, run `aws logs delete-log-group --log-group-name <log-group-name>` with the name you found.
4. `aws cloudformation delete-stack --stack-name <DEPLOYMENT_ID>-rt`: deletes the Runtime and the execution role.
5. The bucket is set to retain (`DeletionPolicy: Retain`). First empty all versions, then delete the `<DEPLOYMENT_ID>-art` stack and the bucket.
6. The secret: `aws secretsmanager delete-secret --secret-id <PAT_SECRET_ARN>` (30-day recovery window by default). Also revoke this PAT in the Multica web app. Because it is the dedicated account's PAT, revoking it does not affect other runtimes.

**Rolling back only the bridge (for example, to change the subnet)**: delete stack C, change the parameters, and run `c` again. The Runtime is not affected. The device name stays the same, but the daemon on the new host has a new daemon id, so a new runtime id appears in Multica. Once the old one goes offline, move the agents bound to it over by hand.

## Security notes

- **PAT**: lives only in Secrets Manager. The template parameters contain only the secret's ARN; there is no PAT in UserData, parameter defaults or stack outputs. On the instance, `asx_acb_host.py write-profile` (the `ExecStartPre`, run as root) reads the PAT at every start and writes it to `.multica/profiles/agentcore/config.json` under the daemon user's home (`/srv/asx-acb/home`) (0600, owned by `mbridge`). The logs record only a sha256 prefix of it. share holds the PAT only in memory. The CloudWatch Agent's filter drops every line that looks like a token (`mul_`, `mat_`, `mdt_`, `Bearer …`).
- **Instance role**: can read only this one secret; can call `InvokeAgentRuntime` and `StopRuntimeSession` only on this one Runtime ARN; can write only its own log group; can read only the one bundle object. It has no `AmazonSSMManagedInstanceCore`, so you cannot log in or run commands through SSM.
- **Host**: IMDSv2 required, hop limit 1; EBS encrypted; no SSH key; the daemon runs as the `mbridge` user, and the units turn on sandboxing options such as `ProtectSystem=strict`.
- **Known limits**: on path (a), traffic from the bridge to the ALB is HTTP inside the VPC (the same as the runner; ARCHITECTURE.md (Chinese) lists this as a known risk), so the PAT crosses the VPC's private network in plain text. **Recommended**: add an HTTPS listener to the internal ALB (with an ACM private certificate), use `https://` in `MULTICA_SERVER_URL`, and set `MULTICA_API_PORT` to `443`. Any process on the host can get the instance role's temporary credentials through IMDS. This host runs only the bridge, so protect it as a single unit.
- **Agents can reach the internet**: Claude Code in AgentCore runs in `bypassPermissions` mode (it no longer asks before each tool call), and the Runtime's network mode is `PUBLIC` (`stack-b-runtime.yaml`), so a task, or a prompt injected into what it reads, can reach any internet address. The execution role may call only the one model you chose, and no Multica token enters the microVM. Hand it only work and data you accept on those terms. Also keep Kiro Crew's per-call approval on for the app's MCP tools: confirming, cancelling, rerunning and the like need `user_confirmed: true`, which the Bot sets itself, so the app cannot check that you really agreed (see `SECURITY_NOTES.md` 1.2 in the app folder).

## Not supported in the pilot

The AgentCore runtime uses only the Multica agent's **instructions** (`CLAUDE.md` / `AGENTS.md`) and **model**:

- The model must be on the allow-list; otherwise the task fails right away with the message "This runtime only allows …" (launcher 0.1.4);
- The agent's **MCP configuration, skills, `custom_env` and `custom_args` never reach AgentCore**. Supporting them would mean sending the configuration (and possibly secrets) into AgentCore, which needs its own review.

## Tests

```
cd deploy/agentcore-bridge && python3 -m unittest tests.test_bridge tests.test_bridge_host tests.test_lint tests.test_provision tests.test_runner_and_params
```

`test_lint.py` runs `lint.sh` with fake cfn-lint, cfn-guard and shellcheck, and checks three things:
- It checks exactly those four templates and four scripts;
- A cfn-guard failure on any template makes the result a failure;
- When a tool, the rules file or `ec2-runner` is missing, it checks nothing and exits right away.

`test_runner_and_params.py` covers three things:

- Offline checks of the EC2 runner template: no inbound rules; least privilege; no PAT in the template; the device name is built from parameters;
- The parameter names match across the script's `PARAM_KEYS`, `provision.env.example`, this guide, and the app's generator (`ui/src/cfnGuide.ts`);
- After an app-generated parameter file is turned into stack parameters with the script's mapping, stack C and the runner stack accept it: every key exists, every required item is present, and `AllowedPattern`, `AllowedValues` and numeric ranges are all met.

`test_bridge_host.py` covers: fetching the PAT; writing the profile (0600, merging existing fields, not printing the PAT); finding the runtime by device name; a sharing plan that only adds and never removes; idempotence (a second run sends no PATCH); clear failures on registration timeout and on 401/403; a reproducible bundle. It also has offline template checks for stacks B and C: every reference resolves; no inbound rules; the roles have only the 8 actions listed above; no PAT in the templates; the device name is built from parameters; UserData is under 16 KB. The template checks read the templates with cfn-lint's own YAML parser (`tests/cfn_template.py`). With cfn-lint installed (`pip install cfn-lint==1.61.0`, the same one item 1 of "Pre-deployment checks" installs), they also run in the folder you copied out. Without cfn-lint the template checks are skipped, and the skip reason says what is missing. The "Security self-check" section of `ec2-runner/README.en.md` cites exactly these test cases, so install cfn-lint before you run them:

```
python3 -m pip install cfn-lint==1.61.0
cd agentcore-bridge && python3 -m unittest tests.test_bridge_host tests.test_runner_and_params
```

Criteria: `OK`, with no `skipped` (without node, the 3 test cases for "the generated parameter file is accepted by the templates" are skipped).

What is verified is **offline template checks + unit tests**. For the parts that depend on the host environment, such as `dnf` package names, the CloudWatch Agent configuration and `cfn-signal`, check them in your own environment against "Success criteria".
