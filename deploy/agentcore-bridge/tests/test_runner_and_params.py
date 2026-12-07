# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""The EC2 runner template, and the four places that name the provisioning parameters: no AWS, no network.

- the EC2 runner stack (deploy/ec2-runner/stack-runner.yaml): references resolve, no inbound rule, least
  privilege, no PAT anywhere, device name from parameters, UserData under 16 KB;
- parameter names agree across provision.sh (PARAM_KEYS), provision.env.example, DEPLOY.md and the App's
  generator (apps/agent-space-multica/ui/src/cfnGuide.ts), and the wizard's commands use real script steps;
- the parameter file the App generates, mapped to stack parameters exactly as provision.sh maps them, is accepted
  by stack C and by the runner stack (every key exists, every required one is set, AllowedPattern / AllowedValues /
  number ranges hold).

Template checks read YAML with cfn-lint's parser (tests/cfn_template.py; pip install cfn-lint==1.61.0), so they also run in a
copy of the app's public export; the generator runs under node. Each part is skipped when its tool is missing.
Run: cd apps/agent-space-multica/deploy/agentcore-bridge && python3 -m unittest tests.test_runner_and_params
"""
from __future__ import annotations

import importlib.util
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT.parents[1]   # apps/agent-space-multica
SCRIPT = ROOT / "deployment" / "provision.sh"
UI = APP / "ui"
RUNNER = ROOT.parent / "ec2-runner" / "stack-runner.yaml"
STACK_C = ROOT / "deployment" / "stack-c-bridge.yaml"
_spec = importlib.util.spec_from_file_location("cfn_template", Path(__file__).with_name("cfn_template.py"))
CFN = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(CFN)


def template(path: Path) -> dict:
    return CFN.load(path)


def script_param_keys() -> list[str]:
    m = re.search(r'^PARAM_KEYS="([^"]+)"', SCRIPT.read_text(), re.M)
    return m.group(1).split()


def script_steps() -> set[str]:
    body = SCRIPT.read_text().split('case "$STEP" in', 1)[1]
    return set(re.findall(r"^([a-z0-9]+)\)\s*$", body, re.M))


def script_mapping(platform: str) -> dict[str, str]:
    """CloudFormation key -> shell expression in the `c` step's params_json call for one platform."""
    text = SCRIPT.read_text().split("\nc)\n", 1)[1].split("\n  ;;", 1)[0]
    branch = text.split("  else\n", 1)[0 if platform == "ec2" else 1]
    call = branch.split('params_json "$WORK/c.json"', 1)[1].split("\n    echo", 1)[0]
    return dict(re.findall(r'(\w+)="([^"]*)"', call))


def generated(platform: str, fields: dict) -> dict:
    code = ("import('./src/cfnGuide.ts').then((m) => console.log(JSON.stringify("
            f"m.cfnParams({json.dumps(platform)}, {{...m.CFN_DEFAULTS, ...{json.dumps(fields)}}}))))")
    out = subprocess.run(["node", "--input-type=module", "-e", code], cwd=UI, check=True, capture_output=True, text=True)
    return json.loads(out.stdout)


FIELDS = {
    "awsProfile": "test", "region": "us-east-1", "expectedAccount": "123456789012", "ownerTag": "platform-team",
    "deploymentName": "demo", "purpose": "main", "multicaServerUrl": "http://internal-multica.example",
    "workspaceId": "00000000-0000-4000-8000-000000000000", "sharedWith": "11111111-1111-4111-8111-11111111111a",
    "modelId": "us.anthropic.claude-sonnet-4-6", "foundationModelId": "anthropic.claude-sonnet-4-6",
    "vpcId": "vpc-0123456789abcdef0",
    "subnetId": "subnet-0123456789abcdef0", "vpcDnsCidr": "10.0.0.2/32", "apiSgId": "sg-0123456789abcdef0",
}
# Facts earlier steps write into the state file (stack A, b3, stack B), with valid sample values.
STATE = {
    "DEPLOYMENT_ID": "asx-acd-20260101t0000z", "EXPIRES_AT": "2026-02-01T00:00:00Z", "ARTIFACT_BUCKET": "asx-acd-bucket",
    "BUNDLE_VERSION_ID": "v1", "BUNDLE_SHA256": "0" * 64,
    "PAT_SECRET_ARN": "arn:aws:secretsmanager:us-east-1:123456789012:secret:asx/pat-AbCdEf",
    "RUNTIME_ARN": "arn:aws:bedrock-agentcore:us-east-1:123456789012:runtime/asx_acd_20260101t0000z-AbCdEf1234",
}


def expand(expr: str, env: dict) -> str:
    """Evaluate the subset of shell expansion params_json uses: $VAR, ${VAR}, ${VAR:-default}, literals."""
    def one(m: re.Match) -> str:
        name, default = m.group(1) or m.group(3), m.group(2)
        return env.get(name) or (default or "")
    return re.sub(r"\$\{(\w+)(?::-([^}]*))?\}|\$(\w+)", one, expr)


class ParamNamesAgree(unittest.TestCase):
    def test_script_example_deploy_doc_and_app_name_the_same_keys(self):
        keys = script_param_keys()
        example = re.findall(r"^#?\s*([A-Z][A-Z0-9_]*)=", (ROOT / "deployment" / "provision.env.example").read_text(), re.M)
        self.assertEqual(sorted(set(example)), sorted(keys))
        ui = re.search(r"CFN_PARAM_KEYS = \[(.*?)\] as const", (UI / "src" / "cfnGuide.ts").read_text(), re.S).group(1)
        self.assertEqual(re.findall(r"'([A-Z0-9_]+)'", ui), [k for k in keys if k != "STATE_FILE"])
        deploy = (ROOT / "DEPLOY.md").read_text()
        missing = [k for k in keys if f"`{k}`" not in deploy]
        self.assertEqual(missing, [], "every parameter is explained in DEPLOY.md")

    def test_wizard_and_app_commands_use_real_steps(self):
        steps = script_steps()
        self.assertTrue({"deploy", "check", "a", "b3", "b", "c", "net", "verify", "cleanup"} <= steps, steps)
        copy = (UI / "src" / "copy.ts").read_text() + (UI / "src" / "cfnGuide.ts").read_text()
        used = set(re.findall(r"provision\.sh (?:my-deploy\.json|\$\{CFN_FILE\}) ([a-z0-9]+)", copy))
        used |= set(re.findall(r"run\('([a-z0-9]+)'\)", copy))
        self.assertTrue(used, "the wizard shows script commands")
        self.assertEqual(used - steps, set())


@unittest.skipUnless(CFN.AVAILABLE and shutil.which("node"), CFN.WHY + "; and node")
class GeneratedFileIsAccepted(unittest.TestCase):
    def check_against(self, platform: str, path: Path):
        tpl = template(path)["Parameters"]
        params = generated(platform, FIELDS)
        self.assertFalse([k for k, v in params.items() if "<" in v], params)  # filled fields leave no placeholder
        env = {**params, **STATE}
        cfn = {key: expand(expr, env) for key, expr in script_mapping(platform).items()}
        self.assertEqual(sorted(set(cfn) - set(tpl)), [], "every key the script passes exists in the template")
        required = [k for k, p in tpl.items() if "Default" not in p]
        self.assertEqual(sorted(k for k in required if k not in cfn), [], "every required parameter is passed")
        for key, value in cfn.items():
            spec = tpl[key]
            if "AllowedPattern" in spec:
                self.assertRegex(value, spec["AllowedPattern"], key)
            if "AllowedValues" in spec:
                self.assertIn(value, [str(v) for v in spec["AllowedValues"]], key)
            if spec["Type"] == "Number":
                self.assertTrue(spec.get("MinValue", 0) <= int(value) <= spec.get("MaxValue", 1 << 31), key)
            if spec["Type"] == "AWS::EC2::VPC::Id":
                self.assertRegex(value, r"^vpc-[0-9a-f]+$", key)
            if spec["Type"] == "AWS::EC2::Subnet::Id":
                self.assertRegex(value, r"^subnet-[0-9a-f]+$", key)
            if spec["Type"] == "CommaDelimitedList":
                self.assertEqual(len(value.split(",")), 2, key)
        return cfn

    def test_agentcore_file_is_accepted_by_stack_c(self):
        cfn = self.check_against("agentcore", STACK_C)
        self.assertEqual(cfn["AllowedModels"], FIELDS["modelId"])

    def test_ec2_file_is_accepted_by_the_runner_stack(self):
        cfn = self.check_against("ec2", RUNNER)
        self.assertEqual(cfn["RunnerBundleKey"], "asx-acd-20260101t0000z/runner-bundle.tgz")

    def test_an_unfilled_file_keeps_placeholders_the_script_refuses(self):
        params = generated("ec2", {})
        self.assertIn("<", params["VPC_ID"])
        self.assertEqual(params["PLATFORM"], "ec2")


class RunnerBundle(unittest.TestCase):
    def test_runner_bundle_is_reproducible_complete_and_shares_the_host_helper(self):
        import importlib.util
        import io
        import tarfile
        spec = importlib.util.spec_from_file_location("build_bridge_bundle", ROOT / "build_bridge_bundle.py")
        b = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(b)
        one, digests = b.build("runner")
        self.assertEqual(one, b.build("runner")[0])
        with tarfile.open(fileobj=io.BytesIO(one)) as tar:
            self.assertEqual(sorted(tar.getnames()), sorted(b.KINDS["runner"]))
            self.assertEqual(tar.getmember("install.sh").mode, 0o755)
            self.assertEqual(tar.getmember("start-runner-daemon.sh").mode, 0o755)
        # the same write-profile and share code as the AgentCore bridge, byte for byte
        self.assertEqual(digests["asx_acb_host.py"], b.build("bridge")[1]["asx_acb_host.py"])

    def test_every_build_source_ships_with_the_app(self):
        """The public export holds only the app folder: both bundles and runtime.zip build from deploy/ alone.
        The bridge bundle needs agentcore-bridge/ only; the runner bundle also its sibling ec2-runner/."""
        import importlib.util
        spec = importlib.util.spec_from_file_location("build_bridge_bundle", ROOT / "build_bridge_bundle.py")
        b = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(b)
        deploy = ROOT.parent.resolve()
        for kind, wants in (("bridge", {ROOT.resolve()}), ("runner", {ROOT.resolve(), (deploy / "ec2-runner").resolve()})):
            homes = {next(p for p in wants if src.resolve().is_relative_to(p)) for src in b.KINDS[kind].values()}
            self.assertTrue(all(src.resolve().is_relative_to(deploy) for src in b.KINDS[kind].values()), kind)
            self.assertLessEqual(homes, wants, kind)
        zip_src = (ROOT / "build_runtime_zip.py").read_text()
        self.assertNotIn("parents[", zip_src)  # runtime.zip: runtime/main.py next to it + the sha256-pinned PyPI wheel
        self.assertNotIn("pilot", zip_src)


# The one InstanceType pattern every template uses, verbatim; the app's wizard checks the same string.
INSTANCE_TYPE_PATTERN = r"^[a-z][a-z0-9-]*[0-9][a-z0-9-]*\.[a-z0-9][a-z0-9-]*$"
CONTROL_PLANE = ROOT.parent / "multica-control-plane" / "template.yaml"
# Machine types outside the old allowlists, each in a real x86_64 family, and values a type can never be.
OTHER_X86_TYPES = ("m6i.large", "c7i.xlarge", "t3a.2xlarge", "c7i-flex.large", "m5zn.12xlarge", "c6in.xlarge", "u-6tb1.metal", "r7iz.metal-16xl", "m7i.metal-24xl")
NOT_A_TYPE = ("", "t3", "t3.", ".medium", "T3.medium", "t3medium", "t3.medium ", " t3.medium", "t3.medium\n",
              "t3..medium", "t3.-large", "t3.medium;id", "t3.$(id)", "t3_medium", "-t3.medium", "t3.medium,x", "t3.'medium'", 't3."medium"', "t3.medium\nid")


def instance_type_param(path: Path) -> dict[str, str]:
    """The InstanceType parameter's scalar keys, read from the YAML text (standard library only)."""
    block = re.split(r"\n  (?=[A-Za-z]+:\n)", path.read_text().split("\n  InstanceType:\n", 1)[1], maxsplit=1)[0]
    out = {}
    for key, value in re.findall(r"^    ([A-Za-z]+): (.*)$", block, re.M):
        out[key] = value[1:-1].replace("''", "'") if value.startswith("'") else value
    return out


class InstanceTypeIsAPattern(unittest.TestCase):
    """Any x86_64 type passes the template (no allowlist); a malformed value is refused before anything is created."""

    def check(self, path: Path, default: str, memory: str):
        p = instance_type_param(path)
        self.assertNotIn("AllowedValues", p, path.name)
        self.assertEqual(p["Default"], default, path.name)
        self.assertIn("x86_64", p["ConstraintDescription"], path.name)
        self.assertIn(f"at least {memory} of memory", p["ConstraintDescription"], path.name)
        self.assertIn("Graviton", p["Description"], path.name)
        self.assertIn("refuses to launch", p["Description"], path.name)
        self.assertIn("mac*.metal", p["Description"], path.name)
        # CloudFormation matches AllowedPattern against the whole value
        pattern = re.compile(p["AllowedPattern"])
        for value in (default, "t3.small", "t3.medium") + OTHER_X86_TYPES:
            self.assertTrue(pattern.fullmatch(value), f"{path.name}: {value!r} should pass")
        for value in NOT_A_TYPE:
            self.assertFalse(pattern.fullmatch(value), f"{path.name}: {value!r} should be refused")

    def test_all_three_templates_use_the_agreed_pattern_verbatim(self):
        for path in (CONTROL_PLANE, RUNNER, STACK_C):
            self.assertEqual(instance_type_param(path)["AllowedPattern"], INSTANCE_TYPE_PATTERN, path.name)

    def test_runner_stack(self):
        self.check(RUNNER, "t3.medium", "2 GiB")

    def test_bridge_stack_c(self):
        self.check(STACK_C, "t3.small", "2 GiB")


@unittest.skipUnless(CFN.AVAILABLE, CFN.WHY)
class RunnerTemplate(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = RUNNER.read_text()
        cls.t = template(RUNNER)

    def refs(self, node, out):
        if isinstance(node, dict):
            for k, v in node.items():
                if k == "Ref":
                    out.add(v)
                elif k == "Fn::GetAtt":
                    out.add(v[0] if isinstance(v, list) else v.split(".")[0])
                elif k == "Fn::Sub":
                    s = v if isinstance(v, str) else v[0]
                    out.update(x.split(".")[0] for x in re.findall(r"\$\{(?!!)([A-Za-z0-9:.]+)\}", s))
                    if isinstance(v, list):
                        self.refs(v[1], out)
                else:
                    self.refs(v, out)
        elif isinstance(node, list):
            for x in node:
                self.refs(x, out)
        return out

    def test_every_reference_resolves(self):
        known = set(self.t["Parameters"]) | set(self.t["Resources"]) | {"AWS::AccountId", "AWS::Region",
                                                                        "AWS::Partition", "AWS::StackName", "R"}
        missing = self.refs(self.t["Resources"], set()) | self.refs(self.t["Outputs"], set())
        self.assertEqual(missing - known, set())
        for res in self.t["Resources"].values():
            if "Condition" in res:
                self.assertIn(res["Condition"], self.t["Conditions"])

    def test_no_ingress_no_public_ip_imdsv2(self):
        sg = self.t["Resources"]["RunnerSecurityGroup"]["Properties"]
        self.assertEqual(sg["SecurityGroupIngress"], [])
        self.assertFalse([r for r in self.t["Resources"].values() if r["Type"] == "AWS::EC2::SecurityGroupIngress"])
        self.assertEqual(sorted((e["IpProtocol"], e["FromPort"]) for e in sg["SecurityGroupEgress"]),
                         [("tcp", 53), ("tcp", 443), ("udp", 53)])
        self.assertEqual(self.t["Resources"]["RunnerEgressToMulticaApi"]["Properties"]["GroupId"], {"Ref": "RunnerSecurityGroup"})
        inst = self.t["Resources"]["RunnerInstance"]["Properties"]
        self.assertIs(inst["NetworkInterfaces"][0]["AssociatePublicIpAddress"], False)
        self.assertEqual((inst["MetadataOptions"]["HttpTokens"], inst["MetadataOptions"]["HttpPutResponseHopLimit"]),
                         ("required", 1))
        self.assertIs(inst["BlockDeviceMappings"][0]["Ebs"]["Encrypted"], True)

    def test_role_is_least_privilege(self):
        role = self.t["Resources"]["RunnerRole"]["Properties"]
        # only this stack's own policy; no AWS managed policy such as AmazonSSMManagedInstanceCore: no SSM
        self.assertEqual(role["ManagedPolicyArns"], [{"Ref": "RunnerRolePolicy"}])
        self.assertNotIn("Policies", role)
        stmts = self.t["Resources"]["RunnerRolePolicy"]["Properties"]["PolicyDocument"]["Statement"]
        actions = sorted({a for s in stmts for a in ([s["Action"]] if isinstance(s["Action"], str) else s["Action"])})
        self.assertEqual(actions, sorted([
            "secretsmanager:GetSecretValue", "bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream",
            "logs:CreateLogStream", "logs:PutLogEvents", "logs:DescribeLogStreams", "s3:GetObject", "s3:GetObjectVersion"]))
        fm = next(s for s in stmts if s["Sid"] == "InvokeFoundationModelOnlyThroughThatProfile")
        # the foundation model in any region the profile routes to (2, 3 or more), but only through that one profile
        self.assertEqual(fm["Resource"], {"Fn::Sub": "arn:${AWS::Partition}:bedrock:*::foundation-model/${FoundationModelId}"})
        self.assertEqual(fm["Condition"]["StringEquals"]["bedrock:InferenceProfileArn"], {"Fn::Sub":
                         "arn:${AWS::Partition}:bedrock:${AWS::Region}:${AWS::AccountId}:inference-profile/${ModelId}"})
        others = [s["Resource"] for s in stmts if s is not fm]
        self.assertNotIn("*", json.dumps(others).replace(":log-stream:*", ""))
        self.assertNotIn("FoundationModelRegions", self.t["Parameters"])

    def test_pat_never_in_template_and_device_name_from_parameters(self):
        self.assertIsNone(re.search(r"\b(mul|mat|mdt)_[A-Za-z0-9]", self.raw))
        ud = self.t["Resources"]["RunnerInstance"]["Properties"]["UserData"]["Fn::Base64"]["Fn::Sub"]
        self.assertNotIn("get-secret-value", ud)
        self.assertIn("ASX_ACB_DEVICE_NAME=ec2-${DeploymentName}-rt-${Purpose}\n", ud)
        self.assertIn("RUNNER_NAME=${DeploymentName}-rt-${Purpose}\n", ud)
        self.assertEqual(self.t["Outputs"]["DeviceName"]["Value"], {"Fn::Sub": "ec2-${DeploymentName}-rt-${Purpose}"})
        self.assertNotIn("Pat", " ".join(self.t["Outputs"]))
        self.assertLess(len(ud.encode()), 16384)
        self.assertLess(len(self.raw.encode()), 51200)


class RuntimeZipWheelHost(unittest.TestCase):
    def test_a_wheel_url_off_pypi_is_refused_before_download(self):
        """0.5.3 (security scan finding): build_runtime_zip only downloads a wheel from PyPI's file host."""
        import io
        import tempfile
        spec = importlib.util.spec_from_file_location("build_runtime_zip", ROOT / "build_runtime_zip.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        meta = {"urls": [{"filename": f"x-{mod.WHEEL_TAG}.whl", "url": "https://example.com/x.whl", "digests": {"sha256": "0" * 64}}]}
        opened = []

        def fake_urlopen(url, timeout=None):
            opened.append(url)
            return io.BytesIO(json.dumps(meta).encode())
        real = mod.urllib.request.urlopen
        mod.urllib.request.urlopen = fake_urlopen
        try:
            with tempfile.TemporaryDirectory() as work, self.assertRaises(RuntimeError):
                mod.fetch_wheel(Path(work))
        finally:
            mod.urllib.request.urlopen = real
        self.assertEqual(len(opened), 1)  # only the PyPI metadata; the off-PyPI wheel is never fetched


if __name__ == "__main__":
    unittest.main()
