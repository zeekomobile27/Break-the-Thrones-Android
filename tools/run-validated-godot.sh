#!/usr/bin/env bash
# Preserve the caller's exact arguments, process timeout and complete useful log.
set -euo pipefail
exec python3 "$(dirname -- "${BASH_SOURCE[0]}")/run-validated-godot.py" "$@"
