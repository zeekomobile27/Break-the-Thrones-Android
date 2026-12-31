# Real local Firebase Auth emulator integration — manual test only

Companion to the real local Firestore integration. Exercises the project's actual `verifiedAccountUid` domain guard with real ID-token claims issued by a disposable **local Auth emulator**. No production callable, Firestore/user data, real identity provider, real email or SMS, deployment, signing, CI or app behavior changes. The manual script is excluded from the normal `npm test` glob.

Use a fresh pinned Auth emulator on literal **`127.0.0.1:9099`**, explicit synthetic project **`demo-lotv-offline`**. No production Firebase CLI credentials, no exported users or data. The root launches the local emulator separately; run from repository root with existing backend dependencies:

```sh
node backend/tests/auth-emulator.integration.mjs --guard-self-test
GCLOUD_PROJECT=demo-lotv-offline GOOGLE_CLOUD_PROJECT=demo-lotv-offline \
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
node backend/tests/auth-emulator.integration.mjs
```

The pure guard rejects missing/nonexact local host/port, different project or conflicting project/config/credential environment **before** any Admin import or network. Use an isolated child process with credential/config variables unset. It clears proxy variables only inside itself, reads the local emulator-only project config endpoint, then creates its own named Admin instance with explicit demo project. All REST sign-in calls are allowlisted and fixed to the literal loopback socket, no redirects; the dummy emulator API key is not a Google key. Random passwords and emulator tokens stay in process memory and are never logged. All email identities use random synthetic `example.invalid` addresses. Admin fixture creation marks confirmed email locally; it does not send a confirmation email.

The integration creates a confirmed email/password fixture, signs in via actual Auth emulator REST, verifies the resulting actual ID token via the Admin SDK, then presents its authentic emulator `{uid,token}` claims to the real `verifiedAccountUid` guard. It checks confirmed acceptance, anonymous/unverified denial, denial after previously accepted accounts are disabled or deleted, and real token revocation after the initial auth-time second boundary has passed. A genuinely new sign-in for the still-confirmed account must work while the old token remains revoked. Exact randomly tracked synthetic records are rechecked and deleted in cleanup; a previously deleted fixture is already clean. Never broad-delete any project on failure; discard the local emulator with no export if cleanup fails.

Passing this test only establishes local Auth emulator integration and current-account/old-session rechecks. It does not verify production Google Sign-In OAuth, production Cloud Function middleware, actual customer devices, Play purchases, production account status/security rules or network latency. No result is claimed until the actual local run.
