const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, serverTimestamp } = require('firebase/firestore');
const test = require('node:test');

let env;
test('Firestore rules enforce ownership and bounded noncompetitive save fields', async (t) => {
  env = await initializeTestEnvironment({
    projectId: 'demo-break-thrones',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') }
  });
  t.after(async () => env.cleanup());
  const owner = env.authenticatedContext('player-a').firestore();
  const other = env.authenticatedContext('player-b').firestore();
  const anon = env.unauthenticatedContext().firestore();
  const valid = {
    schemaVersion: 1, revision: 1, gold: 1000, iron: 2000, wheat: 3000,
    level: 3, tutorialStep: 0, updatedAt: serverTimestamp(), trust: 'client_noncompetitive'
  };
  await assertFails(getDoc(doc(anon, 'playerSaves/player-a')));
  await assertSucceeds(setDoc(doc(owner, 'playerSaves/player-a'), valid));
  await assertSucceeds(getDoc(doc(owner, 'playerSaves/player-a')));
  await assertFails(getDoc(doc(other, 'playerSaves/player-a')));
  await assertFails(setDoc(doc(other, 'playerSaves/player-a'), valid));
  await assertFails(setDoc(doc(owner, 'playerSaves/player-a'), { ...valid, revision: 2, gold: 1000000001, updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(owner, 'leaderboards/player-a'), { score: 1 }));
  const snapshot = {
    schemaVersion: 2, revision: 1, codec: 'gzip+base64-v1',
    payload: 'H4sIAAAAAAAA/6tWKkktLlGyUjA0MDAw0lEqzsgvKMnMz1OyUjA0MDAw0lEqyUhVslIqzy/KSVEEACf8oPIoAAAA',
    trust: 'client_noncompetitive', updatedAt: serverTimestamp()
  };
  await assertSucceeds(setDoc(doc(owner, 'gameSnapshots/player-a'), snapshot));
  await assertSucceeds(getDoc(doc(owner, 'gameSnapshots/player-a')));
  await assertFails(getDoc(doc(other, 'gameSnapshots/player-a')));
  await assertFails(setDoc(doc(other, 'gameSnapshots/player-a'), snapshot));
  await assertSucceeds(updateDoc(doc(owner, 'gameSnapshots/player-a'), { ...snapshot, revision: 2, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(owner, 'gameSnapshots/player-a'), { ...snapshot, revision: 4, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(owner, 'gameSnapshots/player-a'), { ...snapshot, revision: 3, debugField: true, updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(owner, 'gameSnapshots/player-b'), { ...snapshot, payload: 'x'.repeat(850001) }));
  const profile = { schemaVersion: 1, displayName: 'Ruler-123456', avatarId: 'default', updatedAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(owner, 'publicProfiles/player-a'), profile));
  await assertFails(setDoc(doc(other, 'publicProfiles/player-a'), profile));
  await assertFails(updateDoc(doc(owner, 'publicProfiles/player-a'), { ...profile, displayName: 'Custom name', updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(owner, 'publicProfiles/player-a'), { ...profile, email: 'private@example.invalid', updatedAt: serverTimestamp() }));
  await assertSucceeds(getDoc(doc(other, 'publicProfiles/player-a')));
  const privateAvatar = { mimeType: 'image/webp', base64: 'UklGR' + 'A'.repeat(100), updatedAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(owner, 'playerAvatars/player-a'), privateAvatar));
  await assertSucceeds(getDoc(doc(owner, 'playerAvatars/player-a')));
  await assertFails(getDoc(doc(other, 'playerAvatars/player-a')));
  await assertFails(setDoc(doc(owner, 'playerAvatars/player-a'), { ...privateAvatar, base64: 'UklGR' + 'A'.repeat(32764), updatedAt: serverTimestamp() }));
});
