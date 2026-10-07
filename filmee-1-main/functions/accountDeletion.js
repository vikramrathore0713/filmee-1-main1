// Only the authenticated caller can delete an account. Admin cleanup is needed
// because notifications sent to other members cannot be read by the sender.
async function deleteOwnAccount({ context, data, db, auth, bucket, HttpsError, now = Date.now }) {
    if (!context.auth) throw new HttpsError('unauthenticated', 'Please sign in again.');
    if (data && Object.keys(data).length) throw new HttpsError('invalid-argument', 'Account selection is not supported.');
    const signedInAt = Number(context.auth.token.auth_time);
    const age = now() / 1000 - signedInAt;
    if (!Number.isFinite(signedInAt) || age < -60 || age > 300) {
        throw new HttpsError('failed-precondition', 'Sign in again before deleting your account.', { reason: 'requires-recent-login' });
    }
    const uid = context.auth.uid;
    await auth.getUser(uid); // Validate the identity before touching any data.
    await cleanupAccountData({ uid, db, bucket, now });
    // Delete Auth only after cleanup succeeds. Auth's deletion trigger retries
    // cleanup too, including deletions initiated from the Firebase console.
    await auth.deleteUser(uid);
    return { deleted: true };
}

async function cleanupAccountData({ uid, db, bucket, now = Date.now }) {
    // A minimal server-only UID tombstone blocks still-valid ID tokens from
    // recreating the profile after deletion. It also blocks activity on retries.
    await db.collection('account_deletions').doc(uid).set({ requestedAt: new Date(now()) }, { merge: true });
    const userRef = db.collection('users').doc(uid);
    const profile = await userRef.get();
    if (profile.exists) await userRef.update({ accountDeletionPending: true });

    // Bounded pages, including skipped legacy matches, avoid loading a whole
    // account into memory. Completed deletions are safe to retry on failure.
    async function removeMatches(collection, field, value, accepts = () => true, beforeDelete) {
        let cursor;
        while (true) {
            let query = db.collection(collection).where(field, '==', value).limit(200);
            if (cursor) query = query.startAfter(cursor);
            const page = await query.get();
            if (page.empty) return;
            for (const document of page.docs) {
                if (!accepts(document.data())) continue;
                if (beforeDelete) await beforeDelete(document);
                await db.recursiveDelete(document.ref);
            }
            cursor = page.docs[page.docs.length - 1];
        }
    }
    async function removePostReferences(post) {
        await removeMatches('comments', 'dialogId', post.id);
        await removeMatches('notifications', 'postId', post.id);
        await removeMatches('leaderboard_approvals', 'reviewId', post.id);
        for (const kind of ['dialogs', 'reviews']) {
            await removeMatches(kind, 'originalId', post.id);
        }
    }
    for (const kind of ['dialogs', 'reviews']) {
        await removeMatches(kind, 'userId', uid, undefined, removePostReferences);
        await removeMatches(kind, 'retweetedByUserId', uid);
    }
    await removeMatches('comments', 'userId', uid);
    // Legacy records without an immutable UID cannot be safely assigned using
    // a client-editable username. Handle those through a trusted migration.
    for (const [collection, field] of [
        ['user_movies', 'userId'], ['predictions', 'userId'],
        ['notifications', 'recipientId'], ['notifications', 'senderId'],
        ['follows', 'followerId'], ['follows', 'followingId'],
        ['leaderboard_approvals', 'userId'],
    ]) await removeMatches(collection, field, uid);
    // This is the canonical profile upload path, not an arbitrary URL supplied
    // by the client. External avatars and other people's images are untouched.
    await bucket.file(`profile_images/${uid}.jpg`).delete({ ignoreNotFound: true });
    await db.recursiveDelete(userRef);
    return { cleaned: true };
}

async function cleanupDeletedAuthAccount({ uid, db, auth, bucket, now = Date.now }) {
    // Delayed/retried events must not delete a subsequently restored Auth UID.
    // A newly registered account using the same email has a different UID.
    try {
        await auth.getUser(uid);
        return { skipped: true };
    } catch (error) {
        if (error.code !== 'auth/user-not-found') throw error;
    }
    return cleanupAccountData({ uid, db, bucket, now });
}
module.exports = { deleteOwnAccount, cleanupDeletedAuthAccount };
