#!/usr/bin/env bash
# Synthetic fake commands only; independent of Godot, assets and signing.
set -euo pipefail
cd "$(dirname -- "${BASH_SOURCE[0]}")/.."
helper=tools/run-validated-godot.sh
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
expect_status() {
  local expected=$1
  shift
  local actual
  set +e
  bash "$helper" "$@" > "$tmp/wrapper-output.log" 2>&1
  actual=$?
  set -e
  if [[ "$actual" != "$expected" ]]; then
    cat "$tmp/wrapper-output.log" >&2
    echo "expected exit $expected, got $actual: $*" >&2
    exit 1
  fi
}
expect_status 0 "$tmp/clean.log" timeout 5s bash -c 'echo "PASS expected application error detail"; echo "harmless warning" >&2'
grep -Fx 'PASS expected application error detail' "$tmp/clean.log"
grep -Fx 'harmless warning' "$tmp/clean.log"
# Test environment assignment, exact argument boundaries and flags.
LOTV_TEST_FLAGS=kept expect_status 0 "$tmp/args.log" timeout 5s bash -c 'printf "%s|%s|%s\n" "$LOTV_TEST_FLAGS" "$1" "$2"' fake '--headless' 'two words'
grep -Fx 'kept|--headless|two words' "$tmp/args.log"
for message in 'SCRIPT ERROR: bad assertion' 'Parse Error: unexpected token' 'Parser Error: invalid statement' 'Assertion failed: false' 'SHADER ERROR: malformed fragment' 'ERROR: Failed to compile shader' 'ERROR: Shader compilation failed'; do
  expect_status 1 "$tmp/zero-failure.log" timeout 5s bash -c 'printf "%s\n" "$1" >&2; exit 0' fake "$message"
  grep -Fx "$message" "$tmp/zero-failure.log"
done
expect_status 17 "$tmp/nonzero.log" timeout 5s bash -c 'echo "explicit exit"; exit 17'
grep -Fx 'explicit exit' "$tmp/nonzero.log"
expect_status 124 "$tmp/timeout.log" timeout 0.05s bash -c 'echo "starting"; sleep 2'
grep -Fx 'starting' "$tmp/timeout.log"
# tee must fail closed if the log cannot be fully written.
mkdir "$tmp/not-a-log"
expect_status 1 "$tmp/not-a-log" timeout 5s bash -c 'echo "PASS but logging failed"'
echo "PASS fail-closed Godot command/log validation: exit0 engine errors, command exit, timeout, stderr, arguments, environment, write failure"

# A Godot assertion can leave the process alive: fail well before the original timeout.
start=$(date +%s%N)
expect_status 1 "$tmp/fatal-sleep.log" timeout 10s bash -c 'echo "SCRIPT ERROR: Assertion failed: hall"; sleep 8'
elapsed_ms=$(( ($(date +%s%N) - start) / 1000000 ))
test "$elapsed_ms" -lt 3000
grep -Fx 'SCRIPT ERROR: Assertion failed: hall' "$tmp/fatal-sleep.log"
echo "PASS fatal assertion + sleeping process terminated in ${elapsed_ms}ms"
# Hostile/stuck test subprocess ignoring TERM must still stop; timeout remains unchanged.
start=$(date +%s%N)
expect_status 1 "$tmp/ignore-term.log" timeout 10s bash -c 'trap "" TERM; echo "SCRIPT ERROR: Assertion failed: synthetic"; sleep 8'
elapsed_ms=$(( ($(date +%s%N) - start) / 1000000 ))
test "$elapsed_ms" -lt 3000
grep -Fx 'SCRIPT ERROR: Assertion failed: synthetic' "$tmp/ignore-term.log"
echo "PASS definite fatal ignoring TERM terminated in ${elapsed_ms}ms"
