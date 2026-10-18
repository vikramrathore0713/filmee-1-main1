const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { deleteOwnAccount, cleanupDeletedAuthAccount } = require('./accountDeletion');
class HttpsError extends Error {
    constructor(code, message, details) { super(message); this.code = code; this.details = details; }
}
function fixture(seed = {}) {
    const records = new Map(Object.entries({ 'users/owner': { username: 'filmfan', requiresEmailVerification: true }, ...seed }));
    const events = [];
    let failedPath;
    const snapshot = path => ({ id: path.split('/').at(-1), ref: reference(path), exists: records.has(path), data: () => records.get(path) });
    const reference = path => ({ path, set: async value => { records.set(path, value); events.push(`tombstone:${path}`); }, get: async () => snapshot(path), update: async value => {
        events.push(`lock:${path}`); records.set(path, { ...records.get(path), ...value });
    } });
    function query(collection, field, value, size = 200, cursor = '', operator = '==') {
        return {
            limit: size => query(collection, field, value, size, cursor, operator),
            startAfter: document => query(collection, field, value, size, document.ref.path, operator),
            get: async () => {
                const paths = [...records.keys()].sort().filter(path => path.startsWith(`${collection}/`) && path.slice(collection.length + 1).split('/').length === 1 && path > cursor && (field === undefined || (operator === 'array-contains' ? records.get(path)[field]?.includes(value) : records.get(path)[field] === value))).slice(0, size);
                return { empty: !paths.length, docs: paths.map(snapshot) };
            },
        };
    }
    const db = {
        collection: collection => ({ doc: uid => reference(`${collection}/${uid}`), limit: size => query(collection, undefined, undefined, size), where: (field, op, value) => query(collection, field, value, 200, '', op) }),
        runTransaction: async operation => {
            const writes = [];
            const result = await operation({
                get: async ref => snapshot(ref.path),
                update: (ref, value) => writes.push(() => records.set(ref.path, { ...records.get(ref.path), ...value })),
                delete: ref => writes.push(() => { records.delete(ref.path); events.push(`delete:${ref.path}`); }),
            });
            writes.forEach(write => write());
            return result;
        },
        recursiveDelete: async ref => {
            events.push(`delete:${ref.path}`);
            if (ref.path === failedPath) throw new Error('temporary cleanup failure');
            for (const path of records.keys()) if (path === ref.path || path.startsWith(`${ref.path}/`)) records.delete(path);
        },
    };
    let authDeleted = false;
    const auth = { getUser: async uid => { assert.equal(uid, 'owner'); events.push('auth-check'); }, deleteUser: async uid => { assert.equal(uid, 'owner'); authDeleted = true; events.push('auth-delete'); } };
    const bucket = { file: path => ({ delete: async options => { assert.equal(path, 'profile_images/owner.jpg'); assert.equal(options.ignoreNotFound, true); events.push('avatar-delete'); } }) };
    const args = { context: { auth: { uid: 'owner', token: { auth_time: 1000, email_verified: false } } }, data: {}, db, auth, bucket, HttpsError, now: () => 1_100_000 };
    return { args, records, events, get authDeleted() { return authDeleted; }, fail: path => { failedPath = path; } };
}
test('signed-out and stale sign-ins fail before touching account data', async () => {
    for (const auth of [null, { uid: 'owner', token: { auth_time: 1 } }, { uid: 'owner', token: {} }]) {
        const f = fixture(); f.args.context.auth = auth;
        await assert.rejects(deleteOwnAccount(f.args), error => ['unauthenticated', 'failed-precondition'].includes(error.code));
        assert.deepEqual(f.events, []); assert.equal(f.records.has('users/owner'), true);
    }
});
test('a caller cannot select another user or pass deletion credentials to the function', async () => {
    const f = fixture(); f.args.data = { uid: 'victim' };
    await assert.rejects(deleteOwnAccount(f.args), { code: 'invalid-argument' }); assert.deepEqual(f.events, []);
});
test('unverified owners can delete themselves, including private sent notifications', async () => {
    const f = fixture({
        'user_movies/movie': { userId: 'owner' }, 'notifications/sent': { senderId: 'owner', recipientId: 'victim' },
        'notifications/received': { senderId: 'victim', recipientId: 'owner' }, 'notifications/other': { senderId: 'victim', recipientId: 'third' },
        'follows/inbound': { followerId: 'victim', followingId: 'owner' }, 'follows/outbound': { followerId: 'owner', followingId: 'victim' },
        'predictions/own': { userId: 'owner' }, 'users/owner/badgeReviewDays/day': { rawCount: 1 }, 'users/victim': { username: 'victim' },
    });
    assert.deepEqual(await deleteOwnAccount(f.args), { deleted: true });
    assert.deepEqual([...f.records.keys()].sort(), ['account_deletions/owner', 'notifications/other', 'users/victim']);
    assert.equal(f.authDeleted, true);
    assert.equal(f.events[0], 'auth-check'); assert.equal(f.events[1], 'tombstone:account_deletions/owner'); assert.equal(f.events[2], 'lock:users/owner'); assert.equal(f.events.at(-1), 'auth-delete');
});
test('deletes owned posts and their replies and reposts without deleting unrelated content', async () => {
    const f = fixture({
        'reviews/own': { userId: 'owner' }, 'reviews/other': { userId: 'victim' },
        'comments/on-own': { userId: 'victim', dialogId: 'own' }, 'comments/own-reply': { userId: 'owner', dialogId: 'other' },
        'comments/other-reply': { userId: 'victim', dialogId: 'other' }, 'reviews/wrapper': { userId: 'victim', originalId: 'own', isRetweet: true },
        'dialogs/own-repost': { userId: 'victim', retweetedByUserId: 'owner', isRetweet: true },
        'notifications/post': { postId: 'own' }, 'leaderboard_approvals/own': { userId: 'owner', reviewId: 'own' },
    });
    await deleteOwnAccount(f.args);
    assert.deepEqual([...f.records.keys()].sort(), ['account_deletions/owner', 'comments/other-reply', 'reviews/other']);
});
test('a client-controlled or recycled username cannot authorize deleting unowned records', async () => {
    const f = fixture({
        'dialogs/legacy': { username: 'filmfan' }, 'dialogs/modern-other': { username: 'filmfan', userId: 'victim' },
        'reviews/legacy': { userUsername: 'filmfan' }, 'reviews/modern-other': { userUsername: 'filmfan', userId: 'victim' },
        'comments/legacy': { username: 'filmfan' }, 'comments/modern-other': { username: 'filmfan', userId: 'victim' },
    });
    await deleteOwnAccount(f.args);
    assert.deepEqual([...f.records.keys()].sort(), ['account_deletions/owner', 'comments/legacy', 'comments/modern-other', 'dialogs/legacy', 'dialogs/modern-other', 'reviews/legacy', 'reviews/modern-other']);
});
test('cleanup spans multiple bounded pages without loading the whole account', async () => {
    const seed = Object.fromEntries(Array.from({ length: 405 }, (_, index) => [`dialogs/${String(index).padStart(4, '0')}`, { userId: index < 200 ? 'victim' : 'owner' }]));
    const f = fixture(seed); await deleteOwnAccount(f.args);
    assert.equal(f.records.size, 201); assert.equal(f.records.has('dialogs/0404'), false);
});
test('failed cleanup keeps Auth and a deletion lock; retry finishes safely', async () => {
    const f = fixture({ 'user_movies/a': { userId: 'owner' }, 'notifications/b': { senderId: 'owner' } });
    f.fail('notifications/b'); await assert.rejects(deleteOwnAccount(f.args), /temporary cleanup failure/);
    assert.equal(f.authDeleted, false); assert.equal(f.records.get('users/owner').accountDeletionPending, true);
    assert.equal(f.records.has('user_movies/a'), false);
    f.fail(undefined); await deleteOwnAccount(f.args); assert.equal(f.authDeleted, true); assert.deepEqual([...f.records.keys()], ['account_deletions/owner']);
});
test('a pending signup missing a profile can still remove its Auth identity', async () => {
    const f = fixture(); f.records.delete('users/owner'); await deleteOwnAccount(f.args); assert.equal(f.authDeleted, true);
});


test('Firebase console deletion cleans only the deleted UID, preserving a new account with the same email', async () => {
    const f = fixture({
        'users/new-uid': { username: 'newuser', email: 'same@example.com' },
        'users/owner': { username: 'olduser', email: 'same@example.com' },
        'reviews/old-review': { userId: 'owner' }, 'reviews/new-review': { userId: 'new-uid' },
    });
    f.args.auth.getUser = async () => { throw { code: 'auth/user-not-found' }; };
    assert.deepEqual(await cleanupDeletedAuthAccount({ ...f.args, uid: 'owner' }), { cleaned: true });
    assert.deepEqual([...f.records.keys()].sort(), ['account_deletions/owner', 'reviews/new-review', 'users/new-uid']);
    assert.equal(f.authDeleted, false);
});

test('delayed Auth deletion events leave a restored active UID untouched', async () => {
    const f = fixture();
    assert.deepEqual(await cleanupDeletedAuthAccount({ ...f.args, uid: 'owner' }), { skipped: true });
    assert.deepEqual(f.events, ['auth-check']); assert.equal(f.records.has('users/owner'), true);
});

test('Auth lookup outages retry instead of assuming an account is deleted', async () => {
    const f = fixture(); f.args.auth.getUser = async () => { throw { code: 'auth/internal-error' }; };
    await assert.rejects(cleanupDeletedAuthAccount({ ...f.args, uid: 'owner' }), { code: 'auth/internal-error' });
    assert.deepEqual(f.events, []); assert.equal(f.records.has('users/owner'), true);
});

test('console-deletion cleanup retries safely and tolerates an already-cleaned account', async () => {
    const f = fixture({ 'notifications/sent': { senderId: 'owner', recipientId: 'victim' } });
    f.args.auth.getUser = async () => { throw { code: 'auth/user-not-found' }; };
    f.fail('notifications/sent'); await assert.rejects(cleanupDeletedAuthAccount({ ...f.args, uid: 'owner' }), /temporary cleanup failure/);
    f.fail(undefined); await cleanupDeletedAuthAccount({ ...f.args, uid: 'owner' });
    await cleanupDeletedAuthAccount({ ...f.args, uid: 'owner' });
    assert.deepEqual([...f.records.keys()], ['account_deletions/owner']);
});


test('server cleanup removes a deleted actor’s activity and keeps other members’ counters on retries', async () => {
    const f = fixture({
        'reviews/other': { userId: 'victim', comments: 2, likedBy: ['owner', 'victim'], likes: 2, repostedBy: ['owner', 'third'], reposts: 2 },
        'comments/ours': { userId: 'owner', dialogId: 'other' },
        'comments/theirs': { userId: 'victim', dialogId: 'other', likedBy: ['owner', 'third'], likes: 2 },
        'reviews/repost': { userId: 'victim', retweetedByUserId: 'owner', isRetweet: true, originalId: 'other' },
        'notifications/sent': { senderId: 'owner', recipientId: 'victim' },
    });
    await deleteOwnAccount(f.args);
    assert.deepEqual(f.records.get('reviews/other'), { userId: 'victim', comments: 1, likedBy: ['victim'], likes: 1, repostedBy: ['third'], reposts: 1, lastDeletedCommentId: 'ours' });
    assert.deepEqual(f.records.get('comments/theirs'), { userId: 'victim', dialogId: 'other', likedBy: ['third'], likes: 1 });
    await deleteOwnAccount(f.args);
    assert.equal(f.records.get('reviews/other').comments, 1);
    assert.equal(f.records.has('comments/ours'), false);
    assert.equal(f.records.has('notifications/sent'), false);
});

for (const mode of ['callable', 'auth-trigger']) test(`${mode} deletion removes prediction mirrors, edits and receipts across pages, preserving other users`, async () => {
    const hash = createHash('sha256').update('owner').digest('hex');
    const seed = { 'predict_members/owner/requests/receipt': {}, 'predict_members/victim/entries/101': { openingLakh: 1000 }, 'predict_communities/101/entries/victim': { openingLakh: 1000 } };
    for (let i = 0; i < 105; i++) {
        const id = String(101 + i);
        seed[`predict_members/owner/entries/${id}`] = { userId: 'owner', movieId: id, openingLakh: 5000 };
        seed[`predict_members/owner/entries/${id}/edits/1`] = { openingLakh: 4000 };
        seed[`predict_communities/${id}/entries/${hash}`] = { userId: 'owner', openingLakh: 5000 };
    }
    const f = fixture(seed);
    if (mode === 'auth-trigger') f.args.auth.getUser = async () => { throw { code: 'auth/user-not-found' }; };
    const cleanup = () => mode === 'callable' ? deleteOwnAccount(f.args) : cleanupDeletedAuthAccount({ ...f.args, uid: 'owner' });
    f.fail(`predict_communities/101/entries/${hash}`);
    await assert.rejects(cleanup(), /temporary cleanup failure/);
    assert.equal(f.records.has('predict_members/owner/entries/101'), true);
    assert.equal(f.authDeleted, false);
    f.fail(undefined);
    await cleanup();
    await cleanup();
    assert.deepEqual([...f.records.keys()].sort(), ['account_deletions/owner', 'predict_communities/101/entries/victim', 'predict_members/victim/entries/101']);
});
