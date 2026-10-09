// Real Firestore clients and checked-in Spark rules; refuses production access.
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { collection, connectFirestoreEmulator, doc, getDoc, getFirestore, increment, onSnapshot,
    query, runTransaction, setDoc, where } from 'firebase/firestore';

const host = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(host || '', /^127\.0\.0\.1:\d+$/, 'Use the isolated Firestore emulator, never production.');
const projectId = 'demo-filmee';
const apps = []; const stops = [];
const client = uid => {
    const app = initializeApp({ projectId, apiKey: 'emulator-only' }, `live-${uid}`); apps.push(app);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, '127.0.0.1', Number(host.split(':')[1]), { mockUserToken: { sub: uid, user_id: uid } });
    return db;
};
const harry = client('harry'); const raj = client('raj');
const encode = value => value === null ? { nullValue: null } : typeof value === 'boolean' ? { booleanValue: value }
    : typeof value === 'number' ? { integerValue: String(value) }
        : Array.isArray(value) ? { arrayValue: { values: value.map(encode) } } : { stringValue: value };
const seed = async (path, data) => {
    const response = await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${path}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
        body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)])) }),
    });
    assert.equal(response.status, 200, await response.text());
};
const observed = { harry: [], raj: [], notifications: [], post: null };
let listenerError;
const fail = error => { listenerError = error; };
const until = async (condition, label) => {
    const start = Date.now();
    while (!condition()) {
        if (listenerError) throw listenerError;
        assert.ok(Date.now() - start < 5000, `Timed out: ${label}`);
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    return Date.now() - start;
};
const notice = (sender, recipient, type, extra = {}) => ({ recipientId: recipient, senderId: sender,
    senderName: sender, senderUsername: sender, senderAvatar: '', type, postId: 'post', contentType: 'review',
    postText: 'Ending was the worst for me', createdAt: new Date().toISOString(), read: false, ...extra });
const addReply = async (db, sender, id, text, parentId = null) => {
    await runTransaction(db, async transaction => {
        const ref = doc(db, 'reviews', 'post'); const post = await transaction.get(ref);
        assert.ok(post.exists());
        if (parentId) assert.ok((await transaction.get(doc(db, 'comments', parentId))).exists());
        transaction.set(doc(db, 'comments', id), { dialogId: 'post', parentId, userId: sender,
            user: sender, username: sender, text, createdAt: new Date().toISOString(), likes: 0, likedBy: [] });
        transaction.update(ref, { comments: increment(1) });
    });
    // Current rules require the new comment to exist before its alert write.
    const recipient = sender === 'harry' ? 'raj' : 'harry';
    await setDoc(doc(db, 'notifications', `comment_${id}_${recipient}`), notice(sender, recipient, 'comment',
        { commentId: id, ...(parentId ? { parentCommentId: parentId } : {}) }));
};
try {
    await seed('users/harry', { username: 'harry' }); await seed('users/raj', { username: 'raj' });
    await seed('reviews/post', { userId: 'harry', userUsername: 'harry', movieTitle: 'Movie', comments: 0, likedBy: [], likes: 0 });
    for (const [name, db] of [['harry', harry], ['raj', raj]]) {
        stops.push(onSnapshot(query(collection(db, 'comments'), where('dialogId', '==', 'post')),
            snapshot => { observed[name] = snapshot.docs.map(row => ({ ...row.data(), id: row.id })); }, fail));
    }
    stops.push(onSnapshot(query(collection(harry, 'notifications'), where('recipientId', '==', 'harry')),
        snapshot => { observed.notifications = snapshot.docs.map(row => row.data()); }, fail));
    stops.push(onSnapshot(doc(harry, 'reviews', 'post'), snapshot => { observed.post = snapshot.data(); }, fail));
    await until(() => observed.post !== null, 'initial subscription');
    await addReply(raj, 'raj', 'first', 'It was below average for me');
    await addReply(harry, 'harry', 'second', 'I will still call it better than average', 'first');
    await addReply(raj, 'raj', 'third', 'Ending was the worst for me', 'second');
    const repliesMs = await until(() => observed.harry.length === 3 && observed.raj.length === 3
        && observed.notifications.length === 2 && observed.post.comments === 3, 'both live threads and reply alerts');
    assert.equal(observed.harry.find(row => row.id === 'third').parentId, 'second');
    await runTransaction(raj, async transaction => {
        const ref = doc(raj, 'reviews', 'post'); const post = await transaction.get(ref);
        const owner = await transaction.get(doc(raj, 'users', post.data().userId)); assert.ok(owner.exists());
        transaction.update(ref, { likedBy: ['raj'], likes: 1 });
        transaction.set(doc(raj, 'notifications', 'post-like'), notice('raj', 'harry', 'like'));
    });
    const likeMs = await until(() => observed.post.likes === 1 && observed.notifications.length === 3, 'atomic post like and alert');
    await runTransaction(raj, async transaction => {
        const ref = doc(raj, 'comments', 'second'); await transaction.get(ref);
        await transaction.get(doc(raj, 'reviews', 'post'));
        transaction.update(ref, { likedBy: ['raj'], likes: 1 });
        transaction.set(doc(raj, 'notifications', 'comment-like'), notice('raj', 'harry', 'like', { commentId: 'second', parentCommentId: 'first' }));
    });
    await until(() => observed.harry.find(row => row.id === 'second')?.likes === 1
        && observed.notifications.length === 4, 'live comment like and atomic alert');
    const final = (await getDoc(doc(harry, 'reviews', 'post'))).data();
    assert.equal(final.comments, 3); assert.equal(final.likes, 1);
    console.log(`Live conversation rules passed: two clients, 3 nested replies, correct counts, post/comment likes and recipient alerts (${repliesMs}ms/${likeMs}ms after commits, local emulator only).`);
} finally { stops.forEach(stop => stop()); await Promise.all(apps.map(deleteApp)); }
