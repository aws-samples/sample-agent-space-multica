#!/bin/zsh
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: MIT-0
# usage: shot.sh out.png "query" width height   (mock server must be running on 127.0.0.1:$PORT)
# --no-sandbox only turns off Chrome's own renderer sandbox, which cannot start inside the Kiro Crew shell sandbox.
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PROFILE=${KIROCREW_SCRATCH:-$TMPDIR}/chrome-profile
"$CHROME" --headless=new --no-sandbox --disable-gpu --use-gl=swiftshader --disable-dev-shm-usage --no-first-run --no-default-browser-check --user-data-dir="$PROFILE" \
  --hide-scrollbars --force-prefers-reduced-motion --force-device-scale-factor=1 --window-size="$3,$4" --virtual-time-budget="${BUDGET:-4000}" \
  --screenshot="$1" "http://127.0.0.1:${PORT:-4317}/?$2" >/dev/null 2>&1
ls -la "$1" | awk '{print $5, $9}'
