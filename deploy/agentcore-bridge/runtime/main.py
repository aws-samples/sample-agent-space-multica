# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
"""AgentCore Runtime entrypoint for the Multica bridge: runs Claude Code (Bedrock, execution role) as an async job.

Packaged by build_runtime_zip.py together with the Claude Code CLI and deployed as the direct-code artifact of the
AgentCore Runtime in stack B. Model calls use the runtime's execution role; no Multica token ever reaches this process.

HTTP contract (AgentCore service contract, 0.0.0.0:8080):
- GET  /ping         -> {"status": "HealthyBusy"} while a job runs (keeps the session from idling out), else "Healthy".
- POST /invocations  -> {"op": "start" | "poll" | "selftest", ...}; JSON in, JSON out, every call short.

One microVM serves one runtime session, so one job per process. `start` is idempotent: a second start returns the
existing job. Prompts, transcript lines and file contents are never logged; only counts and sizes are.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
CLAUDE_BIN = os.environ.get("ASX_CLAUDE_BIN", str(HERE / "bin" / "claude"))
WORK_ROOT = Path(os.environ.get("ASX_WORK_ROOT", "/tmp/asx"))
ALLOWED_MODELS = tuple(x for x in os.environ.get("ASX_ALLOWED_MODELS", "jp.anthropic.claude-sonnet-4-6").split(",") if x)
MAX_REQUEST_BYTES = 1_048_576
MAX_PROMPT_BYTES = 524_288
MAX_POLL_BYTES = 1_048_576
MAX_RETAINED_BYTES = 32 * 1_048_576
MAX_LINE_BYTES = 262_144
MAX_FILES = 8
MAX_FILE_BYTES = 1_048_576
MAX_TOTAL_FILE_BYTES = 2_097_152
JOB_TIMEOUT_SECONDS = float(os.environ.get("ASX_JOB_TIMEOUT_SECONDS", str(7 * 3600 + 40 * 60)))
FILE_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$")


def log(event: str, **fields: Any) -> None:
    print(json.dumps({"event": event, **fields}, separators=(",", ":")), flush=True)


class Job:
    def __init__(self, prompt: str, model: str, task_id: str) -> None:
        self.task_id = task_id
        self.events: list[str] = []
        self.retained = 0
        self.dropped = 0
        self.state = "running"
        self.exit_code: int | None = None
        self.error: str | None = None
        self.result_text: str | None = None
        self.files: list[dict[str, Any]] | None = None
        self.files_skipped: list[str] = []
        self.lock = threading.Lock()
        self.workdir = WORK_ROOT / "work"
        self.home = WORK_ROOT / "home"
        (self.workdir / "outputs").mkdir(parents=True, exist_ok=True)
        self.home.mkdir(parents=True, exist_ok=True)
        env = dict(os.environ)
        env.update({
            "HOME": str(self.home),
            "TMPDIR": str(WORK_ROOT / "tmp"),
            "CLAUDE_CODE_USE_BEDROCK": "1",
            # AgentCore sets AWS_REGION in the microVM; AWS_DEFAULT_REGION is only a fallback for other hosts.
            "AWS_REGION": env.get("AWS_REGION") or env.get("AWS_DEFAULT_REGION", ""),
            "ANTHROPIC_MODEL": model,
            "ANTHROPIC_DEFAULT_HAIKU_MODEL": model,
            "ANTHROPIC_DEFAULT_SONNET_MODEL": model,
            "ANTHROPIC_SMALL_FAST_MODEL": model,
            "DISABLE_AUTOUPDATER": "1",
            "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
        })
        (WORK_ROOT / "tmp").mkdir(parents=True, exist_ok=True)
        if hasattr(os, "geteuid") and os.geteuid() == 0:
            env["IS_SANDBOX"] = "1"  # the microVM is the sandbox; Claude Code refuses bypassPermissions as root otherwise
        args = [CLAUDE_BIN, "-p", "--output-format", "stream-json", "--verbose",
                "--permission-mode", "bypassPermissions", "--model", model]
        self.started = time.monotonic()
        self.proc = subprocess.Popen(
            args, cwd=self.workdir, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, start_new_session=True,
        )
        assert self.proc.stdin is not None
        self.proc.stdin.write(prompt.encode())
        self.proc.stdin.close()
        self.stderr_tail = b""
        threading.Thread(target=self._read_stdout, daemon=True).start()
        threading.Thread(target=self._read_stderr, daemon=True).start()
        threading.Thread(target=self._watch, daemon=True).start()
        log("job_started", prompt_bytes=len(prompt.encode()))

    def _read_stdout(self) -> None:
        assert self.proc.stdout is not None
        for raw in self.proc.stdout:
            line = raw.decode(errors="replace").strip()
            if not line:
                continue
            if len(raw) > MAX_LINE_BYTES:
                line = json.dumps({"type": "assistant", "message": {"role": "assistant", "content": [
                    {"type": "text", "text": "[line over 256 KB dropped in AgentCore]"}]}})
            try:
                msg = json.loads(line)
                if msg.get("type") == "result" and isinstance(msg.get("result"), str):
                    self.result_text = msg["result"]
            except json.JSONDecodeError:
                pass
            with self.lock:
                if self.retained + len(line) > MAX_RETAINED_BYTES:
                    self.dropped += 1
                    continue
                self.events.append(line)
                self.retained += len(line)
        self.proc.stdout.close()

    def _read_stderr(self) -> None:
        assert self.proc.stderr is not None
        for raw in self.proc.stderr:
            self.stderr_tail = (self.stderr_tail + raw)[-2048:]
        self.proc.stderr.close()

    def _watch(self) -> None:
        try:
            code = self.proc.wait(timeout=JOB_TIMEOUT_SECONDS)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            code = self.proc.wait()
            self.error = "job_timeout"
        time.sleep(0.2)  # let the reader threads drain the pipes
        files, skipped = collect_files(self.workdir / "outputs")
        with self.lock:
            self.exit_code = code
            self.files = files
            self.files_skipped = skipped
            if code != 0 and not self.error:
                self.error = self.stderr_tail.decode(errors="replace")[-1500:]
            self.state = "succeeded" if code == 0 else "failed"
        log("job_finished", exit_code=code, events=len(self.events), dropped=self.dropped,
            files=len(files), seconds=round(time.monotonic() - self.started, 1))

    def poll(self, cursor: int, max_events: int | None = None) -> dict[str, Any]:
        with self.lock:
            out: list[str] = []
            size = 0
            i = cursor
            limit = len(self.events) if max_events is None else min(len(self.events), cursor + max_events)
            while i < limit and (not out or size + len(self.events[i]) <= MAX_POLL_BYTES):
                out.append(self.events[i])
                size += len(self.events[i])
                i += 1
            more = i < len(self.events)
            resp: dict[str, Any] = {"state": self.state, "events": out, "next_cursor": i, "more": more,
                                    "dropped": self.dropped}
            if self.state != "running" and not more:
                resp.update(exit_code=self.exit_code, error=self.error, result_text=self.result_text,
                            files=self.files or [], files_skipped=self.files_skipped)
            return resp


def collect_files(out_dir: Path) -> tuple[list[dict[str, Any]], list[str]]:
    """Files under outputs/ within the limits, plus the names (truncated) of entries that were left out."""
    files: list[dict[str, Any]] = []
    skipped: list[str] = []
    total = 0
    if not out_dir.is_dir():
        return files, skipped
    for path in sorted(out_dir.iterdir()):
        name = path.name[:60]
        if len(files) >= MAX_FILES:
            skipped.append(f"{name} (over {MAX_FILES} files)")
            continue
        if not path.is_file() or path.is_symlink() or not FILE_NAME_RE.fullmatch(path.name):
            skipped.append(f"{name} (not a plain file with an allowed name)")
            continue
        size = path.stat().st_size
        if size > MAX_FILE_BYTES or total + size > MAX_TOTAL_FILE_BYTES:
            skipped.append(f"{name} (over the size limit)")
            continue
        data = path.read_bytes()
        total += len(data)
        files.append({"name": path.name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest(),
                      "b64": base64.b64encode(data).decode()})
    return files, skipped[:MAX_FILES * 2]


def selftest() -> dict[str, Any]:
    def writable(path: Path) -> bool:
        try:
            path.mkdir(parents=True, exist_ok=True)
            probe = path / ".probe"
            probe.write_text("x")
            probe.unlink()
            return True
        except OSError:
            return False

    try:
        ver = subprocess.run([CLAUDE_BIN, "--version"], capture_output=True, text=True, timeout=30,
                             env={**os.environ, "HOME": str(WORK_ROOT / "home")})
        claude = {"rc": ver.returncode, "stdout": ver.stdout.strip()[:200], "stderr": ver.stderr.strip()[-300:]}
    except (OSError, subprocess.SubprocessError) as exc:
        claude = {"error": type(exc).__name__}
    return {
        "uid": os.getuid() if hasattr(os, "getuid") else None,
        "python": sys.version.split()[0],
        "machine": os.uname().machine if hasattr(os, "uname") else None,
        "tmp_writable": writable(WORK_ROOT / "selftest"),
        "code_dir_writable": os.access(HERE, os.W_OK),
        "claude": claude,
        "aws_credential_source": sorted(k for k in os.environ if k.startswith("AWS_CONTAINER") or k in (
            "AWS_ACCESS_KEY_ID", "AWS_SESSION_TOKEN", "AWS_REGION", "AWS_DEFAULT_REGION")),
    }


class App:
    def __init__(self) -> None:
        self.job: Job | None = None
        self.lock = threading.Lock()

    def handle(self, payload: Any) -> tuple[int, dict[str, Any]]:
        if not isinstance(payload, dict):
            return 400, {"error": "invalid_request"}
        op = payload.get("op")
        if op == "selftest":
            return 200, selftest()
        if op == "start":
            prompt, model = payload.get("prompt"), payload.get("model")
            task_id = payload.get("task_id")
            if not isinstance(prompt, str) or not prompt.strip() or len(prompt.encode()) > MAX_PROMPT_BYTES:
                return 400, {"error": "invalid_prompt"}
            if model not in ALLOWED_MODELS:
                return 400, {"error": "model_not_allowed"}
            if not isinstance(task_id, str) or not task_id:
                return 400, {"error": "invalid_task_id"}
            with self.lock:
                if self.job is None:
                    try:
                        self.job = Job(prompt, model, task_id)
                    except OSError as exc:
                        return 500, {"state": "failed", "error": f"start_failed: {type(exc).__name__}"}
                elif self.job.task_id != task_id:
                    return 409, {"error": "session_holds_another_task"}
                return 200, {"state": self.job.state, "cursor": 0}
        if op == "poll":
            cursor = payload.get("cursor", 0)
            max_events = payload.get("max_events")
            if not isinstance(cursor, int) or cursor < 0 or (max_events is not None and not isinstance(max_events, int)):
                return 400, {"error": "invalid_cursor"}
            if self.job is None:
                return 200, {"state": "none", "events": [], "next_cursor": 0, "more": False}
            return 200, self.job.poll(cursor, max_events)
        return 400, {"error": "unknown_op"}

    def busy(self) -> bool:
        return self.job is not None and self.job.state == "running"


APP = App()


class Handler(BaseHTTPRequestHandler):
    server_version = "AsxAgentCoreBridge/0.1"

    def do_GET(self) -> None:
        if self.path != "/ping":
            self._send(404, {"error": "not_found"})
            return
        self._send(200, {"status": "HealthyBusy" if APP.busy() else "Healthy",
                         "time_of_last_update": int(time.time())})

    def do_POST(self) -> None:
        if self.path != "/invocations":
            self._send(404, {"error": "not_found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "-1"))
            if length < 0 or length > MAX_REQUEST_BYTES:
                raise ValueError
            payload = json.loads(self.rfile.read(length))
        except (ValueError, UnicodeDecodeError):
            self._send(400, {"error": "invalid_request"})
            return
        status, body = APP.handle(payload)
        self._send(status, body)

    def log_message(self, format: str, *args: object) -> None:
        log("http_request", method=self.command, path=self.path)  # never bodies, headers or users

    def _send(self, status: int, value: dict[str, Any]) -> None:
        encoded = json.dumps(value, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
