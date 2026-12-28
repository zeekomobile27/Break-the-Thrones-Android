#!/usr/bin/env bash
# Intended ONLY for an isolated GitHub runner with a manual, owner-approved
# Unity Personal activation. No credential or raw authorization link is logged.
set -Eeuo pipefail
umask 077
cd /workspace
test "${LOTV_PERSONAL_CONSENT:-}" = true
test -r /handoff/owner-public.pem
editor=/opt/unity/Editor/Unity
test -x "$editor"
export UNITY_CLI_HOME=/tmp/lotv-unity-cli
curl -fsSL https://unity.com/install.sh -o /tmp/lotv-unity-install.sh
echo '9959dfae1318e951987c7bff184611af9e681f56d563fae26f2c88b1ae49093c  /tmp/lotv-unity-install.sh' | sha256sum -c -
UNITY_CLI_VERSION=1.4.0 bash /tmp/lotv-unity-install.sh >/handoff/cli-install.log 2>&1
unity="$UNITY_CLI_HOME/bin/unity"
test -x "$unity"
printf '%s  %s\n' '1999af4083c9b226e5d7d55e3c11e4532f4878271516ce033fdf876c04247d91' "$unity" | sha256sum -c -
# On Linux the official CLI derives the version from the installation's
# directory name (<version>/Editor/Unity). GameCI mounts it at /opt/unity.
# Present a version-named alias to the same pinned, unmodified editor binary.
mkdir -p /tmp/lotv-editor-registry
ln -s /opt/unity /tmp/lotv-editor-registry/6000.3.31f1
registry_editor=/tmp/lotv-editor-registry/6000.3.31f1/Editor/Unity
test "$(readlink -f "$registry_editor")" = "$(readlink -f "$editor")"
# Accept an existing registration only if the CLI reports the exact binary.
registered() {
  "$unity" editors --installed --json --no-color > /handoff/editor-registry.json &&
  python3 - "$editor" <<'CHECK'
import json, os, sys
items=json.load(open('/handoff/editor-registry.json'))['data']['items']
wanted=os.path.realpath(sys.argv[1])
sys.exit(0 if any(x.get('version')=='6000.3.31f1' and
    os.path.realpath(x.get('location',''))==wanted for x in items) else 1)
CHECK
}
echo 'Checking pinned Unity editor registration.'
if ! registered; then
  "$unity" editors add "$registry_editor" --non-interactive --no-color >/handoff/editor-register.log 2>&1 || {
    cat /handoff/editor-register.log
    registered || exit 1
  }
fi
if ! registered; then
  echo 'Unity CLI could not verify exact registered editor path.'
  cat /handoff/editor-registry.json
  exit 1
fi
"$unity" editors default 6000.3.31f1 --non-interactive --no-color >/handoff/editor-default.log 2>&1 || { cat /handoff/editor-default.log; exit 1; }
"$unity" editors verify 6000.3.31f1 --no-color >/handoff/editor-verify.log 2>&1 || { cat /handoff/editor-verify.log; exit 1; }
echo 'Pinned Unity editor registration and verification complete.' 
return_seat=false
cleanup(){
  result=$?
  trap - EXIT
  if [[ "$return_seat" == true ]]; then
    "$unity" license return --yes >/handoff/license-return.log 2>&1 || echo 'Warning: Unity seat return needs account review'
  fi
  "$unity" auth logout --yes >/handoff/logout.log 2>&1 || true
  rm -f /workspace/unity/BuildCredentials.local.json /workspace/unity/CompanySigning.local.keystore /workspace/unity/Assets/Resources/LOTVRuntimeConfig.json
  exit "$result"
}
trap cleanup EXIT
trap 'exit 143' TERM INT
cat >/tmp/lotv-browser-capture <<'CAPTURE'
#!/usr/bin/env bash
umask 077
printf '%s\n' "$1" >/handoff/unity-login-url.tmp
mv -f /handoff/unity-login-url.tmp /handoff/unity-login-url
CAPTURE
chmod 700 /tmp/lotv-browser-capture
# Official Unity CLI browser/remote app-link. An isolated ephemeral credential
# store is needed on CI (no system keyring); it is never uploaded.
BROWSER=/tmp/lotv-browser-capture timeout 600 "$unity" auth login --insecure-storage --no-color > /handoff/unity-auth.log 2>&1 &
login_pid=$!
for i in $(seq 1 100); do
  if [[ -s /handoff/unity-login-url ]]; then break; fi
  # CLI also prints the link when browser opening is unavailable.
  found="$(grep -Eo 'https://services\.api\.unity\.com/app-linking/v1/login/redirect/[^[:space:]]+' /handoff/unity-auth.log | head -n1 || true)"
  if [[ -n "$found" ]]; then
    printf '%s\n' "$found" >/handoff/unity-login-url.scan
    mv -f /handoff/unity-login-url.scan /handoff/unity-login-url
  fi
  if [[ -s /handoff/unity-login-url ]]; then break; fi
  kill -0 "$login_pid" 2>/dev/null || { echo 'Unity sign-in could not start'; exit 1; }
  sleep 1
done
grep -Eq '^https://services\.api\.unity\.com/app-linking/v1/login/redirect/' /handoff/unity-login-url || { echo 'Official Unity authorization link unavailable'; exit 1; }
# Public repository: encrypt the one-time OAuth URL to the owner's temporary
# RSA public key. Only ciphertext is printed. Raw URL and session never leave
# the runner in logs or artifacts.
openssl rand -hex 32 >/handoff/link-key
openssl pkeyutl -encrypt -pubin -inkey /handoff/owner-public.pem -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 -in /handoff/link-key -out /handoff/link-key.enc
openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 -pass file:/handoff/link-key -in /handoff/unity-login-url -out /handoff/link.enc
python3 - <<'PYCODE'
import base64,json,pathlib
p=pathlib.Path('/handoff')
offer={'format':'RSA-OAEP-SHA256 + AES-256-CBC-PBKDF2-200000','wrappedKey':base64.b64encode((p/'link-key.enc').read_bytes()).decode(),'ciphertext':base64.b64encode((p/'link.enc').read_bytes()).decode()}
t=p/'offer.tmp';t.write_text(json.dumps(offer)+'\n');t.chmod(0o644);t.rename(p/'offer.json')
PYCODE
rm -f /handoff/link-key /handoff/unity-login-url /handoff/link-key.enc /handoff/link.enc
echo 'Awaiting owner sign-in through the encrypted official Unity link.'
wait "$login_pid" || { echo 'Unity sign-in did not complete'; exit 1; }
"$unity" auth status >/handoff/auth-status.log 2>&1
echo 'Official Unity account sign-in completed; activating approved Personal license.'
if ! "$unity" license activate --personal --accept-eula --non-interactive >/handoff/personal-license.log 2>&1; then
  echo 'Unity Personal license was not activated. No unlicensed build attempted.'
  exit 1
fi
return_seat=true
"$unity" license status >/handoff/license-status.log 2>&1
echo 'Official Unity Personal activation completed.'
# Validate C# API surface using the actual editor references before import.
python3 /workspace/tools/check-unity-api.py /opt/unity/Editor
test -f unity/BuildCredentials.local.json && test -f unity/Assets/Resources/LOTVRuntimeConfig.json
# Unity supplies Android build components in the pinned GameCI image.
if ! "$editor" -batchmode -nographics -projectPath /workspace/unity -buildTarget Android -executeMethod LordsOfTheValley.Editor.BuildRelease.Build -quit -logFile /handoff/editor.log; then
  echo 'Unity import or Android build failed.'
  # Only compiler error diagnostics are emitted from the otherwise private log.
  grep -E 'Assets/[^[:space:]]+\([0-9]+,[0-9]+\): error CS[0-9]+:' /handoff/editor.log | head -30 || true
  exit 1
fi
apk=unity/Builds/Lords-of-the-Valley-001.apk
test -s "$apk"
mkdir -p delivery
cp "$apk" delivery/Lords-of-the-Valley-001.apk
export ANDROID_HOME=/opt/unity/Editor/Data/PlaybackEngines/AndroidPlayer/SDK
bash tools/verify-android.sh delivery/Lords-of-the-Valley-001.apk
chmod 755 delivery; chmod 644 delivery/*
