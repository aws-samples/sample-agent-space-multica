#!/usr/bin/env bash
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
# Deploy, verify or clean up the Multica control plane in YOUR AWS account with YOUR profile.
#
#   bash multica-cp.sh <params.json> deploy  --profile <name> --region <region>
#   bash multica-cp.sh <params.json> verify  --profile <name> --region <region>
#   bash multica-cp.sh <params.json> cleanup --profile <name> --region <region>
#
# <params.json> is a CloudFormation parameter file (what the Agent Space guide generates, or params.*.example.json).
# Every command first shows the account the profile points at and waits for you to type yes. cleanup deletes only a
# stack this script created (stack tag asx:created-by=multica-cp.sh) and lists what goes before asking.
set -euo pipefail

HERE=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
TEMPLATE="$HERE/template.yaml"
MARK_KEY="asx:created-by"
MARK_VALUE="multica-cp.sh"

die() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
say() { printf '\n== %s\n' "$*"; }
ok() { printf '  OK   %s\n' "$*"; }
bad() { printf '  FAIL %s\n' "$*"; FAILED=$((FAILED + 1)); }

[ $# -ge 2 ] || die "usage: bash multica-cp.sh <params.json> deploy|verify|cleanup --profile <name> --region <region>"
PARAMS=$1; ACTION=$2; shift 2
PROFILE=''; REGION=''
while [ $# -gt 0 ]; do
  case "$1" in
    --profile) PROFILE=${2:-}; shift 2 ;;
    --region) REGION=${2:-}; shift 2 ;;
    *) die "unknown argument: $1" ;;
  esac
done
[ -n "$PROFILE" ] || die "--profile is required: the script never uses default credentials"
[ -n "$REGION" ] || die "--region is required"
[ -f "$PARAMS" ] || die "parameter file not found: $PARAMS"
case "$ACTION" in deploy|verify|cleanup) ;; *) die "action must be deploy, verify or cleanup" ;; esac
for tool in aws python3 curl; do command -v "$tool" >/dev/null || die "$tool is not installed"; done

AWS=(aws --profile "$PROFILE" --region "$REGION")
param() { python3 -c 'import json,sys
for p in json.load(open(sys.argv[1])):
    if p["ParameterKey"] == sys.argv[2]: print(p["ParameterValue"]); break' "$PARAMS" "$1"; }
NAME=$(param DeploymentName)
MODE=$(param ExposureMode); MODE=${MODE:-private}
EMAIL=$(param AdminEmail)
SMTP=$(param SmtpHost)
[ -n "$NAME" ] || die "DeploymentName is missing from $PARAMS"
[ -n "$EMAIL" ] || die "AdminEmail is missing from $PARAMS"
# The template's AllowedPattern for AdminEmail, checked here too: CloudFormation checks it only at deploy, and verify
# puts EMAIL into a shell command that runs as root on the instance. No quote, backslash, $, backtick or newline
# passes. A test compares this with template.yaml.
EMAIL_PATTERN='^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
[[ "$EMAIL" =~ $EMAIL_PATTERN ]] || die "AdminEmail in $PARAMS does not match the template's AllowedPattern (lowercase letters, digits and ._%+- only; uppercase is refused too, so write the address in lowercase, e.g. admin@example.com)"
STACK="multica-$NAME"

confirm() {
  printf '%s\nType yes to continue: ' "$1"
  local answer=''
  read -r answer
  [ "$answer" = yes ] || die "not confirmed; nothing was changed"
}

say "Who am I (aws sts get-caller-identity --profile $PROFILE)"
IDENTITY=$("${AWS[@]}" sts get-caller-identity --output json) || die "the profile has no working credentials: run your own sign-in for $PROFILE first"
ACCOUNT=$(printf '%s' "$IDENTITY" | python3 -c 'import json,sys; print(json.load(sys.stdin)["Account"])')
ARN=$(printf '%s' "$IDENTITY" | python3 -c 'import json,sys; print(json.load(sys.stdin)["Arn"])')
printf '  account %s\n  caller  %s\n  region  %s\n  stack   %s (%s mode)\n' "$ACCOUNT" "$ARN" "$REGION" "$STACK" "$MODE"
confirm "Is this the account you want for '$ACTION'?"

stack_status() { "${AWS[@]}" cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo NONE; }
stack_mark() { "${AWS[@]}" cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Tags[?Key=='$MARK_KEY'].Value | [0]" --output text 2>/dev/null || echo NONE; }
output() { "${AWS[@]}" cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue | [0]" --output text; }

# Run a shell command on the instance through SSM Run Command and print its output (stdout only).
remote() {
  local iid=$1 script=$2 cid status
  cid=$("${AWS[@]}" ssm send-command --instance-ids "$iid" --document-name AWS-RunShellScript \
    --comment "multica-cp.sh verify" --parameters "$(python3 -c 'import json,sys; print(json.dumps({"commands": [sys.argv[1]]}))' "$script")" \
    --query Command.CommandId --output text)
  for _ in $(seq 1 60); do
    sleep 3
    status=$("${AWS[@]}" ssm get-command-invocation --command-id "$cid" --instance-id "$iid" --query Status --output text 2>/dev/null || echo Pending)
    case "$status" in Success|Failed|Cancelled|TimedOut) break ;; esac
  done
  "${AWS[@]}" ssm get-command-invocation --command-id "$cid" --instance-id "$iid" --query StandardOutputContent --output text
  [ "$status" = Success ]
}

deploy() {
  local status mark old_mode overrides=()
  status=$(stack_status)
  if [ "$status" != NONE ]; then
    mark=$(stack_mark)
    [ "$mark" = "$MARK_VALUE" ] || die "stack $STACK exists and was not created by this script; pick another DeploymentName"
    case "$status" in
      ROLLBACK_COMPLETE|*_FAILED)
        printf 'See why it failed:\n  aws cloudformation describe-stack-events --stack-name %s --profile %s --region %s --max-items 30\n' "$STACK" "$PROFILE" "$REGION"
        die "stack $STACK is $status and cannot be updated; run cleanup, then deploy again" ;;
      *_IN_PROGRESS) die "stack $STACK is $status; wait for it to finish, then run deploy again" ;;
    esac
    # The instance installs Multica once, at first boot, for the mode it was created in: switching mode in place
    # would leave the containers bound for the old mode.
    old_mode=$("${AWS[@]}" cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Parameters[?ParameterKey=='ExposureMode'].ParameterValue | [0]" --output text)
    [ "$old_mode" = "$MODE" ] || die "stack $STACK runs in $old_mode mode; to switch to $MODE, run cleanup, then deploy again"
  fi
  while IFS= read -r line; do overrides+=("$line"); done < <(python3 -c 'import json,sys
for p in json.load(open(sys.argv[1])): print(p["ParameterKey"] + "=" + p["ParameterValue"])' "$PARAMS")
  say "Plan"
  printf '  template %s\n  stack    %s (%s)\n' "$TEMPLATE" "$STACK" "$status"
  printf '  param    %s\n' "${overrides[@]}"
  [ "$MODE" = public ] && printf '  public mode: an internet-facing HTTPS ALB is created; the instance accepts the ALB only.\n'
  confirm "Create or update stack $STACK with these parameters?"
  "${AWS[@]}" cloudformation deploy --template-file "$TEMPLATE" --stack-name "$STACK" \
    --parameter-overrides "${overrides[@]}" --capabilities CAPABILITY_IAM \
    --tags "$MARK_KEY=$MARK_VALUE" "asx:deployment=$NAME" --no-fail-on-empty-changeset
  say "Outputs"
  "${AWS[@]}" cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
  if [ "$MODE" = public ]; then
    printf '\nNext: point %s at %s (CNAME, or a Route 53 alias), then run verify.\n' "$(param DomainName)" "$(output LoadBalancerDnsName)"
  else
    printf '\nNext: run verify. It waits for the instance to finish installing Multica (about 5-10 minutes).\n'
  fi
}

# Log in the way the web app does: send a code from here (through the tunnel or the ALB), then, on the instance, read it
# from the backend log (no email configured), verify it and call /api/me. The code and the session token stay in shell
# variables on the instance: SSM keeps a Run Command's output in its history, so the output is only LOGIN_OK or
# LOGIN_FAIL <step>. The remote script runs under /bin/sh; EMAIL is safe to single-quote
# because it was checked against AdminEmail's AllowedPattern (EMAIL_PATTERN) before any action ran.
# shellcheck disable=SC2016 # the $ in LOGIN_ON_HOST expand on the instance, not here
LOGIN_ON_HOST='cd /srv/multica/config || exit 1
api="http://$(docker compose port backend 8080)"
code=$(docker compose logs --no-color --since 10m backend | grep -F "Verification code for $EMAIL:" | tail -1 | sed "s/.* //" | tr -d "[:space:]")
[ -n "$code" ] || { echo "LOGIN_FAIL no verification code in the backend log"; exit 0; }
token=$(curl -fsS -X POST "$api/auth/verify-code" -H "Content-Type: application/json" --data "{\"email\":\"$EMAIL\",\"code\":\"$code\"}" | sed -n "s/.*\"token\":\"\([^\"]*\)\".*/\1/p")
[ -n "$token" ] || { echo "LOGIN_FAIL verify-code did not return a session"; exit 0; }
if curl -fsS "$api/api/me" -H "Authorization: Bearer $token" | grep -qF "\"email\":\"$EMAIL\""; then echo LOGIN_OK; else echo "LOGIN_FAIL GET /api/me did not answer for $EMAIL"; fi'

login_check() {
  local base=$1 iid=$2 result
  if [ -n "$SMTP" ]; then
    printf '  SKIP login: SMTP is configured, so the code goes to %s by email; sign in once in the browser instead.\n' "$EMAIL"
    return
  fi
  if curl -fsS -o /dev/null -X POST "$base/auth/send-code" -H 'Content-Type: application/json' --data "{\"email\":\"$EMAIL\"}"; then ok "send-code accepted for $EMAIL"; else bad "send-code was refused"; return; fi
  sleep 3
  result=$(remote "$iid" "EMAIL='$EMAIL'
$LOGIN_ON_HOST") || true
  case "$result" in
    LOGIN_OK*) ok "logged in as $EMAIL on the instance (code read from the log, verify-code, GET /api/me; code and token never left the instance)" ;;
    *) bad "${result:-the login check on the instance did not run}" ;;
  esac
}

verify() {
  FAILED=0
  local iid sg ip ingress
  [ "$(stack_status)" != NONE ] || die "stack $STACK does not exist"
  iid=$(output InstanceId); sg=$(output InstanceSecurityGroupId)
  say "Instance $iid: bootstrap finished and Multica ready (waits up to 20 minutes)"
  for _ in $(seq 1 40); do
    if remote "$iid" "test -f /var/lib/multica-bootstrap/done && echo ready" 2>/dev/null | grep -q ready; then break; fi
    sleep 30
  done
  if remote "$iid" "test -f /var/lib/multica-bootstrap/done && cd /srv/multica/config && docker compose ps --format '{{.Service}} {{.State}}'"; then ok "bootstrap done"; else bad "bootstrap not finished: see /var/log/multica-bootstrap.log on the instance"; fi
  say "The instance is not reachable directly"
  ip=$("${AWS[@]}" ec2 describe-instances --instance-ids "$iid" --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)
  if [ "$ip" = None ] || [ -z "$ip" ]; then ok "no public IP"; else bad "instance has public IP $ip"; fi
  ingress=$("${AWS[@]}" ec2 describe-security-groups --group-ids "$sg" --query 'SecurityGroups[0].IpPermissions' --output json)
  if [ "$MODE" = private ]; then
    if [ "$(printf '%s' "$ingress" | python3 -c 'import json,sys; print(len(json.load(sys.stdin)))')" = 0 ]; then ok "instance security group has no inbound rule"; else bad "instance security group has inbound rules: $ingress"; fi
    private_checks "$iid"
  else
    if printf '%s' "$ingress" | python3 -c 'import json,sys
rules = json.load(sys.stdin)
ok = rules and all(not r.get("IpRanges") and not r.get("Ipv6Ranges") and not r.get("PrefixListIds") and len(r.get("UserIdGroupPairs", [])) == 1 for r in rules)
sys.exit(0 if ok else 1)'; then ok "instance accepts only the ALB security group (no CIDR source)"; else bad "instance security group has a non-ALB source: $ingress"; fi
    public_checks "$iid"
  fi
  say "Result"
  if [ "$FAILED" = 0 ]; then printf '  all checks passed\n'; else printf '  %s check(s) failed\n' "$FAILED"; exit 1; fi
}

private_checks() {
  local iid=$1 pid port=18080
  command -v session-manager-plugin >/dev/null || die "install the AWS Session Manager plugin first (needed for port forwarding)"
  say "Port forwarding 127.0.0.1:$port -> instance 8080 (SSM)"
  "${AWS[@]}" ssm start-session --target "$iid" --document-name AWS-StartPortForwardingSession \
    --parameters "{\"portNumber\":[\"8080\"],\"localPortNumber\":[\"$port\"]}" >/dev/null 2>&1 &
  pid=$!
  trap 'kill "$pid" 2>/dev/null || true' EXIT
  for _ in $(seq 1 20); do curl -fsS -o /dev/null "http://127.0.0.1:$port/health" 2>/dev/null && break; sleep 2; done
  if curl -fsS -o /dev/null "http://127.0.0.1:$port/health"; then ok "GET /health"; else bad "GET /health through the tunnel"; fi
  if curl -fsS -o /dev/null "http://127.0.0.1:$port/readyz"; then ok "GET /readyz (database ready)"; else bad "GET /readyz"; fi
  login_check "http://127.0.0.1:$port" "$iid"
  kill "$pid" 2>/dev/null || true
}

public_checks() {
  local iid=$1 domain code location
  domain=$(param DomainName)
  say "HTTPS on https://$domain"
  if curl -fsS -o /dev/null --max-time 15 "https://$domain/health"; then ok "GET https://$domain/health with a valid certificate"; else bad "GET https://$domain/health (DNS not pointed yet, certificate mismatch, or your IP is outside AllowedCidrs)"; fi
  if command -v openssl >/dev/null; then
    openssl s_client -connect "$domain:443" -servername "$domain" </dev/null 2>/dev/null | openssl x509 -noout -subject -issuer -enddate 2>/dev/null | sed 's/^/  cert /' || true
  fi
  code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "http://$domain/health" || true)
  location=$(curl -sS -o /dev/null -w '%{redirect_url}' --max-time 15 "http://$domain/health" || true)
  if [ "$code" = 301 ] && [ "${location#https://}" != "$location" ]; then ok "HTTP answers 301 to HTTPS only"; else bad "HTTP did not redirect to HTTPS (code $code, location $location)"; fi
  # "Not reachable directly" is proven by the checks above (no public IP; the only source is the ALB security group):
  # a request from this machine to the private IP would fail anyway and proves nothing.
  [ "$(output WafEnabled)" = true ] && printf '  note WAF allowlist is on: requests from outside AllowedCidrs get 403.\n'
  login_check "https://$domain" "$iid"
}

cleanup() {
  local status mark vol
  status=$(stack_status)
  [ "$status" != NONE ] || die "stack $STACK does not exist; nothing to clean up"
  mark=$(stack_mark)
  [ "$mark" = "$MARK_VALUE" ] || die "stack $STACK was not created by this script (tag $MARK_KEY is '$mark'); delete it yourself if you mean to"
  vol=$(output DataVolumeId)
  say "Stack $STACK ($status) and everything in it"
  "${AWS[@]}" cloudformation describe-stack-resources --stack-name "$STACK" --query 'StackResources[].[LogicalResourceId,ResourceType,PhysicalResourceId]' --output table
  printf '  The data volume %s is snapshotted before it is deleted (DeletionPolicy Snapshot); the snapshot stays.\n' "$vol"
  confirm "Delete stack $STACK and the resources listed above?"
  "${AWS[@]}" cloudformation delete-stack --stack-name "$STACK"
  "${AWS[@]}" cloudformation wait stack-delete-complete --stack-name "$STACK"
  ok "stack $STACK deleted"
  say "Kept: snapshots of $vol (delete them yourself when you no longer need the data)"
  "${AWS[@]}" ec2 describe-snapshots --owner-ids self --filters "Name=volume-id,Values=$vol" --query 'Snapshots[].[SnapshotId,StartTime,VolumeSize]' --output table
}

"$ACTION"
