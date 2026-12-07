#!/bin/bash
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
# Bridge EC2 host install (stack C). Run as root by the instance UserData from the extracted bridge bundle, after
# /etc/asx-acb/bridge.env was written. Idempotent: a rerun replaces files and restarts the units.
# Replaces the pilot's SSM-run C-install.sh and its manual step B4 (packages). Never reads or prints the PAT:
# that happens in asx_acb_host.py write-profile, at every daemon start.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE=/etc/asx-acb/bridge.env
# shellcheck disable=SC1090
. "$ENV_FILE"
log() { printf '%s install: %s\n' "$(date -u +%FT%TZ)" "$*"; }
stop() { log "STOP: $*"; exit 1; }

log "deployment ${ASX_ACB_DEPLOYMENT} purpose ${ASX_ACB_PURPOSE} device ${ASX_ACB_DEVICE_NAME}"
case "$ASX_ACB_DEVICE_NAME" in agentcore-*-rt-*) ;; *) stop "device name must look like agentcore-<deployment>-rt-<purpose>";; esac
case "$ASX_ACB_DEVICE_NAME" in *")"*|*" · "*|*" "*) stop "device name contains ')', ' · ' or a space";; esac
case "$ASX_ACB_RUNTIME_ARN" in "arn:aws:bedrock-agentcore:${AWS_REGION}:"*":runtime/"*) ;;
  *) stop "runtime ARN is not an AgentCore runtime in ${AWS_REGION}";; esac
case "$ASX_ACB_PAT_SECRET_ARN" in arn:aws:secretsmanager:*:secret:*) ;; *) stop "PAT secret is not a Secrets Manager ARN";; esac

log "packages (was pilot step B4)"
for attempt in $(seq 1 10); do
  dnf install -y -q python3.11 python3.11-pip git amazon-cloudwatch-agent logrotate && break
  [ "$attempt" -eq 10 ] && stop "dnf install failed 10 times"
  sleep 15
done

log "user and directories"
id mbridge >/dev/null 2>&1 || useradd --system --home-dir /srv/asx-acb/home --create-home --shell /sbin/nologin mbridge
install -d -o root -g root -m 0755 /opt/asx-acb /opt/asx-acb/bin /opt/asx-acb/lib
install -d -o mbridge -g mbridge -m 0700 /srv/asx-acb /srv/asx-acb/home /var/lib/asx-acb
install -d -o mbridge -g mbridge -m 0750 /var/log/asx-acb
chmod 0640 "$ENV_FILE"; chown root:mbridge "$ENV_FILE"

log "multica CLI ${MULTICA_CLI_URL##*/}"
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
curl -fsSL --proto '=https' --retry 5 -o "$WORK/multica.tgz" "$MULTICA_CLI_URL"
echo "${MULTICA_CLI_SHA256}  $WORK/multica.tgz" | sha256sum -c - || stop "multica CLI sha256 mismatch"
tar -xzf "$WORK/multica.tgz" -C "$WORK" --no-same-owner
[ -f "$WORK/multica" ] || stop "the CLI archive has no top-level multica binary"
install -o root -g root -m 0755 "$WORK/multica" /opt/asx-acb/bin/multica
/opt/asx-acb/bin/multica --version

log "launcher and venv (pinned, hash-checked wheels)"
install -o root -g root -m 0644 "$HERE/agentcore_launcher.py" "$HERE/requirements.txt" "$HERE/asx_acb_host.py" /opt/asx-acb/lib/
[ -x /opt/asx-acb/venv/bin/python3 ] || python3.11 -m venv /opt/asx-acb/venv
/opt/asx-acb/venv/bin/pip install -q --disable-pip-version-check --require-hashes --only-binary=:all: \
  -r /opt/asx-acb/lib/requirements.txt
cat > /opt/asx-acb/bin/agentcore-launcher <<'SH'
#!/bin/sh
exec /opt/asx-acb/venv/bin/python3 -I /opt/asx-acb/lib/agentcore_launcher.py "$@"
SH
chmod 0755 /opt/asx-acb/bin/agentcore-launcher
/opt/asx-acb/bin/agentcore-launcher --version
sha256sum /opt/asx-acb/lib/*.py /opt/asx-acb/lib/requirements.txt

log "CloudWatch Logs agent: ${ASX_ACB_LOG_GROUP} (lines that look like a token are dropped, not shipped)"
python3 - "$ASX_ACB_LOG_GROUP" > /opt/aws/amazon-cloudwatch-agent/etc/asx-acb.json <<'PY'
import json, os, sys
group = sys.argv[1]
home = "/srv/asx-acb/home"  # the daemon user's HOME (asx-acb-daemon.service)
drop = [{"type": "exclude", "expression": r"(mat|mul|mdt)_[A-Za-z0-9_-]{4,}|Bearer [A-Za-z0-9._~+/=-]{8,}"}]
files = {
    "/var/log/asx-acb/bootstrap.log": "bootstrap",
    "/var/log/asx-acb/daemon.log": "daemon",
    "/var/log/asx-acb/share.log": "share",
    os.path.join(home, ".multica/profiles/agentcore/daemon.log"): "multica-daemon",
}
print(json.dumps({"agent": {"run_as_user": "root"}, "logs": {"logs_collected": {"files": {"collect_list": [
    {"file_path": p, "log_group_name": group, "log_stream_name": "{instance_id}/" + s, "filters": drop}
    for p, s in files.items()]}}}}, indent=1))
PY
/opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -s \
  -c file:/opt/aws/amazon-cloudwatch-agent/etc/asx-acb.json
cat > /etc/logrotate.d/asx-acb <<'ROT'
/var/log/asx-acb/*.log {
  weekly
  rotate 4
  compress
  missingok
  notifempty
  copytruncate
}
ROT

log "systemd units"
install -o root -g root -m 0644 "$HERE/asx-acb-daemon.service" "$HERE/asx-acb-share.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable asx-acb-daemon.service asx-acb-share.service >/dev/null 2>&1
systemctl reset-failed asx-acb-daemon.service asx-acb-share.service 2>/dev/null || true
systemctl restart asx-acb-daemon.service
# The share unit waits for registration (up to ASX_ACB_SHARE_WAIT_SECONDS); do not hold up the stack signal on it.
systemctl restart --no-block asx-acb-share.service
sleep 20
log "asx-acb-daemon: $(systemctl is-active asx-acb-daemon.service || true), restarts $(systemctl show -p NRestarts --value asx-acb-daemon.service)"
# Not fatal: before the Multica-side ingress rule exists the daemon cannot register and keeps retrying. The stack
# signal means "host installed"; registration and sharing are judged from daemon.log / share.log (README).
systemctl is-active --quiet asx-acb-daemon.service ||
  log "WARN: asx-acb-daemon is not active yet; see /var/log/asx-acb/daemon.log (Multica reachable from this subnet?)"
log "done"
