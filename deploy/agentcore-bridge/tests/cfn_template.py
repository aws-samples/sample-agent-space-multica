# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Load a CloudFormation YAML template as plain JSON data for the offline template tests: no AWS, no network.

First choice is cfn-lint's own YAML parser (`pip install cfn-lint`, already the first pre-deploy check in DEPLOY.md),
so the template tests also run in a copy of the app's public export. In the source repository the Ruby converter
pilot/infra/ec2/asx-b6a/lint/cfn2json.rb is the fallback (both give the same data for these templates). With neither,
AVAILABLE is False and the template tests are skipped with WHY as the reason.
"""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

# tests/ -> agentcore-bridge/ -> deploy/ -> agent-space-multica/ -> apps/ -> the source repository
_CONV = Path(__file__).resolve().parents[5] / "pilot" / "infra" / "ec2" / "asx-b6a" / "lint" / "cfn2json.rb"
try:
    from cfnlint.decode import cfn_yaml
except ImportError:  # cfn-lint not installed
    cfn_yaml = None
_RUBY = bool(shutil.which("ruby")) and _CONV.exists()

AVAILABLE = cfn_yaml is not None or _RUBY
WHY = "template checks need cfn-lint (pip install cfn-lint), or ruby in the source repository"


def load(path: Path) -> dict:
    if cfn_yaml is not None:
        return json.loads(json.dumps(cfn_yaml.load(str(path))))  # plain dict/list/str, like the Ruby converter
    return json.loads(subprocess.run(["ruby", str(_CONV), str(path)], check=True, capture_output=True, text=True).stdout)
