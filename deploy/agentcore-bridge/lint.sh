#!/usr/bin/env bash
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
# Offline checks for the runtime templates, no AWS call: cfn-lint and cfn-guard (AWS Guard Rules Registry 1.0.2,
# Well-Architected Security Pillar rule set) on stack A, B, C and the EC2 runner stack, shellcheck on the four scripts.
# These are items 1-3 of "部署前检查" in DEPLOY.md, in one command. Run it where agentcore-bridge/ and ec2-runner/ sit
# side by side (~/agent-space-deploy, or the App's deploy/ folder):
#
#   CFN_LINT=cfn-lint CFN_GUARD=cfn-guard GUARD_RULES=wa-Security-Pillar.guard SHELLCHECK=shellcheck bash agentcore-bridge/lint.sh
#
# It downloads nothing: a missing tool, rule file or ec2-runner/ folder stops it with a message (exit 2).
# Exit 1 means a check failed.
set -euo pipefail
HERE=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
BASE=$(dirname -- "$HERE")
CFN_LINT=${CFN_LINT:-cfn-lint}
CFN_GUARD=${CFN_GUARD:-cfn-guard}
SHELLCHECK=${SHELLCHECK:-shellcheck}
# sha256 of output/wa-Security-Pillar.guard in ruleset-build-v1.0.2.zip, the rule set the DEPLOY.md criteria are for.
RULES_1_0_2=61a3ec20378293c9531edc00cfbc96b5b4c761d92d1ed3f14685e6e1cb402302

stop() { echo "lint: $*" >&2; exit 2; }
need() { command -v "$1" >/dev/null 2>&1 || stop "$2 not found ($1): install it (DEPLOY.md, 部署前检查) or set $3 to its path"; }
need "$CFN_LINT" cfn-lint CFN_LINT
need "$CFN_GUARD" cfn-guard CFN_GUARD
need "$SHELLCHECK" shellcheck SHELLCHECK
[ -n "${GUARD_RULES:-}" ] || stop "set GUARD_RULES to wa-Security-Pillar.guard from aws-cloudformation/aws-guard-rules-registry 1.0.2 (DEPLOY.md, 部署前检查 item 2)"
[ -f "$GUARD_RULES" ] || stop "GUARD_RULES=$GUARD_RULES is not a file"
[ -d "$BASE/ec2-runner" ] || stop "no ec2-runner/ next to agentcore-bridge/ in $BASE: copy deploy/ec2-runner there too (DEPLOY.md, 前提条件 5)"

cd "$BASE"
TEMPLATES=(agentcore-bridge/deployment/stack-a-artifacts.yaml agentcore-bridge/deployment/stack-b-runtime.yaml
  agentcore-bridge/deployment/stack-c-bridge.yaml ec2-runner/stack-runner.yaml)
SCRIPTS=(agentcore-bridge/deployment/provision.sh agentcore-bridge/deployment/bridge-host/install.sh
  ec2-runner/install-runner.sh ec2-runner/start-runner-daemon.sh)

echo "== $("$CFN_LINT" --version)"
"$CFN_LINT" "${TEMPLATES[@]}" || { echo "lint: cfn-lint reported findings" >&2; exit 1; }
echo "  ${#TEMPLATES[@]} templates: no error, warning or info"

if command -v sha256sum >/dev/null 2>&1; then sum=$(sha256sum "$GUARD_RULES"); else sum=$(shasum -a 256 "$GUARD_RULES"); fi
sum=${sum%% *}
echo "== $("$CFN_GUARD" --version) with $(basename -- "$GUARD_RULES") (sha256 $sum)"
[ "$sum" = "$RULES_1_0_2" ] || echo "  WARN: not the registry 1.0.2 rule set that the DEPLOY.md criteria were written for"
failed=()
for t in "${TEMPLATES[@]}"; do
  rc=0
  out=$("$CFN_GUARD" validate --data "$t" --rules "$GUARD_RULES" --show-summary pass,fail 2>&1) || rc=$?
  status=$(printf '%s\n' "$out" | grep 'Status = ' || true)
  echo "  ${status:-$t: no Status line}"
  if [ "$rc" -ne 0 ] || ! printf '%s\n' "$status" | grep -q 'Status = PASS$'; then
    printf '%s\n' "$out" | grep -v ' PASS$' >&2 || true
    failed+=("$t")
  fi
done
[ "${#failed[@]}" -eq 0 ] || { echo "lint: cfn-guard failed: ${failed[*]}" >&2; exit 1; }

echo "== shellcheck $("$SHELLCHECK" --version | sed -n 2p)"
"$SHELLCHECK" "${SCRIPTS[@]}" || { echo "lint: shellcheck reported findings" >&2; exit 1; }
echo "  ${#SCRIPTS[@]} scripts: no finding"
echo "lint: all checks passed"
