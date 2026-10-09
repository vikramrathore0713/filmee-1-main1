import type { Firestore } from 'firebase/firestore';

type CommentSdk = Pick<typeof import('firebase/firestore'), 'doc' | 'runTransaction'>;

/** Delete and adjust the parent together: retries cannot decrement twice. */
export async function deleteCommentWithCount(db: Firestore, commentId: string, sdk: CommentSdk, expectedUserId?: string, deletingAccount = false): Promise<void> {
    const { doc, runTransaction } = sdk;
    const commentRef = doc(db, 'comments', commentId);
    await runTransaction(db, async transaction => {
        const comment = await transaction.get(commentRef);
        if (!comment.exists()) return;
        const data = comment.data();
        if (expectedUserId && data.userId !== expectedUserId) throw new Error('Not authorized to delete this comment');
        const postId = data.dialogId;
        let post;
        if (typeof postId === 'string' && postId) {
            const dialog = await transaction.get(doc(db, 'dialogs', postId));
            post = dialog.exists() ? dialog : await transaction.get(doc(db, 'reviews', postId));
        }
        if (post?.exists()) transaction.update(post.ref, {
            comments: Math.max(0, (Number(post.data().comments) || 0) - 1),
            ...(deletingAccount ? { lastDeletedCommentId: commentId } : {}),
        });
        transaction.delete(commentRef);
    });
}
