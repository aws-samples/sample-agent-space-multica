#!/usr/bin/env bash
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
# Offline checks, no AWS call: cfn-lint on both parameter combinations, cfn-guard with the AWS Guard Rules Registry
# Well-Architected Security Pillar rule set, shellcheck on multica-cp.sh and on the instance UserData.
#
#   CFN_LINT=cfn-lint CFN_LINT_PYTHON=python3 CFN_GUARD=cfn-guard GUARD_RULES=wa-Security-Pillar.guard SHELLCHECK=shellcheck bash lint.sh
#
# CFN_LINT_PYTHON is the Python that has cfn-lint installed (it decodes the template's short-form YAML).
set -euo pipefail
HERE=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
CFN_LINT=${CFN_LINT:-cfn-lint}
PY=${CFN_LINT_PYTHON:-python3}
CFN_GUARD=${CFN_GUARD:-cfn-guard}
SHELLCHECK=${SHELLCHECK:-shellcheck}
: "${GUARD_RULES:?set GUARD_RULES to wa-Security-Pillar.guard from aws-cloudformation/aws-guard-rules-registry}"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

echo "== cfn-lint $("$CFN_LINT" --version)"
"$CFN_LINT" "$HERE/template.yaml" --regions us-east-1 us-west-2 eu-west-1 ap-northeast-1
for mode in private public; do
  # cfn-lint wants list values for CommaDelimitedList parameters; CloudFormation takes the comma string.
  "$PY" - "$HERE/params.$mode.example.json" "$WORK/$mode.json" <<'PY'
import json, sys
params = json.load(open(sys.argv[1]))
for p in params:
    if p["ParameterKey"] == "AllowedCidrs":
        p["ParameterValue"] = [c for c in p["ParameterValue"].split(",") if c]
json.dump(params, open(sys.argv[2], "w"))
PY
  "$CFN_LINT" "$HERE/template.yaml" --regions us-west-2 --parameter-files "$WORK/$mode.json"
  echo "  $mode parameters: OK"
done

echo "== cfn-guard $("$CFN_GUARD" --version) with $(basename "$GUARD_RULES")"
"$CFN_GUARD" validate -d "$HERE/template.yaml" -r "$GUARD_RULES" --show-summary fail
echo "  no failed rule"

echo "== shellcheck $("$SHELLCHECK" --version | sed -n 2p)"
"$SHELLCHECK" -x "$HERE/multica-cp.sh"
"$PY" - "$HERE/template.yaml" "$WORK/userdata.sh" <<'PY'
import re, sys
from cfnlint.decode import decode
template, _ = decode(sys.argv[1])
script = template["Resources"]["ControlPlane"]["Properties"]["UserData"]["Fn::Base64"]["Fn::Sub"][0]
# ${Name} are CloudFormation substitutions (shellcheck gets a plain value); ${!Name} is a literal ${Name} for bash.
script = re.sub(r"\$\{[A-Za-z:]+\}", "value", script)
open(sys.argv[2], "w").write(script.replace("${!", "${"))
PY
"$SHELLCHECK" -s bash "$WORK/userdata.sh"
# verify's login check runs on the instance under /bin/sh (AWS-RunShellScript); EMAIL is set in front of it.
"$PY" - "$HERE/multica-cp.sh" "$WORK/login-on-host.sh" <<'PY'
import re, sys
body = re.search(r"^LOGIN_ON_HOST='(.*?)'$", open(sys.argv[1]).read(), re.S | re.M).group(1)
open(sys.argv[2], "w").write("EMAIL=admin@example.com\n" + body + "\n")
PY
"$SHELLCHECK" -s sh "$WORK/login-on-host.sh"
echo "  multica-cp.sh, UserData and the on-instance login check: OK"
