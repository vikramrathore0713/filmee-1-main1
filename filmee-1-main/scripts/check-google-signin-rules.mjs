import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, doc, getFirestore, setDoc, updateDoc, deleteField, getDoc } from 'firebase/firestore';

const host = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(host || '', /^127\.0\.0\.1:\d+$/, 'Use the local emulator, never production.');
const apps = [];
function client(uid, provider) {
  const app = initializeApp({ projectId: 'demo-filmee', apiKey: 'emulator-only' }, uid);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', Number(host.split(':')[1]), { mockUserToken: {
    sub: uid, user_id: uid, email: `${uid}@example.com`, email_verified: true,
    firebase: { sign_in_provider: provider, identities: {} },
  } });
  return db;
}
const google = client('google-member', 'google.com');
const password = client('password-member', 'password');
const profile = (uid, extra = {}) => ({
  username: uid.replace(/-/g, '_'), email: `${uid}@example.com`,
  requiresEmailVerification: true, isAdmin: false, ...extra,
});
const denied = task => assert.rejects(task, failure => failure.code === 'permission-denied');
try {
  await setDoc(doc(google, 'users', 'google-member'), profile('google-member', { signupProvider: 'google', isProfileSetup: false, googleProfileSetupCompleted: false }));
  await updateDoc(doc(google, 'users', 'google-member'), {
    displayName: 'Chosen Filmee Name', username: 'chosen_filmee_name', profileImageUrl: '',
    isProfileSetup: true, googleProfileSetupCompleted: true,
  });
  assert.equal((await getDoc(doc(google, 'users', 'google-member'))).data().googleProfileSetupCompleted, true);
  await denied(updateDoc(doc(password, 'users', 'google-member'), { googleProfileSetupCompleted: true }));
  await denied(updateDoc(doc(google, 'users', 'google-member'), { requiresEmailVerification: false }));
  await denied(updateDoc(doc(google, 'users', 'google-member'), { signupProvider: deleteField() }));
  await denied(updateDoc(doc(google, 'users', 'google-member'), { signupProvider: 'password' }));
  await denied(setDoc(doc(password, 'users', 'password-member'), profile('password-member', { signupProvider: 'google' })));
  await setDoc(doc(password, 'users', 'password-member'), profile('password-member'));
  await updateDoc(doc(password, 'users', 'password-member'), { displayName: 'Existing password member' });
  await denied(updateDoc(doc(password, 'users', 'password-member'), { signupProvider: 'google' }));
  console.log('Google signup rules passed: Google-only creation marker, profile completion and optional photo removal, owner isolation, immutable provider and verification policy, and existing password profile updates.');
} finally {
  await Promise.all(apps.map(deleteApp));
}
