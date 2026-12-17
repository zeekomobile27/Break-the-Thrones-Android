#!/usr/bin/env bash
set -euo pipefail
REPORT=${1:?Usage: check-android-bridge-report.sh report.txt}
NORMALIZED=$(mktemp)
trap 'rm -f "$NORMALIZED"' EXIT
tr -d '\r' < "$REPORT" > "$NORMALIZED"
if grep -Eq 'BTT_[A-Z_]*FAIL|INSTRUMENTATION_FAILED|INSTRUMENTATION_ABORTED|Process crashed' "$NORMALIZED"; then
  echo 'Android bridge: failure marker present' >&2; exit 1
fi
for marker in BTT_ANDROID_BRIDGE_PASS BTT_SHARED_REALM_ANDROID_PASS BTT_PALACE_ANDROID_PASS BTT_JOURNAL_ANDROID_PASS BTT_DASHBOARD_ANDROID_PASS BTT_SEASON_ANDROID_PASS BTT_DIRECTORY_ANDROID_PASS BTT_WORLD_SECTOR_ANDROID_PASS BTT_MILITARY_ANDROID_PASS BTT_PROGRESSION_ANDROID_PASS BTT_PROVINCE_ANDROID_PASS BTT_OCCASION_ANDROID_PASS BTT_CHARTER_ANDROID_PASS BTT_LOGISTICS_ANDROID_PASS BTT_FRONTIER_ANDROID_PASS BTT_PALACE_CAMPAIGN_ANDROID_PASS BTT_EXCHANGE_ANDROID_PASS BTT_KINGDOM_ANDROID_PASS 'INSTRUMENTATION_CODE: -1'; do
  if ! grep -Fxq "$marker" "$NORMALIZED"; then
    echo "Android bridge: missing $marker" >&2; exit 1
  fi
done
# This is deliberately not a city UI, production, or release readiness test.
echo 'Android bridge report verified (city UI NOT TESTED)'
