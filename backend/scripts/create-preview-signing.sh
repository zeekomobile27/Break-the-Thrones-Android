#!/usr/bin/env bash
# Run on your own computer in a private directory. Never commit or share the generated key.
set -euo pipefail
umask 077
dest="${1:-$HOME/btt-preview-signing}"
mkdir -p "$dest"
chmod 700 "$dest"
key="$dest/btt-preview.p12"
if [[ -e $key || -e $dest/btt-preview.base64 ]]; then
  echo "Existing signing files found. Refusing to generate a replacement." >&2
  exit 1
fi
read -rsp 'Choose a strong preview key password (at least 12 characters): ' BTT_PREVIEW_KEYSTORE_PASSWORD; echo
[[ ${#BTT_PREVIEW_KEYSTORE_PASSWORD} -ge 12 ]] || { echo 'Password too short.' >&2; exit 1; }
export BTT_PREVIEW_KEYSTORE_PASSWORD
keytool -genkeypair -keystore "$key" -storetype PKCS12 -storepass:env BTT_PREVIEW_KEYSTORE_PASSWORD -alias btt-preview -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Break the Thrones Preview'
base64 < "$key" | tr -d '\r\n' > "$dest/btt-preview.base64"
keytool -exportcert -keystore "$key" -storepass:env BTT_PREVIEW_KEYSTORE_PASSWORD -alias btt-preview | sha256sum | cut -d' ' -f1 > "$dest/btt-preview-cert-sha256.txt"
unset BTT_PREVIEW_KEYSTORE_PASSWORD
printf 'Created private files in %s. Back them up securely. Use btt-preview.base64 for the GitHub secret, btt-preview as alias, the chosen password for both password secrets, and the public certificate file for the required public certificate pin.\n' "$dest"
