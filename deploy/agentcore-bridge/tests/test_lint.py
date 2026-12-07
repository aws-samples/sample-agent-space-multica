# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""lint.sh against fake cfn-lint, cfn-guard and shellcheck: which files it checks, and how it stops.

A missing tool or rule file stops it before any check runs (exit 2, nothing downloaded); a cfn-guard FAIL on any
template fails it (exit 1) after all four templates were checked.
Run: cd apps/agent-space-multica/deploy/agentcore-bridge && python3 -m unittest tests.test_lint
"""
from __future__ import annotations

import json
import shutil
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "lint.sh"
TEMPLATES = ["agentcore-bridge/deployment/stack-a-artifacts.yaml", "agentcore-bridge/deployment/stack-b-runtime.yaml",
             "agentcore-bridge/deployment/stack-c-bridge.yaml", "ec2-runner/stack-runner.yaml"]
SCRIPTS = ["agentcore-bridge/deployment/provision.sh", "agentcore-bridge/deployment/bridge-host/install.sh",
           "ec2-runner/install-runner.sh", "ec2-runner/start-runner-daemon.sh"]

FAKE = r'''#!/usr/bin/env python3
import json, os, sys
name, args = os.path.basename(sys.argv[0]), sys.argv[1:]
with open(os.environ["FAKE_LOG"], "a") as f:
    f.write(json.dumps([name] + args) + "\n")
if args == ["--version"]:
    print({"cfn-lint": "cfn-lint 1.61.0", "cfn-guard": "cfn-guard 3.4.0",
           "shellcheck": "ShellCheck\nversion: 0.11.0"}[name])
elif name == "cfn-guard":
    data = args[args.index("--data") + 1]
    bad = os.environ.get("FAKE_GUARD_FAIL", "") and data.endswith(os.environ["FAKE_GUARD_FAIL"])
    print("%s Status = %s" % (data, "FAIL" if bad else "PASS"))
    sys.exit(19 if bad else 0)
'''


class LintTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)
        self.bin = self.tmp / "bin"
        self.bin.mkdir()
        for name in ("cfn-lint", "cfn-guard", "shellcheck"):
            p = self.bin / name
            p.write_text(FAKE)
            p.chmod(p.stat().st_mode | stat.S_IXUSR)
        self.rules = self.tmp / "wa-Security-Pillar.guard"
        self.rules.write_text("# fake rules\n")
        self.log = self.tmp / "log"
        self.log.write_text("")

    def run_lint(self, script=SCRIPT, **env):
        e = {"PATH": "%s:/usr/bin:/bin" % self.bin, "FAKE_LOG": str(self.log), "GUARD_RULES": str(self.rules)}
        e.update(env)
        return subprocess.run(["bash", str(script)], env=e, capture_output=True, text=True, timeout=60)

    def calls(self):
        return [json.loads(line) for line in self.log.read_text().splitlines()]

    def test_checks_the_four_templates_and_the_four_scripts(self):
        r = self.run_lint()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(r.stdout.count("Status = PASS"), 4)
        self.assertIn("cfn-guard 3.4.0 with wa-Security-Pillar.guard", r.stdout)
        self.assertIn("WARN: not the registry 1.0.2 rule set", r.stdout)  # the fake rules file has another sha256
        calls = self.calls()
        self.assertIn(["cfn-lint"] + TEMPLATES, calls)
        self.assertEqual([c[c.index("--data") + 1] for c in calls if c[0] == "cfn-guard" and "--data" in c], TEMPLATES)
        self.assertIn(["shellcheck"] + SCRIPTS, calls)

    def test_a_guard_failure_fails_after_all_four_templates(self):
        r = self.run_lint(FAKE_GUARD_FAIL="stack-b-runtime.yaml")
        self.assertEqual(r.returncode, 1)
        self.assertIn("cfn-guard failed: agentcore-bridge/deployment/stack-b-runtime.yaml", r.stderr)
        self.assertEqual(sum(1 for c in self.calls() if c[0] == "cfn-guard" and "--data" in c), 4)
        self.assertFalse(any(c[0] == "shellcheck" and c[1:] != ["--version"] for c in self.calls()))

    def test_stops_before_any_check_when_something_is_missing(self):
        cases = {
            "cfn-guard not found": {"CFN_GUARD": str(self.tmp / "absent" / "cfn-guard")},
            "set GUARD_RULES": {"GUARD_RULES": ""},
            "is not a file": {"GUARD_RULES": str(self.tmp / "absent.guard")},
        }
        for message, env in cases.items():
            with self.subTest(message):
                self.log.write_text("")
                r = self.run_lint(**env)
                self.assertEqual(r.returncode, 2)
                self.assertIn(message, r.stderr)
                self.assertEqual(self.calls(), [])
        # without ec2-runner/ beside agentcore-bridge/ (an AgentCore-only copy)
        lone = self.tmp / "copy" / "agentcore-bridge"
        lone.mkdir(parents=True)
        shutil.copy(SCRIPT, lone / "lint.sh")
        r = self.run_lint(script=lone / "lint.sh")
        self.assertEqual(r.returncode, 2)
        self.assertIn("no ec2-runner/ next to agentcore-bridge/", r.stderr)
        self.assertEqual(self.calls(), [])


if __name__ == "__main__":
    unittest.main()
