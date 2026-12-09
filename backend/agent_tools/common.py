# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Small helpers every agent_tools module uses: time stamps, the Bot slug pattern and the App page's route."""
from __future__ import annotations

import re
import time
from datetime import datetime, timezone

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
APP_ROUTE = "/apps/agent-space-multica"


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _age_s(iso: str | None) -> float | None:
    if not iso:
        return None
    try:
        return time.time() - datetime.strptime(iso, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).timestamp()
    except ValueError:
        return None


def _iso(epoch: float | None) -> str | None:
    return datetime.fromtimestamp(epoch, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if epoch else None


def task_link(ref: str) -> str:
    return f"{APP_ROUTE}?task={ref}"
