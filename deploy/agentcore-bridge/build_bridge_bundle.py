#!/usr/bin/env python3
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Build a host bundle: a reproducible tar.gz the instance UserData downloads from the artifact bucket (stack A),
checks against its sha256 and runs install.sh from.

--kind bridge (default): the AgentCore bridge for stack C (BridgeBundleSha256).
--kind runner:           the EC2 runner for ../ec2-runner/stack-runner.yaml (RunnerBundleSha256).

Same input files -> same bytes (sorted members, mtime 0, uid/gid 0, gzip mtime 0), so the sha256 printed here is
the one to pass to the stack.

Usage (from the deploy folder: the app's deploy/ or your copy of it):
  python3 agentcore-bridge/build_bridge_bundle.py [--kind bridge|runner] --out <dir>/<kind>-bundle.tgz
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RUNNER = ROOT.parent / "ec2-runner"  # deploy/agentcore-bridge and deploy/ec2-runner sit side by side
KINDS = {  # kind -> {name in the bundle: source file}
    "bridge": {
        "agentcore_launcher.py": ROOT / "launcher/agentcore_launcher.py",
        "requirements.txt": ROOT / "launcher/requirements.txt",
        "asx_acb_host.py": ROOT / "deployment/bridge-host/asx_acb_host.py",
        "install.sh": ROOT / "deployment/bridge-host/install.sh",
        "asx-acb-daemon.service": ROOT / "deployment/bridge-host/asx-acb-daemon.service",
        "asx-acb-share.service": ROOT / "deployment/bridge-host/asx-acb-share.service",
    },
    "runner": {  # the same host helper (write-profile, share) and pinned boto3 as the bridge
        "requirements.txt": ROOT / "launcher/requirements.txt",
        "asx_acb_host.py": ROOT / "deployment/bridge-host/asx_acb_host.py",
        "install.sh": RUNNER / "install-runner.sh",
        "start-runner-daemon.sh": RUNNER / "start-runner-daemon.sh",
        "asx-runner-daemon.service": RUNNER / "asx-runner-daemon.service",
        "asx-runner-share.service": RUNNER / "asx-runner-share.service",
    },
}
FILES = KINDS["bridge"]  # kept for callers that read the bridge list


def build(kind: str = "bridge") -> tuple[bytes, dict[str, str]]:
    files = KINDS[kind]
    raw = io.BytesIO()
    digests: dict[str, str] = {}
    with tarfile.open(fileobj=raw, mode="w", format=tarfile.PAX_FORMAT) as tar:
        for name in sorted(files):
            data = files[name].read_bytes()
            digests[name] = hashlib.sha256(data).hexdigest()
            info = tarfile.TarInfo(name)
            info.size, info.mtime, info.uid, info.gid = len(data), 0, 0, 0
            info.uname = info.gname = ""
            info.mode = 0o755 if name.endswith(".sh") else 0o644
            tar.addfile(info, io.BytesIO(data))
    out = io.BytesIO()
    with gzip.GzipFile(fileobj=out, mode="wb", mtime=0, compresslevel=9, filename="") as gz:
        gz.write(raw.getvalue())
    return out.getvalue(), digests


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--kind", choices=sorted(KINDS), default="bridge")
    ap.add_argument("--out", required=True, type=Path)
    args = ap.parse_args(argv)
    blob, digests = build(args.kind)
    args.out.write_bytes(blob)
    sha = hashlib.sha256(blob).hexdigest()
    manifest = {"kind": args.kind, "bundle": args.out.name, "sha256": sha, "bytes": len(blob), "files": digests}
    print(json.dumps(manifest, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
