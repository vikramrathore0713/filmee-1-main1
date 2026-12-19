import { beforeEach, describe, expect, it, vi } from 'vitest';

const firebase = vi.hoisted(() => ({
    onSnapshot: vi.fn(() => vi.fn()),
    getDoc: vi.fn(),
    getDocs: vi.fn(),
    deleteDoc: vi.fn(),
    addDoc: vi.fn(),
    setDoc: vi.fn(),
    updateDoc: vi.fn(),
    runTransaction: vi.fn(),
}));

vi.mock('firebase/auth', () => ({
    createUserWithEmailAndPassword: vi.fn(), signInWithEmailAndPassword: vi.fn(),
    signOut: vi.fn(), onAuthStateChanged: vi.fn(() => vi.fn()), updateEmail: vi.fn(),
    sendPasswordResetEmail: vi.fn(), confirmPasswordReset: vi.fn(), verifyPasswordResetCode: vi.fn(),
}));
vi.mock('firebase/firestore', () => {
    const reference = (...parts: unknown[]) => ({ parts, id: String(parts.at(-1)) });
    return {
        collection: reference, doc: (...parts: unknown[]) => parts.length === 1 ? { parts, id: 'new-review' } : reference(...parts), query: reference, where: reference,
        orderBy: reference, limit: reference, startAfter: reference, documentId: () => '__name__',
        getDoc: firebase.getDoc, getDocs: firebase.getDocs, deleteDoc: firebase.deleteDoc,
        onSnapshot: firebase.onSnapshot, setDoc: firebase.setDoc, addDoc: firebase.addDoc, updateDoc: firebase.updateDoc,
        getCountFromServer: vi.fn(), increment: vi.fn(), runTransaction: firebase.runTransaction,
    };
});
vi.mock('../src/firebase', () => ({ auth: {}, db: {}, firebaseApp: {} }));

import { mockDb } from '../mockDb';
import type { Review, User } from '../types';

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
    firebase.onSnapshot.mockReset().mockImplementation(() => vi.fn());
    firebase.getDoc.mockReset();
    firebase.getDocs.mockReset();
    firebase.deleteDoc.mockReset().mockResolvedValue(undefined);
    firebase.addDoc.mockReset().mockResolvedValue({ id: 'new-review' });
    firebase.setDoc.mockReset().mockResolvedValue(undefined);
    firebase.updateDoc.mockReset().mockResolvedValue(undefined);
    firebase.runTransaction.mockReset();
    mockDb.currentUser = { id: 'author', username: 'authorname' } as User;
});

describe('complete profile history', () => {
    it.each(['dialogs', 'reviews'] as const)('loads older %s without composite indexes or a 30-post cutoff', async collection => {
        const posts = Array.from({ length: 67 }, (_, index) => ({
            ...original, id: `post-${index}`, userId: 'reposter', username: 'repostername', userUsername: 'repostername',
            createdAt: new Date(Date.parse('2026-10-01T10:00:00.000Z') - index * 60_000).toISOString(),
        }));
        const legacy = { ...posts[0], id: 'legacy', userId: undefined, createdAt: '2025-01-01T00:00:00.000Z' };
        const undated = { ...legacy, id: 'undated', createdAt: undefined };
        const wrongOwner = { ...legacy, id: 'wrong-owner', userId: 'someone-else' };
        const wrongReposter = { ...copy, id: 'wrong-reposter', retweetedByUserId: 'someone-else' };
        firebase.onSnapshot.mockImplementation((target: any, deliver: any, fail: any) => {
            // Reproduce production: equality+createdAt queries fail without the
            // composite index, while the single-field user queries work.
            if (target.parts.some((part: any) => part.parts?.[0] === 'createdAt')) {
                fail(new Error('The query requires an index'));
            } else {
                const byUid = target.parts.some((part: any) => part.parts?.[0] === 'userId');
                deliver(snapshot(byUid ? [...posts].reverse() : [posts[0], legacy, undated, wrongOwner, wrongReposter]));
            }
            return vi.fn();
        });
        const publish = vi.fn();
        const error = vi.fn();
        const stop = collection === 'dialogs'
            ? mockDb.subscribeToUserDialogs('reposter', 'repostername', publish, error)
            : mockDb.subscribeToUserReviews('reposter', publish, error, 'repostername');
        await flush();
        expect(error).not.toHaveBeenCalled();
        const loaded = publish.mock.calls.at(-1)![0] as Review[];
        expect(loaded).toHaveLength(69);
        expect(new Set(loaded.map(post => post.id)).size).toBe(69);
        expect(loaded[0].id).toBe('post-0');
        expect(loaded.at(-1)!.id).toBe('undated');
        expect(loaded.some(post => post.id === 'post-66')).toBe(true);
        expect(loaded.some(post => post.id === 'wrong-owner' || post.id === 'wrong-reposter')).toBe(false);
        stop();
        expect(firebase.onSnapshot.mock.results.every(result => result.value.mock.calls.length === 1)).toBe(true);
    });

    it.each(['dialogs', 'reviews'] as const)('does not truncate older %s repost Activity', async collection => {
        firebase.getDoc.mockResolvedValue(document('original', original));
        const publish = vi.fn();
        const stop = mockDb.subscribeToLegacyReposts(collection, 'reposter', 'repostername', publish);
        const posts = Array.from({ length: 41 }, (_, index) => ({ ...copy, id: `copy-${index}` }));
        const [byUid, byName] = firebase.onSnapshot.mock.calls;
        (byUid[1] as (value: unknown) => void)(snapshot(posts));
        (byName[1] as (value: unknown) => void)(snapshot([]));
        await flush();
        expect(publish.mock.calls.at(-1)![0]).toHaveLength(41);
        stop();
    });

    it('reads all reviews for a user without requiring the missing composite index', async () => {
        const posts = Array.from({ length: 45 }, (_, index) => ({ ...original, id: `review-${index}` }));
        firebase.getDocs.mockImplementation(async (target: any) => {
            if (target.parts.some((part: any) => part.parts?.[0] === 'createdAt')) throw new Error('The query requires an index');
            return snapshot(posts);
        });
        expect(await mockDb.getUserReviews('author')).toHaveLength(45);
    });
});

describe('profile repost synchronization', () => {
    it.each(['dialogs', 'reviews'] as const)('shows and removes older %s reposts stored under the author UID', async collection => {
        firebase.getDoc.mockResolvedValue(document('original', original));
        const publish = vi.fn();
        const stop = mockDb.subscribeToLegacyReposts(collection, 'reposter', 'repostername', publish);
        const [byUid, byName] = firebase.onSnapshot.mock.calls;
        const oldCopy = { ...copy, userId: 'author', retweetedByUserId: undefined,
            retweetedByUsername: 'repostername' };
        (byUid[1] as (value: unknown) => void)(snapshot([]));
        (byName[1] as (value: unknown) => void)(snapshot([oldCopy]));
        await flush();
        expect(publish.mock.calls.at(-1)![0]).toEqual([expect.objectContaining({
            id: 'copy', isRetweet: true, retweetedByUsername: 'repostername',
        })]);
        (byName[1] as (value: unknown) => void)(snapshot([]));
        await flush();
        expect(publish.mock.calls.at(-1)![0]).toEqual([]);
        stop();
    });

    it('does not restore an undone review repost when older hydration finishes late', async () => {
        let resolveOriginal!: (value: ReturnType<typeof document>) => void;
        firebase.getDoc.mockReturnValue(new Promise(resolve => { resolveOriginal = resolve; }));
        const publish = vi.fn();
        const stop = mockDb.subscribeToUserReviews('reposter', publish);
        const deliver = firebase.onSnapshot.mock.calls.at(-1)![1] as (value: unknown) => void;
        deliver(snapshot([copy]));
        deliver(snapshot([])); // Undo has removed the wrapper.
        await flush();
        expect(publish).toHaveBeenCalledExactlyOnceWith([]);
        resolveOriginal(document('original', original));
        await flush();
        expect(publish).toHaveBeenCalledExactlyOnceWith([]);
        stop();
    });

    it('ignores hydration errors from an older profile snapshot or a closed profile', async () => {
        let rejectOriginal!: (reason: Error) => void;
        firebase.getDoc.mockReturnValue(new Promise((_resolve, reject) => { rejectOriginal = reject; }));
        const publish = vi.fn();
        const error = vi.fn();
        const stop = mockDb.subscribeToUserReviews('reposter', publish, error);
        const deliver = firebase.onSnapshot.mock.calls.at(-1)![1] as (value: unknown) => void;
        deliver(snapshot([copy]));
        deliver(snapshot([]));
        await flush();
        rejectOriginal(new Error('old request failed'));
        await flush();
        expect(error).not.toHaveBeenCalled();
        stop();
        deliver(snapshot([original]));
        await flush();
        expect(publish).toHaveBeenCalledExactlyOnceWith([]);
    });

    it('updates dialog activity after undo, retaining original and legacy own posts', async () => {
        firebase.getDoc.mockResolvedValue(document('original', original));
        const publish = vi.fn();
        const stop = mockDb.subscribeToUserDialogs('reposter', 'repostername', publish);
        const [byId, byUsername] = firebase.onSnapshot.mock.calls;
        const own = { ...original, id: 'own', userId: 'reposter', username: 'repostername' };
        const legacy = { ...own, id: 'legacy', userId: undefined };
        const unrelated = { ...copy, id: 'someone-elses-repost', retweetedByUserId: 'someone-else' };
        const deliverId = byId[1] as (value: unknown) => void;
        const deliverUsername = byUsername[1] as (value: unknown) => void;
        deliverId(snapshot([copy, own]));
        expect(publish).not.toHaveBeenCalled(); // Wait for both existing query scopes.
        deliverUsername(snapshot([own, legacy, unrelated]));
        await flush();
        expect(publish.mock.calls.at(-1)![0].map((post: Review) => post.id)).toEqual(['copy', 'own', 'legacy']);
        deliverId(snapshot([own]));
        await flush();
        expect(publish.mock.calls.at(-1)![0].map((post: Review) => post.id)).toEqual(['own', 'legacy']);
        stop();
        publish.mockClear();
        deliverId(snapshot([copy]));
        deliverUsername(snapshot([copy]));
        expect(publish).not.toHaveBeenCalled();
        expect(firebase.onSnapshot.mock.results.every(result => result.value.mock.calls.length === 1)).toBe(true);
    });

    it('does not restore an undone dialog repost when older original hydration finishes late', async () => {
        let resolveOriginal!: (value: ReturnType<typeof document>) => void;
        firebase.getDoc.mockReturnValue(new Promise(resolve => { resolveOriginal = resolve; }));
        const publish = vi.fn();
        const stop = mockDb.subscribeToUserDialogs('reposter', 'repostername', publish);
        const [byId, byUsername] = firebase.onSnapshot.mock.calls;
        (byId[1] as (value: unknown) => void)(snapshot([copy]));
        (byUsername[1] as (value: unknown) => void)(snapshot([]));
        (byId[1] as (value: unknown) => void)(snapshot([]));
        await flush();
        expect(publish).toHaveBeenCalledExactlyOnceWith([]);
        resolveOriginal(document('original', original));
        await flush();
        expect(publish).toHaveBeenCalledExactlyOnceWith([]);
        stop();
    });

    it.each(['dialogs', 'reviews'] as const)('deleting an own %s original also removes its surviving activity repost copy', async collection => {
        const own = { ...original, userId: 'reposter', username: 'repostername' };
        const publish = vi.fn();
        const stop = collection === 'reviews'
            ? mockDb.subscribeToUserReviews('reposter', publish)
            : mockDb.subscribeToUserDialogs('reposter', 'repostername', publish);
        const [primary, fallback] = firebase.onSnapshot.mock.calls;
        if (fallback) (fallback[1] as (value: unknown) => void)(snapshot([]));
        (primary[1] as (value: unknown) => void)(snapshot([copy, own]));
        await flush();
        expect(publish.mock.calls.at(-1)![0]).toHaveLength(2);
        firebase.getDoc.mockResolvedValue(document('original', null));
        (primary[1] as (value: unknown) => void)(snapshot([copy]));
        await flush();
        expect(publish.mock.calls.at(-1)![0]).toEqual([]);
        stop();
    });

    it('does not publish stale dialog activity after one query has failed', () => {
        const publish = vi.fn();
        const error = vi.fn();
        const stop = mockDb.subscribeToUserDialogs('reposter', 'repostername', publish, error);
        const [byId, byUsername] = firebase.onSnapshot.mock.calls;
        (byId[1] as (value: unknown) => void)(snapshot([copy]));
        (byUsername[2] as (error: Error) => void)(new Error('offline'));
        (byId[1] as (value: unknown) => void)(snapshot([]));
        expect(publish).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalledTimes(1);
        stop();
        (byId[2] as (error: Error) => void)(new Error('closed'));
        expect(error).toHaveBeenCalledTimes(1);
    });

    it('discards pending review hydration after a terminal subscription error', async () => {
        let resolveOriginal!: (value: ReturnType<typeof document>) => void;
        firebase.getDoc.mockReturnValue(new Promise(resolve => { resolveOriginal = resolve; }));
        const publish = vi.fn();
        const error = vi.fn();
        const stop = mockDb.subscribeToUserReviews('reposter', publish, error);
        const subscription = firebase.onSnapshot.mock.calls.at(-1)!;
        (subscription[1] as (value: unknown) => void)(snapshot([copy]));
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        (subscription[2] as (error: Error) => void)(new Error('offline'));
        resolveOriginal(document('original', original));
        await flush();
        expect(publish).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalledTimes(1);
        stop();
    });
});

describe('profile movie interests', () => {
    it('updates a retained profile after an interest is added and removed', () => {
        const publish = vi.fn();
        const stop = mockDb.subscribeToUserMovieInterests('reposter', publish);
        const deliver = firebase.onSnapshot.mock.calls.at(-1)![1] as (value: unknown) => void;
        deliver(snapshot([]));
        deliver(snapshot([{ id: 'reposter_film_interest', userId: 'reposter', movieId: 'film',
            status: 'interested', dateAdded: '2026-10-06T12:00:00.000Z',
            movie: { id: 'film', title: 'Future Film', release_date: '2999-10-15' } }]));
        expect(publish.mock.calls.at(-1)![0]).toEqual([expect.objectContaining({ movieId: 'film' })]);
        deliver(snapshot([]));
        expect(publish.mock.calls.at(-1)![0]).toEqual([]);
        stop();
    });
});

describe.each(['dialogs', 'reviews'] as const)('%s existing repost writes', collection => {
    const toggle = (id: string, enabled: boolean) => collection === 'reviews'
        ? mockDb.toggleReviewRepost(id, enabled) : mockDb.toggleDialogRepost(id, enabled);

    it.each(['author', 'another-author'])('undo removes only wrappers, keeping the %s original and other reposters', async authorId => {
        const post = { ...original, userId: authorId, repostedBy: ['author', 'another-reposter'], reposts: 2 };
        const selected = { ...copy, originalId: 'original', retweetedByUserId: 'author' };
        firebase.getDoc.mockResolvedValue(document('selected-copy', selected));
        const legacyRef = { id: 'legacy-copy' };
        firebase.getDocs.mockResolvedValue({ docs: [
            { id: 'original_author', ref: { id: 'original_author' }, data: () => selected },
            { id: 'legacy-copy', ref: legacyRef, data: () => ({ ...selected, retweetedByUserId: undefined, retweetedByUsername: 'authorname' }) },
            { id: 'other-copy', ref: { id: 'other-copy' }, data: () => ({ ...selected, retweetedByUserId: 'another-reposter' }) },
        ] });
        const transaction = {
            get: vi.fn(async (ref: { id: string }) => document(ref.id, ref.id === 'original' ? post : selected)),
            update: vi.fn(), delete: vi.fn(), set: vi.fn(),
        };
        firebase.runTransaction.mockImplementation(async (_db, operation) => operation(transaction));

        await toggle('selected-copy', false);
        expect(transaction.update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 'original' }), {
            repostedBy: ['another-reposter'], reposts: 1,
        });
        expect(transaction.delete.mock.calls.map(([ref]) => ref.id)).toEqual(['original_author', 'legacy-copy']);
        expect(transaction.set).not.toHaveBeenCalled();
        expect(firebase.addDoc).not.toHaveBeenCalled();
    });

    it('propagates a rejected undo so the UI can keep the repost and offer retry', async () => {
        const changed = vi.fn();
        window.addEventListener('filmee:repost-updated', changed);
        firebase.getDoc.mockResolvedValue(document('original', original));
        firebase.getDocs.mockResolvedValue({ docs: [] });
        firebase.runTransaction.mockRejectedValue(new Error('permission-denied'));
        await expect(toggle('original', false)).rejects.toThrow('permission-denied');
        expect(changed).not.toHaveBeenCalled();
        window.removeEventListener('filmee:repost-updated', changed);
    });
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

    it('publishes ready originals before an unrelated repost lookup completes', async () => {
        let resolveOriginal!: (value: ReturnType<typeof document>) => void;
        firebase.getDoc.mockReturnValue(new Promise(resolve => { resolveOriginal = resolve; }));
        const publish = vi.fn();
        const stop = subscribe(publish);
        const pendingCopy = { ...copy, originalId: 'older-original' };
        next()(snapshot([original, pendingCopy]));
        expect(publish.mock.calls[0][0]).toEqual([original]);
        expect(publish.mock.calls[0][1]).toMatchObject({ hydrating: true, cursor: { id: 'copy', createdAt: copy.createdAt } });
        resolveOriginal(document('older-original', { ...original, id: 'older-original' }));
        await flush();
        expect(publish.mock.calls.at(-1)![0]).toHaveLength(2);
        expect(publish.mock.calls.at(-1)![0][1]).toMatchObject({ id:'copy', userId:'author', text:'Current content' });
        expect(publish.mock.calls.at(-1)![1].hydrating).toBeUndefined();
        stop();
    });

    it('does not suppress ready originals when a secondary lookup fails', async () => {
        firebase.getDoc.mockRejectedValue(new Error('Unavailable'));
        const publish = vi.fn(), fail = vi.fn();
        const stop = collection === 'reviews' ? mockDb.subscribeToReviews(publish, fail) : mockDb.subscribeToDialogs(publish, fail);
        next()(snapshot([original, { ...copy, originalId:'older-original' }]));
        await flush();
        expect(publish.mock.calls[0][0]).toEqual([original]);
        expect(fail).toHaveBeenCalledOnce();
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

describe('review rating persistence', () => {
    it('writes a single half-star value and its method on create', async () => {
        const review = await mockDb.addReview({ movieId: 'king', movieTitle: 'King', moviePoster: '', text: 'A thoughtful take.',
            rating: 4.5, ratingMode: 'stars', userId: '', userDisplayName: 'Author', userUsername: 'authorname' });
        expect(firebase.setDoc).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ rating: 4.5, ratingMode: 'stars' }));
        expect(review).toMatchObject({ id: 'new-review', rating: 4.5, ratingMode: 'stars' });
    });

    it('replaces a star method with a reaction in the same atomic update', async () => {
        firebase.getDoc.mockResolvedValue(document('original', { ...original, rating: 3, ratingMode: 'stars' }));
        await mockDb.updateReview('original', 'Edited take', 3, undefined, undefined, false, 'reaction');
        expect(firebase.updateDoc).toHaveBeenCalledWith(expect.anything(), { text: 'Edited take', rating: 3, ratingMode: 'reaction', isSpoiler: false });
    });

    it('rejects invalid increments before writing a review', async () => {
        await expect(mockDb.addReview({ rating: 3.25, ratingMode: 'stars' } as Review)).rejects.toThrow('valid review rating');
        expect(firebase.setDoc).not.toHaveBeenCalled();
        firebase.getDoc.mockResolvedValue(document('original', original));
        await expect(mockDb.updateReview('original', 'Take', 5, undefined, undefined, false, 'reaction')).rejects.toThrow('valid review rating');
        expect(firebase.updateDoc).not.toHaveBeenCalled();
    });

    it('uses the current original rating method when hydrating a stale repost', async () => {
        const current = { ...original, rating: 3.5, ratingMode: 'stars' };
        firebase.getDoc.mockResolvedValue(document('original', current));
        const publish = vi.fn();
        const stop = mockDb.subscribeToReviews(publish);
        const deliver = firebase.onSnapshot.mock.calls.at(-1)![1] as (value: unknown) => void;
        deliver(snapshot([{ ...copy, rating: 3, ratingMode: 'reaction' }]));
        await flush();
        expect(publish.mock.calls[0][0][0]).toMatchObject({ rating: 3.5, ratingMode: 'stars' });
        stop();
    });

    it('counts star reviews without misclassifying them as reaction votes in analytics', async () => {
        mockDb.currentUser = { id: 'author', username: 'authorname', isAdmin: true } as User;
        firebase.getDocs.mockResolvedValue(snapshot([
            { ...original, movieId: 'king', rating: 3, ratingMode: 'stars' },
            { ...original, id: 'reaction', movieId: 'king', rating: 3 },
        ]));
        const result = await mockDb.getTopReviewedMovies(new Date('2026-10-01'), new Date('2026-10-02'));
        expect(result[0]).toMatchObject({ reviewCount: 2, ratingBreakdown: { terrible: 0, oneTimeWatch: 0, recommended: 1, thisIsCinema: 0 } });
    });
});

describe('review save latency and permissions', () => {
    it.each(['harry-session', 'prem007-session'])('starts an edit without any network reads for %s', async userId => {
        mockDb.currentUser = { id: userId, username: userId } as User;
        const base = { ...original, userId, rating: 3, ratingMode: 'stars' } as Review;
        let acknowledge!: () => void;
        firebase.updateDoc.mockReturnValue(new Promise<void>(resolve => { acknowledge = resolve; }));
        const queued = vi.fn();
        const finished = vi.fn();
        const save = mockDb.updateReview(base.id, 'Edited immediately', 4.5, undefined, 'movie', false, 'stars', {
            existingReview: base, onQueued: queued,
        }).then(finished);
        expect(firebase.getDoc).not.toHaveBeenCalled();
        expect(firebase.updateDoc).toHaveBeenCalledOnce();
        expect(queued).toHaveBeenCalledWith(expect.objectContaining({ id: base.id, text: 'Edited immediately', rating: 4.5 }));
        expect(finished).not.toHaveBeenCalled();
        acknowledge();
        await save;
        expect(finished).toHaveBeenCalledOnce();
        expect(firebase.getDoc).not.toHaveBeenCalled();
    });

    it('uses only one read when no edit snapshot is supplied', async () => {
        firebase.getDoc.mockResolvedValue(document('original', original));
        const saved = await mockDb.updateReview('original', 'New take', 3);
        expect(firebase.getDoc).toHaveBeenCalledOnce();
        expect(saved).toMatchObject({ id: 'original', text: 'New take', rating: 3 });
    });

    it('preserves legacy ownership and rejects a mismatched UID even with a supplied snapshot', async () => {
        const legacy = { ...original, userId: undefined } as unknown as Review;
        await mockDb.updateReview('original', 'Legacy edit', 3, undefined, undefined, undefined, undefined, { existingReview: legacy });
        expect(firebase.updateDoc).toHaveBeenCalledOnce();
        await expect(mockDb.updateReview('original', 'Wrong owner', 3, undefined, undefined, undefined, undefined,
            { existingReview: { ...legacy, userId: 'another-user' } })).rejects.toThrow('Not authorized');
        expect(firebase.updateDoc).toHaveBeenCalledOnce();
    });

    it('allocates a create ID locally but announces posting only after server confirmation', async () => {
        let acknowledge!: () => void;
        firebase.setDoc.mockReturnValue(new Promise<void>(resolve => { acknowledge = resolve; }));
        const queued = vi.fn();
        const posted = vi.fn();
        window.addEventListener('filmee:review-posted', posted);
        try {
            const save = mockDb.addReview({ movieId: 'king', movieTitle: 'King', moviePoster: '', text: 'My take',
                rating: 4, userId: '', userDisplayName: '', userUsername: '' }, { onQueued: queued });
            expect(queued).toHaveBeenCalledWith(expect.objectContaining({ id: 'new-review', text: 'My take' }));
            expect(posted).not.toHaveBeenCalled();
            expect(firebase.getDoc).not.toHaveBeenCalled();
            acknowledge();
            await save;
            expect(posted).toHaveBeenCalledOnce();
        } finally { window.removeEventListener('filmee:review-posted', posted); }
    });
});
