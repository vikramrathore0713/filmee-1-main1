// Isolated rule checks: this script refuses to connect to a production project.
import assert from 'node:assert/strict';
import { commitActivity } from '../shared/activityTransaction.ts';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, doc, getFirestore, getDocFromServer, updateDoc, runTransaction } from 'firebase/firestore';

const host = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(host || '', /^127\.0\.0\.1:\d+$/, 'Start the local Firestore emulator with npm run test:comment-rules');
const projectId = 'demo-filmee';
const port = Number(host.split(':')[1]);
const apps = [];
const client = uid => {
    const app = initializeApp({ projectId, apiKey: 'emulator-only' }, uid || 'anonymous');
    apps.push(app);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, '127.0.0.1', port, uid ? { mockUserToken: { sub: uid, user_id: uid } } : undefined);
    return db;
};
const owner = client('owner');
const viewer = client('viewer');
const concurrent = client('concurrent');
const anonymous = client();
const ref = db => doc(db, 'comments', 'comment');
const fields = {
    userId: { stringValue: 'owner' }, text: { stringValue: 'Original comment' },
    dialogId: { stringValue: 'post' }, parentId: { nullValue: null },
    likedBy: { arrayValue: { values: [{ stringValue: 'other' }] } }, likes: { integerValue: '1' },
};
const seed = async data => {
    const response = await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/comments/comment`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
        body: JSON.stringify({ fields: data }),
    });
    assert.equal(response.status, 200, await response.text());
};
const denied = async (db, data) => assert.rejects(updateDoc(ref(db), data), error => error.code === 'permission-denied');
try {
    // Current rules require an active profile; the old fixture predated this guard.
    for (const uid of ['owner', 'viewer', 'concurrent']) {
        const response = await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/users/${uid}`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
            body: JSON.stringify({ fields: { username: { stringValue: uid } } }),
        });
        assert.equal(response.status, 200, await response.text());
    }
    await seed(fields);
    await updateDoc(ref(viewer), { likedBy: ['other', 'viewer'], likes: 2 });
    await updateDoc(ref(viewer), { likedBy: ['other'], likes: 1 });
    await updateDoc(ref(owner), { text: 'Edited by the author' });
    await denied(viewer, { text: 'Someone else changed the text' });
    await denied(viewer, { likedBy: ['other', 'forged'], likes: 2 });
    await denied(owner, { likedBy: ['other', 'forged'], likes: 2 });
    await denied(viewer, { likedBy: ['viewer'], likes: 1 });
    await denied(viewer, { likedBy: ['other', 'viewer'], likes: 99 });
    await denied(viewer, { likedBy: ['other', 'viewer', 'viewer'], likes: 3 });
    await denied(viewer, { likedBy: ['other', 'viewer'], likes: 2, userId: 'viewer' });
    await denied(owner, { parentId: 'different-thread' });
    await denied(anonymous, { likedBy: ['other', 'anonymous'], likes: 2 });
    await seed(fields);
    const like = (db, uid) => {
        let baseline;
        return commitActivity(() => runTransaction(db, async transaction => {
            const snapshot = await transaction.get(ref(db));
            baseline = JSON.stringify([...snapshot.data().likedBy].sort());
            const likedBy = [...snapshot.data().likedBy.filter(id => id !== uid), uid];
            if (!snapshot.data().likedBy.includes(uid)) transaction.update(ref(db), { likedBy, likes: likedBy.length });
            return likedBy;
        }), async () => {
            const fresh = await getDocFromServer(ref(db));
            return JSON.stringify([...fresh.data().likedBy].sort()) !== baseline;
        });
    };
    await Promise.all([like(viewer, 'viewer'), like(concurrent, 'concurrent')]);
    // A final no-op transaction reads the state without mutating a reaction.
    const final = await runTransaction(viewer, async transaction => (await transaction.get(ref(viewer))).data());
    assert.deepEqual([...final.likedBy].sort(), ['concurrent', 'other', 'viewer']);
    assert.equal(final.likes, 3);
    console.log('Comment rules passed: own likes/unlikes, concurrent likes, author edits, and rejected forged writes.');
} finally {
    await Promise.all(apps.map(deleteApp));
}
