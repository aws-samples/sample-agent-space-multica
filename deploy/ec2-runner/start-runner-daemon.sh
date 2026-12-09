#!/usr/bin/env bash
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
# Start the Multica daemon of an EC2 runner under the device name ec2-<name>
# (docs/agent-space-multica/UX_REDESIGN_0.4.md §15.5, TK-B6a / TK-B8).
# Multica v0.11.0 shows a runtime as "<executor> (<device name>)" and has no
# runtime-type field; the App reads the type from the ec2- prefix.
#
# Used as the ExecStart of asx-runner-daemon.service (User=mdaemon), as installed by install-runner.sh:
#   EnvironmentFile=/etc/asx-runner/bridge.env          (RUNNER_NAME=<deployment>-rt-<purpose>)
#   Environment=MULTICA_BIN=/opt/asx-runner/bin/multica
#   ExecStart=/opt/asx-runner/lib/start-runner-daemon.sh --profile runner
# Extra arguments (e.g. --profile <p>) are passed on to `multica daemon start`.
set -euo pipefail

# Lower-case, keep [a-z0-9-] only, squeeze and trim dashes, drop an existing
# ec2- prefix, cap at 40 chars. The result can never hold " · " or ")",
# which Multica uses to split the runtime name and device_info.
sanitize_device_part() {
  local s
  s=$(printf '%s' "$1" | LC_ALL=C tr '[:upper:]' '[:lower:]' | LC_ALL=C tr -c 'a-z0-9-' '-' | tr -s '-')
  s=${s#-}
  s=${s#ec2-}
  s=${s:0:40}
  s=${s%-}
  s=${s#-}
  printf '%s' "$s"
}

name=$(sanitize_device_part "${RUNNER_NAME:?Set RUNNER_NAME to the stack or runner name}")
if [ -z "$name" ]; then
  echo "start-runner-daemon: RUNNER_NAME '$RUNNER_NAME' has no [a-z0-9] characters" >&2
  exit 2
fi
MULTICA_BIN=${MULTICA_BIN:-multica}

# The flag outranks MULTICA_DAEMON_DEVICE_NAME and config.json device_name
# (cmd_daemon.go, resolveDaemonStringOverride), so no inherited value wins.
exec "$MULTICA_BIN" daemon start --foreground --no-auto-update --no-auto-reload \
  --device-name "ec2-$name" "$@"
