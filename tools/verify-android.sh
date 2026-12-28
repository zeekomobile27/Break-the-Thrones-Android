#!/usr/bin/env bash
set -Eeuo pipefail
apk="${1:?APK path required}"
: "${KEYSTORE_BASE64:?Existing company keystore required}"
: "${KEYSTORE_PASSWORD:?Existing company keystore password required}"
: "${KEY_ALIAS:?Existing company key alias required}"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}";test -n "$SDK"
BT=$(find "$SDK/build-tools" -maxdepth 1 -mindepth 1 -type d | sort -V | tail -1)
test -x "$BT/apksigner" && test -x "$BT/zipalign" && test -x "$BT/aapt2"
temp=$(mktemp -d);trap 'rm -rf "$temp"' EXIT;umask 077
printf '%s' "$KEYSTORE_BASE64" | base64 -d > "$temp/company.keystore"
# Certificate fingerprint is public; keys/passwords are never printed.
keytool -exportcert -keystore "$temp/company.keystore" -storepass:env KEYSTORE_PASSWORD -alias "$KEY_ALIAS" > "$temp/cert.der" 2>/dev/null
expected=$(sha256sum "$temp/cert.der" | awk '{print $1}')
if [[ -n "${EXPECTED_CERT_SHA256:-}" ]]; then
  pin=$(printf '%s' "$EXPECTED_CERT_SHA256" | tr -d ':' | tr '[:upper:]' '[:lower:]')
  [[ "$pin" == "$expected" ]] || { echo 'Company certificate pin mismatch'; exit 1; }
fi
"$BT/apksigner" verify --verbose --print-certs "$apk" | tee delivery/signature.txt
actual=$(awk -F': ' '/Signer #1 certificate SHA-256 digest/{print $2;exit}' delivery/signature.txt | tr -d ':' | tr '[:upper:]' '[:lower:]')
[[ "$actual" == "$expected" ]] || { echo "Wrong Android signer"; exit 1; }
"$BT/aapt2" dump badging "$apk" > delivery/badging.txt
grep -F "name='com.zeekoltd.breakthethrones'" delivery/badging.txt >/dev/null
grep -F "versionCode='$LOTV_VERSION_CODE'" delivery/badging.txt >/dev/null
! grep -q 'application-debuggable' delivery/badging.txt
"$BT/zipalign" -c -P 16 -v 4 "$apk" > delivery/zipalign.txt
python3 tools/check-native-alignment.py "$apk" | tee delivery/native-alignment.txt
sha256sum "$apk" > delivery/SHA256SUMS
echo 'Signature, application ID, build type and 16 KB checks passed.'
