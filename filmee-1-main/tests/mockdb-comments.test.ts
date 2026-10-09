import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../types';
const firebase = vi.hoisted(() => ({ getDoc: vi.fn(), getDocFromServer: vi.fn(), getDocs: vi.fn(), addDoc: vi.fn(), setDoc: vi.fn(), updateDoc: vi.fn(), runTransaction: vi.fn(), onSnapshot: vi.fn(() => vi.fn()) }));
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
        ...firebase, deleteDoc: vi.fn(),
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
            await operation({ get: async () => snapshot('post', { ...post, likedBy: ['deleted', 'other'] }), update, set: vi.fn() });
            return operation({ get: async () => snapshot('post', { ...post, likedBy: ['other'] }), update, set: vi.fn() });
        });
        if (type === 'dialogs') await mockDb.toggleDialogLike('post');
        else await mockDb.toggleReviewLike('post');
        expect(update).toHaveBeenLastCalledWith(expect.anything(), { likedBy: ['other', 'sender'], likes: 2 });
        expect(firebase.updateDoc).not.toHaveBeenCalled();
    });
});


describe('live conversation sources', () => {
    it('streams a thread with a single equality query, canonical IDs and errors', () => {
        const receive = vi.fn(); const fail = vi.fn(); const stop = vi.fn();
        firebase.onSnapshot.mockReturnValueOnce(stop);
        expect(mockDb.subscribeToComments('old-review', receive, fail)).toBe(stop);
        const [source, next, error] = firebase.onSnapshot.mock.calls.at(-1)! as unknown as [{ parts: unknown[] }, (value: unknown) => void, typeof fail];
        expect(source.parts[1]).toEqual({ parts: ['dialogId', '==', 'old-review'] });
        next({ docs: [snapshot('canonical', { id: 'old-id', text: 'Reply' })] });
        expect(receive).toHaveBeenCalledWith([expect.objectContaining({ id: 'canonical', text: 'Reply' })]);
        error(new Error('Disconnected')); expect(fail).toHaveBeenCalledOnce();
    });
    it.each(['review', 'dialog'] as const)('streams canonical %s likes and handles post removal', type => {
        const receive = vi.fn();
        mockDb.subscribeToConversationPost(type, 'post', receive, vi.fn());
        const [ref, next] = firebase.onSnapshot.mock.calls.at(-1)! as unknown as [{ parts: unknown[] }, (value: unknown) => void];
        expect(ref.parts.slice(1)).toEqual([type === 'review' ? 'reviews' : 'dialogs', 'post']);
        next(snapshot('post', { id: 'old-id', likes: 3 }));
        expect(receive).toHaveBeenLastCalledWith({ id: 'post', likes: 3 });
        next(snapshot('post', null)); expect(receive).toHaveBeenLastCalledWith(null);
    });
});

describe('post like notification commits', () => {
    it.each(['dialogs', 'reviews'])('commits the %s like and alert together using a captured sender', async type => {
        rootType = type;
        const transaction = { get: vi.fn(async (ref: { parts: unknown[] }) => snapshot(String(ref.parts[2]),
            ref.parts[1] === 'users' ? { username: 'owner' } : { ...post, text: 'Post', movieTitle: 'Movie', likedBy: [] })),
            update: vi.fn(), set: vi.fn() };
        firebase.runTransaction.mockImplementation(async (_db, operation) => {
            mockDb.currentUser = { id: 'other-session', username: 'other' } as User;
            return operation(transaction);
        });
        const result = await (type === 'reviews' ? mockDb.toggleReviewLike('post') : mockDb.toggleDialogLike('post'));
        expect(result).toEqual({ likes: 1, likedBy: ['sender'] });
        expect(transaction.update).toHaveBeenCalledWith(expect.anything(), result);
        expect(transaction.set).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ recipientId: 'post-owner',
            senderId: 'sender', senderName: 'Sender', postId: 'post', contentType: type === 'reviews' ? 'review' : 'dialog' }));
        expect(firebase.addDoc).not.toHaveBeenCalled();
        expect(Math.max(...transaction.get.mock.invocationCallOrder)).toBeLessThan(transaction.update.mock.invocationCallOrder[0]);
    });
    it('does not send an alert for an unlike, self-like, or unavailable legacy owner', async () => {
        const set = vi.fn();
        let data = { ...post, likedBy: ['sender'], movieTitle: 'Movie' };
        firebase.runTransaction.mockImplementation(async (_db, operation) => operation({
            get: async (ref: { parts: unknown[] }) => snapshot(String(ref.parts[2]), ref.parts[1] === 'users' ? null : data),
            update: vi.fn(), set,
        }));
        await mockDb.toggleReviewLike('post'); expect(set).not.toHaveBeenCalled();
        data = { ...data, userId: 'sender', likedBy: [] };
        await mockDb.toggleReviewLike('post'); expect(set).not.toHaveBeenCalled();
        data = { ...data, userId: 'gone-user', likedBy: [] };
        await mockDb.toggleReviewLike('post'); expect(set).not.toHaveBeenCalled();
    });
    it('sends comment alerts without reading the post a second time', async () => {
        await mockDb.addComment('post', 'Reply', 'parent');
        await settleNotices(2);
        expect(firebase.getDoc.mock.calls.filter(([ref]) => ['dialogs', 'reviews'].includes(ref.parts[1]))).toHaveLength(2);
    });
});


describe('reaction retries preserve intent', () => {
    it.each(['review', 'comment'])('keeps both users and one stable alert ID after a stale %s transaction', async type => {
        let attempt = 0;
        const set = vi.fn(); const update = vi.fn();
        const base = { ...post, userId: 'post-owner', dialogId: 'post', likedBy: [], likes: 0, text: 'Comment', movieTitle: 'Movie' };
        const latest = { ...base, likedBy: ['other'], likes: 1 };
        const get = vi.fn(async (ref: { parts: unknown[] }) => snapshot(String(ref.parts[2]),
            ref.parts[1] === 'users' ? { username: 'owner' } : ref.parts[1] === 'dialogs' ? null : attempt === 1 ? base : latest));
        firebase.getDocFromServer.mockResolvedValue(snapshot('post', latest));
        firebase.runTransaction.mockImplementation(async (_db, operation) => {
            attempt++;
            const result = await operation({ get, set, update });
            if (attempt === 1) throw Object.assign(new Error('Stale reaction'), { code: 'permission-denied' });
            return result;
        });
        const result = type === 'review' ? await mockDb.toggleReviewLike('post') : await mockDb.toggleCommentLike('comment', true);
        expect(result).toEqual({ likedBy: ['other', 'sender'], likes: 2 });
        expect(set).toHaveBeenCalledTimes(2);
        expect(set.mock.calls[0][0]).toBe(set.mock.calls[1][0]);
        expect(firebase.getDocFromServer).toHaveBeenCalledOnce();
    });
});
