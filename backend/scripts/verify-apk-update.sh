#!/usr/bin/env bash
# Verify actual APK, not a guessed build configuration. Report only public metadata.
set -euo pipefail
apk="${1:?APK path}"; expected_package="${2:?package}"; min_code="${3:?minimum version code}"; expected_cert="${4:-}"; report="${5:?report path}"
rm -f -- "$report"
[[ $min_code =~ ^[1-9][0-9]*$ && $min_code -le 2100000000 ]] || { echo "Invalid required APK version" >&2; exit 1; }
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
tools="$sdk/build-tools/36.0.0"
test -s "$apk"
badging=$("$tools/aapt" dump badging "$apk")
signatures=$("$tools/apksigner" verify --verbose --print-certs "$apk")
package_line=$(printf '%s\n' "$badging" | sed -n '/^package: /{p;q;}')
pkg=$(sed -n "s/^package: name='\([^']*\)'.*/\1/p" <<< "$package_line")
code=$(sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p" <<< "$package_line")
name=$(sed -n "s/.*versionName='\([^']*\)'.*/\1/p" <<< "$package_line")
cert=$(printf '%s\n' "$signatures" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p' | tr -d ':[:space:]' | tr '[:upper:]' '[:lower:]')
count=$(printf '%s\n' "$signatures" | grep -c '^Signer #[0-9][0-9]* certificate SHA-256 digest:')
pin=$(printf '%s' "$expected_cert" | tr -d ':[:space:]' | tr '[:upper:]' '[:lower:]')
[[ $pkg == "$expected_package" && $code =~ ^[0-9]+$ && $code -ge $min_code && $count == 1 && $cert =~ ^[0-9a-f]{64}$ ]] || { echo '::error::APK package, version or signer validation failed.' >&2; exit 1; }
if [[ "${6:-}" == sealed && ! $pin =~ ^[0-9a-f]{64}$ ]]; then
  echo "::error::Sealed APK must have an expected owner certificate." >&2; exit 1
fi
[[ -z $pin || $pin == "$cert" ]] || { echo '::error::APK signer does not match expected certificate. Do not install this as an update.' >&2; exit 1; }
debuggable=false
if grep -q '^application-debuggable' <<< "$badging"; then debuggable=true; fi
if [[ "${6:-}" == sealed && "$debuggable" == true ]]; then
  echo '::error::Owner-signed offline preview must not be debuggable.' >&2; exit 1
fi
mkdir -p "$(dirname "$report")"
{
  printf 'Application ID: %s\nVersion code: %s\nVersion name: %s\nSigner SHA-256: %s\nAPK SHA-256: %s\n' "$pkg" "$code" "$name" "$cert" "$(sha256sum "$apk" | cut -d' ' -f1)"
  printf 'Debuggable: %s\n' "$debuggable"
  echo 'Compare Application ID and signer SHA-256 with the currently installed APK. New version code must be at least the installed code.'
} | tee "$report"
if [[ -n ${GITHUB_STEP_SUMMARY:-} ]]; then
  { echo '### APK update identity'; echo ' ```text'; cat "$report"; echo '```'; } >> "$GITHUB_STEP_SUMMARY"
fi
