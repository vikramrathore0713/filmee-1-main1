import { beforeEach, describe, expect, it, vi } from 'vitest';

const firebase = vi.hoisted(() => ({
    onSnapshot: vi.fn(() => vi.fn()),
    getDoc: vi.fn(),
    getDocs: vi.fn(),
    deleteDoc: vi.fn(),
}));

vi.mock('firebase/auth', () => ({
    createUserWithEmailAndPassword: vi.fn(), signInWithEmailAndPassword: vi.fn(),
    signOut: vi.fn(), onAuthStateChanged: vi.fn(() => vi.fn()), updateEmail: vi.fn(),
    sendPasswordResetEmail: vi.fn(), confirmPasswordReset: vi.fn(), verifyPasswordResetCode: vi.fn(),
}));
vi.mock('firebase/firestore', () => {
    const reference = (...parts: unknown[]) => ({ parts });
    return {
        collection: reference, doc: reference, query: reference, where: reference,
        orderBy: reference, limit: reference, startAfter: reference, documentId: () => '__name__',
        getDoc: firebase.getDoc, getDocs: firebase.getDocs, deleteDoc: firebase.deleteDoc,
        onSnapshot: firebase.onSnapshot, setDoc: vi.fn(), addDoc: vi.fn(), updateDoc: vi.fn(),
        getCountFromServer: vi.fn(), increment: vi.fn(), runTransaction: vi.fn(),
    };
});
vi.mock('../src/firebase', () => ({ auth: {}, db: {}, firebaseApp: {} }));

import { mockDb } from '../mockDb';
import type { User } from '../types';

const document = (id: string, data: Record<string, unknown> | null) => ({
    id, exists: () => data !== null, data: () => data,
});
const snapshot = (posts: Record<string, unknown>[]) => ({
    docs: posts.map(post => document(String(post.id), post)),
});
const original = {
    id: 'original', userId: 'author', userUsername: 'authorname', username: 'authorname',
    text: 'Current content', createdAt: '2026-10-01T10:00:00.000Z',
};
const copy = {
    ...original, id: 'copy', text: 'Old copied content', userId: 'reposter',
    isRetweet: true, originalId: 'original', originalAuthorId: 'stale-author',
    retweetedByUserId: 'reposter', retweetedBy: 'Another person',
    createdAt: '2026-10-02T10:00:00.000Z',
};
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

beforeEach(() => {
    firebase.onSnapshot.mockReset().mockReturnValue(vi.fn());
    firebase.getDoc.mockReset();
    firebase.getDocs.mockReset();
    firebase.deleteDoc.mockReset().mockResolvedValue(undefined);
    mockDb.currentUser = { id: 'author', username: 'authorname' } as User;
});

describe.each(['dialogs', 'reviews'] as const)('%s original/repost lifecycle', collection => {
    const subscribe = (callback: ReturnType<typeof vi.fn>) => collection === 'reviews'
        ? mockDb.subscribeToReviews(callback) : mockDb.subscribeToDialogs(callback);
    const next = () => firebase.onSnapshot.mock.calls.at(-1)![1] as (value: unknown) => void;
    const remove = (id: string) => collection === 'reviews' ? mockDb.deleteReview(id) : mockDb.deleteDialog(id);

    it('resolves each original once and clears a legacy author’s inherited reposter UID', async () => {
        const legacy = { ...original, userId: undefined };
        firebase.getDoc.mockResolvedValue(document('original', legacy));
        const publish = vi.fn();
        const stop = subscribe(publish);
        next()(snapshot([copy, { ...copy, id: 'copy-2' }]));
        await flush();

        expect(firebase.getDoc).toHaveBeenCalledTimes(1);
        expect(publish.mock.calls[0][0]).toEqual([
            expect.objectContaining({ id: 'copy', text: 'Current content', userId: undefined, originalAuthorId: undefined, retweetedByUserId: 'reposter', createdAt: copy.createdAt }),
            expect.objectContaining({ id: 'copy-2', userId: undefined }),
        ]);
        stop();
    });

    it('uses an in-window original’s authoritative identity without another read', async () => {
        const publish = vi.fn();
        const stop = subscribe(publish);
        next()(snapshot([copy, original]));
        await flush();

        expect(firebase.getDoc).not.toHaveBeenCalled();
        expect(publish.mock.calls[0][0][0]).toMatchObject({ id: 'copy', userId: 'author', originalAuthorId: 'author', text: 'Current content' });
        stop();
    });

    it('drops a fully populated repost when its original has been deleted', async () => {
        firebase.getDoc.mockResolvedValue(document('original', null));
        const publish = vi.fn();
        const stop = subscribe(publish);
        next()(snapshot([{ ...copy, userId: 'author', originalAuthorId: 'author' }]));
        await flush();

        expect(publish.mock.calls[0][0]).toEqual([]);
        stop();
    });

    it('discards late hydration results and callbacks after unsubscribe', async () => {
        let resolveOriginal!: (value: ReturnType<typeof document>) => void;
        firebase.getDoc.mockReturnValue(new Promise(resolve => { resolveOriginal = resolve; }));
        const publish = vi.fn();
        const stop = subscribe(publish);
        const deliver = next();
        deliver(snapshot([copy]));
        deliver(snapshot([{ ...original, id: 'newer-original' }]));
        await flush();
        resolveOriginal(document('original', original));
        await flush();

        expect(publish).toHaveBeenCalledTimes(1);
        expect(publish.mock.calls[0][0][0].id).toBe('newer-original');
        stop();
        deliver(snapshot([original]));
        await flush();
        expect(publish).toHaveBeenCalledTimes(1);
    });

    it('treats an already deleted post as success for an authenticated retry', async () => {
        firebase.getDoc.mockResolvedValue(document('original', null));
        await expect(remove('original')).resolves.toBeUndefined();
        expect(firebase.deleteDoc).not.toHaveBeenCalled();
    });

    it('propagates failed writes so the optimistic feed can restore the post', async () => {
        firebase.getDoc.mockResolvedValue(document('original', original));
        firebase.deleteDoc.mockRejectedValue(new Error('permission-denied'));
        await expect(remove('original')).rejects.toThrow('permission-denied');
        expect(firebase.deleteDoc).toHaveBeenCalledTimes(1);
    });

    it('rejects deletion while signed out', async () => {
        mockDb.currentUser = null;
        await expect(remove('original')).rejects.toThrow('Not logged in');
        expect(firebase.getDoc).not.toHaveBeenCalled();
        expect(firebase.deleteDoc).not.toHaveBeenCalled();
    });
});

it('keeps a raw page cursor and hasMore when deleted reposts fill the page', async () => {
    firebase.getDocs.mockResolvedValue(snapshot([copy, { ...copy, id: 'copy-2', createdAt: '2026-09-30T10:00:00.000Z' }]));
    firebase.getDoc.mockResolvedValue(document('original', null));
    const page = await mockDb.getOlderFeedPage(null, { id: 'before', createdAt: '2026-10-03T10:00:00.000Z' }, 2);

    expect(page.reviews).toEqual([]);
    expect(page.reviewCursor).toEqual({ id: 'copy-2', createdAt: '2026-09-30T10:00:00.000Z' });
    expect(page.hasMoreReviews).toBe(true);
    expect(firebase.getDoc).toHaveBeenCalledTimes(1);
});

it('preserves raw live-window metadata when every hydrated repost is missing', async () => {
    firebase.getDoc.mockResolvedValue(document('original', null));
    const publish = vi.fn();
    const stop = mockDb.subscribeToReviews(publish);
    const deliver = firebase.onSnapshot.mock.calls.at(-1)![1] as (value: unknown) => void;
    deliver(snapshot(Array.from({ length: 30 }, (_, index) => ({ ...copy, id: `copy-${index}` }))));
    await flush();

    expect(publish).toHaveBeenCalledWith([], {
        cursor: { id: 'copy-29', createdAt: copy.createdAt }, hasMore: true,
    });
    expect(firebase.getDoc).toHaveBeenCalledTimes(1);
    stop();
});

it('does not let a matching username override another review author’s UID', async () => {
    firebase.getDoc.mockResolvedValue(document('original', { ...original, userId: 'someone-else' }));
    await expect(mockDb.deleteReview('original')).rejects.toThrow('Not authorized');
    expect(firebase.deleteDoc).not.toHaveBeenCalled();
});
