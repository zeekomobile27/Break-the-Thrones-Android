#!/usr/bin/env bash
# This script never deploys Firestore rules, earlier game functions or app stores.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
PROJECT=break-the-thrones
REGION="${LOTV_REGION:-}"
MODE="${1:---preflight}"
CLI=(npx --yes firebase-tools@16.0.1)
if [[ -n "${LOTV_FIREBASE_CLI:-}" ]]; then CLI=("$LOTV_FIREBASE_CLI"); fi
[[ "$MODE" == --preflight || "$REGION" =~ ^[a-z]+(-[a-z0-9]+)+[0-9]$ ]] || { echo 'Set LOTV_REGION to a verified supported region, e.g. europe-west1 only if appropriate.' >&2; exit 2; }
case "$MODE" in --preflight|--deploy-functions|--deploy-room|--client-config) ;; *) echo 'Unknown mode' >&2; exit 2;; esac
for cmd in gcloud node npm python3; do command -v "$cmd" >/dev/null || { echo "Missing $cmd"; exit 2; }; done
[[ "$(gcloud projects describe "$PROJECT" --format='value(projectId)')" == "$PROJECT" ]] || { echo 'Cannot access exact project'; exit 3; }
echo "Project: $PROJECT | selected region: $REGION"
gcloud firestore databases describe --project="$PROJECT" --database='(default)' --format='table(name,locationId,type)' 
gcloud billing projects describe "$PROJECT" --format='table(projectId,billingEnabled)' || echo 'Billing state inaccessible: verify before deployment'
if [[ "$MODE" == --preflight ]]; then
  echo 'Existing deployments (read only):'
  gcloud functions list --project="$PROJECT" --format='table(name,region,state)' || true
  gcloud run services list --project="$PROJECT" --format='table(name,region,url)' || true
  echo 'No live change. Review Firestore rules and Firebase Authentication provider in console before deployment.'
  echo 'Existing-project Firebase apps:'
  "${CLI[@]}" apps:list ANDROID --project="$PROJECT"
  exit 0
fi
if [[ "$MODE" == --client-config ]]; then
  LOTV_ANDROID_APP_ID="${LOTV_ANDROID_APP_ID:-1:695103021887:android:b0395c33bde3d222f9e98a}"
  LOTV_ROOM_URL="${LOTV_ROOM_URL:-$(gcloud run services describe lotv-room-v1 --project="$PROJECT" --region="$REGION" --format='value(status.url)')}"
  LOTV_CERT_SHA1="${LOTV_CERT_SHA1:-0F8FBCCA5EF37EAFA6729E2AFA9B88A6015CB364}"
  [[ "$LOTV_ROOM_URL" =~ ^https://[a-z0-9.-]+\.run\.app/?$ ]] || { echo 'Expected exact secure Cloud Run URL'; exit 2; }
  # Fail closed; never build a release pointing to an unreachable room.
  [[ "$(curl -fsS --connect-timeout 15 --max-time 40 "${LOTV_ROOM_URL%/}/healthz")" == ok ]] || { echo 'Room public health not verified'; exit 6; }
  umask 077
  tmp=$(mktemp -d);trap 'rm -rf "$tmp"' EXIT
  "${CLI[@]}" apps:sdkconfig ANDROID "$LOTV_ANDROID_APP_ID" --project="$PROJECT" --out="$tmp/sdk.json"
  gcloud services api-keys describe lotv-android-auth-v1 --project="$PROJECT" --format='json(restrictions)' >"$tmp/restrictions.json"
  gcloud services api-keys get-key-string lotv-android-auth-v1 --project="$PROJECT" --format='value(keyString)' >"$tmp/api-key"
  python3 deploy/make-client-config.py "$tmp/sdk.json" "$REGION" "$LOTV_ROOM_URL" "$LOTV_CERT_SHA1" "$tmp/api-key" "$tmp/restrictions.json"
  exit 0
fi
[[ "${LOTV_RULES_REVIEWED:-}" == yes ]] || { echo 'Review LIVE rules: no client read/write of lotv_v1_* including recursive wildcard; confirm with LOTV_RULES_REVIEWED=yes.' >&2; exit 4; }
[[ "${LOTV_COST_APPROVED:-}" == yes ]] || { echo 'Cloud Functions 2nd gen and Cloud Run may incur charges. Set LOTV_COST_APPROVED=yes only after owner review.' >&2; exit 4; }
[[ "$(gcloud billing projects describe "$PROJECT" --format='value(billingEnabled)' | tr '[:upper:]' '[:lower:]')" == true ]] || { echo 'Project billing not enabled/verified; no activation attempted'; exit 4; }
# Service accounts and IAM are created only when an explicit deployment is requested.
if [[ "$MODE" == --deploy-functions ]]; then
  NAME=lotv-functions-v1
else
  NAME=lotv-room-v1
fi
SA="$NAME@$PROJECT.iam.gserviceaccount.com"
# An existing service account must be deliberate. No key is created.
if ! gcloud iam service-accounts describe "$SA" --project="$PROJECT" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$NAME" --project="$PROJECT" --display-name="$NAME"
fi
for role in roles/datastore.user roles/firebaseauth.viewer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="$role" --condition=None --quiet >/dev/null
done
if [[ "$MODE" == --deploy-functions ]]; then
  (cd backend; npm ci --ignore-scripts; npm test)
  # Isolated codebase: never use unscoped firebase deploy.
  umask 077
  [[ ! -e "backend/.env.$PROJECT" ]] || { echo 'Existing env file: review, do not overwrite'; exit 5; }
  printf 'LOTV_REGION=%s\nLOTV_FUNCTION_SA=%s\n' "$REGION" "$SA" > "backend/.env.$PROJECT"
  trap 'rm -f "backend/.env.$PROJECT"' EXIT
  "${CLI[@]}" deploy --project="$PROJECT" --only functions:lotv-v1 --non-interactive
else
  # Private acceptance traffic only. TLS endpoint is public but each room request
  # is Firebase ID-token authenticated, membership checked and leader fenced.
  BUILDER="lotv-build-v1@$PROJECT.iam.gserviceaccount.com"
  if ! gcloud iam service-accounts describe "$BUILDER" --project="$PROJECT" >/dev/null 2>&1; then
    gcloud iam service-accounts create lotv-build-v1 --project="$PROJECT" --display-name="LOTV isolated builder"
  fi
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$BUILDER" --role=roles/run.builder --condition=None --quiet >/dev/null
  gcloud run deploy lotv-room-v1 --project="$PROJECT" --region="$REGION" --source=backend \
    --service-account="$SA" --build-service-account="projects/$PROJECT/serviceAccounts/$BUILDER" --allow-unauthenticated --min-instances=0 --max-instances=1 \
    --concurrency=64 --cpu=1 --memory=512Mi --timeout=3600 --port=8080
  gcloud run services update lotv-room-v1 --project="$PROJECT" --region="$REGION" --min=0 --max=1 --quiet
  gcloud run services describe lotv-room-v1 --project="$PROJECT" --region="$REGION" --format='value(status.url)'
fi
