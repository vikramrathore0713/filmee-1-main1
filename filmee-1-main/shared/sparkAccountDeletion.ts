import type { Firestore } from 'firebase/firestore';

type DeletionSdk = Pick<typeof import('firebase/firestore'),
    'collection' | 'doc' | 'getDocFromServer' | 'getDocsFromServer' | 'limit' | 'query' | 'serverTimestamp' | 'where' | 'writeBatch'>;

/** UID ownership is checked again by Firestore rules, including on retries. */
export async function cleanupOwnedAccount(db: Firestore, uid: string, assertCurrent: () => void, sdk: DeletionSdk): Promise<void> {
    // Use the caller's SDK instance so web/native Firebase installations cannot
    // accidentally mix DocumentReference or Firestore constructors.
    const { collection, doc, getDocFromServer, getDocsFromServer, limit, query, serverTimestamp, where, writeBatch } = sdk;
    const marker = doc(db, 'account_deletions', uid);
    const profile = doc(db, 'users', uid);
    const [deleted, user] = await Promise.all([getDocFromServer(marker), getDocFromServer(profile)]);
    assertCurrent();
    const start = writeBatch(db);
    if (!deleted.exists()) start.set(marker, { requestedAt: serverTimestamp() });
    if (user.exists() && !user.data().accountDeletionPending) start.update(profile, { accountDeletionPending: true });
    await start.commit();

    async function removeWhere(name: string, field: string, value: string, before?: (id: string) => Promise<void>) {
        while (true) {
            assertCurrent();
            const page = await getDocsFromServer(query(collection(db, name), where(field, '==', value), limit(100)));
            assertCurrent();
            if (page.empty) return;
            const batch = writeBatch(db);
            for (const record of page.docs) {
                if (before) await before(record.id);
                batch.delete(record.ref);
            }
            assertCurrent();
            await batch.commit();
        }
    }
    // Remove dependent replies/reposts while rules can still verify the parent.
    const removeReferences = async (postId: string) => {
        await removeWhere('comments', 'dialogId', postId);
        await removeWhere('dialogs', 'originalId', postId);
        await removeWhere('reviews', 'originalId', postId);
    };
    for (const name of ['dialogs', 'reviews']) {
        await removeWhere(name, 'userId', uid, removeReferences);
        await removeWhere(name, 'retweetedByUserId', uid);
    }
    for (const [name, field] of [
        ['comments', 'userId'], ['user_movies', 'userId'], ['predictions', 'userId'], ['media', 'ownerId'],
        ['notifications', 'recipientId'], ['notifications', 'senderId'],
        ['follows', 'followerId'], ['follows', 'followingId'], ['leaderboard_approvals', 'userId'],
    ] as const) await removeWhere(name, field, uid);
    while (true) {
        const page = await getDocsFromServer(query(collection(db, 'users', uid, 'badgeReviewDays'), limit(100)));
        assertCurrent();
        if (page.empty) break;
        const batch = writeBatch(db);
        page.docs.forEach(record => batch.delete(record.ref));
        await batch.commit();
    }
    // Keep the immutable marker: still-valid tokens cannot recreate the account.
    const remaining = await getDocFromServer(profile);
    assertCurrent();
    if (remaining.exists()) {
        const finish = writeBatch(db);
        finish.delete(profile);
        await finish.commit();
    }
}
