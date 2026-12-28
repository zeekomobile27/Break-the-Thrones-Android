#!/usr/bin/env bash
set -Eeuo pipefail
apk="${1:?APK path required}"
: "${EXPECTED_CERT_SHA256:?Verified original company certificate pin required}"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}";test -n "$SDK"
BT=$(find "$SDK/build-tools" -maxdepth 1 -mindepth 1 -type d | sort -V | tail -1)
test -x "$BT/apksigner" && test -x "$BT/zipalign" && test -x "$BT/aapt2"
# The preflight already compared the protected keystore to this registered pin.
# Post-build verification needs only the public signing certificate, not private keys.
expected=$(printf '%s' "$EXPECTED_CERT_SHA256" | tr -d ':' | tr '[:upper:]' '[:lower:]')
[[ "$expected" =~ ^[a-f0-9]{64}$ ]] || { echo 'Invalid company certificate pin'; exit 1; }
"$BT/apksigner" verify --verbose --print-certs "$apk" | tee delivery/signature.txt
actual=$(awk -F': ' '/Signer #1 certificate SHA-256 digest/{print $2;exit}' delivery/signature.txt | tr -d ':' | tr '[:upper:]' '[:lower:]')
[[ "$actual" == "$expected" ]] || { echo "Wrong Android signer"; exit 1; }
"$BT/aapt2" dump badging "$apk" > delivery/badging.txt
grep -F "name='com.zeekoltd.breakthethrones'" delivery/badging.txt >/dev/null
grep -F "versionCode='$LOTV_VERSION_CODE'" delivery/badging.txt >/dev/null
grep -F "versionName='1.1'" delivery/badging.txt >/dev/null
grep -Fx "sdkVersion:'25'" delivery/badging.txt >/dev/null
grep -Fx "targetSdkVersion:'36'" delivery/badging.txt >/dev/null
! grep -q 'application-debuggable' delivery/badging.txt
"$BT/zipalign" -c -P 16 -v 4 "$apk" > delivery/zipalign.txt
python3 tools/check-native-alignment.py "$apk" | tee delivery/native-alignment.txt
sha256sum "$apk" > delivery/SHA256SUMS
echo 'Signature, application ID, build type and 16 KB checks passed.'
