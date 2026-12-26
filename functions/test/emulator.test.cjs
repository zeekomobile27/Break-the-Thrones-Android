const test = require('node:test');
const assert = require('node:assert/strict');
const { getApps, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

async function emulatorUser() {
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true })
  });
  const body = await response.json();
  assert.ok(body.localId && body.idToken, JSON.stringify(body));
  return body;
}

test('functions emulator rejects unsigned client competitive claims', async () => {
  const project = process.env.GCLOUD_PROJECT || 'demo-break-thrones';
  const response = await fetch(`http://127.0.0.1:5001/${project}/europe-west1/submitCompetitiveResult`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ data: { requestId: 'request_1234567890', matchId: 'match_12345678', result: { winner: 'client' } } })
  });
  const payload = await response.json();
  assert.equal(payload.error?.status, 'UNAUTHENTICATED');
});

test('trusted operation is atomically applied once by the functions emulator', async () => {
  const project = process.env.GCLOUD_PROJECT || 'demo-break-thrones';
  if (getApps().length === 0) initializeApp({ projectId: project });
  const db = getFirestore();
  const user = await emulatorUser();
  const operationId = `test_operation_${Date.now()}`;
  const playerRef = db.doc(`trustedPlayers/${user.localId}`);
  const operationRef = db.doc(`trustedOperations/${user.localId}/pending/${operationId}`);
  await playerRef.set({ schemaVersion: 1, revision: 1, resources: { gold: 10, iron: 20, wheat: 30 } });
  await operationRef.set({ status: 'verified', trust: 'server_verified', reward: { gold: 7, iron: 2 } });
  const endpoint = `http://127.0.0.1:5001/${project}/europe-west1/claimVerifiedOperation`;
  const invoke = () => fetch(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${user.idToken}` },
    body: JSON.stringify({ data: { operationId, reward: { gold: 999999 } } })
  });
  const first = await (await invoke()).json();
  assert.equal(first.result?.alreadyApplied, false);
  const second = await (await invoke()).json();
  assert.equal(second.result?.alreadyApplied, true);
  const saved = (await playerRef.get()).data();
  assert.deepEqual(saved.resources, { gold: 17, iron: 22, wheat: 30 });
  assert.equal(saved.revision, 2);
  await Promise.all([playerRef.delete(), operationRef.delete()]);
});
