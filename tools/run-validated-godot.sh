#!/usr/bin/env bash
# Keep the exact supplied command, flags and timeout. Godot's ScriptError
# can still exit zero, so successful process status alone is insufficient.
set -euo pipefail
if (( $# < 2 )); then
  echo "usage: $0 LOG_PATH COMMAND [ARGUMENTS...]" >&2
  exit 2
fi
log=$1
shift
mkdir -p -- "$(dirname -- "$log")"
# Capture both stream statuses immediately; never lose timeout/command
# failure to tee's own status or a later shell command.
set +e
"$@" 2>&1 | tee -- "$log"
statuses=("${PIPESTATUS[@]}")
set -e
if (( statuses[0] != 0 )); then
  echo "Godot validation command failed (exit ${statuses[0]}): $log" >&2
  exit "${statuses[0]}"
fi
if (( statuses[1] != 0 )); then
  echo "Godot validation could not record the complete log (tee exit ${statuses[1]}): $log" >&2
  exit "${statuses[1]}"
fi
# Explicit engine failure signatures only: plain diagnostic words like
# 'error' in an expected application-level test are not blanket failures.
error_pattern='SCRIPT[[:space:]]+ERROR|PARSER?[[:space:]]+ERROR|ASSERTION[[:space:]]+FAILED|SHADER[[:space:]]+ERROR|FAILED[[:space:]]+TO[[:space:]]+COMPILE[[:space:]]+SHADER|SHADER[[:space:]]+COMPILATION[[:space:]]+FAILED'
set +e
LC_ALL=C grep -Ein -- "$error_pattern" "$log" >&2
match_status=$?
set -e
case "$match_status" in
  0) echo "Godot reported an engine/test error despite exit 0: $log" >&2; exit 1 ;;
  1) exit 0 ;;
  *) echo "Godot validation could not inspect the complete log: $log" >&2; exit 2 ;;
esac
