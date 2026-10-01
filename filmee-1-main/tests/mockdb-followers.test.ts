import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readProfileStatsCache, writeProfileStatsCache } from '../utils/profileStats';

const firebaseMocks = vi.hoisted(() => ({
    onAuthStateChanged: vi.fn(() => vi.fn()),
    onSnapshot: vi.fn(() => vi.fn()),
    getDocs: vi.fn(),
    getCountFromServer: vi.fn(),
}));

vi.mock('firebase/auth', () => ({
    createUserWithEmailAndPassword: vi.fn(),
    signInWithEmailAndPassword: vi.fn(),
    signOut: vi.fn(),
    onAuthStateChanged: firebaseMocks.onAuthStateChanged,
    updateEmail: vi.fn(),
    sendPasswordResetEmail: vi.fn(),
    confirmPasswordReset: vi.fn(),
    verifyPasswordResetCode: vi.fn(),
}));

vi.mock('firebase/firestore', () => {
    const makeReference = (...parts: unknown[]) => ({ parts });
    return {
        collection: vi.fn(makeReference),
        doc: vi.fn(makeReference),
        getDoc: vi.fn(),
        getDocs: firebaseMocks.getDocs,
        setDoc: vi.fn(),
        addDoc: vi.fn(),
        updateDoc: vi.fn(),
        deleteDoc: vi.fn(),
        query: vi.fn(makeReference),
        where: vi.fn(makeReference),
        orderBy: vi.fn(makeReference),
        limit: vi.fn(makeReference),
        startAfter: vi.fn(makeReference),
        documentId: vi.fn(() => '__name__'),
        onSnapshot: firebaseMocks.onSnapshot,
        getCountFromServer: firebaseMocks.getCountFromServer,
        increment: vi.fn((value: number) => value),
        runTransaction: vi.fn(),
    };
});

vi.mock('../src/firebase', () => ({
    auth: {},
    db: {},
    firebaseApp: {},
}));

import { mockDb } from '../mockDb';

describe('follower count subscription', () => {
    beforeEach(() => {
        window.localStorage.clear();
        firebaseMocks.onSnapshot.mockClear();
        firebaseMocks.onSnapshot.mockReturnValue(vi.fn());
        firebaseMocks.getDocs.mockReset();
        firebaseMocks.getCountFromServer.mockReset();
    });

    it('receives the metadata acknowledgement after a pending unfollow', async () => {
        writeProfileStatsCache(window.localStorage, 'user-1', { followersCount: 5 });
        const callback = vi.fn();

        mockDb.subscribeToFollowers('user-1', callback);

        expect(firebaseMocks.onSnapshot).toHaveBeenCalledOnce();
        const [, options, next] = firebaseMocks.onSnapshot.mock.calls[0] as unknown as [
            unknown,
            { includeMetadataChanges?: boolean },
            (snapshot: unknown) => Promise<void>,
        ];
        expect(options).toEqual({ includeMetadataChanges: true });

        await next({
            docs: [],
            size: 4,
            metadata: { fromCache: false, hasPendingWrites: true },
        });
        expect(callback).toHaveBeenLastCalledWith(5, [], true);
        expect(readProfileStatsCache(window.localStorage, 'user-1').followersCount).toBe(5);

        await next({
            docs: [],
            size: 4,
            metadata: { fromCache: false, hasPendingWrites: false },
        });
        expect(callback).toHaveBeenLastCalledWith(4, [], true);
        expect(readProfileStatsCache(window.localStorage, 'user-1').followersCount).toBe(4);
    });

    it('keeps signed-out public activity complete without reading protected follow edges', async () => {
        firebaseMocks.getDocs.mockResolvedValue({
            docs: [],
            empty: true,
            size: 0,
            metadata: { fromCache: false, hasPendingWrites: false },
        });
        mockDb.currentUser = null;

        await expect(mockDb.getUserStats('public-user', 'user-1')).resolves.toEqual({
            dialogsCount: 0,
            watchedCount: 0,
            watchlistCount: 0,
            reviewsCount: 0,
            followersCount: null,
            isPartial: false,
        });
        expect(firebaseMocks.getCountFromServer).not.toHaveBeenCalled();
        expect(firebaseMocks.getDocs).toHaveBeenCalledTimes(5);
    });
});


describe('live profile totals', () => {
    beforeEach(() => {
        localStorage.clear();
        mockDb.currentUser = null;
        firebaseMocks.onSnapshot.mockClear();
    });

    const snapshot = (count: number, fromCache = false) => ({
        docs: Array.from({ length: count }, (_, index) => ({
            id: String(index), data: () => ({ userId: 'user-1', username: 'avery', movieId: String(index) }),
        })),
        metadata: { fromCache, hasPendingWrites: false },
    });
    const deliver = (index: number, value: unknown) => {
        const next = firebaseMocks.onSnapshot.mock.calls[index][2] as (value: unknown) => void;
        next(value);
    };

    it('shows cached totals immediately, publishes independent fields, and recovers in place', () => {
        writeProfileStatsCache(localStorage, 'user-1', { reviewsCount: 40, dialogsCount: 0, watchedCount: 40 });
        const publish = vi.fn();
        const stop = mockDb.subscribeToUserStats('avery', 'user-1', publish);
        expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ reviewsCount: 40, watchedCount: 40 }));
        expect(firebaseMocks.onSnapshot).toHaveBeenCalledTimes(5);
        deliver(3, snapshot(8, true));
        expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ reviewsCount: 40, watchedCount: 40, isPartial: true }));
        deliver(4, snapshot(12));
        expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ watchlistCount: 12 }));
        deliver(0, snapshot(0));
        deliver(1, snapshot(0));
        deliver(2, snapshot(0));
        deliver(3, snapshot(40));
        expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ reviewsCount: 40, watchedCount: 40, isPartial: false }));
        // A server-confirmed deletion can lower the count; an offline subset cannot.
        deliver(3, snapshot(39));
        expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ reviewsCount: 39, watchedCount: 39 }));
        stop();
        const calls = publish.mock.calls.length;
        deliver(3, snapshot(0));
        expect(publish).toHaveBeenCalledTimes(calls);
    });

    it('keeps follower totals owned by their live listener when other snapshots arrive', () => {
        writeProfileStatsCache(localStorage, 'user-1', { followersCount: 18 });
        const publish = vi.fn();
        const stop = mockDb.subscribeToUserStats('avery', 'user-1', publish);
        writeProfileStatsCache(localStorage, 'user-1', { followersCount: 19 });
        deliver(4, snapshot(4));
        expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ followersCount: null }));
        expect(readProfileStatsCache(localStorage, 'user-1').followersCount).toBe(19);
        stop();
    });
});
