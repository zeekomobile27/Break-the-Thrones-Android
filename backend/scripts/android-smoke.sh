#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MODE=${1:-normal}
APP=com.zeekoltd.breakthethrones
if [[ "$MODE" == preview ]]; then APP+=.preview; elif [[ "$MODE" != normal ]]; then echo "Invalid smoke mode" >&2; exit 1; fi
adb reverse tcp:9099 tcp:9099
adb reverse tcp:5001 tcp:5001
trap 'adb reverse --remove tcp:9099 || true; adb reverse --remove tcp:5001 || true' EXIT
adb install -r "$ROOT/app/build/outputs/apk/debug/app-debug.apk"
adb install -r "$ROOT/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"
REPORT="$ROOT/backend/android-smoke-report.txt"
# Preview UI smoke expects a fresh CI emulator; never clear a user save here.
adb shell am instrument -w -r "$APP.test/com.zeekoltd.breakthethrones.BackendSmokeRunner" | tee "$REPORT"
bash "$ROOT/backend/scripts/check-android-bridge-report.sh" "$REPORT"
if [[ "$MODE" == preview ]]; then
  tr -d '\r' < "$REPORT" | grep -Fxq BTT_MILITARY_UI_PASS || { echo 'Military UI marker missing' >&2; exit 1; }
  tr -d '\r' < "$REPORT" | grep -Fxq BTT_SHARED_WORLD_UI_PASS || { echo 'Shared world UI marker missing' >&2; exit 1; }
  tr -d '\r' < "$REPORT" | grep -Fxq BTT_SHARED_ALLIANCE_UI_PASS || { echo 'Shared preview UI marker missing' >&2; exit 1; }
fi
# Optional screenshot only; never interpreted as a completed city UI test.
if adb exec-out run-as "$APP" cat files/btt-city-ui.png > "$ROOT/backend/btt-city-ui.png" 2>/dev/null; then
  test -s "$ROOT/backend/btt-city-ui.png" || rm -f "$ROOT/backend/btt-city-ui.png"
else
  rm -f "$ROOT/backend/btt-city-ui.png"
fi
