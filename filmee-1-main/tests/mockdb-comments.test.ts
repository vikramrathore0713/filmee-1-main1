import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../types';
const firebase = vi.hoisted(() => ({ getDoc: vi.fn(), getDocs: vi.fn(), addDoc: vi.fn(), setDoc: vi.fn(), updateDoc: vi.fn(), runTransaction: vi.fn() }));
vi.mock('firebase/auth', () => ({
    createUserWithEmailAndPassword: vi.fn(), signInWithEmailAndPassword: vi.fn(), signOut: vi.fn(),
    onAuthStateChanged: vi.fn(() => vi.fn()), updateEmail: vi.fn(), sendPasswordResetEmail: vi.fn(),
    confirmPasswordReset: vi.fn(), verifyPasswordResetCode: vi.fn(),
}));
vi.mock('firebase/firestore', () => {
    const reference = (...parts: unknown[]) => ({ parts });
    return {
        collection: reference, doc: (...parts: unknown[]) => parts.length === 1
            ? { parts: [(parts[0] as { parts: unknown[] }).parts[0], (parts[0] as { parts: unknown[] }).parts[1], 'new-comment'], id: 'new-comment' }
            : { parts, id: String(parts.at(-1)) }, query: reference, where: reference, orderBy: reference,
        limit: reference, startAfter: reference, documentId: () => '__name__',
        ...firebase, onSnapshot: vi.fn(() => vi.fn()), deleteDoc: vi.fn(),
        getCountFromServer: vi.fn(), increment: (value: number) => ({ increment: value }),
    };
});
vi.mock('../src/firebase', () => ({ auth: {}, db: {}, firebaseApp: {} }));
import { mockDb } from '../mockDb';
const snapshot = (id: string, data: Record<string, unknown> | null, collection = rootType) => ({ id, ref: { parts: [{}, collection, id] }, exists: () => data !== null, data: () => data });
const post = { comments: 0, userId: 'post-owner', userUsername: 'owner', username: 'owner' };
const parent = { dialogId: 'post', userId: 'comment-owner', username: 'commenter' };
let rootType: string;
let parentData: Record<string, unknown>;
beforeEach(() => {
    vi.clearAllMocks();
    mockDb.currentUser = { id: 'sender', username: 'sender', displayName: 'Sender', profileImageUrl: 'avatar' } as User;
    rootType = 'reviews'; parentData = { ...parent };
    firebase.getDoc.mockImplementation(async (ref: { parts: unknown[] }) => {
        const [, collection, id] = ref.parts;
        return snapshot(String(id), collection === 'comments' ? parentData : collection === rootType ? post : null);
    });
    firebase.getDocs.mockResolvedValue({ empty: true, docs: [] });
    firebase.runTransaction.mockImplementation(async (_db, operation) => operation({
        get: firebase.getDoc, update: vi.fn(), set: vi.fn(), delete: vi.fn(),
    }));
    firebase.addDoc.mockResolvedValue({ id: 'new-comment' });
    firebase.setDoc.mockResolvedValue(undefined); firebase.updateDoc.mockResolvedValue(undefined);
});
const notices = () => firebase.setDoc.mock.calls.map(([ref, data]) => ({ ref, data }));
const settleNotices = async (count: number) => vi.waitFor(() => expect(firebase.setDoc).toHaveBeenCalledTimes(count));

describe('comment replies', () => {
    it.each(['reviews', 'dialogs'])('notifies both owners in %s with correct reply copy metadata', async type => {
        rootType = type;
        const comment = await mockDb.addComment('post', 'A reply', 'parent');
        expect(comment.id).toBe('new-comment');
        await settleNotices(2);
        expect(notices().map(n => n.data)).toEqual(expect.arrayContaining([
            expect.objectContaining({ recipientId: 'post-owner', contentType: type === 'reviews' ? 'review' : 'dialog', postId: 'post', commentId: 'new-comment' }),
            expect.objectContaining({ recipientId: 'comment-owner', parentCommentId: 'parent', postId: 'post', senderId: 'sender' }),
        ]));
        expect(notices()[0].ref.parts.at(-1)).toBe('comment_new-comment_post-owner');
    });
    it('deduplicates a post owner replying to their own thread and excludes the sender', async () => {
        parentData.userId = 'post-owner';
        await mockDb.addComment('post', 'Reply', 'parent');
        await settleNotices(1);
        expect(notices()[0].data.parentCommentId).toBe('parent');
        firebase.setDoc.mockClear(); parentData.userId = 'sender';
        await mockDb.addComment('post', 'Reply to myself', 'parent');
        await settleNotices(1);
        expect(notices()[0].data.recipientId).toBe('post-owner');
        expect(notices()[0].data.parentCommentId).toBeUndefined();
    });
    it('rejects a failed atomic reply commit without sending phantom notifications', async () => {
        firebase.runTransaction.mockRejectedValue(new Error('permission-denied'));
        await expect(mockDb.addComment('post', 'Reply', 'parent')).rejects.toThrow('permission-denied');
        expect(firebase.setDoc).not.toHaveBeenCalled();
        expect(firebase.addDoc).not.toHaveBeenCalled();
    });
    it('creates the reply and increments its parent count in the same transaction', async () => {
        const transaction = { get: firebase.getDoc, set: vi.fn(), update: vi.fn() };
        firebase.runTransaction.mockImplementation(async (_db, operation) => operation(transaction));
        await mockDb.addComment('post', 'Reply');
        expect(transaction.set).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'new-comment' }), expect.objectContaining({ dialogId: 'post' }));
        expect(transaction.update).toHaveBeenCalledExactlyOnceWith(expect.anything(), { comments: { increment: 1 } });
        expect(firebase.updateDoc).not.toHaveBeenCalled();
    });
    it('supports legacy comment usernames when the userId is missing', async () => {
        delete parentData.userId;
        firebase.getDocs.mockResolvedValue({ empty: false, docs: [{ id: 'legacy-commenter' }] });
        await mockDb.addComment('post', 'Reply', 'parent');
        await settleNotices(2);
        expect(notices()[1].data.recipientId).toBe('legacy-commenter');
    });
    it('rejects a reply pointing to a different post before creating it', async () => {
        parentData.dialogId = 'another-post';
        await expect(mockDb.addComment('post', 'Reply', 'parent')).rejects.toThrow('no longer available');
        expect(firebase.addDoc).not.toHaveBeenCalled();
    });
    it('does not wait for notification delivery before accepting the comment', async () => {
        firebase.setDoc.mockImplementation(() => new Promise(() => {}));
        await expect(mockDb.addComment('post', 'Reply', 'parent')).resolves.toMatchObject({ text: 'Reply' });
        await settleNotices(2);
    });
});

describe('transactional comment likes', () => {
    const likeTransaction = (data: Record<string, unknown>) => {
        const transaction = {
            get: vi.fn(async (ref: { parts: unknown[] }) => {
                const [, collection, id] = ref.parts;
                return snapshot(String(id), collection === 'comments' ? data : collection === rootType ? post : null);
            }),
            update: vi.fn(), set: vi.fn(),
        };
        firebase.runTransaction.mockImplementation(async (_db, operation) => operation(transaction));
        return transaction;
    };

    it.each([
        ['reviews', null], ['reviews', 'parent'], ['dialogs', null], ['dialogs', 'parent'],
    ])('atomically notifies the comment author on %s (parent %s)', async (type, parentId) => {
        rootType = type!;
        const transaction = likeTransaction({ ...parent, parentId, text: 'My comment', likedBy: ['other'] });
        await expect(mockDb.toggleCommentLike('comment', true)).resolves.toEqual({ likedBy: ['other', 'sender'], likes: 2 });
        expect(transaction.update).toHaveBeenCalledExactlyOnceWith(expect.anything(), { likedBy: ['other', 'sender'], likes: 2 });
        expect(transaction.set).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.objectContaining({
            recipientId: 'comment-owner', senderId: 'sender', senderName: 'Sender',
            type: 'like', commentId: 'comment', postId: 'post', postText: 'My comment', read: false,
            contentType: type === 'reviews' ? 'review' : 'dialog',
            ...(parentId ? { parentCommentId: parentId } : {}),
        }));
        if (!parentId) expect(transaction.set.mock.calls[0][1]).not.toHaveProperty('parentCommentId');
        expect(transaction.set.mock.calls[0][1].recipientId).not.toBe('post-owner');
        expect(transaction.set.mock.calls[0][0].parts[1]).toBe('notifications');
        expect(transaction.get.mock.invocationCallOrder.at(-1)).toBeLessThan(transaction.update.mock.invocationCallOrder[0]);
        expect(firebase.addDoc).not.toHaveBeenCalled();
        expect(firebase.setDoc).not.toHaveBeenCalled();
    });

    it('does not send an alert for a self-like, unlike or repeated like', async () => {
        let transaction = likeTransaction({ ...parent, userId: 'sender', likedBy: [] });
        await mockDb.toggleCommentLike('comment', true);
        expect(transaction.set).not.toHaveBeenCalled();
        expect(transaction.get).toHaveBeenCalledTimes(1);
        transaction = likeTransaction({ ...parent, likedBy: ['sender', 'other'] });
        await mockDb.toggleCommentLike('comment', true);
        expect(transaction.update).not.toHaveBeenCalled();
        await mockDb.toggleCommentLike('comment', false);
        expect(transaction.update).toHaveBeenCalledExactlyOnceWith(expect.anything(), { likedBy: ['other'], likes: 1 });
        expect(transaction.set).not.toHaveBeenCalled();
    });

    it('uses the canonical recipient ID for a legacy comment without userId', async () => {
        const transaction = likeTransaction({ dialogId: 'post', username: 'legacy', likedBy: [] });
        firebase.getDocs.mockResolvedValue({ docs: [{ id: 'legacy-commenter' }] });
        await mockDb.toggleCommentLike('comment', true);
        expect(transaction.set.mock.calls[0][1].recipientId).toBe('legacy-commenter');
    });

    it('reuses one notification reference across transaction retries', async () => {
        const transaction = likeTransaction({ ...parent, likedBy: ['other'] });
        firebase.runTransaction.mockImplementation(async (_db, operation) => {
            await operation(transaction); // This attempted transaction is discarded by Firestore.
            return operation(transaction);
        });
        await mockDb.toggleCommentLike('comment', true);
        expect(transaction.set).toHaveBeenCalledTimes(2);
        expect(transaction.set.mock.calls[0][0]).toBe(transaction.set.mock.calls[1][0]);
        expect(firebase.addDoc).not.toHaveBeenCalled();
    });

    it('propagates a rejected atomic commit so the caller can roll back the optimistic like', async () => {
        firebase.runTransaction.mockRejectedValue(new Error('permission-denied'));
        await expect(mockDb.toggleCommentLike('comment', true)).rejects.toThrow('permission-denied');
        expect(firebase.addDoc).not.toHaveBeenCalled();
        expect(firebase.setDoc).not.toHaveBeenCalled();
    });

    it('preserves concurrent likes when a transaction retries and applies the same desired state', async () => {
        const updates: unknown[] = [];
        firebase.runTransaction.mockImplementation(async (_db, operation) => {
            await operation({ get: async () => snapshot('comment', { likedBy: ['other'] }), update: (_ref: unknown, value: unknown) => updates.push(value) });
            return operation({ get: async () => snapshot('comment', { likedBy: ['other', 'concurrent'] }), update: (_ref: unknown, value: unknown) => updates.push(value) });
        });
        await expect(mockDb.toggleCommentLike('comment', true)).resolves.toEqual({ likedBy: ['other', 'concurrent', 'sender'], likes: 3 });
        expect(updates).toEqual([{ likedBy: ['other', 'sender'], likes: 2 }, { likedBy: ['other', 'concurrent', 'sender'], likes: 3 }]);
        expect(firebase.updateDoc).not.toHaveBeenCalled();
    });
    it('a repeated like is a no-op and unlike removes only the current viewer', async () => {
        const update = vi.fn();
        firebase.runTransaction.mockImplementation(async (_db, operation) => operation({ get: async () => snapshot('comment', { likedBy: ['sender', 'other'] }), update }));
        await expect(mockDb.toggleCommentLike('comment', true)).resolves.toMatchObject({ likes: 2 });
        expect(update).not.toHaveBeenCalled();
        await expect(mockDb.toggleCommentLike('comment', false)).resolves.toEqual({ likedBy: ['other'], likes: 1 });
        expect(update).toHaveBeenCalledTimes(1);
    });
    it('uses the canonical Firestore comment ID even if a document stores an old ID', async () => {
        firebase.getDocs.mockResolvedValue({ docs: [snapshot('canonical', { id: 'stale', text: 'Comment' })] });
        expect((await mockDb.getComments('post'))[0].id).toBe('canonical');
    });
});

describe('reply counter reconciliation', () => {
    it('repairs a legacy phantom count without blocking the empty thread', async () => {
        const update = vi.fn();
        firebase.getDoc.mockImplementation(async (ref: { parts: unknown[] }) => snapshot('post', ref.parts[1] === 'reviews' ? { ...post, comments: 1 } : null));
        firebase.runTransaction.mockImplementation(async (_db, operation) => operation({ get: firebase.getDoc, update }));
        expect(await mockDb.getComments('post')).toEqual([]);
        await vi.waitFor(() => expect(update).toHaveBeenCalledWith(expect.anything(), { comments: 0 }));
    });
    it('lets a concurrent atomic comment write win over an older reconciliation read', async () => {
        const update = vi.fn();
        firebase.getDoc.mockImplementation(async (ref: { parts: unknown[] }) => snapshot('post', ref.parts[1] === 'reviews' ? { ...post, comments: 1 } : null));
        firebase.runTransaction.mockImplementation(async (_db, operation) => operation({
            get: async () => snapshot('post', { ...post, comments: 2 }), update,
        }));
        await mockDb.getComments('post');
        await vi.waitFor(() => expect(firebase.runTransaction).toHaveBeenCalledOnce());
        expect(update).not.toHaveBeenCalled();
    });
});

describe('transactional post likes', () => {
    it.each(['dialogs', 'reviews'])('does not restore a deleted actor when liking %s during cleanup', async type => {
        rootType = type;
        const update = vi.fn();
        firebase.runTransaction.mockImplementation(async (_db, operation) => {
            await operation({ get: async () => snapshot('post', { ...post, likedBy: ['deleted', 'other'] }), update });
            return operation({ get: async () => snapshot('post', { ...post, likedBy: ['other'] }), update });
        });
        if (type === 'dialogs') await mockDb.toggleDialogLike('post');
        else await mockDb.toggleReviewLike('post');
        expect(update).toHaveBeenLastCalledWith(expect.anything(), { likedBy: ['other', 'sender'], likes: 2 });
        expect(firebase.updateDoc).not.toHaveBeenCalled();
    });
});
