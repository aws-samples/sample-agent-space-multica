# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""The agent and runtime directory the board and list_agents show: runtime kinds, Multica links, capacity, model facts and
the owner's Kiro Crew Bots. Multica data only (cached by the backend's reflow, or live from GET /api/agents); no AWS call."""
from __future__ import annotations

import json
import re
from typing import Any
from urllib.parse import quote

from bridge import Store

from .common import APP_ROUTE, SLUG_RE

RUNTIME_KINDS = ("ec2_runner", "personal_device", "agentcore", "unknown")
#: UX_REDESIGN_0.4.md section 15.5, checked against Multica v0.11.0 (BOT_INTEGRATION_0.4.0.md section 3.8): there is no native
#: kind/label/tag field on runtimes, so the marker is a prefix the IaC puts in the daemon's device name
#: (`multica daemon start --device-name ec2-<host>` / MULTICA_DAEMON_DEVICE_NAME). Multica shows the device name as the
#: machine title in the agent picker and inside every runtime name, "Claude (<device>)".
_KIND_PREFIX = (("agentcore", "agentcore"), ("ec2", "ec2_runner"), ("device", "personal_device"))
#: board.device_prefixes (0.4.4, K-4): the prefix the "new runtime" wizard suggests per kind, from the same table.
DEVICE_PREFIXES = {kind: f"{prefix}-" for prefix, kind in _KIND_PREFIX}
_SEPARATORS = (" ", "-", "_", ":", "/", "·", ".")
_RUNTIME_NAME = re.compile(r"^(.+?)\s+\(([^)]+)\)$")  # the same split Multica's runtime-machines.ts uses


def _marked_kind(text: str) -> str | None:
    value = text.strip().lower()
    if value.startswith("[") and "]" in value:  # "[ec2] runner-1"
        value = value[1:value.index("]")] + " "
    for prefix, kind in _KIND_PREFIX:
        if value == prefix or (value.startswith(prefix) and value[len(prefix):len(prefix) + 1] in _SEPARATORS):
            return kind
    return None


def device_name(runtime: dict[str, Any]) -> str | None:
    """The daemon's device name: the part in parentheses of `name`, else the part of device_info before " · "."""
    match = _RUNTIME_NAME.match(str(runtime.get("name") or ""))
    if match:
        return match.group(2).strip()
    info = str(runtime.get("device_info") or "")
    return info.split(" · ", 1)[0].strip() or None


def runtime_kind_and_source(runtime: dict[str, Any] | None) -> tuple[str, str]:
    """(kind, source). Order: a native kind field (none in v0.11.0; read if a later Multica adds one) -> the naming
    convention on what the picker shows (custom_name, then the device name) -> other clues (metadata.launched_by,
    the whole name) -> unknown."""
    runtime = runtime or {}
    native = str(runtime.get("kind") or "").strip().lower()
    if native in RUNTIME_KINDS and native != "unknown":
        return native, "native"
    for source, text in (("custom_name", runtime.get("custom_name")), ("device_name", device_name(runtime)),
                         ("launched_by", runtime.get("launched_by")), ("name", runtime.get("name"))):
        kind = _marked_kind(str(text or ""))
        if kind:
            return kind, source
    return "unknown", "none"


def runtime_kind(runtime: dict[str, Any] | None) -> str:
    return runtime_kind_and_source(runtime)[0]


def links_for(web_url: str | None, slug: str | None) -> dict[str, Any]:
    """Multica-native pages the app links to (section 14 ruling: the app never creates agents itself).
    Routes from Multica v0.11.0 apps/web: /<workspaceSlug>/agents and /<workspaceSlug>/agents/new?runtime=<id>."""
    base = (web_url or "").rstrip("/")
    if base and slug:
        return {"app": APP_ROUTE, "multica_agents": f"{base}/{slug}/agents", "new_agent": f"{base}/{slug}/agents/new",
                "multica_chat": f"{base}/{slug}/chat", "new_agent_reason": None}
    return {"app": APP_ROUTE, "multica_agents": None, "new_agent": None, "multica_chat": None,
            "new_agent_reason": "web_url_unknown" if not base else "workspace_slug_unknown"}


def _new_agent_url(links: dict[str, Any], runtime_id: str | None) -> str | None:
    return f"{links['new_agent']}?runtime={quote(runtime_id, safe='')}" if links.get("new_agent") and runtime_id else links.get("new_agent")


def _machine(runtime: dict[str, Any]) -> str:
    """Multica v0.11.0 registers one runtime per provider a daemon offers; runtimes sharing daemon_id are one machine."""
    return str(runtime.get("daemon_id") or runtime.get("id") or "")


def runtime_entry(runtime: dict[str, Any], links: dict[str, Any], siblings: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """runtimes[] item: {id, name, kind, status, last_seen_at, providers[], new_agent_url}. providers[] are the executors the
    same daemon reports (this runtime's own provider first), e.g. claude and kiro on one runner."""
    same = [rt for rt in siblings or [runtime] if _machine(rt) == _machine(runtime)] or [runtime]
    providers = [{"provider": rt.get("provider"), "runtime_id": rt.get("id"), "status": rt.get("status"), "launch_header": rt.get("launch_header")}
                 for rt in sorted(same, key=lambda rt: rt.get("id") != runtime.get("id")) if rt.get("provider")]
    kind, kind_source = runtime_kind_and_source(runtime)
    return {"id": runtime.get("id"), "name": runtime.get("custom_name") or runtime.get("name"), "kind": kind, "kind_source": kind_source,
            "device_name": device_name(runtime), "status": runtime.get("status"), "last_seen_at": runtime.get("last_seen_at"), "created_at": runtime.get("created_at"), "providers": providers,
            "machine_id": _machine(runtime) or None, "new_agent_url": _new_agent_url(links, runtime.get("id"))}


#: Flow A step A2 (UX_REDESIGN_0.4.md section 15.2): the read-only pre-check for the AWS layer. 0.4.0 makes no AWS call of any
#: kind (no stack API either), so the layer is reported unavailable with a code the UI translates, and the one path that
#: needs no AWS (a daemon on the user's or a teammate's computer) is offered instead.
#: shortcut: static until the AWS layer ships; then fill region / bedrock / stacks from read-only describe calls.
AWS_LAYER = {"available": False, "reason": "not_in_this_version", "region": None, "bedrock_access": None, "stacks": None,
             "alternatives": [{"kind": "personal_device", "command": "multica daemon start"}]}


def capacity_of(runtimes: list[dict[str, Any]]) -> dict[str, dict[str, int]]:
    """Section 14.1: how much capacity is discovered, per kind. A machine counts once (its runtimes share daemon_id);
    it is online when any of its runtimes is online."""
    machines: dict[str, dict[str, Any]] = {}
    for rt in runtimes:
        entry = machines.setdefault(rt.get("machine_id") or str(rt.get("id")), {"kind": rt["kind"], "online": False})
        entry["online"] = entry["online"] or rt.get("status") == "online"
        if entry["kind"] == "unknown":
            entry["kind"] = rt["kind"]
    out = {kind: {"online": 0, "total": 0} for kind in RUNTIME_KINDS}
    for machine in machines.values():
        out[machine["kind"]]["total"] += 1
        out[machine["kind"]]["online"] += int(machine["online"])
    return out


def agent_entry(agent: dict[str, Any], runtime: dict[str, Any] | None, me_id: str | None, recent_ref: str | None,
                links: dict[str, Any] | None = None) -> dict[str, Any]:
    """agents[] item: {id, name, owner, shared, mine, model, runtime{id, name, kind, status}, recent_task_ref, chat_url, settings_url}.
    chat_url: Multica v0.11.0 paths.chatWithAgent -> /<slug>/chat?agent=<id> (chat-page.tsx reads ?agent= and opens a new
    compose bound to that agent; nothing is sent).
    settings_url: paths.agentDetail -> /<slug>/agents/<id>; agent-detail-page.tsx reads ?view= and opens the settings
    section it names when isAdvancedSection() accepts it ("general" is one, agent-advanced-settings.tsx). Read-only for
    users without edit rights; the app links only, never writes."""
    owner = agent.get("owner_id")
    agent_id = quote(str(agent.get("id")), safe="")
    agents_page = (links or {}).get("multica_agents")
    shared_count = agent.get("shared_with_count")
    if shared_count is None and isinstance(agent.get("shared_with"), list):
        shared_count = len(agent["shared_with"])
    known = agent.get("visibility") is not None or shared_count is not None
    runtime = runtime or {}
    return {"id": agent.get("id"), "name": agent.get("name") or None, "owner": owner,
            "shared": (agent.get("visibility") == "workspace" or bool(shared_count)) if known else None,
            # conductor ruling (UX_0.4.0 section 5 item 12): mine = this user owns the agent. Being workspace owner or admin does
            # not make another person's agent mine. Both ids are Multica user ids (agent.owner_id REFERENCES "user"(id)).
            # null only while me_id is unknown (connection.me_known false); an agent without an owner is not mine.
            "mine": (owner == me_id) if me_id else None,
            "runtime": {"id": agent.get("runtime_id"), "name": runtime.get("custom_name") or runtime.get("name"), "kind": runtime_kind(runtime),
                        "status": runtime.get("status")},
            "recent_task_ref": recent_ref, "model": agent.get("model") or None,
            "chat_url": f"{links['multica_chat']}?agent={agent_id}" if (links or {}).get("multica_chat") and agent.get("id") else None,
            "settings_url": f"{agents_page}/{agent_id}?view=general" if agents_page and agent.get("id") else None}


#: Multica failure reasons that say the model call itself failed (server/pkg/taskfailure/failure.go, v0.11.0).
MODEL_FAILURES = frozenset({"agent_error.provider_auth_or_access", "agent_error.missing_config", "agent_error.model_not_found_or_unavailable",
                            "agent_error.provider_quota_limit"})


def model_of(runtime: dict[str, Any], agents: list[dict[str, Any]], launches: list[dict[str, Any]]) -> dict[str, Any]:
    """runtimes[].model{provider, model_id, auth, last_invoke_ok, checked_at}, from Multica data only (no AWS call).
    model_id: the model set on the agents bound to this runtime ("default" when they leave it to the CLI, None if mixed or
    no agent). auth: Multica v0.11.0 records no auth method on runtimes or agents, so it is "unknown" until the AWS layer
    or the runtime reports one. last_invoke_ok: this app's own newest finished task on the runtime."""
    bound = [a for a in agents if a.get("runtime_id") == runtime.get("id")]
    models = {a.get("model") or "default" for a in bound}
    newest = None
    for launch in launches:
        for task in launch.get("tasks") or []:
            if task.get("runtime_id") == runtime.get("id") and task.get("status") in ("completed", "failed") and \
                    (newest is None or (task.get("completed_at") or "") > (newest.get("completed_at") or "")):
                newest = task
    if newest is None:
        ok = None
    elif newest["status"] == "completed":
        ok = True
    else:
        ok = False if newest.get("failure_reason") in MODEL_FAILURES else None  # other failures say nothing about the model
    return {"provider": runtime.get("provider"), "model_id": models.pop() if len(models) == 1 else None,
            "auth": "unknown", "last_invoke_ok": ok, "checked_at": (newest or {}).get("completed_at"),
            "last_failure_reason": (newest or {}).get("failure_reason") if ok is False else None}


def crew_agents_view(stored: dict[str, Any] | None) -> list[dict[str, Any]]:
    """crew_agents[]: the owner's Kiro Crew Bots this app may reach (GET /api/members, permissions.bots "read"),
    each with the pinned thread key the App page can open. shortcut: openChat on member-<slug> is not verified live."""
    return [{"id": bot.get("id"), "name": bot.get("name"), "status": bot.get("status"),
             "open_chat_ref": {"kind": "member_thread", "slot_key": f"member-{bot.get('id')}"}}
            for bot in (stored or {}).get("bots") or [] if SLUG_RE.fullmatch(str(bot.get("id") or ""))][:50]


def bot_names(crew_bots: dict[str, Any] | None) -> dict[str, str]:
    return {bot["id"]: bot["name"] for bot in crew_agents_view(crew_bots) if bot.get("name")}


def directory(agents: list[dict[str, Any]], runtimes: dict[str, dict[str, Any]], *, me_id: str | None, web_url: str | None,
              slug: str | None, launches: list[dict[str, Any]]) -> dict[str, Any]:
    """agents[], runtimes[] and links for the board and for list_agents: one shape, live or cached."""
    recent: dict[str, str] = {}
    for launch in sorted(launches, key=lambda item: item.get("created_at") or 0):
        recent[launch["agent_id"]] = launch["correlation_id"]
    links = links_for(web_url, slug)
    entries = [runtime_entry(rt, links, list(runtimes.values())) | {"model": model_of(rt, agents, launches)} for rt in runtimes.values()][:200]
    return {"agents": [agent_entry(agent, runtimes.get(agent.get("runtime_id")), me_id, recent.get(agent.get("id")), links)
                       for agent in agents if isinstance(agent.get("id"), str)][:200],
            "runtimes": entries, "capacity": capacity_of(entries), "links": links}


def directory_from_cache(store: Store, connection: dict[str, Any], launches: list[dict[str, Any]]) -> dict[str, Any]:
    """The backend's cached agents and runtimes (written by the reflow), for the board and the MCP process."""
    cached = (store.kv_get("agents_cache") or {}).get("agents") or []
    with store.tx() as db:
        runtimes = {row["runtime_id"]: json.loads(row["data"]) for row in db.execute("SELECT runtime_id, data FROM runtimes")}
    slug = (store.kv_get("workspace_meta") or {}).get("slug")
    # connection is connection_view(): its web_url already falls back on the server address (connection.web_url_of)
    return directory(cached, runtimes, me_id=connection.get("me_id"), web_url=connection.get("web_url"),
                     slug=slug, launches=launches)
