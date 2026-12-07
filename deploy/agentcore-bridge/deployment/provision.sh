#!/bin/bash
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
# Reference provisioning script for a Multica runtime in your own AWS account: adapt it to your own needs.
# See ../HOW_IT_WORKS.md (AgentCore) and ../../ec2-runner/README.md (EC2 runner) for how the pieces fit.
#
#   PLATFORM=agentcore  stack A (artifact bucket) + b3 (owner PAT in Secrets Manager) + stack B (AgentCore Runtime)
#                       + stack C (bridge EC2); device agentcore-<DEPLOYMENT_NAME>-rt-<PURPOSE>
#   PLATFORM=ec2        stack A + b3 + the EC2 runner stack (../../ec2-runner/stack-runner.yaml);
#                       device ec2-<DEPLOYMENT_NAME>-rt-<PURPOSE>
#
# The files ship with the Agent Space app (apps/agent-space-multica/deploy/). Copy agentcore-bridge/ and ec2-runner/
# out of the app folder into a folder of your own (the App's wizard shows the command), and run everything there.
#
# Run it yourself, in your own terminal, with your own AWS profile (AWS_PROFILE in the parameter file). Every AWS
# write first shows what it will do and waits for you to type yes. Nothing here uses SSM, reads a credential file or
# prints the PAT. The App's "prepare a runtime" wizard generates the parameter file (JSON) for you.
#
# Usage (in that folder): bash agentcore-bridge/deployment/provision.sh <params.json|params.env> <step>
#   deploy   all writing steps in order (a, b3 if no PAT_SECRET_ARN yet, b for agentcore, c), then net
#   check    read-only: identity, subnet, routes, Multica SG, secret metadata, model regions, stack states
#   a        stack A + upload the runtime package and the host bundle                     (writes)
#   b3       after a: dedicated runtime-owner PAT into Secrets Manager                       (writes)
#   b        agentcore only: stack B, execution role + AgentCore Runtime                     (writes)
#   b4       nothing to run: the host's UserData installs the packages
#   c        the host stack: stack C (agentcore) or the runner stack (ec2)                    (writes)
#   net      print the Multica-side inbound rule for you to review and run yourself
#   verify   read-only: host stack, instance, host logs (registration and sharing)
#   cleanup  delete the stacks this script created (listed first; type yes)                   (writes)
# Parameters: provision.env.example (or the JSON the App generates; same keys). Facts the steps hand to each other
# (no secret) go to STATE_FILE.
set -euo pipefail
[ $# -eq 2 ] || { sed -n '2,30p' "$0"; exit 2; }
PARAMS="$1"; STEP="$2"
BRIDGE="$(cd "$(dirname "$0")/.." && pwd)"           # <deploy folder>/agentcore-bridge
BASE="$(cd "$BRIDGE/.." && pwd)"                     # the deploy folder: relative paths below start here
RUNNER_DIR="$BASE/ec2-runner"
# Every key the parameter file may set. The JSON loader refuses any other key, so a typo stops the script.
PARAM_KEYS="PLATFORM AWS_PROFILE REGION EXPECTED_ACCOUNT EXPECTED_CALLER_ARN OWNER_TAG DEPLOYMENT_NAME PURPOSE
EXPIRES_DAYS MULTICA_SERVER_URL MULTICA_APP_URL MULTICA_WORKSPACE_ID SHARED_WITH MODEL_ID FOUNDATION_MODEL_ID
VPC_ID SUBNET_ID VPC_DNS_CIDR MULTICA_API_SG_ID MULTICA_API_PORT INSTANCE_TYPE PAT_SECRET_NAME PAT_SECRET_ARN STATE_FILE"
case "$PARAMS" in
  *.json)
    ASSIGN=$(PARAM_KEYS="$PARAM_KEYS" python3 - "$PARAMS" <<'PY'
import json, os, re, shlex, sys
keys = set(os.environ["PARAM_KEYS"].split())
d = json.load(open(sys.argv[1]))
if not isinstance(d, dict):
    sys.exit("STOP: the parameter file must be one JSON object")
bad = sorted(set(d) - keys)
if bad:
    sys.exit(f"STOP: unknown keys in the parameter file: {bad}")
held = sorted(k for k, v in d.items() if re.search(r"<[^>]*>", str(v)))
if held:
    sys.exit(f"STOP: {sys.argv[1]} still has '<...>' placeholders ({', '.join(held)}); replace them with your own values")
for k, v in d.items():
    if not isinstance(v, (str, int)) or isinstance(v, bool):
        sys.exit(f"STOP: {k} must be a string")
    print(f"{k}={shlex.quote(str(v))}")
PY
) || exit 1
    eval "$ASSIGN";;
  *)
    # shellcheck disable=SC1090
    . "$PARAMS"
    if grep -Ev '^[[:space:]]*#' "$PARAMS" | sed -E 's/[[:space:]]+#.*$//' | grep -q '<[^>]*>'; then
      echo "STOP: $PARAMS still has '<...>' placeholders; replace them with your own values" >&2; exit 1
    fi;;
esac
PLATFORM="${PLATFORM:-agentcore}"
case "$PLATFORM" in agentcore|ec2) ;; *) echo "STOP: PLATFORM must be agentcore or ec2" >&2; exit 1;; esac
export AWS_PROFILE AWS_REGION="$REGION" AWS_DEFAULT_REGION="$REGION" AWS_PAGER=""
STATE_FILE="${STATE_FILE:-$BRIDGE/deployment/live/${PLATFORM}-${DEPLOYMENT_NAME}-${PURPOSE}.env}"
case "$STATE_FILE" in /*) ;; *) STATE_FILE="$BASE/$STATE_FILE";; esac
mkdir -p "$(dirname "$STATE_FILE")"; touch "$STATE_FILE"
# shellcheck disable=SC1090
. "$STATE_FILE"
# Integrity guard: step a rebuilds runtime.zip and refuses to upload it unless its sha256 equals the reviewed
# manifest (default: the one committed next to build_runtime_zip.py). After you change runtime/main.py or the SDK
# pin, review the new ZIP and regenerate the manifest; SKIP_RUNTIME_MANIFEST_CHECK=yes skips it explicitly.
REVIEWED_RUNTIME_MANIFEST="${REVIEWED_RUNTIME_MANIFEST:-$BRIDGE/runtime-zip-manifest.json}"
SKIP_RUNTIME_MANIFEST_CHECK="${SKIP_RUNTIME_MANIFEST_CHECK:-no}"

stop() { echo "STOP: $*" >&2; exit 1; }
save() {  # save KEY VALUE (non-secret facts only)
  grep -v "^$1=" "$STATE_FILE" > "$STATE_FILE.tmp" || true
  printf '%s=%q\n' "$1" "$2" >> "$STATE_FILE.tmp"; mv "$STATE_FILE.tmp" "$STATE_FILE"; eval "$1=\$2"
}
confirm() {
  local ans
  printf '\n>>> %s\n>>> Type yes to continue: ' "$1"; read -r ans || ans=""
  [ "$ans" = "yes" ] || stop "not confirmed"
}
gate() {  # gate <label>: the caller must be the expected account (and ARN, when set)
  local acct arn
  acct=$(aws sts get-caller-identity --query Account --output text) || stop "sts failed (aws sso login?)"
  arn=$(aws sts get-caller-identity --query Arn --output text)
  echo "[$1] caller $arn"
  [ "$acct" = "$EXPECTED_ACCOUNT" ] || stop "account $acct is not EXPECTED_ACCOUNT $EXPECTED_ACCOUNT"
  [ -z "${EXPECTED_CALLER_ARN:-}" ] || [ "$arn" = "$EXPECTED_CALLER_ARN" ] || stop "caller is not EXPECTED_CALLER_ARN"
}
whoami_confirm() {  # first thing deploy and cleanup do: show who you are and wait for yes
  echo "== who you are (aws sts get-caller-identity, profile ${AWS_PROFILE:-default}, region $REGION)"
  aws sts get-caller-identity --output table || stop "sts failed (aws sso login?)"
  gate "$1"
  confirm "Is this the account and role you want to use for '$1'?"
}
need() { for v in "$@"; do [ -n "${!v:-}" ] || stop "$v is empty (params file or an earlier step)"; done; }
# The host is another machine in your VPC: it must reach Multica at an address of its own, never a loopback one
# (an SSM port forward to 127.0.0.1 only works on the machine that opened it).
server_url_ok() {
  [[ "$MULTICA_SERVER_URL" =~ ^https?://([^/:]+|\[[^]]+\])(:[0-9]+)?(/.*)?$ ]] || stop "MULTICA_SERVER_URL must be http(s)://<host>[:port]"
  local host="${BASH_REMATCH[1]}"
  case "$host" in
    localhost|localhost.*|127.*|0.0.0.0|\[::1\]|\[::\])
      stop "MULTICA_SERVER_URL $MULTICA_SERVER_URL is a loopback address: the runtime host cannot reach it. Use an address the host's subnet can reach, e.g. the HTTPS address of a Multica control plane in public mode (https://<DomainName>), or an internal load balancer";;
  esac
}
# deploy checks everything a, b3, b and c will need before anything is written to AWS.
preflight() {
  need VPC_ID SUBNET_ID VPC_DNS_CIDR MODEL_ID FOUNDATION_MODEL_ID MULTICA_SERVER_URL MULTICA_WORKSPACE_ID
  [ -n "${PAT_SECRET_ARN:-}" ] || need PAT_SECRET_NAME
  server_url_ok
}
sha256() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi; }
stack_status() { aws cloudformation describe-stacks --stack-name "$1" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo NONE; }
stack_out() { aws cloudformation describe-stacks --stack-name "$1" --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue" --output text; }
tags() {
  echo "Key=Project,Value=agent-space-x Key=Owner,Value=$OWNER_TAG Key=Purpose,Value=$PLATFORM-runtime" \
       "Key=DeploymentId,Value=$DEPLOYMENT_ID Key=DeploymentName,Value=$DEPLOYMENT_NAME Key=ExpiresAt,Value=$EXPIRES_AT" \
       "Key=CreatedBy,Value=asx-provision"
}
# deploy_stack <stack> <template> <params.json> <what>: create a preview-only change set (it creates no resource),
# show it, yes, execute, wait. On anything but yes the preview change set is deleted again and nothing is executed.
# A new stack whose preview was declined stays in REVIEW_IN_PROGRESS with no resources; the next run creates a new
# preview on it (CREATE again), or the user removes it with the command printed below.
deploy_stack() {
  local stack="$1" template="$2" params="$3" what="$4" type cs status ans
  status="$(stack_status "$stack")"
  case "$status" in
    NONE|REVIEW_IN_PROGRESS) type=CREATE;;
    CREATE_COMPLETE|UPDATE_COMPLETE|UPDATE_ROLLBACK_COMPLETE) type=UPDATE;;
    *) stop "stack $stack is $status; a rolled-back or failed stack must be deleted first (DEPLOY.md \"回滚和删除\", or the cleanup step)";;
  esac
  cs="asx-$(date -u +%H%M%S)"
  # shellcheck disable=SC2046
  aws cloudformation create-change-set --stack-name "$stack" --change-set-name "$cs" --change-set-type "$type" \
    --capabilities CAPABILITY_NAMED_IAM --template-body "file://$template" --parameters "file://$params" \
    --tags $(tags) --output text >/dev/null
  if ! aws cloudformation wait change-set-create-complete --stack-name "$stack" --change-set-name "$cs"; then
    aws cloudformation describe-change-set --stack-name "$stack" --change-set-name "$cs" --query StatusReason --output text
    stop "change set failed (no changes, or an invalid parameter)"
  fi
  aws cloudformation describe-change-set --stack-name "$stack" --change-set-name "$cs" \
    --query 'Changes[].ResourceChange.{Action:Action,Type:ResourceType,Id:LogicalResourceId,Replace:Replacement}' --output table
  echo "(This is a preview-only change set: nothing has been created or changed yet.)"
  printf '\n>>> %s\n>>> Type yes to continue: ' "$type stack $stack: $what"; read -r ans || ans=""
  if [ "$ans" != "yes" ]; then
    aws cloudformation delete-change-set --stack-name "$stack" --change-set-name "$cs" \
      && echo "Not confirmed: the preview change set $cs was deleted; nothing was executed."
    if [ "$type" = CREATE ]; then
      echo "Stack $stack now exists in REVIEW_IN_PROGRESS with no resources. Rerunning this step reuses it."
      echo "To remove it instead, review and run yourself:  aws cloudformation delete-stack --stack-name $stack"
    fi
    exit 1
  fi
  gate "before-write $stack"
  aws cloudformation execute-change-set --stack-name "$stack" --change-set-name "$cs"
  echo "waiting for $stack ..."
  if ! aws cloudformation wait "stack-$(echo "$type" | tr '[:upper:]' '[:lower:]')-complete" --stack-name "$stack"; then
    aws cloudformation describe-stack-events --stack-name "$stack" --max-items 20 \
      --query 'StackEvents[].[LogicalResourceId,ResourceStatus,ResourceStatusReason]' --output text
    stop "stack $stack did not complete"
  fi
  echo "$stack: $(stack_status "$stack")"
}
params_json() {  # params_json <out> KEY=VALUE ...
  local out="$1"; shift
  python3 - "$out" "$@" <<'PY'
import json, sys
out, *pairs = sys.argv[1:]
json.dump([{"ParameterKey": k, "ParameterValue": v} for k, v in (p.split("=", 1) for p in pairs)], open(out, "w"), indent=1)
PY
}

# Names fixed once per deployment.
need DEPLOYMENT_NAME PURPOSE REGION EXPECTED_ACCOUNT OWNER_TAG
[[ "$DEPLOYMENT_NAME" =~ ^[a-z0-9]([a-z0-9-]{0,18}[a-z0-9])?$ ]] || stop "DEPLOYMENT_NAME must be [a-z0-9-], 1-20 chars"
[[ "$PURPOSE" =~ ^[a-z0-9]([a-z0-9-]{0,18}[a-z0-9])?$ ]] || stop "PURPOSE must be [a-z0-9-], 1-20 chars"
# DEPLOYMENT_ID, RUNTIME_NAME and EXPIRES_AT are fixed by the first writing step, a (deploy runs it first), so
# EXPIRES_AT counts from the day the stacks are created, not from a read-only check run days earlier.
if [ -z "${DEPLOYMENT_ID:-}" ]; then
  case "$STEP" in
    a)
      UTC=$(date -u +%Y%m%dt%H%Mz)
      save DEPLOYMENT_ID "asx-acd-$UTC"
      save RUNTIME_NAME "asx_acd_$UTC"
      save EXPIRES_AT "$(python3 -c 'import datetime as d,sys;print((d.datetime.now(d.timezone.utc)+d.timedelta(days=int(sys.argv[1]))).strftime("%Y-%m-%dT%H:%M:%SZ"))' "${EXPIRES_DAYS:-30}")";;
    deploy|check|b4) ;;  # deploy fixes them through its a step; check and b4 need none
    *) stop "no deployment yet in ${STATE_FILE#"$BASE"/}: run a (or deploy) first";;
  esac
fi
DEPLOYMENT_ID="${DEPLOYMENT_ID:-}"  # still empty only for check, b4 and deploy's own process (its steps reload it)
STACK_A="$DEPLOYMENT_ID-art"; STACK_B="$DEPLOYMENT_ID-rt"
if [ "$PLATFORM" = ec2 ]; then
  DEVICE_NAME="ec2-$DEPLOYMENT_NAME-rt-$PURPOSE"; STACK_C="$DEPLOYMENT_ID-runner"; KIND=runner; SG_OUTPUT=SecurityGroupId
  HOST_STACKS="$STACK_C $STACK_A"
else
  DEVICE_NAME="agentcore-$DEPLOYMENT_NAME-rt-$PURPOSE"; STACK_C="$DEPLOYMENT_ID-bridge"; KIND=bridge; SG_OUTPUT=BridgeSecurityGroupId
  HOST_STACKS="$STACK_C $STACK_B $STACK_A"
fi
HOST_SG_ID="${HOST_SG_ID:-${BRIDGE_SG_ID:-}}"; HOST_INSTANCE_ID="${HOST_INSTANCE_ID:-${BRIDGE_INSTANCE_ID:-}}"
echo "platform $PLATFORM  deployment ${DEPLOYMENT_ID:-(not yet: step a sets it)}  device $DEVICE_NAME  region $REGION  state ${STATE_FILE#"$BASE"/}"

case "$STEP" in
deploy)
  # The same as running a, b3 (when there is no PAT_SECRET_ARN yet), b (agentcore only), c and net one by one.
  preflight
  whoami_confirm deploy
  bash "$0" "$PARAMS" a
  if [ -z "${PAT_SECRET_ARN:-}" ]; then bash "$0" "$PARAMS" b3; fi
  if [ "$PLATFORM" = agentcore ]; then bash "$0" "$PARAMS" b; fi
  bash "$0" "$PARAMS" c
  bash "$0" "$PARAMS" net
  echo "Next: follow what net printed above, then run: bash $0 $PARAMS verify"
  ;;

check)
  echo "== who you are (aws sts get-caller-identity, profile ${AWS_PROFILE:-default}, region $REGION)"
  aws sts get-caller-identity --output table || stop "sts failed (aws sso login?)"
  gate check
  need VPC_ID SUBNET_ID MODEL_ID
  [ -z "${MULTICA_SERVER_URL:-}" ] || server_url_ok
  aws ec2 describe-subnets --subnet-ids "$SUBNET_ID" \
    --query 'Subnets[0].{vpc:VpcId,az:AvailabilityZone,cidr:CidrBlock,publicIpOnLaunch:MapPublicIpOnLaunch}' --output table
  [ "$(aws ec2 describe-subnets --subnet-ids "$SUBNET_ID" --query 'Subnets[0].VpcId' --output text)" = "$VPC_ID" ] \
    || stop "SUBNET_ID is not in VPC_ID"
  # The Amazon-provided DNS resolver is the VPC's primary CIDR base address plus two.
  dns=$(python3 -c 'import ipaddress,sys;print(f"{ipaddress.ip_network(sys.argv[1]).network_address+2}/32")' \
        "$(aws ec2 describe-vpcs --vpc-ids "$VPC_ID" --query 'Vpcs[0].CidrBlock' --output text)")
  echo "VPC DNS resolver: $dns  (VPC_DNS_CIDR is ${VPC_DNS_CIDR:-empty})"
  [ -z "${VPC_DNS_CIDR:-}" ] || [ "$VPC_DNS_CIDR" = "$dns" ] || echo "WARN: VPC_DNS_CIDR should be $dns"
  echo "routes of the subnet (expect 0.0.0.0/0 -> a NAT gateway):"
  aws ec2 describe-route-tables --filters "Name=association.subnet-id,Values=$SUBNET_ID" \
    --query 'RouteTables[].Routes[].[DestinationCidrBlock,NatGatewayId,GatewayId]' --output text
  if [ -n "${MULTICA_API_SG_ID:-}" ]; then
    aws ec2 describe-security-groups --group-ids "$MULTICA_API_SG_ID" \
      --query 'SecurityGroups[0].{id:GroupId,name:GroupName,vpc:VpcId}' --output table
  else
    echo "WARN: MULTICA_API_SG_ID is empty: the host then needs to reach MULTICA_SERVER_URL over HTTPS 443."
  fi
  if [ -n "${PAT_SECRET_ARN:-}" ]; then
    aws secretsmanager describe-secret --secret-id "$PAT_SECRET_ARN" \
      --query '{name:Name,kms:KmsKeyId,lastChanged:LastChangedDate}' --output table   # metadata only, never the value
  fi
  echo "inference profile $MODEL_ID routes to these regions (the role allows FOUNDATION_MODEL_ID in all of them,"
  echo "only through this profile; nothing to fill in):"
  aws bedrock get-inference-profile --inference-profile-identifier "$MODEL_ID" \
    --query 'models[].modelArn' --output text | tr '\t' '\n' | sed -E 's#arn:[^:]+:bedrock:([^:]+):.*#  \1#'  # any partition
  if [ -z "${DEPLOYMENT_ID:-}" ]; then
    echo "no deployment yet: step a (or deploy) fixes DEPLOYMENT_ID and EXPIRES_AT (that day + ${EXPIRES_DAYS:-30} days)"
  else
    for s in $HOST_STACKS; do echo "stack $s: $(stack_status "$s")"; done
  fi
  ;;

a)
  gate a
  WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
  objects="$KIND-bundle.tgz"
  if [ "$PLATFORM" = agentcore ]; then
    objects="runtime.zip $objects"
    echo "== build runtime.zip (reproducible) and compare with the reviewed manifest"
    python3 "$BRIDGE/build_runtime_zip.py" --work-dir "$WORK" --manifest "$WORK/manifest.json" >/dev/null
    GOT=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["zip"]["sha256"])' "$WORK/manifest.json")
    ZIP_B64=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["zip"]["sha256_b64"])' "$WORK/manifest.json")
    echo "runtime.zip sha256 built=$GOT"
    if [ "$SKIP_RUNTIME_MANIFEST_CHECK" = yes ]; then
      echo "WARN: SKIP_RUNTIME_MANIFEST_CHECK=yes: the rebuilt runtime.zip is NOT compared with a reviewed manifest."
    else
      [ -f "$REVIEWED_RUNTIME_MANIFEST" ] || stop "no reviewed manifest at $REVIEWED_RUNTIME_MANIFEST (set REVIEWED_RUNTIME_MANIFEST)"
      WANT=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["zip"]["sha256"])' "$REVIEWED_RUNTIME_MANIFEST")
      echo "runtime.zip sha256 reviewed=$WANT (${REVIEWED_RUNTIME_MANIFEST#"$BASE"/})"
      if [ "$WANT" != "$GOT" ]; then
        echo "The rebuilt runtime.zip differs from the reviewed manifest. Compare the two manifests field by field"
        echo "(main_py_sha256, sdk.wheel.sha256, claude_binary.sha256): $WORK/manifest.json vs $REVIEWED_RUNTIME_MANIFEST."
        echo "If the change is intended, review it and commit the regenerated manifest; to skip this check once,"
        echo "rerun with SKIP_RUNTIME_MANIFEST_CHECK=yes."
        trap - EXIT   # keep $WORK so the new manifest can be inspected
        stop "rebuilt runtime.zip differs from the reviewed manifest"
      fi
    fi
  fi
  echo "== build $KIND-bundle.tgz"
  python3 "$BRIDGE/build_bridge_bundle.py" --kind "$KIND" --out "$WORK/$KIND-bundle.tgz" | tee "$WORK/bundle.json"
  BUNDLE_SHA=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["sha256"])' "$WORK/bundle.json")
  BUNDLE_B64=$(python3 -c 'import base64,sys;print(base64.b64encode(bytes.fromhex(sys.argv[1])).decode())' "$BUNDLE_SHA")
  params_json "$WORK/a.json" DeploymentId="$DEPLOYMENT_ID" ExpiresAt="$EXPIRES_AT"
  if case "$(stack_status "$STACK_A")" in NONE|REVIEW_IN_PROGRESS) true;; *) false;; esac; then
    deploy_stack "$STACK_A" "$BRIDGE/deployment/stack-a-artifacts.yaml" "$WORK/a.json" \
      "one private, versioned, SSE-S3, TLS-only S3 bucket"
  fi
  save ARTIFACT_BUCKET "$(stack_out "$STACK_A" BucketName)"
  for obj in $objects; do
    if [ "$obj" = runtime.zip ]; then sum="$ZIP_B64"; else sum="$BUNDLE_B64"; fi
    body="$WORK/$obj"
    confirm "upload $obj ($(du -h "$body" | cut -f1)) to s3://$ARTIFACT_BUCKET/$DEPLOYMENT_ID/$obj"
    gate "before-upload $obj"
    ver=$(aws s3api put-object --bucket "$ARTIFACT_BUCKET" --key "$DEPLOYMENT_ID/$obj" --body "$body" \
          --checksum-algorithm SHA256 --checksum-sha256 "$sum" --expected-bucket-owner "$EXPECTED_ACCOUNT" \
          --query VersionId --output text)
    if [ "$obj" = runtime.zip ]; then save ARTIFACT_VERSION_ID "$ver"; else save BUNDLE_VERSION_ID "$ver"; save BUNDLE_SHA256 "$BUNDLE_SHA"; fi
  done
  echo "Done: bucket $ARTIFACT_BUCKET, $KIND-bundle.tgz $BUNDLE_VERSION_ID"
  ;;

b3)
  # V1: a dedicated, low-privilege Multica member account owns the runtime. Create that account and its PAT in the
  # Multica web UI first. The PAT goes from your keyboard to Secrets Manager through a 0600 temp file: not in argv,
  # not in shell history, not on screen.
  gate b3
  if [ -n "${PAT_SECRET_ARN:-}" ]; then
    echo "PAT_SECRET_ARN is set: $PAT_SECRET_ARN"
    mode=rotate
  else
    need PAT_SECRET_NAME
    mode=create
  fi
  printf 'Paste the dedicated runtime-owner PAT (mul_..., input hidden): '; read -rs PAT; echo
  case "$PAT" in mul_*) ;; *) unset PAT; stop "that is not a Multica PAT (mul_...)";; esac
  # The PAT file: a private mktemp -d directory (0700), the file created under umask 077 (0600), and removed on
  # every way out: normal end, error (set -e / stop) and Ctrl-C or kill (INT / TERM exit through the EXIT trap).
  TMPD=$(mktemp -d); chmod 0700 "$TMPD"
  trap 'rm -rf "$TMPD"' EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  ( umask 077; printf '%s' "$PAT" > "$TMPD/pat" ); unset PAT
  echo "PAT sha256 prefix: $(sha256 "$TMPD/pat" | cut -c1-12)"
  if [ "$mode" = create ]; then
    confirm "create secret $PAT_SECRET_NAME (default aws/secretsmanager key) holding this PAT"
    gate before-write-b3
    arn=$(aws secretsmanager create-secret --name "$PAT_SECRET_NAME" \
          --description "Multica PAT of the dedicated runtime owner for $DEVICE_NAME" \
          --secret-string "file://$TMPD/pat" --tags "Key=Project,Value=agent-space-x" "Key=DeploymentId,Value=$DEPLOYMENT_ID" \
          --query ARN --output text)
    save PAT_SECRET_ARN "$arn"
    echo "Set PAT_SECRET_ARN=$arn in your params file as well."
  else
    confirm "put a new value into $PAT_SECRET_ARN (the host picks it up on its next daemon restart or reboot)"
    gate before-write-b3
    aws secretsmanager put-secret-value --secret-id "$PAT_SECRET_ARN" --secret-string "file://$TMPD/pat" \
      --query VersionId --output text
  fi
  ;;

b)
  [ "$PLATFORM" = agentcore ] || stop "step b (AgentCore Runtime) is only for PLATFORM=agentcore; the EC2 runner goes a -> b3 -> c"
  gate b
  need DEPLOYMENT_ID RUNTIME_NAME EXPIRES_AT ARTIFACT_BUCKET ARTIFACT_VERSION_ID MODEL_ID FOUNDATION_MODEL_ID
  WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
  params_json "$WORK/b.json" DeploymentId="$DEPLOYMENT_ID" RuntimeName="$RUNTIME_NAME" ExpiresAt="$EXPIRES_AT" \
    ArtifactBucket="$ARTIFACT_BUCKET" ArtifactVersionId="$ARTIFACT_VERSION_ID" BridgeRoleName="" \
    ModelId="$MODEL_ID" FoundationModelId="$FOUNDATION_MODEL_ID"
  echo "IAM: ExecutionRole (S3 GetObject on one key, logs on one prefix, Bedrock invoke on one inference profile)."
  echo "BridgeRoleName is empty: no policy on any existing instance role (the bridge EC2 in stack C has its own)."
  deploy_stack "$STACK_B" "$BRIDGE/deployment/stack-b-runtime.yaml" "$WORK/b.json" \
    "AgentCore Runtime $RUNTIME_NAME (model $MODEL_ID) and its execution role"
  [ "$(stack_out "$STACK_B" RuntimeStatus)" = READY ] || stop "runtime status is $(stack_out "$STACK_B" RuntimeStatus), not READY"
  save RUNTIME_ARN "$(stack_out "$STACK_B" RuntimeArn)"
  echo "Done: runtime $RUNTIME_ARN READY"
  ;;

b4)
  echo "B4 (python3 venv/pip on the host) is part of the host stack now: its install script runs"
  echo "  dnf install python3.11 python3.11-pip git amazon-cloudwatch-agent logrotate"
  echo "from the instance UserData. Nothing to run here."
  ;;

c)
  gate c
  need ARTIFACT_BUCKET BUNDLE_VERSION_ID BUNDLE_SHA256 PAT_SECRET_ARN MULTICA_SERVER_URL MULTICA_WORKSPACE_ID \
       VPC_ID SUBNET_ID VPC_DNS_CIDR MODEL_ID
  server_url_ok
  WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
  if [ "$PLATFORM" = ec2 ]; then
    need FOUNDATION_MODEL_ID
    params_json "$WORK/c.json" DeploymentId="$DEPLOYMENT_ID" DeploymentName="$DEPLOYMENT_NAME" Purpose="$PURPOSE" \
      ExpiresAt="$EXPIRES_AT" MulticaServerUrl="$MULTICA_SERVER_URL" MulticaAppUrl="${MULTICA_APP_URL:-}" \
      MulticaWorkspaceId="$MULTICA_WORKSPACE_ID" OwnerPatSecretArn="$PAT_SECRET_ARN" SharedWith="${SHARED_WITH:-none}" \
      ModelId="$MODEL_ID" FoundationModelId="$FOUNDATION_MODEL_ID" \
      Region="$REGION" ArtifactBucket="$ARTIFACT_BUCKET" RunnerBundleKey="$DEPLOYMENT_ID/runner-bundle.tgz" \
      RunnerBundleVersionId="$BUNDLE_VERSION_ID" RunnerBundleSha256="$BUNDLE_SHA256" VpcId="$VPC_ID" SubnetId="$SUBNET_ID" \
      VpcDnsCidr="$VPC_DNS_CIDR" MulticaApiSecurityGroupId="${MULTICA_API_SG_ID:-}" \
      MulticaApiPort="${MULTICA_API_PORT:-80}" InstanceType="${INSTANCE_TYPE:-t3.medium}"
    echo "EC2 runner: no inbound port, no public IP, no SSM. Role: GetSecretValue on $PAT_SECRET_ARN only; Bedrock"
    echo "invoke on $MODEL_ID only (and its foundation model only through it); its own log group; the bundle object."
    template="$RUNNER_DIR/stack-runner.yaml"; what="EC2 runner $DEVICE_NAME"
  else
    need RUNTIME_ARN
    params_json "$WORK/c.json" DeploymentId="$DEPLOYMENT_ID" DeploymentName="$DEPLOYMENT_NAME" Purpose="$PURPOSE" \
      ExpiresAt="$EXPIRES_AT" MulticaServerUrl="$MULTICA_SERVER_URL" MulticaAppUrl="${MULTICA_APP_URL:-}" \
      MulticaWorkspaceId="$MULTICA_WORKSPACE_ID" OwnerPatSecretArn="$PAT_SECRET_ARN" SharedWith="${SHARED_WITH:-none}" \
      AllowedModels="$MODEL_ID" Region="$REGION" RuntimeArn="$RUNTIME_ARN" ArtifactBucket="$ARTIFACT_BUCKET" \
      BridgeBundleKey="$DEPLOYMENT_ID/bridge-bundle.tgz" BridgeBundleVersionId="$BUNDLE_VERSION_ID" \
      BridgeBundleSha256="$BUNDLE_SHA256" VpcId="$VPC_ID" SubnetId="$SUBNET_ID" VpcDnsCidr="$VPC_DNS_CIDR" \
      MulticaApiSecurityGroupId="${MULTICA_API_SG_ID:-}" MulticaApiPort="${MULTICA_API_PORT:-80}" \
      InstanceType="${INSTANCE_TYPE:-t3.small}"
    echo "Bridge EC2: no inbound port, no public IP, no SSM. Role: GetSecretValue on $PAT_SECRET_ARN only;"
    echo "Invoke/StopRuntimeSession on $RUNTIME_ARN only; its own log group; GetObject on the bundle object only."
    template="$BRIDGE/deployment/stack-c-bridge.yaml"; what="bridge EC2 $DEVICE_NAME"
  fi
  echo "Device name: $DEVICE_NAME   shared_with: ${SHARED_WITH:-none}"
  deploy_stack "$STACK_C" "$template" "$WORK/c.json" "$what"
  save HOST_SG_ID "$(stack_out "$STACK_C" "$SG_OUTPUT")"
  save HOST_INSTANCE_ID "$(stack_out "$STACK_C" InstanceId)"
  save LOG_GROUP "$(stack_out "$STACK_C" LogGroupName)"
  echo "Done: instance $HOST_INSTANCE_ID, SG $HOST_SG_ID. Next: '$0 $PARAMS net', then '$0 $PARAMS verify'."
  ;;

net)
  need HOST_SG_ID
  echo "The host reaches Multica at $MULTICA_SERVER_URL. This script does not change the Multica side."
  if [ -n "${MULTICA_API_SG_ID:-}" ]; then
    echo "Review, then run yourself if it is right (one inbound rule on $MULTICA_API_SG_ID, from the host SG only):"
    echo
    echo "  aws ec2 authorize-security-group-ingress --profile ${AWS_PROFILE:-<profile>} --region $REGION --group-id $MULTICA_API_SG_ID \\"
    echo "    --ip-permissions 'IpProtocol=tcp,FromPort=${MULTICA_API_PORT:-80},ToPort=${MULTICA_API_PORT:-80},UserIdGroupPairs=[{GroupId=$HOST_SG_ID,Description=asx-$PLATFORM-$DEPLOYMENT_NAME-$PURPOSE}]'"
    echo
    echo "To undo later: the same command with revoke-security-group-ingress."
    echo "Until the rule exists the daemon on the host cannot register: systemd restarts it once a minute and gives up"
    echo "after 10 failed starts (StartLimitBurst=10 in 30 minutes), so about 10 minutes after the host booted. If you"
    echo "add the rule later than that, reboot the host once afterwards (it has no SSM and no login; a reboot starts"
    echo "the daemon again):"
    echo
    echo "  aws ec2 reboot-instances --profile ${AWS_PROFILE:-<profile>} --region $REGION --instance-ids ${HOST_INSTANCE_ID:-<HOST_INSTANCE_ID>}"
  else
    echo "MULTICA_API_SG_ID is empty: the host goes out over HTTPS 443 to an HTTPS entry in front of Multica (for"
    echo "example the ALB of a Multica control plane in public mode). No inbound rule and no reboot is needed."
    # Read-only: the NAT gateway on SUBNET_ID's default route, and its public IP (what the entry's WAF sees).
    need SUBNET_ID
    nat=$(aws ec2 describe-route-tables --filters "Name=association.subnet-id,Values=$SUBNET_ID" \
          --query "RouteTables[].Routes[?DestinationCidrBlock=='0.0.0.0/0'].NatGatewayId" --output text 2>/dev/null || true)
    ip=""
    [ -z "$nat" ] || [ "$nat" = None ] || ip=$(aws ec2 describe-nat-gateways --nat-gateway-ids "$nat" \
          --query 'NatGateways[0].NatGatewayAddresses[0].PublicIp' --output text 2>/dev/null || true)
    echo
    echo "If that entry has a WAF allowlist (a control plane's AllowedCidrs), this host's traffic comes from its NAT"
    echo "gateway, so add that public IP as a /32:"
    if [ -n "$ip" ] && [ "$ip" != None ]; then
      echo "  NAT gateway $nat of $SUBNET_ID, public IP $ip  ->  add $ip/32 to AllowedCidrs"
    else
      echo "  (no NAT gateway found on an explicit route table of $SUBNET_ID: look it up in the VPC console, then add <ip>/32)"
    fi
    echo "For the Multica control plane from this app: put it in AllowedCidrs (comma-separated) in its parameter file"
    echo "(~/multica-control-plane/multica-params.json) and run its deploy again there (it asks for yes before the update):"
    echo "  bash multica-cp.sh multica-params.json deploy --profile ${AWS_PROFILE:-<profile>} --region <its region>"
    echo "A host in the control plane's own VPC (its VpcId / PrivateSubnetId outputs) goes out through that stack's"
    echo "NAT gateway: then the address is its NatPublicIp output."
  fi
  ;;

verify)
  gate verify
  need HOST_INSTANCE_ID LOG_GROUP
  echo "stack $STACK_C: $(stack_status "$STACK_C")   instance $HOST_INSTANCE_ID"
  aws ec2 describe-instance-status --instance-ids "$HOST_INSTANCE_ID" --include-all-instances \
    --query 'InstanceStatuses[0].{state:InstanceState.Name,system:SystemStatus.Status,instance:InstanceStatus.Status}' --output table
  for s in bootstrap share daemon; do
    echo "== $s (last 30 lines, CloudWatch $LOG_GROUP)"
    aws logs tail "$LOG_GROUP" --log-stream-names "$HOST_INSTANCE_ID/$s" --since 2h --format short 2>/dev/null | tail -30 \
      || echo "(no $s stream yet)"
  done
  echo
  echo "Success looks like: bootstrap 'bootstrap done'; share 'shared runtime <id>' or 'nothing to change';"
  echo "and in Multica (Runtimes page, or the App's 'prepare a runtime' wizard): 'Claude ($DEVICE_NAME)' online."
  echo
  echo "No log streams at all: the bootstrap failed before the CloudWatch agent was installed. Read the boot console:"
  echo "  aws ec2 get-console-output --profile ${AWS_PROFILE:-<profile>} --region $REGION --instance-id $HOST_INSTANCE_ID --latest --output text"
  echo "daemon keeps retrying 'cannot reach' Multica: see 'net' (the inbound rule, then one reboot of the host):"
  echo "  aws ec2 reboot-instances --profile ${AWS_PROFILE:-<profile>} --region $REGION --instance-ids $HOST_INSTANCE_ID"
  ;;

cleanup)
  # Deletes only the stacks this script created for this DEPLOYMENT_ID (each one is checked for the CreatedBy and
  # DeploymentId tags first), newest first. Retained resources are listed with the commands to remove them; the
  # script never runs those itself.
  whoami_confirm cleanup
  doomed=""
  echo "== stacks this script created for $DEPLOYMENT_ID ($PLATFORM)"
  for s in $HOST_STACKS; do
    st="$(stack_status "$s")"
    [ "$st" = NONE ] && { echo "  $s: not found (nothing to delete)"; continue; }
    owner=$(aws cloudformation describe-stacks --stack-name "$s" \
      --query "Stacks[0].Tags[?Key=='CreatedBy'||Key=='DeploymentId'].Value" --output text | tr '\t' ' ')
    if ! { [[ " $owner " == *" asx-provision "* ]] && [[ " $owner " == *" $DEPLOYMENT_ID "* ]]; }; then
      echo "  $s: $st, NOT tagged CreatedBy=asx-provision DeploymentId=$DEPLOYMENT_ID: skipped"; continue
    fi
    echo "  $s: $st (will be deleted)"
    doomed="$doomed $s"
  done
  [ -n "$doomed" ] || { echo "Nothing to delete."; exit 0; }
  for s in $doomed; do
    echo "== resources in $s (deleted with it, except those marked Retain below)"
    aws cloudformation describe-stack-resources --stack-name "$s" \
      --query 'StackResources[].[LogicalResourceId,ResourceType,PhysicalResourceId]' --output table
  done
  echo "== kept after the stacks are gone (DeletionPolicy Retain, or not created by a stack):"
  echo "  S3 bucket ${ARTIFACT_BUCKET:-<from stack A>}: empty and delete it yourself if you no longer need it"
  echo "  log groups <stack>-LogGroup-<suffix>: expire after their retention, or: aws logs delete-log-group --log-group-name <name>"
  [ -n "${PAT_SECRET_ARN:-}" ] && echo "  secret $PAT_SECRET_ARN: aws secretsmanager delete-secret --secret-id $PAT_SECRET_ARN (and revoke the PAT in Multica)"
  [ -n "${HOST_SG_ID:-}" ] && [ -n "${MULTICA_API_SG_ID:-}" ] && echo "  the Multica-side inbound rule you added: revoke-security-group-ingress on $MULTICA_API_SG_ID"
  confirm "Delete these stacks:$doomed"
  for s in $doomed; do
    gate "before-delete $s"
    aws cloudformation delete-stack --stack-name "$s"
    echo "waiting for $s to be deleted ..."
    aws cloudformation wait stack-delete-complete --stack-name "$s" || stop "stack $s was not deleted; see its events"
    echo "  $s: deleted"
  done
  echo "Done. The state file ${STATE_FILE#"$BASE"/} still holds this deployment's ids; remove it when you are finished."
  ;;

*) stop "unknown step $STEP (deploy | check | a | b3 | b | b4 | c | net | verify | cleanup)";;
esac
