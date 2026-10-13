import type { Firestore } from 'firebase/firestore';
import { deleteCommentWithCount } from './commentLifecycle.ts';

type DeletionSdk = Pick<typeof import('firebase/firestore'),
    'collection' | 'doc' | 'getDocFromServer' | 'getDocsFromServer' | 'limit' | 'query' | 'runTransaction' | 'serverTimestamp' | 'where' | 'writeBatch'>;

/** UID ownership is checked again by Firestore rules, including on retries. */
export async function cleanupOwnedAccount(db: Firestore, uid: string, assertCurrent: () => void, sdk: DeletionSdk, onProgress: (message: string) => void = () => {}): Promise<void> {
    // Use the caller's SDK instance so web/native Firebase installations cannot
    // accidentally mix DocumentReference or Firestore constructors.
    const { collection, doc, getDocFromServer, getDocsFromServer, limit, query, runTransaction, serverTimestamp, where, writeBatch } = sdk;
    onProgress('Preparing account deletion…');
    const marker = doc(db, 'account_deletions', uid);
    const profile = doc(db, 'users', uid);
    const [deleted, user] = await Promise.all([getDocFromServer(marker), getDocFromServer(profile)]);
    assertCurrent();
    const start = writeBatch(db);
    if (!deleted.exists()) start.set(marker, { requestedAt: serverTimestamp() });
    if (user.exists() && !user.data().accountDeletionPending) start.update(profile, { accountDeletionPending: true });
    await start.commit();

    async function removeWhere(name: string, field: string, value: string, before?: (id: string) => Promise<void>, remove?: (id: string) => Promise<void>) {
        while (true) {
            assertCurrent();
            // Photo documents contain base64 bytes. Bound their page to under
            // 1.8 MB rather than loading up to 22 MB during owner cleanup.
            const page = await getDocsFromServer(query(collection(db, name), where(field, '==', value), limit(name === 'media' ? 8 : 100)));
            assertCurrent();
            if (page.empty) return;
            const batch = writeBatch(db);
            for (const record of page.docs) {
                if (before) await before(record.id);
                if (remove) await remove(record.id);
                else batch.delete(record.ref);
            }
            assertCurrent();
            await batch.commit();
        }
    }
    // Remove dependent replies/reposts while rules can still verify the parent.
    const removeReferences = async (postId: string) => {
        await removeWhere('notifications', 'postId', postId);
        await removeWhere('comments', 'dialogId', postId);
        await removeWhere('dialogs', 'originalId', postId);
        await removeWhere('reviews', 'originalId', postId);
    };
    async function removeReaction(name: string, field: 'likedBy' | 'repostedBy', count: 'likes' | 'reposts') {
        while (true) {
            assertCurrent();
            const page = await getDocsFromServer(query(collection(db, name), where(field, 'array-contains', uid), limit(100)));
            if (page.empty) return;
            for (const record of page.docs) {
                assertCurrent();
                await runTransaction(db, async transaction => {
                    const current = await transaction.get(record.ref);
                    if (!current.exists()) return;
                    const actors = current.data()[field];
                    if (!Array.isArray(actors) || !actors.includes(uid)) return;
                    const remaining = actors.filter(id => id !== uid);
                    transaction.update(record.ref, { [field]: remaining, [count]: remaining.length });
                });
            }
        }
    }
    onProgress('Removing your posts and replies…');
    for (const name of ['dialogs', 'reviews']) {
        await removeWhere(name, 'userId', uid, removeReferences);
    }
    onProgress('Removing your lists and connections…');
    // Independent collections need not add their network latency together.
    // Keep filters within the same collection serial: a self-notification or
    // follow can match both, and concurrent deletes would race its rules check.
    // All branches settle before a failure is reported, so retry cannot overlap
    // a still-running cleanup. Parent-dependent removal above stays ordered.
    const groups: ReadonlyArray<readonly [string, readonly string[]]> = [
        ['dialogs', ['retweetedByUserId']], ['reviews', ['retweetedByUserId']],
        ['user_movies', ['userId']], ['predictions', ['userId']],
        ['media', ['ownerId']], ['notifications', ['recipientId', 'senderId']],
        ['follows', ['followerId', 'followingId']], ['leaderboard_approvals', ['userId']],
    ];
    const results = await Promise.allSettled([
        removeWhere('comments', 'userId', uid, undefined, id => deleteCommentWithCount(db, id, sdk, uid, true)),
        ...['dialogs', 'reviews', 'comments'].map(name => removeReaction(name, 'likedBy', 'likes')),
        ...['dialogs', 'reviews'].map(name => removeReaction(name, 'repostedBy', 'reposts')),
        ...groups.map(async ([name, fields]) => {
            for (const field of fields) await removeWhere(name, field, uid);
        }),
        (async () => {
            while (true) {
                assertCurrent();
                const page = await getDocsFromServer(query(collection(db, 'users', uid, 'badgeReviewDays'), limit(100)));
                assertCurrent();
                if (page.empty) return;
                const batch = writeBatch(db);
                page.docs.forEach(record => batch.delete(record.ref));
                await batch.commit();
            }
        })(),
    ]);
    const failed = results.find(result => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
    onProgress('Removing your profile…');
    // Keep the immutable marker: still-valid tokens cannot recreate the account.
    const remaining = await getDocFromServer(profile);
    assertCurrent();
    if (remaining.exists()) {
        const finish = writeBatch(db);
        finish.delete(profile);
        await finish.commit();
    }
}
