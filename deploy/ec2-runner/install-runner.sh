#!/bin/bash
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
# EC2 runner host install (stack-runner.yaml, reference template). Run as root by the instance UserData from the
# extracted runner bundle, after /etc/asx-runner/bridge.env was written. Idempotent: a rerun replaces files and
# restarts the units. Never reads or prints the PAT: asx_acb_host.py write-profile does that at every daemon start.
#
# What it installs: the Multica CLI (release archive, sha256-checked), Claude Code (the linux x86_64 binary bundled
# in the claude-agent-sdk wheel from PyPI, sha256-checked), a venv for asx_acb_host.py (hash-pinned boto3), the two
# systemd units, and the CloudWatch Logs agent (lines that look like a token are dropped, not shipped).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE=/etc/asx-runner/bridge.env
# shellcheck disable=SC1090
. "$ENV_FILE"
log() { printf '%s install: %s\n' "$(date -u +%FT%TZ)" "$*"; }
stop() { log "STOP: $*"; exit 1; }

log "deployment ${ASX_ACB_DEPLOYMENT} purpose ${ASX_ACB_PURPOSE} device ${ASX_ACB_DEVICE_NAME}"
case "$ASX_ACB_DEVICE_NAME" in ec2-*-rt-*) ;; *) stop "device name must look like ec2-<deployment>-rt-<purpose>";; esac
case "$ASX_ACB_DEVICE_NAME" in *")"*|*" · "*|*" "*) stop "device name contains ')', ' · ' or a space";; esac
case "$ASX_ACB_PAT_SECRET_ARN" in arn:aws:secretsmanager:*:secret:*) ;; *) stop "PAT secret is not a Secrets Manager ARN";; esac

log "packages"
for attempt in $(seq 1 10); do
  dnf install -y -q python3.11 python3.11-pip git amazon-cloudwatch-agent logrotate && break
  [ "$attempt" -eq 10 ] && stop "dnf install failed 10 times"
  sleep 15
done

log "user and directories"
id mdaemon >/dev/null 2>&1 || useradd --system --home-dir /srv/asx-runner/home --create-home --shell /sbin/nologin mdaemon
install -d -o root -g root -m 0755 /opt/asx-runner /opt/asx-runner/bin /opt/asx-runner/lib
install -d -o mdaemon -g mdaemon -m 0700 /srv/asx-runner /srv/asx-runner/home /var/lib/asx-runner
install -d -o mdaemon -g mdaemon -m 0750 /var/log/asx-runner
chmod 0640 "$ENV_FILE"; chown root:mdaemon "$ENV_FILE"

WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
log "multica CLI ${MULTICA_CLI_URL##*/}"
curl -fsSL --proto '=https' --retry 5 -o "$WORK/multica.tgz" "$MULTICA_CLI_URL"
echo "${MULTICA_CLI_SHA256}  $WORK/multica.tgz" | sha256sum -c - || stop "multica CLI sha256 mismatch"
tar -xzf "$WORK/multica.tgz" -C "$WORK" --no-same-owner
[ -f "$WORK/multica" ] || stop "the CLI archive has no top-level multica binary"
install -o root -g root -m 0755 "$WORK/multica" /opt/asx-runner/bin/multica
/opt/asx-runner/bin/multica --version

log "Claude Code from ${CLAUDE_WHEEL_URL##*/}"
curl -fsSL --proto '=https' --retry 5 -o "$WORK/sdk.whl" "$CLAUDE_WHEEL_URL"
echo "${CLAUDE_WHEEL_SHA256}  $WORK/sdk.whl" | sha256sum -c - || stop "claude-agent-sdk wheel sha256 mismatch"
python3 - "$WORK/sdk.whl" "$WORK/claude" <<'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as whl:
    member = next(n for n in whl.namelist() if n.endswith("/_bundled/claude"))
    with whl.open(member) as src, open(sys.argv[2], "wb") as dst:
        while chunk := src.read(1 << 20):
            dst.write(chunk)
PY
install -o root -g root -m 0755 "$WORK/claude" /opt/asx-runner/bin/claude
/opt/asx-runner/bin/claude --version

log "host helper and venv (pinned, hash-checked wheels)"
install -o root -g root -m 0644 "$HERE/requirements.txt" "$HERE/asx_acb_host.py" /opt/asx-runner/lib/
install -o root -g root -m 0755 "$HERE/start-runner-daemon.sh" /opt/asx-runner/lib/start-runner-daemon.sh
[ -x /opt/asx-runner/venv/bin/python3 ] || python3.11 -m venv /opt/asx-runner/venv
/opt/asx-runner/venv/bin/pip install -q --disable-pip-version-check --require-hashes --only-binary=:all: \
  -r /opt/asx-runner/lib/requirements.txt
sha256sum /opt/asx-runner/lib/* /opt/asx-runner/bin/*

log "CloudWatch Logs agent: ${ASX_ACB_LOG_GROUP} (lines that look like a token are dropped, not shipped)"
python3 - "$ASX_ACB_LOG_GROUP" > /opt/aws/amazon-cloudwatch-agent/etc/asx-runner.json <<'PY'
import json, os, sys
group = sys.argv[1]
home = "/srv/asx-runner/home"  # the daemon user's HOME (asx-runner-daemon.service)
drop = [{"type": "exclude", "expression": r"(mat|mul|mdt)_[A-Za-z0-9_-]{4,}|Bearer [A-Za-z0-9._~+/=-]{8,}"}]
files = {
    "/var/log/asx-runner/bootstrap.log": "bootstrap",
    "/var/log/asx-runner/daemon.log": "daemon",
    "/var/log/asx-runner/share.log": "share",
    os.path.join(home, ".multica/profiles/runner/daemon.log"): "multica-daemon",
}
print(json.dumps({"agent": {"run_as_user": "root"}, "logs": {"logs_collected": {"files": {"collect_list": [
    {"file_path": p, "log_group_name": group, "log_stream_name": "{instance_id}/" + s, "filters": drop}
    for p, s in files.items()]}}}}, indent=1))
PY
/opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -s \
  -c file:/opt/aws/amazon-cloudwatch-agent/etc/asx-runner.json
cat > /etc/logrotate.d/asx-runner <<'ROT'
/var/log/asx-runner/*.log {
  weekly
  rotate 4
  compress
  missingok
  notifempty
  copytruncate
}
ROT

log "systemd units"
install -o root -g root -m 0644 "$HERE/asx-runner-daemon.service" "$HERE/asx-runner-share.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable asx-runner-daemon.service asx-runner-share.service >/dev/null 2>&1
systemctl reset-failed asx-runner-daemon.service asx-runner-share.service 2>/dev/null || true
systemctl restart asx-runner-daemon.service
# The share unit waits for registration (up to ASX_ACB_SHARE_WAIT_SECONDS); do not hold up the stack signal on it.
systemctl restart --no-block asx-runner-share.service
sleep 20
log "asx-runner-daemon: $(systemctl is-active asx-runner-daemon.service || true), restarts $(systemctl show -p NRestarts --value asx-runner-daemon.service)"
# Not fatal: before the Multica-side ingress rule exists the daemon cannot register and keeps retrying. The stack
# signal means "host installed"; registration and sharing are judged from daemon.log / share.log.
systemctl is-active --quiet asx-runner-daemon.service ||
  log "WARN: asx-runner-daemon is not active yet; see /var/log/asx-runner/daemon.log (Multica reachable from this subnet?)"
log "done"
