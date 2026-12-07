# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Bridge EC2 host helpers (stack C) and the stack C template: no AWS, no network.

Run: cd apps/agent-space-multica/deploy/agentcore-bridge && python3 -m unittest tests.test_bridge_host
The template checks read YAML with cfn-lint's parser (tests/cfn_template.py; pip install cfn-lint==1.61.0), so they also run
in a copy of the app's public export; they are skipped only when neither cfn-lint nor, in the source repository, ruby
is available.
"""
from __future__ import annotations

import contextlib
import hashlib
import importlib.util
import io
import json
import os
import re
import shutil
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("cfn_template", Path(__file__).with_name("cfn_template.py"))
CFN = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(CFN)
PAT = "mul_" + "A1b2C3d4E5f6G7h8I9j0"  # fake
DEVICE = "agentcore-demo-rt-main"
U1 = "11111111-1111-4111-8111-11111111111a"
U2 = "22222222-2222-4222-8222-22222222222b"


def load(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


H = load("asx_acb_host", ROOT / "deployment" / "bridge-host" / "asx_acb_host.py")


def runtime(**kw):
    base = {"id": "rt-1", "name": f"Claude ({DEVICE})", "device_info": f"{DEVICE} · 2.1.332", "status": "online",
            "visibility": "private", "shared_with": [], "last_seen_at": "2026-11-26T00:00:00Z"}
    base.update(kw)
    return base


class FakeHttp:
    def __init__(self, gets, patch=(200, None)):
        self.gets = list(gets)
        self.patch = patch
        self.calls = []

    def __call__(self, method, path, body=None):
        self.calls.append((method, path, body))
        if method == "GET":
            return self.gets.pop(0) if len(self.gets) > 1 else self.gets[0]
        return self.patch


class FakeSecrets:
    def __init__(self, value):
        self.value = value

    def get_secret_value(self, SecretId):
        return {"SecretString": self.value}


ENV = {"ASX_ACB_DEVICE_NAME": DEVICE, "ASX_ACB_SHARE_WAIT_SECONDS": "90", "ASX_ACB_SHARE_POLL_SECONDS": "30",
       "MULTICA_SERVER_URL": "http://multica.internal", "MULTICA_WORKSPACE_ID": "ws", "AWS_REGION": "ap-northeast-1",
       "ASX_ACB_PAT_SECRET_ARN": "arn:aws:secretsmanager:ap-northeast-1:123456789012:secret:asx/pat-AbCdEf"}


class HostTest(unittest.TestCase):
    def setUp(self):
        self.t = [0.0]
        self.tmp = Path(tempfile.mkdtemp(prefix="acb-host-"))

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_share(self, http, shared_with):
        env = {**ENV, "ASX_ACB_SHARED_WITH": shared_with}
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            rc = H.share(env, http, sleep=lambda s: self.t.__setitem__(0, self.t[0] + s), clock=lambda: self.t[0],
                         status_file=self.tmp / "status.json")
        return rc, out.getvalue(), json.loads((self.tmp / "status.json").read_text())

    def test_secret_formats(self):
        self.assertEqual(H.read_pat(ENV, FakeSecrets(PAT + "\n")), PAT)
        self.assertEqual(H.read_pat(ENV, FakeSecrets(json.dumps({"token": PAT}))), PAT)
        for bad in ("", "mdt_" + "x" * 20, '{"pat": "x"}', "mul_ has space"):
            with self.assertRaises(SystemExit) as ctx:
                H.read_pat(ENV, FakeSecrets(bad))
            self.assertNotIn("x" * 20, str(ctx.exception))

    def test_write_profile_merges_keys_0600_and_never_prints_the_pat(self):
        path = self.tmp / "home" / ".multica" / "profiles" / "agentcore" / "config.json"
        path.parent.mkdir(parents=True)
        path.write_text(json.dumps({"token": "mul_old_token_value", "daemon_extra": 1}))
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            H.write_profile(ENV, PAT, path)
        cfg = json.loads(path.read_text())
        self.assertEqual(cfg["token"], PAT)
        self.assertEqual(cfg["daemon_extra"], 1)
        self.assertEqual(cfg["device_name"], DEVICE)
        self.assertEqual(cfg["app_url"], "http://multica.internal")
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        self.assertNotIn(PAT, out.getvalue())
        self.assertIn(hashlib.sha256(PAT.encode()).hexdigest()[:12], out.getvalue())

    def _profile(self):
        path = self.tmp / "home" / ".multica" / "profiles" / "agentcore" / "config.json"
        path.parent.mkdir(parents=True)
        victim = self.tmp / "victim.txt"
        victim.write_text("do not touch")
        return path, victim

    def test_write_profile_never_follows_a_planted_temp_symlink(self):
        path, victim = self._profile()
        (path.parent / "config.json.tmp").symlink_to(victim)
        with contextlib.redirect_stdout(io.StringIO()):
            H.write_profile(ENV, PAT, path)
        self.assertEqual(victim.read_text(), "do not touch")
        self.assertFalse(path.is_symlink())
        self.assertEqual(json.loads(path.read_text())["token"], PAT)
        self.assertFalse((path.parent / "config.json.tmp").exists())

    def test_write_profile_refuses_a_symlinked_config_or_directory(self):
        path, victim = self._profile()
        victim.write_text(json.dumps({"secret": "root-only"}))
        path.symlink_to(victim)
        with self.assertRaises(SystemExit), contextlib.redirect_stdout(io.StringIO()):
            H.write_profile(ENV, PAT, path)
        self.assertEqual(json.loads(victim.read_text()), {"secret": "root-only"})
        # a symlinked directory in the chain is refused too
        other = self.tmp / "other"
        other.mkdir()
        multica = self.tmp / "home2" / ".multica"
        multica.parent.mkdir()
        multica.symlink_to(other)
        with self.assertRaises(SystemExit), contextlib.redirect_stdout(io.StringIO()):
            H.write_profile(ENV, PAT, multica / "profiles" / "agentcore" / "config.json")
        self.assertEqual(list(other.iterdir()), [])

    def test_redact(self):
        self.assertEqual(H.redact(f"x {PAT} y"), "x mul_[redacted] y")

    def test_pick_runtime_prefers_online_then_recent(self):
        old = runtime(id="old", status="offline", last_seen_at="2026-11-20T00:00:00Z")
        other = runtime(id="other", name="Claude (ec2-x)", device_info="ec2-x · 2.1.0")
        self.assertEqual(H.pick_runtime([old, other, runtime()], DEVICE)["id"], "rt-1")
        self.assertIsNone(H.pick_runtime([other], DEVICE))

    def test_plan_share_adds_never_removes(self):
        self.assertEqual(H.plan_share(runtime(shared_with=[U2]), [U1]),
                         {"visibility": "private", "shared_with": sorted([U1, U2])})
        self.assertIsNone(H.plan_share(runtime(shared_with=[U1, U2]), [U1]))
        self.assertIsNone(H.plan_share(runtime(visibility="public"), [U1]))
        self.assertIsNone(H.plan_share(runtime(visibility="workspace"), [U1]))  # unknown value: never narrowed
        self.assertIsNone(H.plan_share(runtime(), []))

    def test_share_waits_for_registration_then_patches_once(self):
        http = FakeHttp([(200, []), (200, [runtime()])], patch=(200, runtime(shared_with=[U1])))
        rc, out, status = self.run_share(http, U1)
        self.assertEqual(rc, 0)
        self.assertEqual([c[0] for c in http.calls], ["GET", "GET", "PATCH"])
        self.assertEqual(http.calls[-1], ("PATCH", "/api/runtimes/rt-1", {"visibility": "private", "shared_with": [U1]}))
        self.assertEqual(status["state"], "ok")
        self.assertTrue(status["changed"])
        # Second run (reboot): already shared -> no PATCH.
        http2 = FakeHttp([(200, [runtime(shared_with=[U1])])])
        rc, out, status = self.run_share(http2, U1)
        self.assertEqual((rc, [c[0] for c in http2.calls], status["changed"]), (0, ["GET"], False))

    def test_share_fails_visibly_when_runtime_never_appears(self):
        rc, out, status = self.run_share(FakeHttp([(200, {"runtimes": []})]), U1)
        self.assertEqual(rc, 1)
        self.assertIn("FAILED", out)
        self.assertEqual(status["state"], "failed")

    def test_share_stops_at_once_on_401_and_reports_403_patch(self):
        http = FakeHttp([(401, {"error": "unauthorized"})])
        rc, out, _ = self.run_share(http, U1)
        self.assertEqual((rc, len(http.calls)), (1, 1))
        rc, out, status = self.run_share(FakeHttp([(200, [runtime()])], patch=(403, {"error": "forbidden"})), U1)
        self.assertEqual(rc, 1)
        self.assertIn("runtime owner", out)

    def test_shared_with_none_keeps_private(self):
        http = FakeHttp([(200, [runtime()])])
        rc, out, status = self.run_share(http, "none")
        self.assertEqual((rc, [c[0] for c in http.calls]), (0, ["GET"]))
        self.assertIn("stays private", out)

    def test_shared_with_rejects_non_ids(self):
        with self.assertRaises(SystemExit):
            H.parse_shared_with("alice@example.com")


class BundleTest(unittest.TestCase):
    def test_bundle_is_reproducible_and_complete(self):
        b = load("build_bridge_bundle", ROOT / "build_bridge_bundle.py")
        one, digests = b.build()
        two, _ = b.build()
        self.assertEqual(one, two)
        with tarfile.open(fileobj=io.BytesIO(one)) as tar:
            names = sorted(tar.getnames())
            self.assertEqual(tar.getmember("install.sh").mode, 0o755)
        self.assertEqual(names, sorted(b.FILES))
        self.assertEqual(set(digests), set(b.FILES))


@unittest.skipUnless(CFN.AVAILABLE, CFN.WHY)
class StackCTemplateTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = (ROOT / "deployment" / "stack-c-bridge.yaml").read_text()
        cls.t = CFN.load(ROOT / "deployment" / "stack-c-bridge.yaml")
        cls.b = CFN.load(ROOT / "deployment" / "stack-b-runtime.yaml")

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
        for t in (self.t, self.b):
            known = set(t["Parameters"]) | set(t["Resources"]) | {"AWS::AccountId", "AWS::Region", "AWS::Partition",
                                                                 "AWS::StackName"}
            sub_locals = {"R"}
            missing = self.refs(t["Resources"], set()) | self.refs(t.get("Outputs", {}), set())
            self.assertEqual(missing - known - sub_locals, set())
            for res in t["Resources"].values():
                if "Condition" in res:
                    self.assertIn(res["Condition"], t["Conditions"])

    def test_no_ingress_and_only_needed_egress(self):
        sg = self.t["Resources"]["BridgeSecurityGroup"]["Properties"]
        self.assertEqual(sg["SecurityGroupIngress"], [])
        self.assertFalse([r for r in self.t["Resources"].values() if r["Type"] == "AWS::EC2::SecurityGroupIngress"])
        ports = sorted((e["IpProtocol"], e["FromPort"]) for e in sg["SecurityGroupEgress"])
        self.assertEqual(ports, [("tcp", 53), ("tcp", 443), ("udp", 53)])
        # The only rule outside the bridge SG's own list is on the bridge SG too: never on the Multica side.
        egress = self.t["Resources"]["BridgeEgressToMulticaApi"]["Properties"]
        self.assertEqual(egress["GroupId"], {"Ref": "BridgeSecurityGroup"})
        nic = self.t["Resources"]["BridgeInstance"]["Properties"]["NetworkInterfaces"][0]
        self.assertIs(nic["AssociatePublicIpAddress"], False)
        md = self.t["Resources"]["BridgeInstance"]["Properties"]["MetadataOptions"]
        self.assertEqual((md["HttpTokens"], md["HttpPutResponseHopLimit"]), ("required", 1))

    def test_role_is_least_privilege(self):
        role = self.t["Resources"]["BridgeRole"]["Properties"]
        # only this stack's own policy; no AWS managed policy such as AmazonSSMManagedInstanceCore: no SSM
        self.assertEqual(role["ManagedPolicyArns"], [{"Ref": "BridgeRolePolicy"}])
        self.assertNotIn("Policies", role)
        stmts = self.t["Resources"]["BridgeRolePolicy"]["Properties"]["PolicyDocument"]["Statement"]
        actions = sorted(a for s in stmts for a in ([s["Action"]] if isinstance(s["Action"], str) else s["Action"]))
        self.assertEqual(actions, sorted([
            "secretsmanager:GetSecretValue", "bedrock-agentcore:InvokeAgentRuntime",
            "bedrock-agentcore:StopRuntimeSession", "logs:CreateLogStream", "logs:PutLogEvents",
            "logs:DescribeLogStreams", "s3:GetObject", "s3:GetObjectVersion"]))
        self.assertNotIn("*", json.dumps([s["Resource"] for s in stmts]).replace(":log-stream:*", ""))
        self.assertEqual(stmts[0]["Resource"], {"Ref": "OwnerPatSecretArn"})

    def test_pat_never_in_template_defaults_userdata_or_outputs(self):
        self.assertIsNone(re.search(r"\b(mul|mat|mdt)_[A-Za-z0-9]", self.raw))
        for name, p in self.t["Parameters"].items():
            self.assertNotRegex(str(p.get("Default", "")), r"^(mul|mat|mdt)_", name)
        ud = json.dumps(self.t["Resources"]["BridgeInstance"]["Properties"]["UserData"])
        self.assertIn("OwnerPatSecretArn", ud)
        self.assertNotIn("get-secret-value", ud)
        self.assertNotIn("Token", json.dumps(self.t["Outputs"]))
        self.assertNotIn("Pat", " ".join(self.t["Outputs"]))

    def test_device_name_comes_from_parameters(self):
        self.assertEqual(self.t["Outputs"]["DeviceName"]["Value"],
                         {"Fn::Sub": "agentcore-${DeploymentName}-rt-${Purpose}"})
        ud = self.t["Resources"]["BridgeInstance"]["Properties"]["UserData"]["Fn::Base64"]["Fn::Sub"]
        self.assertIn("ASX_ACB_DEVICE_NAME=agentcore-${DeploymentName}-rt-${Purpose}\n", ud)
        self.assertLess(len(ud.encode()), 16384)  # EC2 user-data limit

    def test_stack_b_shared_host_policy_is_optional(self):
        self.assertEqual(self.b["Resources"]["BridgeInvokePolicy"]["Condition"], "HasBridgeRole")
        self.assertEqual(self.b["Parameters"]["BridgeRoleName"]["Default"], "")

    def test_templates_fit_template_body(self):
        for name in ("stack-a-artifacts.yaml", "stack-b-runtime.yaml", "stack-c-bridge.yaml"):
            self.assertLess(len((ROOT / "deployment" / name).read_bytes()), 51200, name)


if __name__ == "__main__":
    unittest.main()
