#!/usr/bin/env bash
# GitHub Actions only. Never creates a replacement key or falls back to the debug certificate.
set -euo pipefail
: "${RUNNER_TEMP:?RUNNER_TEMP is required}"
: "${GITHUB_ENV:?GITHUB_ENV is required}"
source_mode="${BTT_SIGNING_SOURCE:-existing_owner}"
if [[ "$source_mode" != existing_owner ]]; then
  echo '::error::Only the existing GitHub owner signing secrets are supported.' >&2; exit 1
fi
for key in KEYSTORE_BASE64 KEYSTORE_PASSWORD KEY_ALIAS KEY_PASSWORD; do
  if [[ -z ${!key:-} ]]; then
    printf '::error::Missing existing GitHub signing secret: %s. No replacement key will be used.\n' "$key" >&2
    exit 1
  fi
done
export BTT_PREVIEW_KEYSTORE_PASSWORD="$KEYSTORE_PASSWORD"
umask 077
key_path="$RUNNER_TEMP/btt-preview-signing.keystore"
trap 'rm -f "$key_path"' EXIT
printf '%s' "$KEYSTORE_BASE64" | base64 --decode > "$key_path"
test -s "$key_path"
# The public certificate is safe to compare; do not print private signing data.
digest=$(keytool -exportcert -keystore "$key_path" -alias "$KEY_ALIAS" -storepass:env BTT_PREVIEW_KEYSTORE_PASSWORD | sha256sum | cut -d' ' -f1)
[[ $digest =~ ^[0-9a-f]{64}$ ]]
pin=$(printf '%s' "${BTT_PRODUCTION_CERT_SHA256:-}" | tr -d ':[:space:]' | tr '[:upper:]' '[:lower:]')
if [[ -z "$pin" && "$source_mode" == existing_owner ]]; then
  echo "::notice::Using the existing owner key. Optional BTT_PRODUCTION_CERT_SHA256 can pin this public certificate."
  pin="$digest"
elif [[ ! $pin =~ ^[0-9a-f]{64}$ ]]; then
  echo '::error::Invalid optional BTT_PRODUCTION_CERT_SHA256 repository variable.' >&2
  exit 1
fi
if [[ $pin != "$digest" ]]; then
  echo '::error::Preview signing certificate differs from the pinned certificate. Refusing an incompatible update.' >&2
  exit 1
fi
printf 'BTT_PREVIEW_KEYSTORE_PATH=%s\nBTT_EXPECTED_PREVIEW_CERT=%s\nBTT_PREVIEW_SIGNING_SOURCE=%s\n' "$key_path" "$digest" "$source_mode" >> "$GITHUB_ENV"
trap - EXIT
echo "Persistent preview certificate SHA-256: $digest"
