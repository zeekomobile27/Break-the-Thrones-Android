#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
adb reverse tcp:9099 tcp:9099
adb reverse tcp:5001 tcp:5001
trap 'adb reverse --remove tcp:9099 || true; adb reverse --remove tcp:5001 || true' EXIT
adb install -r "$ROOT/app/build/outputs/apk/debug/app-debug.apk"
adb install -r "$ROOT/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"
REPORT="$ROOT/backend/android-smoke-report.txt"
adb shell am instrument -w -r com.zeekoltd.breakthethrones.test/com.zeekoltd.breakthethrones.BackendSmokeRunner | tee "$REPORT"
grep -q 'BTT_ANDROID_BRIDGE_PASS' "$REPORT"
! grep -q 'BTT_ANDROID_BRIDGE_FAIL' "$REPORT"
grep -q 'INSTRUMENTATION_CODE: -1' "$REPORT"

grep -q 'BTT_DEEP_STRATEGY_PASS' "$REPORT"
grep -q 'BTT_CITY_UI_PASS' "$REPORT"
# Optional visual evidence; the report remains the required pass criterion.
if adb exec-out run-as com.zeekoltd.breakthethrones cat files/btt-city-ui.png > "$ROOT/backend/btt-city-ui.png" 2>/dev/null; then
  test -s "$ROOT/backend/btt-city-ui.png" || rm -f "$ROOT/backend/btt-city-ui.png"
else
  rm -f "$ROOT/backend/btt-city-ui.png"
fi
