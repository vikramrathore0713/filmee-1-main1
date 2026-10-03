import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, deleteDoc, doc, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore';

const host = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(host || '', /^127\.0\.0\.1:\d+$/, 'Run only with the local Firestore emulator.');
const projectId = 'demo-filmee';
const approverId = '5kvpp31VZISnXojZQRFwzbcZvtp2';
const apps = [];
const client = uid => {
    const app = initializeApp({ projectId, apiKey: 'emulator-only' }, uid || 'anonymous'); apps.push(app);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, '127.0.0.1', Number(host.split(':')[1]), uid ? { mockUserToken: { sub: uid, user_id: uid } } : undefined);
    return db;
};
const seed = async (collection, id, fields) => {
    const response = await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${collection}/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields }),
    });
    assert.equal(response.status, 200, await response.text());
};
const approver = client(approverId), member = client('member'), impostor = client('impostor'), anonymous = client();
const ref = db => doc(db, 'leaderboard_approvals', 'review-one');
const data = () => ({ reviewId: 'review-one', userId: 'member', contestId: 'launch-2026', approvedBy: approverId,
    approvedAt: serverTimestamp(), socialPostUrl: 'https://x.com/filmfan/status/1234567890', contentHash: 'a'.repeat(64) });
const denied = work => assert.rejects(work, error => error.code === 'permission-denied');
try {
    await seed('reviews', 'review-one', { userId: { stringValue: 'member' } });
    await seed('users', 'impostor', { username: { stringValue: 'iamharryghai' }, isAdmin: { booleanValue: true } });
    await denied(setDoc(ref(member), data())); await denied(setDoc(ref(impostor), data())); await denied(setDoc(ref(anonymous), data()));
    await setDoc(ref(approver), data()); await denied(deleteDoc(ref(member)));
    await denied(setDoc(ref(approver), { ...data(), userId: 'wrong' })); await denied(setDoc(ref(approver), { ...data(), contestId: 'wrong' }));
    await denied(setDoc(ref(approver), { ...data(), approvedBy: 'member' })); await denied(setDoc(ref(approver), { ...data(), socialPostUrl: 'https://evil.com/post' }));
    await denied(setDoc(ref(approver), { ...data(), points: 1000 })); await denied(setDoc(ref(approver), { ...data(), approvedAt: new Date('2026-01-01') }));
    await deleteDoc(ref(approver)); await setDoc(ref(approver), data());
    console.log('Leaderboard rules passed: owner approval/revocation, denied self-approval, username/admin impersonation, forged dates, URLs, authors and extra points.');
} finally { await Promise.all(apps.map(deleteApp)); }
