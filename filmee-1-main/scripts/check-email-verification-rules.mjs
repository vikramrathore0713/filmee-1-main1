// Refuse production: this checks server rules against isolated local emulators.
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, doc, getFirestore, setDoc, updateDoc, deleteDoc, getDoc } from 'firebase/firestore';
import { connectStorageEmulator, getStorage, ref, uploadBytes } from 'firebase/storage';
const host = process.env.FIRESTORE_EMULATOR_HOST;
const storageHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
assert.match(host || '', /^127\.0\.0\.1:\d+$/);
assert.match(storageHost || '', /^127\.0\.0\.1:\d+$/);
const projectId = 'demo-filmee';
const apps = [];
function client(uid, verified = false) {
  const app = initializeApp({ projectId, apiKey: 'emulator-only', storageBucket: 'demo-filmee.appspot.com' }, `${uid}-${verified}`);
  apps.push(app);
  const token = { sub: uid, user_id: uid, email: `${uid}@example.com`, email_verified: verified };
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', Number(host.split(':')[1]), { mockUserToken: token });
  const storage = getStorage(app);
  connectStorageEmulator(storage, '127.0.0.1', Number(storageHost.split(':')[1]), { mockUserToken: token });
  return { db, storage };
}
async function seed(uid, data, collection = 'users') {
  const response = await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${collection}/${uid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: data }) });
  assert.equal(response.status, 200, await response.text());
}
const pending = client('pending');
const verified = client('pending', true);
const legacy = client('legacy');
const fresh = client('fresh');
const missing = client('missing');
const deleting = client('deleting', true);
const deleted = client('deleted', true);
const profile = (uid, extra = {}) => ({ username: uid, email: `${uid}@example.com`, isAdmin: false, requiresEmailVerification: true, ...extra });
const denied = async task => assert.rejects(task, error => ['permission-denied', 'storage/unauthorized'].includes(error.code));
try {
  // Existing trusted profile is grandfathered; clients cannot mint that status.
  await seed('legacy', { username: { stringValue: 'legacy' }, email: { stringValue: 'legacy@example.com' } });
  await denied(setDoc(doc(fresh.db, 'users', 'fresh'), { username: 'fresh', email: 'fresh@example.com' }));
  await denied(setDoc(doc(fresh.db, 'users', 'fresh'), profile('fresh', { requiresEmailVerification: false })));
  await denied(setDoc(doc(fresh.db, 'users', 'fresh'), profile('fresh', { email: 'other@example.com' })));
  await setDoc(doc(pending.db, 'users', 'pending'), profile('pending'));
  // Public reads remain possible, but activity and uploads do not.
  assert.equal((await getDoc(doc(pending.db, 'users', 'pending'))).exists(), true);
  await denied(setDoc(doc(pending.db, 'dialogs', 'blocked'), { userId: 'pending', text: 'blocked' }));
  await denied(updateDoc(doc(pending.db, 'users', 'pending'), { requiresEmailVerification: false }));
  await denied(deleteDoc(doc(pending.db, 'users', 'pending')));
  await denied(setDoc(doc(missing.db, 'dialogs', 'missing'), { userId: 'missing', text: 'blocked' }));
  await denied(uploadBytes(ref(pending.storage, 'pending/avatar.png'), new Uint8Array([1]), { contentType: 'image/png' }));
  // Even verified tokens cannot bypass a deletion lock or recreate a deleted profile.
  await denied(setDoc(doc(fresh.db, 'users', 'fresh'), profile('fresh', { accountDeletionPending: false })));
  await seed('deleting', { username: { stringValue: 'deleting' }, requiresEmailVerification: { booleanValue: true }, accountDeletionPending: { booleanValue: true } });
  await seed('deleted', { requestedAt: { timestampValue: '2026-10-07T00:00:00Z' } }, 'account_deletions');
  await denied(setDoc(doc(deleting.db, 'dialogs', 'deleting'), { userId: 'deleting' }));
  await denied(updateDoc(doc(deleting.db, 'users', 'deleting'), { accountDeletionPending: false }));
  await denied(setDoc(doc(deleted.db, 'users', 'deleted'), profile('deleted')));
  await denied(setDoc(doc(deleted.db, 'dialogs', 'deleted'), { userId: 'deleted' }));
  await denied(uploadBytes(ref(deleted.storage, 'deleted/avatar.png'), new Uint8Array([1]), { contentType: 'image/png' }));
  // Only a fresh verified token unlocks a marked account; client flag is immutable.
  await setDoc(doc(verified.db, 'dialogs', 'verified'), { userId: 'pending', text: 'allowed' });
  await updateDoc(doc(verified.db, 'users', 'pending'), { displayName: 'Verified user' });
  await denied(updateDoc(doc(verified.db, 'users', 'pending'), { requiresEmailVerification: false }));
  await uploadBytes(ref(verified.storage, 'verified/avatar.png'), new Uint8Array([1]), { contentType: 'image/png' });
  await setDoc(doc(legacy.db, 'dialogs', 'legacy'), { userId: 'legacy', text: 'allowed' });
  await updateDoc(doc(legacy.db, 'users', 'legacy'), { displayName: 'Existing user' });
  await uploadBytes(ref(legacy.storage, 'legacy/avatar.png'), new Uint8Array([1]), { contentType: 'image/png' });
  console.log('Email verification Firestore/Storage rules passed: new/profile-less accounts denied, forged grandfather status denied, verified tokens and existing profiles accepted.');
} finally { await Promise.all(apps.map(deleteApp)); }
