#!/usr/bin/env bash
# Update ONLY the already-authorized callable, preserving existing legacy
# admissions, service account, Firestore rules, Cloud Run and billing.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
PROJECT=break-the-thrones
REGION=europe-west1
FUNCTION=lotvEnterVillage
EXPECTED_SA="lotv-functions-v1@${PROJECT}.iam.gserviceaccount.com"
for cmd in gcloud node npm npx python3; do command -v "$cmd" >/dev/null || { echo "Missing $cmd"; exit 2; }; done
actual_sa="$(gcloud functions describe "$FUNCTION" --gen2 --project "$PROJECT" --region "$REGION" --format='value(serviceConfig.serviceAccountEmail)')"
[[ "$actual_sa" == "$EXPECTED_SA" ]] || { echo "Existing function/service account does not match; stopped."; exit 3; }
[[ "$(gcloud billing projects describe "$PROJECT" --format='value(billingEnabled)' | tr '[:upper:]' '[:lower:]')" == true ]] || { echo "Billing state unverified; stopped."; exit 4; }
# Verify the strategy collections remain server-only even with legacy scoped rules.
# Reads the published rules; never publishes or modifies them.
python3 - <<'PY'
import json,re,subprocess,urllib.request,sys
ROOT='/databases/{database}/documents'
LEGACY={'liveViewGlobal','liveViewPlayers','liveRealms','liveViewRealms','users'}
TOKEN=re.compile(r'//[^\n]*|/\*[\s\S]*?\*/|"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'')
SCAN=re.compile(r'(?P<match>\bmatch\s+(?P<path>/\S+)\s+\{)|(?P<allow>\ballow\s+[^:;{}]+:\s*if\s+(?P<condition>[^;]*);)|(?P<brace>[{}])|(?P<bad>\b(?:match|allow)\b)')
def verify(source):
    # Preserve quoted strings as inert tokens; remove comments without treating
    # URLs inside strings as comments. Reject unfamiliar match/allow syntax.
    clean=TOKEN.sub(lambda m:"''" if m.group()[0] in "'\"" else ' ',source)
    stack=[]; seen_root=False; grants=0
    for m in SCAN.finditer(clean):
        if m.group('match'):
            path=m.group('path')
            scope=[x for x in stack if x is not None]
            if not scope:
                if path!=ROOT or seen_root: raise ValueError('Unexpected root match')
                seen_root=True
            stack.append(path)
        elif m.group('allow'):
            grants+=1
            scope=[x for x in stack if x is not None]
            if not scope or scope[0]!=ROOT: raise ValueError('Allow outside document scope')
            if m.group('condition').strip()!='false':
                if len(scope)<2 or scope[1].split('/')[1] not in LEGACY:
                    raise ValueError('Client grant outside reviewed legacy collections: '+str(scope))
        elif m.group('brace')=='{':
            stack.append(None)
        elif m.group('brace')=='}':
            if not stack: raise ValueError('Unbalanced rules')
            stack.pop()
        else:
            raise ValueError('Unrecognized match or allow syntax')
    if not seen_root or not grants or stack: raise ValueError('Incomplete rules')
def sample(body):
    return "service cloud.firestore { match /databases/{database}/documents { "+body+" } }"
verify(sample("match /users/{uid} { allow get: if request.auth.uid == uid; } match /{document=**} { allow read, write: if false; }"))
verify(sample("match /users/{uid} { allow get: if request.auth.token.iss == 'https://example.org'; }"))
for bad in ("allow read: if true;", "match /{collection}/{id} { allow write: if true; }",
            "match /lotv_strategy_v2_players/{uid} { allow read: if request.auth != null; }",
            "match /{document=**} { allow read: if request.auth != null; }"):
    try: verify(sample(bad))
    except ValueError: pass
    else: raise RuntimeError('Unsafe rules verifier self-test failed')
base='https://firebaserules.googleapis.com/v1/'
token=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
def get(path):
    request=urllib.request.Request(base+path,headers={'Authorization':'Bearer '+token,'x-goog-user-project':'break-the-thrones'})
    with urllib.request.urlopen(request,timeout=25) as r:return json.load(r)
try:
    release=get('projects/break-the-thrones/releases/cloud.firestore')
    files=get(release['rulesetName'])['source']['files']
    if not files: raise ValueError('Empty rules source')
    verify('\n'.join(f['content'] for f in files))
    print('PASS strategy collections are server-only; legacy grants preserved.')
except Exception as e:
    print('Could not verify strategy rules. Stopped without publishing or changing rules: '+str(e),file=sys.stderr)
    sys.exit(6)
PY
(cd backend; npm ci --ignore-scripts; npm test)
envfile="backend/.env.$PROJECT"
if [[ -e "$envfile" ]]; then
  grep -qx "LOTV_REGION=$REGION" "$envfile" && grep -qx "LOTV_FUNCTION_SA=$EXPECTED_SA" "$envfile" || { echo "Existing deployment parameters differ; stopped."; exit 5; }
else
  umask 077
  printf 'LOTV_REGION=%s\nLOTV_FUNCTION_SA=%s\n' "$REGION" "$EXPECTED_SA" > "$envfile"
  trap 'rm -f "$envfile"' EXIT
fi
npx --yes firebase-tools@16.0.1 deploy --project "$PROJECT" --only functions:lotv-v1:lotvEnterVillage --non-interactive
gcloud functions describe "$FUNCTION" --gen2 --project "$PROJECT" --region "$REGION" --format='table(name,state,updateTime)'
