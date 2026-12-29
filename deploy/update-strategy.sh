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
# Only admit a verified server-only rules deployment. Read rules without
# printing credentials or changing the ruleset. Conservative fail-closed check:
# if existing rules are not entirely deny-by-default, review before deployment.
python3 - <<'PY'
import json,re,subprocess,urllib.request,sys
base='https://firebaserules.googleapis.com/v1/'
token=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
def get(path):
    request=urllib.request.Request(base+path,headers={'Authorization':'Bearer '+token})
    with urllib.request.urlopen(request,timeout=25) as r:return json.load(r)
try:
    release=get('projects/break-the-thrones/releases/cloud.firestore')
    source=get(release['rulesetName'])['source']['files']
    rules='\n'.join(f['content'] for f in source)
    # This is intentionally stricter than parsing arbitrary Rules code. When
    # any non-deny rule exists, stop and have the owner review via Rules Simulator.
    # Do not modify rules or run tests against real database documents.
    rules=re.sub(r'/\*.*?\*/|//[^\n]*','',rules,flags=re.S)
    grants=re.findall(r'\ballow\s+[^:;]+:\s*if\s+([^;]+);',rules)
    if not grants or any(x.strip()!='false' for x in grants):
        raise RuntimeError('Rules need a review: not a verified deny-all policy')
    print('PASS published Firestore rules deny direct client reads/writes.')
except Exception:
    print('Could not verify deny-all Firestore Rules. Stopped without publishing or changing rules.',file=sys.stderr)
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
