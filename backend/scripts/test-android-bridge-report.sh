#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
FILE=$(mktemp); trap 'rm -f "$FILE"' EXIT
printf '%s\n' BTT_ANDROID_BRIDGE_PASS BTT_SHARED_REALM_ANDROID_PASS BTT_PALACE_ANDROID_PASS BTT_JOURNAL_ANDROID_PASS BTT_DASHBOARD_ANDROID_PASS BTT_SEASON_ANDROID_PASS BTT_DIRECTORY_ANDROID_PASS BTT_WORLD_SECTOR_ANDROID_PASS BTT_MILITARY_ANDROID_PASS 'INSTRUMENTATION_CODE: -1' > "$FILE"
bash "$DIR/check-android-bridge-report.sh" "$FILE"
for bad in 'BTT_ANDROID_BRIDGE_FAIL: exception' 'INSTRUMENTATION_FAILED: crash' 'Process crashed'; do
  printf '%s\n' BTT_ANDROID_BRIDGE_PASS BTT_SHARED_REALM_ANDROID_PASS BTT_PALACE_ANDROID_PASS BTT_JOURNAL_ANDROID_PASS BTT_DASHBOARD_ANDROID_PASS BTT_SEASON_ANDROID_PASS BTT_DIRECTORY_ANDROID_PASS BTT_WORLD_SECTOR_ANDROID_PASS BTT_MILITARY_ANDROID_PASS 'INSTRUMENTATION_CODE: -1' "$bad" > "$FILE"
  if bash "$DIR/check-android-bridge-report.sh" "$FILE" >/dev/null 2>&1; then echo "Unexpected pass: $bad" >&2; exit 1; fi
done
printf '%s\n' BTT_ANDROID_BRIDGE_PASS BTT_SHARED_REALM_ANDROID_PASS 'INSTRUMENTATION_CODE: -1' > "$FILE"
if bash "$DIR/check-android-bridge-report.sh" "$FILE" >/dev/null 2>&1; then echo 'Unexpected pass: missing palace marker' >&2; exit 1; fi
printf '%s\n' BTT_ANDROID_BRIDGE_PASS BTT_SHARED_REALM_ANDROID_PASS BTT_PALACE_ANDROID_PASS 'INSTRUMENTATION_CODE: -1' > "$FILE"
if bash "$DIR/check-android-bridge-report.sh" "$FILE" >/dev/null 2>&1; then echo 'Unexpected pass: missing journal marker' >&2; exit 1; fi
printf '%s\n' BTT_ANDROID_BRIDGE_PASS BTT_SHARED_REALM_ANDROID_PASS BTT_PALACE_ANDROID_PASS BTT_JOURNAL_ANDROID_PASS 'INSTRUMENTATION_CODE: -1' > "$FILE"
if bash "$DIR/check-android-bridge-report.sh" "$FILE" >/dev/null 2>&1; then echo 'Unexpected pass: missing dashboard marker' >&2; exit 1; fi
printf '%s\n' BTT_ANDROID_BRIDGE_PASS BTT_SHARED_REALM_ANDROID_PASS BTT_PALACE_ANDROID_PASS BTT_JOURNAL_ANDROID_PASS BTT_DASHBOARD_ANDROID_PASS 'INSTRUMENTATION_CODE: -1' > "$FILE"
if bash "$DIR/check-android-bridge-report.sh" "$FILE" >/dev/null 2>&1; then echo 'Unexpected pass: missing seasonal marker' >&2; exit 1; fi
printf '%s\n' BTT_ANDROID_BRIDGE_PASS BTT_SHARED_REALM_ANDROID_PASS BTT_PALACE_ANDROID_PASS BTT_JOURNAL_ANDROID_PASS BTT_DASHBOARD_ANDROID_PASS BTT_SEASON_ANDROID_PASS 'INSTRUMENTATION_CODE: -1' > "$FILE"
if bash "$DIR/check-android-bridge-report.sh" "$FILE" >/dev/null 2>&1; then echo 'Unexpected pass: missing directory marker' >&2; exit 1; fi
printf '%s\n' BTT_ANDROID_BRIDGE_PASS BTT_SHARED_REALM_ANDROID_PASS BTT_PALACE_ANDROID_PASS BTT_JOURNAL_ANDROID_PASS BTT_DASHBOARD_ANDROID_PASS BTT_SEASON_ANDROID_PASS BTT_DIRECTORY_ANDROID_PASS BTT_WORLD_SECTOR_ANDROID_PASS BTT_MILITARY_ANDROID_PASS 'INSTRUMENTATION_CODE: 0' > "$FILE"
if bash "$DIR/check-android-bridge-report.sh" "$FILE" >/dev/null 2>&1; then echo 'Unexpected pass: failed exit code' >&2; exit 1; fi
printf '%s\r\n' BTT_ANDROID_BRIDGE_PASS BTT_SHARED_REALM_ANDROID_PASS BTT_PALACE_ANDROID_PASS BTT_JOURNAL_ANDROID_PASS BTT_DASHBOARD_ANDROID_PASS BTT_SEASON_ANDROID_PASS BTT_DIRECTORY_ANDROID_PASS BTT_WORLD_SECTOR_ANDROID_PASS BTT_MILITARY_ANDROID_PASS 'INSTRUMENTATION_CODE: -1' > "$FILE"
bash "$DIR/check-android-bridge-report.sh" "$FILE"
printf '%s\n' BTT_ANDROID_BRIDGE_PASS BTT_SHARED_REALM_ANDROID_PASS BTT_PALACE_ANDROID_PASS BTT_JOURNAL_ANDROID_PASS BTT_DASHBOARD_ANDROID_PASS BTT_SEASON_ANDROID_PASS BTT_DIRECTORY_ANDROID_PASS 'INSTRUMENTATION_CODE: -1' > "$FILE"
if bash "$DIR/check-android-bridge-report.sh" "$FILE" >/dev/null 2>&1; then echo 'Unexpected pass: missing world sector marker' >&2; exit 1; fi
printf '%s\n' BTT_ANDROID_BRIDGE_PASS BTT_SHARED_REALM_ANDROID_PASS BTT_PALACE_ANDROID_PASS BTT_JOURNAL_ANDROID_PASS BTT_DASHBOARD_ANDROID_PASS BTT_SEASON_ANDROID_PASS BTT_DIRECTORY_ANDROID_PASS BTT_WORLD_SECTOR_ANDROID_PASS 'INSTRUMENTATION_CODE: -1' > "$FILE"
if bash "$DIR/check-android-bridge-report.sh" "$FILE" >/dev/null 2>&1; then echo 'Unexpected pass: missing military marker' >&2; exit 1; fi
echo 'PASS bridge report parser: valid, CRLF, 3 failure markers, missing marker, unsuccessful instrumentation'
