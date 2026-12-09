# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Bot integration (0.4.0): the request queue between the app's MCP server and its backend,
plus the compact task views both the MCP tools and the Bot Dashboard record read.

0.4.5 (K-7): split by job; every caller still imports ``agent_tools`` and uses the same names.

- ``queue``: the request queue (MCP process -> backend) and who launched a task.
- ``connection``: sync settings, the backend heartbeat, the one connection derivation, the integration status.
- ``catalog``: agents, runtimes, Multica links, capacity, the owner's Bots.
- ``status``: status codes, results, buttons, the flow timeline, the card, the board, the Bot's next step.
- ``records``: the Bot Dashboard record.

Reads (status, list) come from the SQLite cache the backend's reflow keeps, never from Multica directly.
"""
from __future__ import annotations

from .catalog import (AWS_LAYER, DEVICE_PREFIXES, MODEL_FAILURES, RUNTIME_KINDS, _KIND_PREFIX, _RUNTIME_NAME, _SEPARATORS,
                      _machine, _marked_kind, _new_agent_url, agent_entry, bot_names, capacity_of, crew_agents_view, device_name,
                      directory, directory_from_cache, links_for, model_of, runtime_entry, runtime_kind, runtime_kind_and_source)
from .common import APP_ROUTE, SLUG_RE, _age_s, _iso, _now_iso, task_link
from .connection import (APPROVE_AT, DEFAULT_SYNC_INTERVAL_S, HEARTBEAT_KEY, HEARTBEAT_STALE_S, INTEGRATIONS, SIDE_PATH_ERROR_KEY,
                         STALE_SYNC_S, SYNC_INTERVALS, backend_alive, board_connection, connection_view, feedback_rounds, heartbeat,
                         integrations_view, set_feedback_rounds, set_sync_interval, settings_view, stale_after_s, sync_interval)
from .queue import (OPS, REQUEST_TTL_S, TASK_ID_RE, Perform, drain, enqueue, expire_leftover_feedback, owners, read_request, request_target, set_app_launch,
                    set_owner, wait_request)
from .records import RECORD_MAX_BYTES, RECORD_ROWS, RECORD_TYPE, bot_record
from .status import (ABANDON, ARTIFACT_ROUTE, ARTIFACT_STATUS, ATTEMPT_MESSAGES, LAUNCH_AGAIN, NEVER_LEAD, RERUN_AFTER_DELIVERY,
                     RERUN_WHILE_COLLABORATING,
                     SIGN_IN_REASONS, STAGE_OF, STAGES, TERMINAL_CODES, _final_task, actions_of, agent_of, attempts_of, board,
                     bot_pickup_of, buttons_of, card_action_of, confirm_reason, connection_needs, failure_code_of, feedback_target,
                     feedback_view, files_of, find,
                     flow_of, issue_url, launched_by_of, link_flows, live_resumptions, needs_user_of, next_step, pending_resumption, rerun_blocked_of,
                     rerun_warnings,
                     result_of, role_of, status_of, task_card, timeline_of)
