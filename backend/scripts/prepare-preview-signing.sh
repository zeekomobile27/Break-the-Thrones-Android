#!/usr/bin/env bash
# GitHub Actions only. Never creates a replacement key or falls back to the debug certificate.
set -euo pipefail
: "${RUNNER_TEMP:?RUNNER_TEMP is required}"
: "${GITHUB_ENV:?GITHUB_ENV is required}"
for key in BTT_PREVIEW_KEYSTORE_BASE64 BTT_PREVIEW_KEYSTORE_PASSWORD BTT_PREVIEW_KEY_ALIAS BTT_PREVIEW_KEY_PASSWORD; do
  if [[ -z ${!key:-} ]]; then
    printf '::error::Missing stable preview signing secret: %s. Configure the same owner-held preview key once.\n' "$key" >&2
    exit 1
  fi
done
umask 077
key_path="$RUNNER_TEMP/btt-preview-signing.keystore"
trap 'rm -f "$key_path"' ERR
printf '%s' "$BTT_PREVIEW_KEYSTORE_BASE64" | base64 --decode > "$key_path"
test -s "$key_path"
# The public certificate is safe to compare; do not print private signing data.
digest=$(keytool -exportcert -keystore "$key_path" -alias "$BTT_PREVIEW_KEY_ALIAS" -storepass:env BTT_PREVIEW_KEYSTORE_PASSWORD | sha256sum | cut -d' ' -f1)
[[ $digest =~ ^[0-9a-f]{64}$ ]]
pin=$(printf '%s' "${BTT_PREVIEW_CERT_SHA256:-}" | tr -d ':[:space:]' | tr '[:upper:]' '[:lower:]')
if [[ ! $pin =~ ^[0-9a-f]{64}$ ]]; then
  echo '::error::Missing or invalid BTT_PREVIEW_CERT_SHA256 repository variable. Pin the owner-held key certificate before distributing an APK.' >&2
  exit 1
fi
if [[ $pin != "$digest" ]]; then
  echo '::error::Preview signing certificate differs from the pinned certificate. Refusing an incompatible update.' >&2
  exit 1
fi
printf 'BTT_PREVIEW_KEYSTORE_PATH=%s\nBTT_EXPECTED_PREVIEW_CERT=%s\n' "$key_path" "$digest" >> "$GITHUB_ENV"
echo "Persistent preview certificate SHA-256: $digest"
