#!/usr/bin/env python3
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""Bridge-host helpers for the AgentCore bridge EC2 (stack C), run by systemd. Two subcommands:

  write-profile  (ExecStartPre of asx-acb-daemon, as root) reads the dedicated runtime-owner PAT from Secrets
                 Manager and writes the daemon's Multica profile config (0600, owner mbridge). Run on every start,
                 so a PAT rotated in Secrets Manager takes effect on the next restart.
  share          (asx-acb-share, oneshot, as mbridge) waits until the daemon has registered its runtime, then
                 adds the members in ASX_ACB_SHARED_WITH to the runtime's shared_with with the same owner PAT
                 (PATCH /api/runtimes/{id}, V2). Idempotent: a member already on the list is not sent again, and
                 a member is never removed. Exit 1 on failure, so `systemctl status asx-acb-share` shows it.

The PAT is read into memory only: never printed, logged, put in argv or in the environment. Log lines carry its
sha256 prefix at most. Every line goes through redact() before it is written.

Settings come from /etc/asx-acb/bridge.env (EnvironmentFile of both units); none of them is secret.
"""
from __future__ import annotations

import datetime
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Callable

TOKEN_RE = re.compile(r"\b(mat|mul|mdt)_[A-Za-z0-9_\-]{4,}")
UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
# The Multica profile and state dir: "agentcore" on the AgentCore bridge (stack C); the EC2 runner sets
# ASX_ACB_PROFILE=runner and ASX_ACB_STATE_DIR=/var/lib/asx-runner in its bridge.env. Names only, never secrets.
PROFILE = os.environ.get("ASX_ACB_PROFILE", "agentcore")
if not re.fullmatch(r"[a-z][a-z0-9-]{0,30}", PROFILE):
    raise SystemExit("STOP: ASX_ACB_PROFILE must be a short lower-case name")
STATUS_FILE = Path(os.environ.get("ASX_ACB_STATE_DIR", "/var/lib/asx-acb")) / "share-status.json"

# (method, path, body or None) -> (HTTP status, parsed JSON body or None)
Http = Callable[[str, str, Any], "tuple[int, Any]"]


def redact(text: str) -> str:
    return TOKEN_RE.sub(lambda m: f"{m.group(1)}_[redacted]", text)


def log(message: str) -> None:
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(f"{now} {redact(message)}", flush=True)


def sha12(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()[:12]


def need(env: dict[str, str], key: str) -> str:
    value = env.get(key, "").strip()
    if not value:
        raise SystemExit(f"STOP: {key} is not set in /etc/asx-acb/bridge.env")
    return value


# --- PAT ---------------------------------------------------------------------------------------------------------
def parse_secret(secret_string: str) -> str:
    """The secret holds the PAT itself, or JSON {"token": "<PAT>"}."""
    value = (secret_string or "").strip()
    if value.startswith("{"):
        try:
            value = str(json.loads(value).get("token") or "").strip()
        except (ValueError, AttributeError):
            value = ""
    if not value.startswith("mul_") or len(value) < 12 or any(c.isspace() for c in value):
        raise SystemExit("STOP: the secret does not hold a Multica PAT (expected mul_..., or JSON with a token key)")
    return value


def read_pat(env: dict[str, str], client: Any = None) -> str:
    if client is None:
        import boto3  # the bridge venv has it (launcher/requirements.txt)

        client = boto3.client("secretsmanager", region_name=need(env, "AWS_REGION"))
    resp = client.get_secret_value(SecretId=need(env, "ASX_ACB_PAT_SECRET_ARN"))
    return parse_secret(resp.get("SecretString", ""))


# --- write-profile -------------------------------------------------------------------------------------------------
PROFILE_DIRS = (".multica", "profiles", PROFILE)  # under ASX_ACB_HOME
NOFOLLOW = getattr(os, "O_NOFOLLOW", 0)
DIRECTORY = getattr(os, "O_DIRECTORY", 0)


def profile_path(env: dict[str, str]) -> Path:
    return Path(need(env, "ASX_ACB_HOME")).joinpath(*PROFILE_DIRS, "config.json")


def _open_profile_dir(home: Path, owner: tuple[int, int] | None) -> int:
    """Open <home>/.multica/profiles/agentcore one component at a time, relative to the previous directory fd and
    with O_NOFOLLOW, so a symlink planted anywhere under the home directory (which the unprivileged daemon user
    owns) is refused instead of followed. Missing directories are created 0700 and, with `owner`, fchown-ed."""
    try:
        fd = os.open(str(home), os.O_RDONLY | DIRECTORY | NOFOLLOW)
    except OSError as exc:
        raise SystemExit(f"STOP: {home} is not a plain directory ({exc.strerror}); refusing to write the profile")
    for name in PROFILE_DIRS:
        try:
            os.mkdir(name, 0o700, dir_fd=fd)
        except FileExistsError:
            pass
        try:
            child = os.open(name, os.O_RDONLY | DIRECTORY | NOFOLLOW, dir_fd=fd)
        except OSError as exc:
            os.close(fd)
            raise SystemExit(f"STOP: {home}/…/{name} is a symlink or not a directory ({exc.strerror}); "
                             "refusing to write the profile")
        os.close(fd)
        fd = child
        if owner:
            os.fchown(fd, *owner)
    return fd


def write_profile(env: dict[str, str], pat: str, path: Path, owner: tuple[int, int] | None = None) -> None:
    """Merge the deployment's settings into the profile config; keys the daemon added itself are kept.

    Runs as root (ExecStartPre=+) inside a tree the daemon user owns, so nothing here follows a symlink: the
    directories are opened with O_NOFOLLOW relative to each other, the old config is read with O_NOFOLLOW (a
    symlinked config is refused), the temp file is unlinked and recreated with O_EXCL|O_NOFOLLOW, and ownership is
    set with fchown on the open descriptor. `owner` is (uid, gid) for the new file and the directories."""
    if path.parent.parts[-len(PROFILE_DIRS):] != PROFILE_DIRS:
        raise SystemExit(f"STOP: unexpected profile path {path}")
    dfd = _open_profile_dir(path.parents[len(PROFILE_DIRS)], owner)
    tmp = path.name + ".tmp"
    try:
        cfg: dict[str, Any] = {}
        try:
            rfd = os.open(path.name, os.O_RDONLY | NOFOLLOW, dir_fd=dfd)
        except FileNotFoundError:
            rfd = -1
        except OSError as exc:
            raise SystemExit(f"STOP: {path} is a symlink or unreadable ({exc.strerror}); refusing to follow it")
        if rfd >= 0:
            with os.fdopen(rfd) as f:
                try:
                    cfg = json.load(f)
                except ValueError:
                    log(f"profile config {path} is not JSON; rewriting it")
            if not isinstance(cfg, dict):
                cfg = {}
        cfg.update(_profile_fields(env, pat))
        try:
            os.unlink(tmp, dir_fd=dfd)  # removes a planted symlink itself, never its target
        except FileNotFoundError:
            pass
        wfd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | NOFOLLOW, 0o600, dir_fd=dfd)
        if owner:
            os.fchown(wfd, *owner)
        with os.fdopen(wfd, "w") as f:
            json.dump(cfg, f, indent=2)
        os.replace(tmp, path.name, src_dir_fd=dfd, dst_dir_fd=dfd)  # rename never follows the destination
    finally:
        os.close(dfd)
    log(f"wrote {path} (keys {sorted(cfg)}; token sha256 {sha12(pat)}; device {cfg['device_name']})")


def _profile_fields(env: dict[str, str], pat: str) -> dict[str, Any]:
    server = need(env, "MULTICA_SERVER_URL").rstrip("/")
    return dict(
        server_url=server,
        app_url=(env.get("MULTICA_APP_URL", "").strip().rstrip("/") or server),
        workspace_id=need(env, "MULTICA_WORKSPACE_ID"),
        token=pat,
        device_name=need(env, "ASX_ACB_DEVICE_NAME"),
        disable_auto_update=True,
        disable_auto_reload=True,
    )


def _mbridge_owner() -> tuple[int, int]:
    import pwd

    pw = pwd.getpwnam(os.environ.get("ASX_ACB_USER", "mbridge"))  # the daemon user: mbridge (bridge), mdaemon (runner)
    return pw.pw_uid, pw.pw_gid


# --- share ---------------------------------------------------------------------------------------------------------
def parse_shared_with(raw: str) -> list[str]:
    raw = (raw or "").strip()
    if raw in ("", "none"):
        return []
    ids = [x.strip() for x in raw.split(",") if x.strip()]
    bad = [x for x in ids if not UUID_RE.match(x)]
    if bad:
        raise SystemExit(f"STOP: ASX_ACB_SHARED_WITH has entries that are not Multica user ids: {bad}")
    return sorted(set(ids))


def pick_runtime(runtimes: list[dict[str, Any]], device: str) -> dict[str, Any] | None:
    """The runtime this daemon registered: Multica names it 'Claude (<device>)' and device_info starts with
    '<device> · '. Prefer an online one, then the most recently seen."""
    mine = [
        r for r in runtimes
        if isinstance(r, dict) and (
            r.get("name") == f"Claude ({device})" or str(r.get("device_info") or "").startswith(f"{device} · "))
    ]
    if not mine:
        return None
    mine.sort(key=lambda r: (r.get("status") == "online", str(r.get("last_seen_at") or "")), reverse=True)
    return mine[0]


def plan_share(runtime: dict[str, Any], wanted: list[str]) -> dict[str, Any] | None:
    """The PATCH body, or None when nothing needs to change. Adds members; never removes one. Only a private
    runtime is patched: public, or any visibility this script does not know, is left alone (never narrowed)."""
    if not wanted or runtime.get("visibility") != "private":
        return None
    current = [str(x) for x in (runtime.get("shared_with") or [])]
    merged = sorted(set(current) | set(wanted))
    if merged == sorted(set(current)):
        return None
    return {"visibility": "private", "shared_with": merged}


def make_http(env: dict[str, str], pat: str, timeout: float = 20.0) -> Http:
    base = need(env, "MULTICA_SERVER_URL").rstrip("/")
    workspace = need(env, "MULTICA_WORKSPACE_ID")

    def call(method: str, path: str, body: Any = None) -> tuple[int, Any]:
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(base + path, data=data, method=method, headers={
            "Authorization": f"Bearer {pat}", "X-Workspace-ID": workspace, "Accept": "application/json",
            **({"Content-Type": "application/json"} if data is not None else {}),
        })
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 (URL is a deployment parameter)  # nosec B310 -- the Multica API URL of this deployment  # nosemgrep: dynamic-urllib-use-detected -- the Multica API URL of this deployment
                raw = resp.read()
                return resp.status, (json.loads(raw) if raw else None)
        except urllib.error.HTTPError as exc:
            raw = exc.read()[:2000]
            try:
                return exc.code, json.loads(raw)
            except ValueError:
                return exc.code, {"error": raw.decode("utf-8", "replace")}

    return call


def write_status(path: Path | None, **fields: Any) -> None:
    if path is None:
        return
    fields["at"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(fields, indent=1) + "\n")
    except OSError as exc:
        log(f"could not write {path}: {exc}")


def share(env: dict[str, str], http: Http, *, sleep: Callable[[float], None] = time.sleep,
          clock: Callable[[], float] = time.monotonic, status_file: Path | None = STATUS_FILE) -> int:
    device = need(env, "ASX_ACB_DEVICE_NAME")
    wanted = parse_shared_with(env.get("ASX_ACB_SHARED_WITH", ""))
    wait = float(env.get("ASX_ACB_SHARE_WAIT_SECONDS", "900"))
    interval = float(env.get("ASX_ACB_SHARE_POLL_SECONDS", "30"))
    deadline = clock() + wait
    runtime = None
    last_error = ""
    while True:
        status, body = http("GET", "/api/runtimes", None)
        if status == 200:
            items = body.get("runtimes", []) if isinstance(body, dict) else (body or [])
            runtime = pick_runtime(items, device)
            if runtime:
                break
            last_error = f"no runtime named 'Claude ({device})' yet"
        else:
            last_error = f"GET /api/runtimes returned HTTP {status}: {json.dumps(body)[:300]}"
            if status in (401, 403):
                break  # a wrong or revoked PAT does not fix itself
        if clock() >= deadline:
            break
        log(f"waiting for the daemon to register ({last_error}); next check in {int(interval)} s")
        sleep(interval)
    if not runtime:
        log(f"FAILED: runtime for device {device} not found: {last_error}")
        write_status(status_file, state="failed", device=device, error=last_error)
        return 1
    rid = runtime.get("id")
    log(f"runtime {rid} '{runtime.get('name')}' status={runtime.get('status')} visibility={runtime.get('visibility')}"
        f" shared_with={runtime.get('shared_with') or []}")
    body = plan_share(runtime, wanted)
    if body is None:
        why = ("ASX_ACB_SHARED_WITH is none: the runtime stays private to its owner" if not wanted else
               "runtime is public" if runtime.get("visibility") == "public" else
               f"visibility {runtime.get('visibility')!r} is not 'private'; left unchanged"
               if runtime.get("visibility") != "private" else
               "every listed member is already in shared_with")
        log(f"nothing to change ({why})")
        write_status(status_file, state="ok", runtime_id=rid, device=device, visibility=runtime.get("visibility"),
                     shared_with=runtime.get("shared_with") or [], changed=False)
        return 0
    status, resp = http("PATCH", f"/api/runtimes/{rid}", body)
    if status not in (200, 204):
        hint = " (the PAT must belong to the runtime owner)" if status == 403 else ""
        log(f"FAILED: PATCH /api/runtimes/{rid} returned HTTP {status}{hint}: {json.dumps(resp)[:300]}")
        write_status(status_file, state="failed", runtime_id=rid, device=device, error=f"PATCH HTTP {status}")
        return 1
    after = resp if isinstance(resp, dict) and "shared_with" in resp else body
    log(f"shared runtime {rid}: visibility={after.get('visibility')} shared_with={after.get('shared_with')}")
    write_status(status_file, state="ok", runtime_id=rid, device=device, visibility=after.get("visibility"),
                 shared_with=after.get("shared_with"), changed=True)
    return 0


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    env = dict(os.environ)
    if argv == ["write-profile"]:
        write_profile(env, read_pat(env), profile_path(env), owner=_mbridge_owner())
        return 0
    if argv == ["share"]:
        try:
            return share(env, make_http(env, read_pat(env)))
        except SystemExit:
            raise
        except Exception as exc:  # any other error must still leave a line and a failed unit
            log(f"FAILED: {type(exc).__name__}: {exc}")
            write_status(STATUS_FILE, state="failed", error=redact(f"{type(exc).__name__}: {exc}")[:300])
            return 1
    print("usage: asx_acb_host.py write-profile|share", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
