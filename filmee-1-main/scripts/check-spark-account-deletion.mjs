import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import {
    collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs,
    getFirestore, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import * as firestore from 'firebase/firestore';
import { cleanupOwnedAccount } from '../shared/sparkAccountDeletion.ts';

const host = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(host || '', /^127\.0\.0\.1:\d+$/, 'Use the isolated Firestore emulator, never production.');
const projectId = 'demo-filmee';
const apps = [];
function client(uid, age = 0, verified = false) {
    const app = initializeApp({ projectId, apiKey: 'emulator-only' }, `${uid}-${age}-${verified}`);
    apps.push(app);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, '127.0.0.1', Number(host.split(':')[1]), { mockUserToken: {
        sub: uid, user_id: uid, email: `${uid}@example.com`, email_verified: verified,
        auth_time: Math.floor(Date.now() / 1000) - age,
    } });
    return db;
}
async function seed(path, data) {
    const encode = value => typeof value === 'boolean' ? { booleanValue: value }
        : typeof value === 'number' ? { integerValue: String(value) }
        : Array.isArray(value) ? { arrayValue: { values: value.map(encode) } }
        : { stringValue: value };
    const fields = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)]));
    const response = await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${path}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
        body: JSON.stringify({ fields }),
    });
    assert.equal(response.status, 200, await response.text());
}
const denied = task => assert.rejects(task, error => error.code === 'permission-denied');
const owner = client('owner');
const other = client('other');
const stale = client('stale', 600);
const fresh = client('fresh');
const newMember = client('new-member', 0, true);
const profile = uid => ({ username: uid, email: `${uid}@example.com`, requiresEmailVerification: true });
try {
    await seed('users/owner', profile('owner'));
    await seed('users/other', profile('other'));
    await seed('users/stale', profile('stale'));
    await seed('users/fresh', profile('fresh'));
    await seed('users/new-member', profile('new-member'));
    const capability = doc(owner, 'account_deletions', 'owner', 'cleanupCapabilities', 'activity-v2');
    assert.equal((await getDoc(capability)).exists(), false);
    await denied(getDoc(doc(other, 'account_deletions', 'owner', 'cleanupCapabilities', 'activity-v2')));
    await denied(setDoc(capability, { enabled: true }));
    const newPhoto = doc(newMember, 'media', '223c38f6-30f6-4f44-a8e0-82fe6f4f4ed1');
    await setDoc(newPhoto, { ownerId: 'new-member', contentType: 'image/png', data: 'iVBORw0KGgo=', kind: 'avatar', createdAt: serverTimestamp() });
    assert.equal((await getDoc(newPhoto)).exists(), true);
    await deleteDoc(newPhoto);
    const photoId = '923c38f6-30f6-4f44-a8e0-82fe6f4f4ed1';
    const ownPhoto = doc(fresh, 'media', photoId);
    // A legacy profile is an active member under the compatible deployed rules.
    await seed('users/fresh', { username: 'fresh', email: 'fresh@example.com' });
    await setDoc(ownPhoto, { ownerId: 'fresh', contentType: 'image/png', data: 'iVBORw0KGgo=', kind: 'avatar', createdAt: serverTimestamp() });
    await denied(updateDoc(ownPhoto, { ownerId: 'other' }));
    await denied(setDoc(doc(fresh, 'media', '523c38f6-30f6-4f44-a8e0-82fe6f4f4ed1'), { ownerId: 'other', contentType: 'image/png', data: 'iVBORw0KGgo=', kind: 'avatar', createdAt: serverTimestamp() }));
    await denied(setDoc(doc(fresh, 'media', '723c38f6-30f6-4f44-a8e0-82fe6f4f4ed1'), { ownerId: 'fresh', contentType: 'image/png', data: 'A'.repeat(220001), kind: 'avatar', createdAt: serverTimestamp() }));
    // Detailed post images use ordered pieces with the exact existing schema.
    // Real rules must accept an atomic upload and owner cleanup of every piece.
    const photoParts = Array.from({ length: 16 }, (_, index) => doc(fresh, 'media', `923c38f6-30f6-4f44-a8e0-${String(index).padStart(12, '0')}`));
    const photoBatch = writeBatch(fresh);
    for (const part of photoParts) photoBatch.set(part, { ownerId: 'fresh', contentType: 'image/png', data: Buffer.alloc(160000, 42).toString('base64'), kind: 'post', createdAt: serverTimestamp() });
    await photoBatch.commit();
    for (const part of photoParts) assert.equal((await getDoc(part)).exists(), true);
    const rejectedPart = doc(fresh, 'media', '923c38f6-30f6-4f44-a8e0-82fe6f4f4ed5');
    const deniedBatch = writeBatch(fresh);
    deniedBatch.set(rejectedPart, { ownerId: 'fresh', contentType: 'image/png', data: 'iVBORw0KGgo=', kind: 'post', createdAt: serverTimestamp() });
    deniedBatch.set(doc(fresh, 'media', '923c38f6-30f6-4f44-a8e0-82fe6f4f4ed6'), { ownerId: 'other', contentType: 'image/png', data: 'iVBORw0KGgo=', kind: 'post', createdAt: serverTimestamp() });
    await denied(deniedBatch.commit());
    assert.equal((await getDoc(rejectedPart)).exists(), false);
    await cleanupOwnedAccount(fresh, 'fresh', () => {}, firestore);
    assert.equal((await getDoc(doc(fresh, 'users', 'fresh'))).exists(), false);
    assert.equal((await getDoc(doc(fresh, 'account_deletions', 'fresh'))).exists(), true);
    assert.equal((await getDoc(ownPhoto)).exists(), false);
    for (const part of photoParts) assert.equal((await getDoc(part)).exists(), false);
    await denied(setDoc(doc(other, 'account_deletions', 'owner'), { requestedAt: serverTimestamp() }));
    await denied(setDoc(doc(stale, 'account_deletions', 'stale'), { requestedAt: serverTimestamp() }));
    await denied(updateDoc(doc(owner, 'users', 'owner'), { accountDeletionPending: true }));
    await denied(deleteDoc(doc(owner, 'predictions', 'not-owned')));

    const retained = {
        'reviews/other-review': { userId: 'other', comments: 2, likedBy: ['owner', 'other'], likes: 2, repostedBy: ['owner', 'other'], reposts: 2 },
        'dialogs/legacy-without-uid': { username: 'owner' },
        'comments/other-reply': { userId: 'other', dialogId: 'other-review', likedBy: ['owner', 'other'], likes: 2 },
        'notifications/unrelated': { senderId: 'other', recipientId: 'third' },
        'follows/unrelated': { followerId: 'other', followingId: 'third' },
        'predictions/other-prediction': { userId: 'other' },
        'leaderboard_approvals/other-approval': { userId: 'other' },
        'media/other-photo': { ownerId: 'other' },
        'users/other/badgeReviewDays/day': { day: 'other-day' },
    };
    const owned = {
        'dialogs/own-post': { userId: 'owner' }, 'reviews/own-review': { userId: 'owner' },
        'reviews/repost-copy': { userId: 'other', originalId: 'own-post', isRetweet: true },
        'dialogs/own-repost': { userId: 'other', retweetedByUserId: 'owner', isRetweet: true },
        'comments/on-own-post': { userId: 'other', dialogId: 'own-post' },
        'comments/own-comment': { userId: 'owner', dialogId: 'other-review' },
        'notifications/on-owned-post': { senderId: 'other', recipientId: 'third', postId: 'own-post' },
        'notifications/sent': { senderId: 'owner', recipientId: 'other' },
        'notifications/received': { senderId: 'other', recipientId: 'owner' },
        'notifications/self': { senderId: 'owner', recipientId: 'owner' },
        'follows/inbound': { followerId: 'other', followingId: 'owner' },
        'follows/outbound': { followerId: 'owner', followingId: 'other' },
        'follows/self': { followerId: 'owner', followingId: 'owner' },
        'predictions/own-prediction': { userId: 'owner' },
        'leaderboard_approvals/own-approval': { userId: 'owner' },
        'media/own-photo': { ownerId: 'owner' },
        'users/owner/badgeReviewDays/day': { day: 'owner-day' },
    };
    for (let index = 0; index < 205; index++) owned[`user_movies/movie-${index}`] = { userId: 'owner', movieId: String(index) };
    for (const [path, data] of Object.entries({ ...retained, ...owned })) await seed(path, data);
    await denied(getDocs(query(collection(owner, 'notifications'), where('senderId', '==', 'owner'))));

    // Simulate an interrupted deletion. The marker must lock activity and
    // predictions cannot be selectively erased while keeping an active account.
    await setDoc(doc(owner, 'account_deletions', 'owner'), { requestedAt: serverTimestamp() });
    await denied(setDoc(doc(owner, 'dialogs', 'new-post'), { userId: 'owner' }));
    await denied(setDoc(doc(owner, 'users', 'owner'), profile('owner')));
    await denied(updateDoc(doc(owner, 'account_deletions', 'owner'), { requestedAt: serverTimestamp() }));
    await denied(deleteDoc(doc(owner, 'account_deletions', 'owner')));
    await denied(deleteDoc(doc(owner, 'predictions', 'other-prediction')));
    await denied(deleteDoc(doc(owner, 'users', 'other')));
    await denied(getDoc(doc(owner, 'notifications', 'unrelated')));
    await denied(getDocs(query(collection(owner, 'follows'), where('followerId', '==', 'other'))));
    await denied(getDocs(collection(owner, 'users', 'other', 'badgeReviewDays')));
    // Even deletion mode cannot remove another member's reaction, fabricate
    // a comment deletion proof, or decrement a parent in a separate write.
    const retainedReview = doc(owner, 'reviews', 'other-review');
    await denied(updateDoc(retainedReview, { likedBy: [], likes: 0 }));
    await denied(updateDoc(retainedReview, { likedBy: ['other'], likes: 99 }));
    await denied(updateDoc(retainedReview, { repostedBy: [], reposts: 0 }));
    await denied(updateDoc(retainedReview, { comments: 1, lastDeletedCommentId: 'own-comment' }));
    await denied(updateDoc(retainedReview, { comments: 1, lastDeletedCommentId: 'other-reply' }));
    await denied(updateDoc(doc(owner, 'comments', 'other-reply'), { likedBy: [], likes: 0 }));
    // Late activity cannot be sent as a deleted actor or to a deleted recipient.
    await denied(setDoc(doc(other, 'notifications', 'late-as-owner'), { senderId: 'owner', recipientId: 'other' }));
    await denied(setDoc(doc(other, 'notifications', 'late-to-owner'), { senderId: 'other', recipientId: 'owner' }));
    await denied(setDoc(doc(other, 'notifications', 'late-on-post'), { senderId: 'other', recipientId: 'other', postId: 'own-post' }));
    await denied(setDoc(doc(other, 'comments', 'late-on-post'), { userId: 'other', dialogId: 'own-post' }));
    await cleanupOwnedAccount(owner, 'owner', () => {}, firestore);
    for (const path of Object.keys(owned)) {
        const response = await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } });
        assert.equal(response.status, 404, `Owned data survived: ${path}`);
    }
    for (const path of Object.keys(retained)) {
        const response = await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } });
        assert.equal(response.status, 200, `Unrelated data was removed: ${path}`);
    }
    // The post owner cannot use the content-edit permission to restore a
    // deleted UID from an older in-flight like request.
    await denied(updateDoc(doc(other, 'reviews', 'other-review'), { likedBy: ['owner', 'other'], likes: 2 }));
    await denied(updateDoc(doc(other, 'reviews', 'other-review'), { repostedBy: ['owner', 'other'], reposts: 2 }));
    const reviewAfter = (await getDoc(retainedReview)).data();
    assert.equal(reviewAfter.comments, 1);
    assert.deepEqual(reviewAfter.likedBy, ['other']);
    assert.equal(reviewAfter.likes, 1);
    assert.deepEqual(reviewAfter.repostedBy, ['other']);
    assert.equal(reviewAfter.reposts, 1);
    assert.deepEqual((await getDoc(doc(owner, 'comments', 'other-reply'))).data().likedBy, ['other']);
    assert.equal((await getDoc(doc(owner, 'users', 'owner'))).exists(), false);
    assert.equal((await getDoc(doc(owner, 'account_deletions', 'owner'))).exists(), true);
    await denied(setDoc(doc(owner, 'users', 'owner'), profile('owner')));
    await cleanupOwnedAccount(owner, 'owner', () => {}, firestore);
    console.log('PASS: Spark owner cleanup, 205-item pagination, pending/unverified owners, interrupted-deletion recovery, immutable deletion marker, stale-session rejection and unrelated-data isolation.');
} finally { await Promise.all(apps.map(deleteApp)); }
