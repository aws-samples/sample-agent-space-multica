# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""The template, the docs, the guide in the app, the script and the example parameter files name the same parameters,
and nothing secret is written into the template. Standard library only (no cfn-lint needed):

    python3 -m unittest discover -s apps/agent-space-multica/deploy/multica-control-plane/tests

The folder ships inside the app (deploy/multica-control-plane/). The checks against the source repository's own docs
(USER_GUIDE.md, the P0 compose) are skipped in the public app export, which does not carry them.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
APP = HERE.parents[1]
ROOT = APP.parents[1]
TEMPLATE = (HERE / "template.yaml").read_text()
SCRIPT = (HERE / "multica-cp.sh").read_text()
README = (HERE / "README.md").read_text()
GUIDE_PATH = ROOT / "docs/agent-space-multica/USER_GUIDE.md"
P0_COMPOSE = ROOT / "pilot/infra/ec2/docker-compose.control-plane.yml"
GUIDE = GUIDE_PATH.read_text() if GUIDE_PATH.exists() else ""
PLAN = (APP / "ui/src/fromZeroPlan.ts").read_text()
COPY = (APP / "ui/src/copy.ts").read_text()
IN_SOURCE_REPO = GUIDE_PATH.exists() and P0_COMPOSE.exists()


def section(name: str) -> str:
    return TEMPLATE.split(f"\n{name}:\n", 1)[1].split("\n\n", 1)[0] if name != "Parameters" else \
        TEMPLATE.split("\nParameters:\n", 1)[1].split("\nRules:\n", 1)[0]


TEMPLATE_PARAMS = re.findall(r"^  ([A-Za-z]+):$", section("Parameters"), re.M)


def param_block(name: str) -> str:
    """One parameter's lines, from its name to the next parameter."""
    return re.split(r"\n  (?=[A-Za-z]+:\n)", "\n" + section("Parameters").split(f"  {name}:\n", 1)[1], maxsplit=1)[0]


class SameParameterNames(unittest.TestCase):
    def test_readme_table_lists_every_template_parameter_and_nothing_else(self):
        table = re.findall(r"^\| `([A-Za-z]+)` \|", README.split("## Parameters", 1)[1].split("\n## ", 1)[0], re.M)
        self.assertEqual(table, TEMPLATE_PARAMS)

    def test_the_app_guide_only_writes_template_parameters(self):
        plan = re.findall(r"\['([A-Za-z]+)', '[a-zA-Z]+'\]", PLAN.split("TEMPLATE_PARAMS", 1)[1].split("]\n", 1)[0] + "]")
        self.assertTrue(plan)
        self.assertLessEqual(set(plan), set(TEMPLATE_PARAMS))
        # what the guide does not ask for has a default in the template
        for name in set(TEMPLATE_PARAMS) - set(plan):
            self.assertIn("\n    Default:", param_block(name), name)

    @unittest.skipUnless(IN_SOURCE_REPO, "the public app export does not carry docs/")
    def test_the_user_guide_and_the_app_copy_name_the_parameters_they_ask_for(self):
        user_guide = GUIDE.split("### 3.5", 1)[1].split("\n## 4.", 1)[0]
        for name in ("DeploymentName", "AdminEmail", "ExposureMode", "DomainName", "CertificateArn", "AllowedCidrs",
                     "SmtpHost", "SmtpPort", "SmtpUsername", "SmtpFromEmail", "SmtpPasswordSecretArn"):
            self.assertRegex(user_guide, rf"`{name}[`=]", name)
            self.assertIn(name, COPY, name)

    def test_the_script_reads_only_template_parameters_and_outputs(self):
        for name in re.findall(r"\$\(param ([A-Za-z]+)\)", SCRIPT):
            self.assertIn(name, TEMPLATE_PARAMS, name)
        outputs = re.findall(r"^  ([A-Za-z]+):$", section("Outputs"), re.M)
        for name in re.findall(r"\$\(output ([A-Za-z]+)\)", SCRIPT):
            self.assertIn(name, outputs, name)
        self.assertIn("LoadBalancerDnsName", outputs)

    def test_example_parameter_files_use_template_parameters_and_both_modes(self):
        modes = {}
        for path in sorted(HERE.glob("params.*.example.json")):
            params = {p["ParameterKey"]: p["ParameterValue"] for p in json.loads(path.read_text())}
            self.assertLessEqual(set(params), set(TEMPLATE_PARAMS), path.name)
            modes[params["ExposureMode"]] = params
        self.assertEqual(set(modes), {"private", "public"})
        self.assertNotIn("DomainName", modes["private"])
        self.assertTrue(modes["public"]["DomainName"] and modes["public"]["CertificateArn"])

    def test_documented_commands_match_the_script(self):
        for text in (README, GUIDE, COPY, PLAN):
            for action in re.findall(r"multica-cp\.sh \S+ (deploy|verify|cleanup)", text):
                self.assertIn(f"{action})", SCRIPT.replace("deploy|verify|cleanup) ;;", "deploy) verify) cleanup)"))


class ReviewFixes(unittest.TestCase):
    """PR #19 review: A-1 one private address, A-2 the files ship in the app, A-3 private mode's limit is written down."""

    def test_private_origin_is_the_address_the_guide_opens(self):
        origin = re.search(r"- WebOrigin: !If \[IsPublic, !Sub 'https://\$\{DomainName\}', '([^']+)'\]", TEMPLATE).group(1)
        self.assertEqual(origin, "http://127.0.0.1:3000")
        self.assertIn("PRIVATE_WEB = 'http://127.0.0.1:3000'", PLAN)
        self.assertNotIn("//localhost", TEMPLATE + README + PLAN)

    def test_the_files_ship_inside_the_app_and_the_guide_copies_them_from_there(self):
        self.assertEqual(HERE.relative_to(APP).as_posix(), "deploy/multica-control-plane")
        self.assertIn("export const TEMPLATE_DIR = 'deploy/multica-control-plane'", PLAN)
        self.assertNotIn("pilot/multica-control-plane", PLAN + COPY + README)

    def test_private_mode_limit_and_alternative_are_written_down(self):
        for text in (COPY, README) + ((GUIDE,) if GUIDE else ()):
            self.assertRegex(text, r"(?i)AgentCore", "cloud runtimes are named")
            self.assertIn("NatPublicIp", text)
        self.assertIn("privateLimit", COPY)
        self.assertIn("\n  NatPublicIp:\n", TEMPLATE)

    def test_deploy_refuses_a_failed_stack_and_a_mode_switch(self):
        deploy = SCRIPT.split("deploy() {", 1)[1].split("\n}\n", 1)[0]
        self.assertIn("ROLLBACK_COMPLETE|*_FAILED)", deploy)
        self.assertIn("run cleanup, then deploy again", deploy)
        self.assertIn('[ "$old_mode" = "$MODE" ] || die', deploy)
        self.assertLess(deploy.index("old_mode"), deploy.index("cloudformation deploy"))

    def test_the_login_code_and_token_never_enter_ssm_output(self):
        # SSM keeps a Run Command's output in its history: the code is read, used and dropped on the instance.
        on_host = re.search(r"^LOGIN_ON_HOST='(.*?)'$", SCRIPT, re.S | re.M).group(1)
        login = SCRIPT.split("login_check() {", 1)[1].split("\n}\n", 1)[0]
        self.assertIn("/auth/verify-code", on_host)
        self.assertIn("/api/me", on_host)
        self.assertNotIn("/auth/verify-code", login, "verify-code is called on the instance, not here")
        self.assertNotIn("code=$(remote", SCRIPT)
        echoed = re.findall(r"echo (.*)", on_host)
        self.assertTrue(echoed)
        for line in echoed:
            self.assertNotRegex(line, r"\$(code|token)\b|\$\{(code|token)\}")


class AdminEmailIsCheckedBeforeAnyAction(unittest.TestCase):
    """PR #22 review P22-1: verify puts EMAIL into a root shell command on the instance (EMAIL='...'), and the
    parameter file it reads may differ from what CloudFormation checked at deploy."""

    PAYLOAD = "o'$(echo INJECTED >&2)'x@example.com"

    def script_pattern(self) -> str:
        return re.search(r"^EMAIL_PATTERN='([^']+)'$", SCRIPT, re.M).group(1)

    def run_script(self, email: str) -> tuple[subprocess.CompletedProcess, bool]:
        """multica-cp.sh verify with a fake aws that only records that it was called."""
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            (work / "bin").mkdir()
            marker = work / "aws-called"
            fake = work / "bin/aws"
            fake.write_text(f"#!/bin/sh\ntouch '{marker}'\nexit 1\n")
            fake.chmod(0o755)
            params = work / "params.json"
            params.write_text(json.dumps([{"ParameterKey": "DeploymentName", "ParameterValue": "demo"},
                                          {"ParameterKey": "AdminEmail", "ParameterValue": email}]))
            env = {**os.environ, "PATH": f"{work / 'bin'}{os.pathsep}{os.environ['PATH']}"}
            done = subprocess.run(["bash", str(HERE / "multica-cp.sh"), str(params), "verify", "--profile", "p", "--region", "us-west-2"],
                                  env=env, capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=60)
            return done, marker.exists()

    def test_the_old_construction_ran_a_single_quote_payload(self):
        # How verify builds the remote command: EMAIL='<value>' and the on-host script. Unchecked, the payload runs.
        done = subprocess.run(["sh", "-c", f"EMAIL='{self.PAYLOAD}'\n:"], capture_output=True, text=True, timeout=30)
        self.assertIn("INJECTED", done.stderr)

    def test_the_payload_is_refused_before_any_aws_call(self):
        done, aws_called = self.run_script(self.PAYLOAD)
        self.assertEqual(done.returncode, 1)
        self.assertIn("does not match the template's AllowedPattern", done.stderr)
        self.assertNotIn("INJECTED", done.stdout + done.stderr)
        self.assertFalse(aws_called, "the check runs before sts get-caller-identity")

    def test_an_uppercase_address_is_refused_with_a_lowercase_hint(self):
        # PR #22 recheck X-4: say plainly that capital letters are the problem
        done, aws_called = self.run_script("Admin@Example.com")
        self.assertEqual(done.returncode, 1)
        self.assertIn("uppercase is refused too, so write the address in lowercase", done.stderr)
        self.assertFalse(aws_called)

    def test_a_valid_address_passes_the_check(self):
        done, aws_called = self.run_script("admin@example.com")
        self.assertNotIn("AllowedPattern", done.stderr)
        self.assertTrue(aws_called)

    def test_the_pattern_is_the_templates_and_rejects_shell_characters(self):
        self.assertEqual(self.script_pattern(), re.search(r"AllowedPattern: '([^']+)'", param_block("AdminEmail")).group(1))
        for value in ("a'b@example.com", 'a"b@example.com', "a\\b@example.com", "a$b@example.com", "a`b`@example.com",
                      "a b@example.com", "a@example.com\nx", "Admin@example.com", "a;b@example.com"):
            match = subprocess.run(["bash", "-c", '[[ "$1" =~ $2 ]]', "_", value, self.script_pattern()], timeout=30)
            self.assertNotEqual(match.returncode, 0, repr(value))


class InstanceTypeIsAPattern(unittest.TestCase):
    """Any x86_64 type passes the template (no allowlist); a malformed value is refused before anything is created."""

    def test_pattern_not_allowlist(self):
        block = param_block("InstanceType")
        # the one pattern all three deploy templates and the app's wizard use, verbatim
        self.assertIn("    AllowedPattern: '^[a-z][a-z0-9-]*[0-9][a-z0-9-]*\\.[a-z0-9][a-z0-9-]*$'\n", block)
        self.assertNotIn("AllowedValues", block)
        self.assertIn("\n    Default: t3.medium", block)
        self.assertRegex(block, r"ConstraintDescription: must be an x86_64 instance type, .*at least 4 GiB of memory")
        self.assertIn("Graviton", block)
        self.assertIn("refuses to launch", block)
        self.assertIn("mac*.metal", block)
        # CloudFormation matches AllowedPattern against the whole value
        pattern = re.compile(re.search(r"AllowedPattern: '([^']+)'", block).group(1))
        for value in ("t3.medium", "t3.large", "m6i.large", "m6i.xlarge", "c7i.xlarge", "t3a.2xlarge", "m7i-flex.large", "c6in.xlarge", "u-6tb1.metal", "r7iz.metal-16xl", "m7i.metal-24xl"):
            self.assertTrue(pattern.fullmatch(value), value)
        for value in ("", "t3", "t3.", ".medium", "T3.medium", "t3medium", "t3.medium ", "t3.medium\n", "t3..medium", "t3.-large",
                      "t3.medium;id", "t3.$(id)", "t3_medium", "-t3.medium",
                      "t3.medium,x", "t3.'medium'", 't3."medium"', "t3.medium\nid"):
            self.assertFalse(pattern.fullmatch(value), repr(value))


class Exposure(unittest.TestCase):
    def resource(self, name: str) -> str:
        """One resource's lines, up to the next resource (two-space key) or comment."""
        return re.split(r"\n  (?=[A-Za-z#])", TEMPLATE.split(f"\n  {name}:\n", 1)[1], maxsplit=1)[0]

    def test_private_is_the_default_and_the_instance_has_no_ingress_of_its_own(self):
        self.assertIn("\n    Default: private", param_block("ExposureMode"))
        instance_sg = self.resource("InstanceSecurityGroup")
        self.assertNotIn("SecurityGroupIngress", instance_sg)
        # the only ingress to the instance: two rules from the ALB security group, public mode only
        for rule in ("InstanceIngressWebFromAlb", "InstanceIngressApiFromAlb"):
            block = self.resource(rule)
            self.assertIn("Condition: IsPublic", block)
            self.assertIn("SourceSecurityGroupId: !Ref AlbSecurityGroup", block)
            self.assertNotIn("CidrIp", block)
        self.assertEqual(len(re.findall(r"Type: AWS::EC2::SecurityGroupIngress", TEMPLATE)), 2)

    def test_public_is_https_only_and_http_only_redirects(self):
        https = self.resource("HttpsListener")
        self.assertIn("Protocol: HTTPS", https); self.assertIn("CertificateArn: !Ref CertificateArn", https)
        self.assertIn("SslPolicy: ELBSecurityPolicy-TLS13", https)
        http = self.resource("HttpRedirectListener")
        self.assertIn("Type: redirect", http); self.assertIn("Protocol: HTTPS", http); self.assertNotIn("forward", http)
        for name in ("LoadBalancer", "HttpsListener", "HttpRedirectListener", "AlbSecurityGroup", "PublicSubnetB"):
            self.assertIn("Condition: IsPublic", self.resource(name), name)

    def test_waf_only_when_allowed_cidrs_are_given(self):
        for name in ("AllowedIpSet", "WebAcl", "WebAclAssociation"):
            self.assertIn("Condition: HasAllowlist", self.resource(name), name)
        self.assertIn("DefaultAction: {Block: {}}", self.resource("WebAcl"))

    def test_instance_is_private_with_imdsv2(self):
        instance = self.resource("ControlPlane")
        self.assertIn("SubnetId: !Ref PrivateSubnet", instance)
        self.assertIn("HttpTokens: required", instance)
        self.assertNotIn("AssociatePublicIpAddress", instance)
        self.assertEqual(TEMPLATE.count("MapPublicIpOnLaunch: false"), 3)


class NoSecretsInTheTemplate(unittest.TestCase):
    def test_secrets_are_generated_and_read_at_boot(self):
        self.assertEqual(TEMPLATE.count("GenerateSecretString"), 2)
        self.assertNotRegex(TEMPLATE, r"(?<![A-Za-z])SecretString:")  # no literal secret value anywhere
        self.assertNotRegex(TEMPLATE, r"(?i)password\s*[:=]\s*['\"][^'\"$]{6,}")
        self.assertNotIn("mul_", TEMPLATE)
        user_data = TEMPLATE.split("UserData:", 1)[1].split("- WebOrigin:", 1)[0]
        self.assertIn("secretsmanager get-secret-value", user_data)
        self.assertNotRegex(user_data, r"NoEcho|SmtpPassword[^S]")  # only the secret ARN goes in

    def test_multica_auth_is_always_on(self):
        for line in ("APP_ENV=production", "ALLOW_SIGNUP=false", "ALLOWED_EMAILS=%s", "DISABLE_WORKSPACE_CREATION=true"):
            self.assertIn(line, TEMPLATE)
        self.assertNotIn("MULTICA_DEV_VERIFICATION_CODE", TEMPLATE)

    @unittest.skipUnless(IN_SOURCE_REPO, "the public app export does not carry pilot/")
    def test_images_are_pinned_as_in_the_p0_compose_that_ran_on_aws(self):
        p0 = P0_COMPOSE.read_text()
        digests = re.findall(r"@sha256:[0-9a-f]{64}", p0)
        self.assertEqual(len(digests), 3)
        for digest in digests:
            self.assertIn(digest, TEMPLATE)

    def test_script_asks_before_writing_and_only_uses_the_given_profile(self):
        self.assertIn('[ -n "$PROFILE" ] || die', SCRIPT)
        self.assertIn("sts get-caller-identity", SCRIPT.split("confirm()", 1)[1].split("stack_status()", 1)[0])
        self.assertEqual(SCRIPT.count('AWS=(aws --profile "$PROFILE" --region "$REGION")'), 1)
        self.assertNotRegex(SCRIPT, r"(?m)^\s+aws (?!--profile)")  # every AWS call goes through "${AWS[@]}"
        cleanup = SCRIPT.split("cleanup() {", 1)[1]
        self.assertLess(cleanup.index("stack_mark"), cleanup.index("delete-stack"))
        self.assertLess(cleanup.index("confirm "), cleanup.index("delete-stack"))


if __name__ == "__main__":
    unittest.main()
