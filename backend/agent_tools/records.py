# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""The Bot Dashboard record (POST /api/member-records/{slug}): one Bot's task digest, held under the gateway's size cap."""
from __future__ import annotations

import json
from typing import Any

from .status import task_card

RECORD_TYPE = "tasks"  # stored by the gateway as agent_space_multica__tasks
RECORD_MAX_BYTES = 7 * 1024  # gateway cap is 8 KiB serialized; keep headroom
RECORD_ROWS = 12


def bot_record(snapshot: dict[str, Any], owner_map: dict[str, str], slug: str, connection_status: str,
               catalog: dict[str, Any] | None = None) -> dict[str, Any]:
    """The value one Bot's Dashboard binds as latest.agent_space_multica__tasks.data.*; held under 8 KiB."""
    entries = [entry for entry in snapshot["launches"] if owner_map.get(entry["correlation_id"]) == slug]
    by_id = {agent["id"]: agent for agent in (catalog or {}).get("agents") or []}
    cards = [task_card(entry, agents=by_id) for entry in entries]
    # 0.4.4 (K-6): only the fields the Dashboard template binds (no stage, no runtime_kind), so more rows fit under the cap.
    # 0.4.6 (flow): flow_id / flow_step / flow_total / flow_title so the panel can show a flow as one group; only on a
    # flow's rows, so a standalone row costs no bytes under the cap (the template reads a missing key as no flow).
    rows = [{"title": c["title"][:80], "issue": c["multica"]["identifier"] or "", "status_code": c["status_code"],
             "attempt": c["attempt"], "runtime": c["status_detail"]["runtime_status"] or "", "agent": c["agent"]["name"] or "",
             "needs": (c["needs_user"][0]["kind"] if c["needs_user"] else ""),
             "summary": (c["result"]["summary"] or "")[:160], "correlation_id": c["correlation_id"]}
            | ({"flow_id": c["flow"]["id"], "flow_step": c["flow"]["step"], "flow_total": c["flow"]["total_known"],
                "flow_title": (c["flow"]["title"] or "")[:60]} if c["flow"] else {})
            # 0.4.7: while another agent works on the issue (collaborating), its name, so the panel says what the page says
            | ({"collab": ((c["status_detail"].get("collaborator") or {}).get("name") or "")[:60] or "?"}
               if c["status_detail"]["reason_code"] == "collaborating" else {})
            for c in cards]
    data = {"connection": connection_status, "total": len(cards), "open": sum(1 for c in cards if not c["terminal"]),
            "needs_you": sum(1 for c in cards if c["needs_user"]), "page": "/apps/agent-space-multica", "rows": rows[:RECORD_ROWS]}
    while data["rows"] and len(json.dumps(data, ensure_ascii=False).encode("utf-8")) > RECORD_MAX_BYTES:
        data["rows"] = data["rows"][:-1]
    return data
