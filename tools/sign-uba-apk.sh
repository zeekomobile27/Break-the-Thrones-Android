#!/usr/bin/env bash
# Intermediate APK is never uploaded. Only company-signed, verified output is delivered.
set -Eeuo pipefail
umask 077
input="${1:?Unity Cloud Build APK required}"
test -s "$input"
: "${ANDROID_HOME:?Android SDK required}" "${EXPECTED_CERT_SHA256:?Original certificate required}"
BT="$ANDROID_HOME/build-tools/36.0.0"
test -x "$BT/apksigner" && test -x "$BT/zipalign" && test -x "$BT/aapt2"
python3 tools/prepare-unity-release.py
tmp="$(mktemp -d)"
cleanup(){
  rm -rf "$tmp"
  rm -f unity/BuildCredentials.local.json unity/CompanySigning.local.keystore unity/Assets/Resources/LOTVRuntimeConfig.json
}
trap cleanup EXIT
"$BT/aapt2" dump badging "$input" > "$tmp/input-badging.txt"
grep -F "name='com.zeekoltd.breakthethrones'" "$tmp/input-badging.txt" >/dev/null
grep -F "versionCode='$LOTV_VERSION_CODE'" "$tmp/input-badging.txt" >/dev/null
grep -F "versionName='1.1'" "$tmp/input-badging.txt" >/dev/null
! grep -q 'application-debuggable' "$tmp/input-badging.txt"
# Align before signing; apksigner replaces previous APK signatures.
"$BT/zipalign" -P 16 -f 4 "$input" "$tmp/aligned.apk"
mkdir -p delivery
"$BT/apksigner" sign --ks unity/CompanySigning.local.keystore --ks-pass env:KEYSTORE_PASSWORD --ks-key-alias "$KEY_ALIAS" --key-pass env:KEY_PASSWORD --out delivery/Lords-of-the-Valley-001.apk "$tmp/aligned.apk"
bash tools/verify-android.sh delivery/Lords-of-the-Valley-001.apk
chmod 755 delivery; chmod 644 delivery/*
