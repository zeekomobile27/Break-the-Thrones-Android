#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
APP=com.zeekoltd.breakthethrones.preview
# Dedicated, fresh CI emulator; no Firebase, no forwarded ports, no user data.
adb reverse --remove-all
adb install -r "$ROOT/app/build/outputs/apk/debug/app-debug.apk"
adb install -r "$ROOT/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"
REPORT="$ROOT/backend/android-practice-report.txt"
adb shell am instrument -w -r -e practiceOnly true "$APP.test/com.zeekoltd.breakthethrones.BackendSmokeRunner" | tee "$REPORT"
NORMAL=$(mktemp)
trap 'code=$?; rm -f "$NORMAL"; if [ "$code" != 0 ]; then adb logcat -d -s AndroidRuntime BTTSharedAlliance 2>/dev/null || true; fi; exit "$code"' EXIT
tr -d '\r' < "$REPORT" > "$NORMAL"
if grep -Eq 'BTT_[A-Z_]*FAIL|INSTRUMENTATION_FAILED|INSTRUMENTATION_ABORTED|Process crashed' "$NORMAL"; then exit 1; fi
for marker in BTT_LOCAL_COUNCIL_ANDROID_PASS BTT_LOCAL_COUNCIL_UI_PASS 'INSTRUMENTATION_CODE: -1'; do
  grep -Fxq "$marker" "$NORMAL" || { echo "Missing $marker" >&2; exit 1; }
done
echo "Offline rehearsal instrumentation and UI passed"
