#!/usr/bin/env bash
# Retry only JUnit/Hamcrest dependency download throttling/outages. A genuine
# Kotlin or JUnit failure exits immediately and the APK remains gated on success.
set -euo pipefail
if [ "$#" -eq 0 ]; then echo 'Expected Gradle test arguments' >&2; exit 2; fi
base="${BTT_JUNIT_RETRY_BASE_SECONDS:-20}"
if ! [[ "$base" =~ ^[0-9]{1,2}$ ]] || [ "$base" -gt 60 ]; then echo 'Invalid retry delay' >&2; exit 2; fi
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
# A fresh invocation selects the official alternate endpoint, avoiding Gradle
# caching a repository error in the previous invocation. No dependency version changes.
for attempt in 1 2 3; do
    central=primary
    if [ "$attempt" -eq 2 ]; then central=alternate; fi
    log="$tmp/attempt-$attempt.log"
    set +e
    ./gradlew "-PbttJUnitCentral=$central" "$@" 2>&1 | tee "$log"
    code=${PIPESTATUS[0]}
    set -e
    if [ "$code" -eq 0 ]; then exit 0; fi
    if [ "$attempt" -eq 3 ] ||
       ! grep -Eq 'https://(repo\.maven\.apache\.org|repo1\.maven\.org)/maven2/(junit/junit|org/hamcrest)/' "$log" ||
       ! grep -Eqi '(status code (429|502|503|504)|Too Many Requests)' "$log" ||
       grep -Eq '([0-9]+ tests completed, [1-9][0-9]* failed|There were failing tests|^e: file:)' "$log"; then
        exit "$code"
    fi
    delay=$((10#$base * attempt))
    echo "Transient Maven Central JUnit/Hamcrest download failure; retrying in ${delay}s (attempt $((attempt+1))/3)." >&2
    sleep "$delay"
done
exit 1
