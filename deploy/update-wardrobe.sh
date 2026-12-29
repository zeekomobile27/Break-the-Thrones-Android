#!/usr/bin/env bash
# Only update the existing LOTV wardrobe callable. No IAM, Rules, Run or DB changes.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
PROJECT=break-the-thrones
REGION=europe-west1
FUNCTION=lotvEnterVillage
EXPECTED_SA="lotv-functions-v1@${PROJECT}.iam.gserviceaccount.com"
for cmd in gcloud node npm npx; do command -v "$cmd" >/dev/null || { echo "Missing $cmd"; exit 2; }; done
actual_sa="$(gcloud functions describe "$FUNCTION" --gen2 --project "$PROJECT" --region "$REGION" --format='value(serviceConfig.serviceAccountEmail)')"
[[ "$actual_sa" == "$EXPECTED_SA" ]] || { echo "Existing function/service account does not match; stopped without changes."; exit 3; }
[[ "$(gcloud billing projects describe "$PROJECT" --format='value(billingEnabled)' | tr '[:upper:]' '[:lower:]')" == true ]] || { echo "Billing state unverified; stopped without changes."; exit 4; }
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
