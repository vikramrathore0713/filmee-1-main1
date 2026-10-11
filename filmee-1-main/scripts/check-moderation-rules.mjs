// Only local, disposable emulator data. Never use a production project here.
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, collection, deleteDoc, doc, getDocFromServer, getFirestore,
    onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';

const host = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(host || '', /^127\.0\.0\.1:\d+$/, 'Use npm run test:moderation-rules with the local emulator.');
const projectId = 'demo-filmee';
const moderatorId = 'fsvk8oEyojbDkvSWdM68LdNUGvA3';
const apps = [];
function client(uid) {
    const app = initializeApp({ projectId, apiKey: 'emulator-only' }, uid);
    apps.push(app);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, '127.0.0.1', Number(host.split(':')[1]), { mockUserToken: {
        sub: uid, user_id: uid, email: `${uid}@example.test`, email_verified: true,
        auth_time: Math.floor(Date.now() / 1000),
    } });
    return db;
}
async function seed(path, data) {
    const encode = value => typeof value === 'boolean' ? { booleanValue: value }
        : { stringValue: value };
    const response = await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${path}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
        body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)])) }),
    });
    assert.equal(response.status, 200, await response.text());
}
const denied = task => assert.rejects(task, error => error.code === 'permission-denied');
const moderator = client(moderatorId);
const author = client('author');
const impostor = client('impostor');
const signup = client('signup');
let stopActivity;
try {
    await seed(`users/${moderatorId}`, { username: 'teamfilmee' });
    await seed('users/author', { username: 'author' });
    // Even claiming the reserved username and an admin field cannot grant the role.
    await seed('users/impostor', { username: 'teamfilmee', isAdmin: true });
    for (const [id, content] of [['photo', { imageUrl: '/api/media?id=photo' }], ['video', { videoUrl: '/video.mp4' }]]) {
        await seed(`dialogs/${id}`, { userId: 'author', username: 'author', text: id, ...content });
    }
    await seed('dialogs/legacy', { username: 'author', imageUrl: '/old-photo.jpg' });
    await seed('reviews/review', { userId: 'author', userUsername: 'author' });
    await seed('dialogs/copy', { userId: 'author', originalId: 'photo', isRetweet: true, retweetedByUserId: 'impostor' });
    await denied(deleteDoc(doc(impostor, 'dialogs', 'photo')));
    await denied(deleteDoc(doc(impostor, 'reviews', 'review')));
    await denied(updateDoc(doc(impostor, 'users', 'author'), { isSuspended: true }));
    await denied(updateDoc(doc(author, 'users', 'author'), { isSuspended: false }));
    await denied(updateDoc(doc(moderator, 'users', 'author'), { isSuspended: true, isAdmin: true }));
    await denied(updateDoc(doc(moderator, 'users', 'author'), { displayName: 'Edited by moderator' }));
    await denied(updateDoc(doc(moderator, 'users', moderatorId), { isSuspended: true }));
    await denied(updateDoc(doc(moderator, 'dialogs', 'photo'), { text: 'Changed by moderator' }));
    await denied(setDoc(doc(signup, 'users', 'signup'), { username: 'signup', email: 'signup@example.test', requiresEmailVerification: true, isSuspended: true }));

    let latest = [];
    let ready;
    const initial = new Promise(resolve => { ready = resolve; });
    stopActivity = onSnapshot(query(collection(author, 'dialogs'), where('username', '==', 'author')), snapshot => {
        latest = snapshot.docs.map(item => item.id);
        ready();
    });
    await initial;
    assert(latest.includes('photo') && latest.includes('video') && latest.includes('legacy'));
    const batch = writeBatch(moderator);
    for (const id of ['photo', 'video', 'legacy', 'copy']) batch.delete(doc(moderator, 'dialogs', id));
    await batch.commit();
    await deleteDoc(doc(moderator, 'reviews', 'review'));
    const deadline = Date.now() + 5000;
    while (latest.length && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25));
    assert.deepEqual(latest, [], 'Deletion must reach the author’s live profile Activity query, including old attachments and copies.');
    assert.equal((await getDocFromServer(doc(author, 'reviews', 'review'))).exists(), false);

    await updateDoc(doc(moderator, 'users', 'author'), { isSuspended: true });
    await denied(setDoc(doc(author, 'dialogs', 'new'), { userId: 'author' }));
    await denied(setDoc(doc(author, 'reviews', 'new'), { userId: 'author' }));
    await denied(setDoc(doc(author, 'comments', 'new'), { userId: 'author', dialogId: 'new' }));
    await denied(updateDoc(doc(author, 'users', 'author'), { isSuspended: false }));
    await denied(updateDoc(doc(author, 'users', 'author'), { username: 'other' }));
    await denied(setDoc(doc(author, 'media', '123c38f6-30f6-4f44-a8e0-82fe6f4f4ed1'), {
        ownerId: 'author', kind: 'avatar', contentType: 'image/png', data: 'iVBORw0KGgo=', createdAt: serverTimestamp(),
    }));
    await updateDoc(doc(moderator, 'users', 'author'), { isSuspended: false });
    await setDoc(doc(author, 'dialogs', 'restored'), { userId: 'author' });
    // Suspension does not prevent freshly reauthenticated self-deletion.
    await updateDoc(doc(moderator, 'users', 'author'), { isSuspended: true });
    await setDoc(doc(author, 'account_deletions', 'author'), { requestedAt: serverTimestamp() });
    await deleteDoc(doc(author, 'dialogs', 'restored'));
    await deleteDoc(doc(author, 'users', 'author'));
    console.log('Moderation rules passed: pinned account only; restricted suspension; photo/video/legacy/repost removal reaches Activity; suspended writes denied; restore and self-deletion preserved.');
} finally {
    stopActivity?.();
    await Promise.all(apps.map(app => deleteApp(app)));
}
