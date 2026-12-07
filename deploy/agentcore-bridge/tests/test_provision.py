# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""provision.sh against a fake `aws` on PATH: no AWS, no network.

Covers the preview-then-confirm order of deploy_stack: a declined preview is deleted again and nothing is executed,
a stack left in REVIEW_IN_PROGRESS is previewed again as CREATE, and the placeholder guard stops before any aws call.
Run: cd apps/agent-space-multica/deploy/agentcore-bridge && python3 -m unittest tests.test_provision
"""
from __future__ import annotations

import json
import os
import shutil
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "deployment" / "provision.sh"
ACCOUNT = "123456789012"

FAKE_AWS = r'''#!/usr/bin/env python3
import json, os, sys
args = sys.argv[1:]
with open(os.environ["FAKE_AWS_LOG"], "a") as f:
    f.write(json.dumps(args) + "\n")
joined = " ".join(args)
if args[:2] == ["sts", "get-caller-identity"]:
    if "--query" not in args:
        print("| Account | %s |" % os.environ["FAKE_ACCOUNT"])
    else:
        print(os.environ["FAKE_ACCOUNT"] if "Account" in joined else "arn:aws:sts::%s:assumed-role/r/s" % os.environ["FAKE_ACCOUNT"])
elif args[:2] == ["cloudformation", "describe-stacks"]:
    status = os.environ.get("FAKE_STACK_STATUS", "NONE")
    if status == "NONE":
        sys.exit(255)
    if "Tags" in joined:  # cleanup's ownership check
        print(os.environ.get("FAKE_TAGS", ""))
    elif "Outputs" in joined:
        print("fake-output")
    else:
        print(status)
elif args[:2] == ["cloudformation", "create-change-set"]:
    print("arn:aws:cloudformation:fake:changeSet/x")
elif args[:2] == ["cloudformation", "describe-change-set"]:
    print("| Add | AWS::IAM::Role | ExecutionRole |")
elif args[:2] == ["cloudformation", "describe-stack-resources"]:
    print("| RunnerInstance | AWS::EC2::Instance | i-0fake%s |" % args[args.index("--stack-name") + 1][-3:])
elif args[:2] == ["ec2", "describe-vpcs"]:
    print("10.20.0.0/16")
elif args[:2] == ["ec2", "describe-subnets"]:
    print("vpc-0123456789abcdef0")
elif args[:2] == ["ec2", "describe-route-tables"]:
    print("nat-0123456789abcdef0")
elif args[:2] == ["ec2", "describe-nat-gateways"]:
    print("198.51.100.7")  # a documentation address (RFC 5737)
elif args[:2] == ["bedrock", "get-inference-profile"]:  # one model ARN per partition
    print("\t".join("arn:%s:bedrock:%s::foundation-model/anthropic.example" % pr for pr in
                    (("aws", "us-east-1"), ("aws-cn", "cn-north-1"), ("aws-us-gov", "us-gov-west-1"))))
elif args[0] == "secretsmanager" and "--secret-string" in args:
    import signal, stat, time
    path = args[args.index("--secret-string") + 1][len("file://"):]
    with open(os.environ["FAKE_SECRET_STAT"], "w") as f:
        json.dump({"path": path, "file_mode": stat.S_IMODE(os.stat(path).st_mode),
                   "dir_mode": stat.S_IMODE(os.stat(os.path.dirname(path)).st_mode),
                   "content": open(path).read()}, f)
    if os.environ.get("FAKE_KILL_PARENT"):
        os.kill(os.getppid(), getattr(signal, os.environ["FAKE_KILL_PARENT"]))
        time.sleep(0.5)
        sys.exit(1)
    print("arn:aws:secretsmanager:us-east-1:%s:secret:demo-AbCdEf" % os.environ["FAKE_ACCOUNT"])
'''


class ProvisionTest(unittest.TestCase):
    def setUp(self) -> None:
        if not shutil.which("bash"):
            self.skipTest("bash not available")
        self.tmp = Path(tempfile.mkdtemp(prefix="acb-prov-"))
        bin_dir = self.tmp / "bin"
        bin_dir.mkdir()
        aws = bin_dir / "aws"
        aws.write_text(FAKE_AWS)
        aws.chmod(aws.stat().st_mode | stat.S_IXUSR)
        self.log = self.tmp / "aws.log"
        self.state = self.tmp / "state.env"
        self.state.write_text("\n".join([
            "DEPLOYMENT_ID=asx-acd-20260101t0000z", "RUNTIME_NAME=asx_acd_20260101t0000z",
            "EXPIRES_AT=2026-02-01T00:00:00Z", "ARTIFACT_BUCKET=demo-bucket", "ARTIFACT_VERSION_ID=v1", ""]))
        self.params = self.tmp / "p.env"
        self.params.write_text("\n".join([
            "AWS_PROFILE=demo", "REGION=us-east-1", f"EXPECTED_ACCOUNT={ACCOUNT}", "OWNER_TAG=demo",
            "DEPLOYMENT_NAME=demo", "PURPOSE=main", "MODEL_ID=us.anthropic.example", "FOUNDATION_MODEL_ID=anthropic.example",
            f"STATE_FILE={self.state}", ""]))
        self.env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}", "FAKE_AWS_LOG": str(self.log),
                    "FAKE_ACCOUNT": ACCOUNT}

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_step(self, step: str, answer: str, **env: str) -> subprocess.CompletedProcess:
        return subprocess.run(["bash", str(SCRIPT), str(self.params), step], input=answer + "\n", text=True,
                              capture_output=True, env={**self.env, **env}, timeout=60)

    def calls(self) -> list[list[str]]:
        return [json.loads(x) for x in self.log.read_text().splitlines()] if self.log.exists() else []

    def cfn_ops(self) -> list[str]:
        return [c[1] for c in self.calls() if c[0] == "cloudformation"]

    def test_declined_preview_is_deleted_and_nothing_executes(self) -> None:
        proc = self.run_step("b", "no")
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        ops = self.cfn_ops()
        self.assertIn("create-change-set", ops)
        self.assertIn("delete-change-set", ops)
        self.assertNotIn("execute-change-set", ops)
        self.assertLess(ops.index("create-change-set"), ops.index("delete-change-set"))
        self.assertIn("preview-only change set", proc.stdout)
        self.assertIn("REVIEW_IN_PROGRESS", proc.stdout)  # new stack: the cleanup hint is printed
        create = next(c for c in self.calls() if c[1:2] == ["create-change-set"])
        self.assertEqual(create[create.index("--change-set-type") + 1], "CREATE")

    def test_review_in_progress_stack_is_previewed_again_as_create(self) -> None:
        proc = self.run_step("b", "no", FAKE_STACK_STATUS="REVIEW_IN_PROGRESS")
        self.assertNotIn("must be deleted first", proc.stdout + proc.stderr)
        create = next(c for c in self.calls() if c[1:2] == ["create-change-set"])
        self.assertEqual(create[create.index("--change-set-type") + 1], "CREATE")
        self.assertNotIn("execute-change-set", self.cfn_ops())

    def test_confirmed_preview_executes(self) -> None:
        proc = self.run_step("b", "yes")
        ops = self.cfn_ops()
        self.assertIn("execute-change-set", ops, proc.stdout + proc.stderr)
        self.assertNotIn("delete-change-set", ops)
        self.assertLess(ops.index("create-change-set"), ops.index("execute-change-set"))

    def _b3(self, **env: str) -> tuple[subprocess.CompletedProcess, dict]:
        with self.params.open("a") as f:
            f.write("PAT_SECRET_NAME=demo/owner-pat\n")
        stat_file = self.tmp / "secret-stat.json"
        proc = self.run_step("b3", "mul_" + "FakeTokenForTest123\nyes", FAKE_SECRET_STAT=str(stat_file), **env)
        return proc, json.loads(stat_file.read_text())

    def test_b3_pat_file_is_private_and_removed_on_success(self) -> None:
        proc, seen = self._b3()
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertEqual(seen["file_mode"], 0o600)
        self.assertEqual(seen["dir_mode"], 0o700)
        self.assertEqual(seen["content"], "mul_" + "FakeTokenForTest123")  # no trailing newline
        self.assertFalse(Path(seen["path"]).parent.exists())
        self.assertNotIn("FakeTokenForTest123", proc.stdout + proc.stderr)  # never printed or logged
        # never on a command line: the fake aws logs every argv it receives; the PAT only travels as file://
        self.assertNotIn("FakeTokenForTest123", self.log.read_text())
        secret_call = next(c for c in self.calls() if c[0] == "secretsmanager")
        self.assertTrue(secret_call[secret_call.index("--secret-string") + 1].startswith("file://"))

    def test_b3_pat_file_is_removed_when_the_script_is_killed(self) -> None:
        for sig, code in (("SIGTERM", 143), ("SIGINT", 130)):
            proc, seen = self._b3(FAKE_KILL_PARENT=sig)
            self.assertEqual(proc.returncode, code, sig + proc.stdout + proc.stderr)
            self.assertFalse(Path(seen["path"]).parent.exists(), sig)

    def test_b3_pat_file_is_removed_on_error(self) -> None:
        # The fake aws fails the create-secret call (SIGCONT is harmless to bash; the fake then exits 1), so the
        # script stops through `set -e` after the PAT file exists.
        proc, seen = self._b3(FAKE_KILL_PARENT="SIGCONT")
        self.assertNotEqual(proc.returncode, 0)
        self.assertFalse(Path(seen["path"]).parent.exists())

    # --- JSON parameter file (what the App generates) -------------------------------------------------------------
    def json_params(self, **extra: str) -> Path:
        values = dict(line.split("=", 1) for line in self.params.read_text().splitlines() if "=" in line)
        values.update(extra)
        path = self.tmp / "p.json"
        path.write_text(json.dumps(values))
        return path

    def run_json(self, path: Path, step: str, answer: str, **env: str) -> subprocess.CompletedProcess:
        return subprocess.run(["bash", str(SCRIPT), str(path), step], input=answer + "\n", text=True,
                              capture_output=True, env={**self.env, **env}, timeout=60)

    def test_json_params_are_accepted_and_unknown_keys_or_placeholders_stop(self) -> None:
        ok = self.run_json(self.json_params(), "b", "no")
        self.assertIn("create-change-set", self.cfn_ops(), ok.stdout + ok.stderr)
        typo = self.run_json(self.json_params(SUBNET="subnet-1"), "check", "")
        self.assertEqual(typo.returncode, 1)
        self.assertIn("unknown keys", typo.stderr)
        held = self.run_json(self.json_params(VPC_ID="<vpc-id>"), "check", "")
        self.assertEqual(held.returncode, 1)
        self.assertIn("placeholders", held.stderr)

    def test_ec2_platform_uses_the_runner_stack_and_has_no_step_b(self) -> None:
        self.state.write_text(self.state.read_text() + "\n".join([
            "BUNDLE_VERSION_ID=v2", "BUNDLE_SHA256=" + "0" * 64,
            f"PAT_SECRET_ARN=arn:aws:secretsmanager:us-east-1:{ACCOUNT}:secret:demo-AbCdEf", ""]))
        p = self.json_params(PLATFORM="ec2", MULTICA_SERVER_URL="http://multica.internal",
                             MULTICA_WORKSPACE_ID="00000000-0000-4000-8000-000000000000", VPC_ID="vpc-0123456789abcdef0",
                             SUBNET_ID="subnet-0123456789abcdef0", VPC_DNS_CIDR="10.0.0.2/32")
        refused = self.run_json(p, "b", "no")
        self.assertEqual(refused.returncode, 1)
        self.assertIn("only for PLATFORM=agentcore", refused.stderr)
        proc = self.run_json(p, "c", "no")
        create = next(c for c in self.calls() if c[1:2] == ["create-change-set"])
        self.assertTrue(create[create.index("--template-body") + 1].endswith("deploy/ec2-runner/stack-runner.yaml"),
                        proc.stdout + proc.stderr)
        self.assertEqual(create[create.index("--stack-name") + 1], "asx-acd-20260101t0000z-runner")
        self.assertIn("ec2-demo-rt-main", proc.stdout)

    # --- deploy and cleanup ---------------------------------------------------------------------------------------
    HOST = {"MULTICA_SERVER_URL": "https://multica.example.com", "MULTICA_WORKSPACE_ID": "00000000-0000-4000-8000-000000000000",
            "VPC_ID": "vpc-0123456789abcdef0", "SUBNET_ID": "subnet-0123456789abcdef0", "VPC_DNS_CIDR": "10.20.0.2/32",
            "PAT_SECRET_NAME": "demo/owner-pat"}

    def test_deploy_starts_by_showing_the_identity_and_waits_for_yes(self) -> None:
        proc = self.run_json(self.json_params(**self.HOST), "deploy", "no")
        self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
        self.assertIn(ACCOUNT, proc.stdout)
        first = self.calls()[0]
        self.assertEqual(first[:2], ["sts", "get-caller-identity"])
        self.assertEqual(self.cfn_ops(), [])  # nothing else ran before the yes

    def test_deploy_checks_every_value_before_any_aws_call(self) -> None:
        missing = {k: v for k, v in self.HOST.items() if k != "VPC_DNS_CIDR"}
        proc = self.run_json(self.json_params(**missing), "deploy", "yes")
        self.assertEqual(proc.returncode, 1)
        self.assertIn("VPC_DNS_CIDR is empty", proc.stderr)
        self.assertEqual(self.calls(), [])  # stopped before a, b3 or any AWS call

    def test_loopback_multica_url_is_refused_before_any_aws_call(self) -> None:
        for url in ("http://127.0.0.1:8080", "http://localhost:8080", "http://[::1]:8080", "http://0.0.0.0"):
            proc = self.run_json(self.json_params(**{**self.HOST, "MULTICA_SERVER_URL": url}), "deploy", "yes")
            self.assertEqual(proc.returncode, 1, url)
            self.assertIn("loopback", proc.stderr, url)
        self.assertEqual(self.calls(), [])
        ok = self.run_json(self.json_params(**{**self.HOST, "MULTICA_SERVER_URL": "http://10.0.1.5:8080"}), "deploy", "no")
        self.assertNotIn("loopback", ok.stderr)

    def test_check_prints_the_vpc_dns_resolver(self) -> None:
        proc = self.run_json(self.json_params(**{**self.HOST, "VPC_DNS_CIDR": "10.0.0.2/32"}), "check", "")
        self.assertIn("VPC DNS resolver: 10.20.0.2/32", proc.stdout, proc.stderr)
        self.assertIn("WARN: VPC_DNS_CIDR should be 10.20.0.2/32", proc.stdout)

    def test_check_fixes_no_deployment_and_names_regions_in_any_partition(self) -> None:
        self.state.write_text("")  # a fresh deployment: nothing fixed yet
        proc = self.run_json(self.json_params(**self.HOST), "check", "")
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        # a read-only check does not start the EXPIRES_AT clock: step a (or deploy) fixes the deployment
        self.assertNotIn("DEPLOYMENT_ID", self.state.read_text())
        self.assertNotIn("EXPIRES_AT", self.state.read_text())
        self.assertIn("no deployment yet", proc.stdout)
        self.assertNotIn("describe-stacks", [c[1] for c in self.calls()])
        # the region of each model ARN, whatever the partition (aws, aws-cn, aws-us-gov)
        for region in ("us-east-1", "cn-north-1", "us-gov-west-1"):
            self.assertIn(f"\n  {region}\n", proc.stdout)
        self.assertNotIn("foundation-model/", proc.stdout)
        # a step that needs the deployment stops before any AWS call
        self.log.unlink()
        refused = self.run_json(self.json_params(**self.HOST), "b", "yes")
        self.assertEqual(refused.returncode, 1)
        self.assertIn("run a (or deploy) first", refused.stderr)
        self.assertEqual(self.calls(), [])

    def test_net_prints_the_reboot_command_or_says_none_is_needed(self) -> None:
        self.state.write_text(self.state.read_text() + "HOST_SG_ID=sg-0aaa\nHOST_INSTANCE_ID=i-0bbb\n")
        rule = self.run_json(self.json_params(**{**self.HOST, "MULTICA_API_SG_ID": "sg-0ccc"}), "net", "")
        self.assertIn("authorize-security-group-ingress --profile demo --region us-east-1 --group-id sg-0ccc", rule.stdout)
        self.assertIn("aws ec2 reboot-instances --profile demo --region us-east-1 --instance-ids i-0bbb", rule.stdout)
        self.assertEqual(self.calls(), [])  # with an internal ALB, net only prints
        https = self.run_json(self.json_params(**self.HOST), "net", "")
        self.assertIn("No inbound rule and no reboot is needed", https.stdout)
        # over 443 it looks up the subnet's NAT gateway (read-only) and names the /32 for the control plane's WAF
        self.assertIn("add 198.51.100.7/32 to AllowedCidrs", https.stdout)
        self.assertIn("bash multica-cp.sh multica-params.json deploy --profile demo", https.stdout)
        self.assertEqual(sorted({c[1] for c in self.calls()}), ["describe-nat-gateways", "describe-route-tables"])

    def test_cleanup_lists_first_deletes_only_tagged_stacks_newest_first_after_yes(self) -> None:
        tagged = "asx-provision asx-acd-20260101t0000z"
        declined = self.run_step("cleanup", "yes\nno", FAKE_STACK_STATUS="CREATE_COMPLETE", FAKE_TAGS=tagged)
        self.assertEqual(declined.returncode, 1)
        self.assertIn("will be deleted", declined.stdout)
        # every resource of every stack is listed before the yes
        for stack in ("bridge", "-rt", "art"):
            self.assertIn(f"i-0fake{stack[-3:]}", declined.stdout)
        self.assertLess(declined.stdout.index("== resources in"), declined.stdout.index("Delete these stacks"))
        self.assertNotIn("delete-stack", self.cfn_ops())
        self.log.unlink()
        done = self.run_step("cleanup", "yes\nyes", FAKE_STACK_STATUS="CREATE_COMPLETE", FAKE_TAGS=tagged)
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
        deleted = [c[c.index("--stack-name") + 1] for c in self.calls() if c[1:2] == ["delete-stack"]]
        dep = "asx-acd-20260101t0000z"
        self.assertEqual(deleted, [f"{dep}-bridge", f"{dep}-rt", f"{dep}-art"])
        self.log.unlink()
        foreign = self.run_step("cleanup", "yes\nyes", FAKE_STACK_STATUS="CREATE_COMPLETE", FAKE_TAGS="someone-else")
        self.assertIn("skipped", foreign.stdout)
        self.assertNotIn("delete-stack", self.cfn_ops())

    def test_placeholders_stop_before_any_aws_call(self) -> None:
        shutil.copy(ROOT / "deployment" / "provision.env.example", self.params)
        proc = self.run_step("check", "")
        self.assertEqual(proc.returncode, 1)
        self.assertIn("placeholders", proc.stderr)
        self.assertEqual(self.calls(), [])


if __name__ == "__main__":
    unittest.main()
