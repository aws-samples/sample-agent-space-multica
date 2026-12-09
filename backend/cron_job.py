# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""App cron backstop (design §00.7, reviewer §6.4 item 4): one reflow pass even when the
backend process is not running. Uses the same SQLite store and lease as the backend, so a
concurrent pass is skipped and resume-once still holds through the unique key."""
from __future__ import annotations

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import runtime  # noqa: E402


def run(ctx: object = None) -> None:
    directory = runtime.data_dir()
    if not (directory / "bridge.sqlite3").exists():
        return  # nothing launched yet
    bridge = runtime.open_bridge(directory)
    runtime.sync_once(bridge, directory, holder=f"cron-{os.getpid()}", reason="cron", record_failure=False)
    # silent by design: the dashboard reads the result from storage, no notification


if __name__ == "__main__":
    run()
