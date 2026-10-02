// Exercise the actual library permissions against an isolated demo emulator.
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, setDoc, writeBatch } from 'firebase/firestore';

const host = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(host || '', /^127\.0\.0\.1:\d+$/, 'Run with the local Firestore emulator');
const projectId = 'demo-filmee';
const app = initializeApp({ projectId, apiKey: 'emulator-only' }, 'library-rule-check');
const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', Number(host.split(':')[1]), { mockUserToken: { sub: 'owner', user_id: 'owner' } });
const canonical = doc(db, 'user_movies', 'owner_42');
const legacy = doc(db, 'user_movies', 'legacy-library');
const interest = doc(db, 'user_movies', 'owner_42_interest');
const other = doc(db, 'user_movies', 'other_42');
const data = status => ({ userId: 'owner', movieId: '42', status, movie: { id: '42', title: 'Library film' } });

try {
    await setDoc(canonical, data('watchlist'));
    await setDoc(legacy, data('watchlist'));
    await setDoc(interest, data('interested'));
    let batch = writeBatch(db);
    batch.set(canonical, data('watched'));
    batch.delete(legacy);
    await batch.commit();
    assert.equal((await getDoc(canonical)).data().status, 'watched');
    assert.equal((await getDoc(legacy)).exists(), false);
    assert.equal((await getDoc(interest)).data().status, 'interested');

    // Rule rejection of any one write must leave the prior saved state intact.
    batch = writeBatch(db);
    batch.set(canonical, data('watchlist'));
    batch.set(other, { ...data('watched'), userId: 'other' });
    await assert.rejects(batch.commit(), error => error.code === 'permission-denied');
    assert.equal((await getDoc(canonical)).data().status, 'watched');
    assert.equal((await getDoc(other)).exists(), false);

    batch = writeBatch(db);
    batch.set(canonical, data('watchlist'));
    await batch.commit();
    assert.equal((await getDoc(canonical)).data().status, 'watchlist');
    batch = writeBatch(db);
    batch.delete(canonical);
    await batch.commit();
    assert.equal((await getDoc(canonical)).exists(), false);
    assert.equal((await getDoc(interest)).exists(), true);

    // This reproduces why deleting a just-deleted record surfaced a false error.
    batch = writeBatch(db);
    batch.delete(canonical);
    await assert.rejects(batch.commit(), error => error.code === 'permission-denied');
    // The new no-op removal does not enqueue another delete.
    await writeBatch(db).commit();
    console.log('Library save rules passed: atomic switches, rollback, removals, preserved interests, and duplicate-delete regression.');
} finally {
    await deleteApp(app);
}
