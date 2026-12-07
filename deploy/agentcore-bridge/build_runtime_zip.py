#!/usr/bin/env python3
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Build the AgentCore direct-code ZIP: runtime/main.py + the Claude Code CLI bundled in claude-agent-sdk (linux arm64).

Usage: python3 build_runtime_zip.py --work-dir <scratch dir> --manifest <json path>
The wheel is downloaded from PyPI and checked against the sha256 PyPI publishes before anything is extracted.
The ZIP is reproducible (fixed timestamps and order) and is written to <work-dir>/runtime.zip, not to the repo.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import urllib.request
import zipfile
from pathlib import Path

SDK = "claude-agent-sdk"
SDK_VERSION = "0.2.189"
WHEEL_TAG = "manylinux_2_17_aarch64"
WHEEL_HOST = "https://files.pythonhosted.org/"  # PyPI's file host: the only place a wheel is downloaded from
HERE = Path(__file__).resolve().parent
EPOCH = (2026, 1, 1, 0, 0, 0)
MAX_ZIP = 250 * 1024 * 1024  # AgentCore direct code: 250 MB zipped, 750 MB unzipped
MAX_UNZIPPED = 750 * 1024 * 1024


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch_wheel(work: Path) -> tuple[Path, dict]:
    meta = json.load(urllib.request.urlopen(f"https://pypi.org/pypi/{SDK}/{SDK_VERSION}/json", timeout=60))  # nosec B310 -- fixed https://pypi.org URL  # nosemgrep: dynamic-urllib-use-detected
    wheel = next(f for f in meta["urls"] if f["filename"].endswith(f"{WHEEL_TAG}.whl"))
    if not str(wheel["url"]).startswith(WHEEL_HOST):  # 0.5.3: only PyPI's file host; the sha256 below is checked too
        raise RuntimeError(f"wheel URL is not on {WHEEL_HOST}")
    path = work / wheel["filename"]
    if not path.exists() or sha256_file(path) != wheel["digests"]["sha256"]:
        tmp = path.with_suffix(".part")
        with urllib.request.urlopen(wheel["url"], timeout=600) as resp, tmp.open("wb") as out:  # nosec B310 -- checked against WHEEL_HOST above  # nosemgrep: dynamic-urllib-use-detected
            for chunk in iter(lambda: resp.read(1 << 20), b""):
                out.write(chunk)
        tmp.replace(path)
    got = sha256_file(path)
    if got != wheel["digests"]["sha256"]:
        raise SystemExit(f"wheel sha256 mismatch: {got}")
    return path, {"filename": wheel["filename"], "url": wheel["url"], "sha256": got, "size": wheel["size"]}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--work-dir", required=True, type=Path)
    ap.add_argument("--manifest", required=True, type=Path)
    args = ap.parse_args()
    work = args.work_dir
    work.mkdir(parents=True, exist_ok=True)
    wheel_path, wheel = fetch_wheel(work)
    with zipfile.ZipFile(wheel_path) as whl:
        member = next(n for n in whl.namelist() if n.endswith("/_bundled/claude"))
        binary = work / "claude"
        with whl.open(member) as src, binary.open("wb") as dst:
            for chunk in iter(lambda: src.read(1 << 20), b""):
                dst.write(chunk)
    elf = binary.read_bytes()[:20]
    if elf[:4] != b"\x7fELF" or int.from_bytes(elf[18:20], "little") != 183:  # EM_AARCH64
        raise SystemExit("bundled claude is not a linux arm64 ELF")
    out = work / "runtime.zip"
    entries = [("main.py", (HERE / "runtime" / "main.py").read_bytes(), 0o644), ("bin/claude", None, 0o755)]
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, data, mode in entries:
            info = zipfile.ZipInfo(name, EPOCH)
            info.external_attr = (0o100000 | mode) << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            if data is None:
                with binary.open("rb") as src, z.open(info, "w") as dst:
                    for chunk in iter(lambda: src.read(1 << 20), b""):
                        dst.write(chunk)
            else:
                z.writestr(info, data)
    unzipped = sum(i.file_size for i in zipfile.ZipFile(out).infolist())
    zip_size = out.stat().st_size
    if zip_size > MAX_ZIP or unzipped > MAX_UNZIPPED:
        raise SystemExit(f"package too large: zip {zip_size}, unzipped {unzipped}")
    zip_sha = sha256_file(out)
    manifest = {
        "schema_version": 1,
        "sdk": {"name": SDK, "version": SDK_VERSION, "wheel": wheel},
        "bundled_member": member,
        "claude_binary": {"sha256": sha256_file(binary), "size": binary.stat().st_size, "elf_machine": "aarch64"},
        "main_py_sha256": hashlib.sha256(entries[0][1]).hexdigest(),
        "zip": {"name": "runtime.zip", "sha256": zip_sha, "size": zip_size, "unzipped_size": unzipped,
                "sha256_b64": base64.b64encode(bytes.fromhex(zip_sha)).decode()},
        "limits": {"zip_max": MAX_ZIP, "unzipped_max": MAX_UNZIPPED},
        "note": "claude --version cannot run on the build host (arm64 Linux binary); runtime op=selftest reports it.",
    }
    args.manifest.parent.mkdir(parents=True, exist_ok=True)
    args.manifest.write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps(manifest["zip"]))


if __name__ == "__main__":
    main()
