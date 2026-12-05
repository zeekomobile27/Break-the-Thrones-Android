#!/usr/bin/env bash
set -euo pipefail
artifact="${1:?usage: check-native-16kb.sh APK-or-AAB}"
ndk_home="${ANDROID_NDK_HOME:-${ANDROID_NDK_ROOT:-}}"
if [[ -z "$ndk_home" ]]; then echo "Set ANDROID_NDK_HOME to the installed NDK." >&2; exit 2; fi
readelf="$ndk_home/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-readelf"
[[ -x "$readelf" ]] || { echo "Android NDK llvm-readelf not found: $readelf" >&2; exit 2; }
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
unzip -q "$artifact" -d "$work"
mapfile -t libs < <(find "$work" -type f -name '*.so' | sort)
if [[ ${#libs[@]} -eq 0 ]]; then echo "No native libraries extracted; this is not evidence of 16KB compatibility."; exit 3; fi
abis=" $(find "$work" -type f -name '*.so' | sed -E 's#^.*/lib/([^/]+)/.*#\1#' | sort -u | tr '\n' ' ')"
[[ "$abis" == *" arm64-v8a "* ]] || { echo "Missing 64-bit arm64-v8a native library" >&2; exit 4; }
failed=0
for lib in "${libs[@]}"; do
  mapfile -t aligns < <("$readelf" -lW "$lib" | awk '$1 == "LOAD" { print $NF }')
  if [[ ${#aligns[@]} -eq 0 ]]; then echo "No PT_LOAD segments found: $lib" >&2; failed=1; continue; fi
  for align in "${aligns[@]}"; do
    normalized="${align#0x}"
    value=$((16#$normalized))
    if (( value < 16384 || (value & (value - 1)) != 0 )); then
      echo "PT_LOAD alignment below 16KB or invalid ($align): $lib" >&2; failed=1
    fi
  done
done
(( failed == 0 )) || exit 5
echo "All ${#libs[@]} packaged ELF libraries have valid PT_LOAD alignment >=16KB; ABIs:${abis}"
