# Real local Firestore emulator integration (manual, test only)

This test exercises the actual pinned project's `firestoreStore` adapter, strategy domain and story domain against a real local Firestore emulator, not a Map or fake live-service claim. It is excluded from the existing `npm test` glob, does not import `callable.mjs`, changes no app behavior, normal CI, production project, Firebase rules/deployment, APK or Play release.

## Safety and invocation

Use a **fresh isolated** Firestore emulator, bound to `127.0.0.1:8089`, project **`demo-lotv-offline`**, default database, no production credentials and no export/import of user data. The owner/root test runner launches the pinned Firebase CLI and local Java emulator separately. Do not use Cloud Shell production project, a forwarded public service or a real Firebase project ID.

From repository root, using the existing backend dependencies:

```sh
node backend/tests/firestore-emulator.integration.mjs --guard-self-test
GCLOUD_PROJECT=demo-lotv-offline GOOGLE_CLOUD_PROJECT=demo-lotv-offline \
FIRESTORE_EMULATOR_HOST=127.0.0.1:8089 \
node backend/tests/firestore-emulator.integration.mjs
```

The pure guard exits before any Admin import or network on missing, nonexact loopback host/port, wrong project, conflicting project variables or config/credential environment. If the parent shell sets Firebase config or credential variables, use an isolated clean child process so they are unset for this run. Never supply a production credential. The script clears proxy variables **inside its own process only** to keep loopback traffic direct, performs an exact local GET-only preflight to verify a fresh allocator and no redirects, then creates unique named Admin instances with explicit synthetic project and insecure local Firestore channel. No ADC token or real auth endpoint is needed; the local SDK uses emulator-only transport. No default app or production callable is imported.

Two random synthetic UID strings and display names are created by the fixture only. The test refuses if its two player paths, fixed demo allocator or village already exist before writes. Cleanup is restricted to those four exact documents in this exact loopback demo project, after verifying that any village members are its own two fixtures. It never clears a database or project, never touches other projects, and does not delete anything on failed preflight. If cleanup encounters unexpected records it aborts and requires a new disposable emulator. Shut down the isolated emulator with no export when done.

## What the actual run verifies

- Separate named Admin sessions concurrently allocate two accounts in the same village and distinct seats. Verify initial resources and each independent one-time starter claim, including concurrent exact receipt replay and duplicate rejection.
- Concurrent conflicting castle upgrade with the same account revision commits only one, leaving the neighbor unchanged. Reject caller-injected target seat or UID.
- Concurrent private story and economy operations preserve each other's records. Real farm hire/assignment/start, production receipt after five **simulated server-clock minutes** (no wall-clock wait), concurrent exact collect retry, wheat sale, grain/surplus reputation receipt and exact replay. Verify real balances and the other account's state stay isolated. Original weekly V1 choice/replay and unpublished future chapter flag.
- Terminate initial clients and reconnect with a fresh named Admin app; re-read durable Firestore records, ownership, receipts, levels, balances, reputation and first-chapter decisions. Verify the stored real server timestamp and no customer UID in outward projections.
- Exact cleanup/read-back, then close clients.

**Limits:** This is direct authenticated-domain fixture input, not a real Firebase Auth sign-in. It does not verify production Firebase network latency/security rules, Google Play, a handset or actual customer accounts. It does not activate future weekly or cosmetic contracts. No test result is claimed before execution against the disposable local emulator.
