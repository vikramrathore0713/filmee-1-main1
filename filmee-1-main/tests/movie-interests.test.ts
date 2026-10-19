import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MovieInterest, User } from '../types';

const firebase = vi.hoisted(() => ({
    getDoc: vi.fn(), getDocs: vi.fn(), setDoc: vi.fn(), deleteDoc: vi.fn(), onSnapshot: vi.fn(),
    predictionCounts: vi.fn(),
}));

vi.mock('firebase/auth', () => ({
    createUserWithEmailAndPassword: vi.fn(), signInWithEmailAndPassword: vi.fn(), signOut: vi.fn(),
    onAuthStateChanged: vi.fn(() => vi.fn()), updateEmail: vi.fn(), sendPasswordResetEmail: vi.fn(),
    confirmPasswordReset: vi.fn(), verifyPasswordResetCode: vi.fn(),
}));
vi.mock('firebase/firestore', () => {
    const reference = (...parts: unknown[]) => ({ parts });
    return {
        collection: reference, doc: reference, query: reference, where: reference, orderBy: reference,
        limit: reference, startAfter: reference, documentId: () => '__name__',
        addDoc: vi.fn(), updateDoc: vi.fn(), getCountFromServer: vi.fn(), increment: vi.fn(), runTransaction: vi.fn(),
        ...firebase,
    };
});
vi.mock('../src/firebase', () => ({ auth: {}, db: {}, firebaseApp: {} }));
vi.mock('../services/predictionInterestCounts', () => ({ predictionInterestCounts: firebase.predictionCounts }));

import { mockDb } from '../mockDb';
import { subscribeMovieInterests } from '../services/movieInterestSubscription';

const document = (id: string, data: Record<string, unknown> | null) => ({
    id, ref: { id }, exists: () => data !== null, data: () => data,
});

const profileInterests = { docs: [
    document('farther', { userId: 'viewer', movieId: '99', status: 'interested', dateAdded: '2026-03-01T20:00:00Z', movie: { id: '99', title: 'Farther', release_date: '2999-05-01' } }),
    document('nearer', { userId: 'viewer', movieId: '42', status: 'interested', dateAdded: '2026-01-01T10:00:00Z', movie: { id: '42', title: 'Nearer', release_date: '2998-12-31' } }),
    document('middle', { userId: 'viewer', movieId: '43', status: 'interested', dateAdded: '2026-03-01T22:00:00Z', movie: { id: '43', title: 'Middle', release_date: '2999-03-01' } }),
    document('library', { userId: 'viewer', movieId: '1', status: 'watchlist', movie: { id: '1', title: 'Library', release_date: '2998-11-01' } }),
    document('released', { userId: 'viewer', movieId: '2', status: 'interested', movie: { id: '2', title: 'Released', release_date: '2020-01-01' } }),
    document('undated', { userId: 'viewer', movieId: '3', status: 'interested', movie: { id: '3', title: 'TBA' } }),
    document('invalid', { userId: 'viewer', movieId: '4', status: 'interested', movie: { id: '4', title: 'Invalid date', release_date: '2999-02-30' } }),
] };

describe('movie interests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockDb.currentUser = { id: 'viewer', username: 'viewer', displayName: 'Viewer' } as User;
        firebase.setDoc.mockResolvedValue(undefined);
        firebase.deleteDoc.mockResolvedValue(undefined);
        firebase.onSnapshot.mockReturnValue(vi.fn());
        firebase.predictionCounts.mockResolvedValue({});
    });

    it('stores a separate interest without replacing watched or watchlist state', async () => {
        firebase.getDoc.mockResolvedValue(document('viewer_42_interest', null));

        await expect(mockDb.setMovieInterest({
            id: '42', title: 'Future Film', year: 2027, poster: '/poster.jpg', backdrop: '/backdrop.jpg',
            release_date: '2027-03-19', media_type: 'movie',
        }, true)).resolves.toBeUndefined();
        expect(firebase.getDoc).not.toHaveBeenCalled();

        expect(firebase.setDoc).toHaveBeenCalledWith(
            expect.objectContaining({ parts: [{}, 'user_movies', 'viewer_42_interest'] }),
            expect.objectContaining({
                userId: 'viewer', movieId: '42', status: 'interested',
                movie: expect.objectContaining({ title: 'Future Film', backdrop: '/backdrop.jpg', release_date: '2027-03-19' }),
            }),
        );
    });

    it('queues add and remove writes immediately while server confirmation is pending', async () => {
        const movie = { id: '42', title: 'Future Film', year: 2027, poster: '/poster.jpg' };
        firebase.setDoc.mockReturnValue(new Promise(() => undefined));
        firebase.deleteDoc.mockReturnValue(new Promise(() => undefined));

        void mockDb.setMovieInterest(movie, true);
        void mockDb.setMovieInterest(movie, false);

        expect(firebase.setDoc).toHaveBeenCalledTimes(1);
        expect(firebase.deleteDoc).toHaveBeenCalledWith(expect.objectContaining({
            parts: [{}, 'user_movies', 'viewer_42_interest'],
        }));
        expect(firebase.getDoc).not.toHaveBeenCalled();
    });

    it('uses the requested state even if the same action is repeated', async () => {
        const movie = { id: '42', title: 'Future Film', year: 2027, poster: '/poster.jpg' };
        await mockDb.setMovieInterest(movie, true);
        await mockDb.setMovieInterest(movie, true);
        await mockDb.setMovieInterest(movie, false);
        await mockDb.setMovieInterest(movie, false);
        expect(firebase.setDoc).toHaveBeenCalledTimes(2);
        expect(firebase.deleteDoc).toHaveBeenCalledTimes(2);
        expect(firebase.getDoc).not.toHaveBeenCalled();
    });

    it('repeated and concurrent adds write a single user/movie relationship and count that user once', async () => {
        const records = new Map<string, Record<string, unknown>>();
        firebase.setDoc.mockImplementation(async (ref, data) => { records.set(ref.parts.at(-1), data); });
        firebase.getDocs.mockImplementation(async () => ({ docs: [...records].map(([id, data]) => document(id, data)) }));
        const movie = { id: '42', title: 'Future Film', releasePending: true };
        await Promise.all([mockDb.setMovieInterest(movie, true), mockDb.setMovieInterest(movie, true)]);
        expect([...records.keys()]).toEqual(['viewer_42_interest']);
        expect(await mockDb.getMovieInterestCounts(['42'])).toEqual({ '42': 1 });
    });

    it('counts each interested user once and ignores library entries', async () => {
        firebase.getDocs.mockResolvedValue({ docs: [
            document('a', { userId: 'u1', movieId: '42', status: 'interested' }),
            document('duplicate', { userId: 'u1', movieId: '42', status: 'interested' }),
            document('b', { userId: 'u2', movieId: '42', status: 'watchlist' }),
            document('c', { userId: 'u3', movieId: '99', status: 'interested' }),
        ] });

        await expect(mockDb.getMovieInterestCounts(['42', '99'])).resolves.toEqual({ '42': 1, '99': 1 });
    });

    it('streams the same canonical relationship publicly, deduplicates users and tracks the viewer selection', async () => {
        const publish = vi.fn(), stopListener = vi.fn();
        firebase.onSnapshot.mockReturnValue(stopListener);
        const stop = subscribeMovieInterests(['42', '42', '99'], 'viewer', publish, vi.fn());
        expect(firebase.onSnapshot).toHaveBeenCalledTimes(1);
        const deliver = firebase.onSnapshot.mock.lastCall![2];
        deliver({ docs: [], metadata: { fromCache: true } });
        expect(publish).not.toHaveBeenCalled();
        const docs = [
            document('viewer_42_interest', { userId: 'viewer', movieId: '42', status: 'interested' }),
            document('legacy-duplicate', { userId: 'viewer', movieId: '42', status: 'interested' }),
            document('other_42_interest', { userId: 'other', movieId: '42', status: 'interested' }),
            document('viewer_99', { userId: 'viewer', movieId: '99', status: 'watchlist' }),
        ];
        deliver({ docs });
        await Promise.resolve();
        expect(publish).toHaveBeenLastCalledWith({ '42': { count: 2, interested: true, predictionCount: 0 }, '99': { count: 0, interested: false, predictionCount: 0 } });
        // Removal from details is reflected by every subscriber, without a count database.
        deliver({ docs: [docs[2]] });
        expect(publish).toHaveBeenLastCalledWith({ '42': { count: 1, interested: false, predictionCount: 0 }, '99': { count: 0, interested: false, predictionCount: 0 } });
        stop(); expect(stopListener).toHaveBeenCalledOnce();
        subscribeMovieInterests(['42'], undefined, publish, vi.fn());
        firebase.onSnapshot.mock.lastCall![2]({ docs: [docs[2]] });
        await Promise.resolve();
        expect(publish).toHaveBeenLastCalledWith({ '42': { count: 1, interested: false, predictionCount: 0 } });
    });

    it('chunks live public reads at Firestore’s 30-ID limit and waits for every chunk before ranking', async () => {
        const publish = vi.fn(), fail = vi.fn();
        const stop = subscribeMovieInterests(Array.from({ length: 31 }, (_, i) => String(i + 1)), undefined, publish, fail);
        expect(firebase.onSnapshot).toHaveBeenCalledTimes(2);
        firebase.onSnapshot.mock.calls[0][2]({ docs: [] });
        expect(publish).not.toHaveBeenCalled();
        firebase.onSnapshot.mock.calls[1][2]({ docs: [] });
        await Promise.resolve();
        expect(Object.keys(publish.mock.lastCall![0])).toHaveLength(31);
        const error = new Error('offline'); firebase.onSnapshot.mock.calls[1][3](error);
        expect(fail).toHaveBeenCalledWith(error); stop();
    });

    it('adds only the public prediction count and still requires a separate manual interest relationship', async () => {
        firebase.predictionCounts.mockResolvedValue({ '42': 3 });
        firebase.getDocs.mockResolvedValue({ docs: [document('other_42_interest', { userId: 'other', movieId: '42', status: 'interested' })] });
        firebase.getDoc.mockResolvedValue(document('viewer_42_interest', null));
        expect(await mockDb.getMovieInterestState('42')).toEqual({ count: 4, interested: false });
        const publish = vi.fn(); const stop = subscribeMovieInterests(['42'], 'viewer', publish, vi.fn());
        const deliver = firebase.onSnapshot.mock.lastCall![2];
        deliver({ docs: [document('other_42_interest', { userId: 'other', movieId: '42', status: 'interested' })] });
        await Promise.resolve();
        expect(publish).toHaveBeenLastCalledWith({ '42': { count: 4, interested: false, predictionCount: 3 } });
        deliver({ docs: [
            document('other_42_interest', { userId: 'other', movieId: '42', status: 'interested' }),
            document('viewer_42_interest', { userId: 'viewer', movieId: '42', status: 'interested' }),
        ] });
        expect(publish).toHaveBeenLastCalledWith({ '42': { count: 5, interested: true, predictionCount: 3 } });
        expect(firebase.setDoc).not.toHaveBeenCalled(); stop();
    });

    it('refreshes prediction totals without selecting the manual button and retains the last count on failure', async () => {
        vi.useFakeTimers();
        firebase.predictionCounts.mockResolvedValueOnce({ '42': 2 }).mockResolvedValueOnce({ '42': 4 })
            .mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ '42': 0 });
        const publish = vi.fn(), fail = vi.fn();
        const stop = subscribeMovieInterests(['42'], 'viewer', publish, fail);
        try {
            firebase.onSnapshot.mock.lastCall![2]({ docs: [] });
            await Promise.resolve();
            expect(publish).toHaveBeenLastCalledWith({ '42': { count: 2, interested: false, predictionCount: 2 } });
            await vi.advanceTimersByTimeAsync(5000);
            expect(publish).toHaveBeenLastCalledWith({ '42': { count: 4, interested: false, predictionCount: 4 } });
            await vi.advanceTimersByTimeAsync(5000);
            expect(fail).toHaveBeenCalledOnce();
            expect(publish).toHaveBeenLastCalledWith({ '42': { count: 4, interested: false, predictionCount: 4 } });
            await vi.advanceTimersByTimeAsync(5000);
            expect(publish).toHaveBeenLastCalledWith({ '42': { count: 0, interested: false, predictionCount: 0 } });
            expect(firebase.setDoc).not.toHaveBeenCalled();
        } finally { stop(); vi.useRealTimers(); }
    });

    it('returns upcoming profile interests nearest release first regardless of the added day or time', async () => {
        firebase.getDocs.mockResolvedValue(profileInterests);

        expect((await mockDb.getUserMovieInterests('viewer')).map(item => item.movie.title)).toEqual(['Nearer', 'Middle', 'Farther']);
    });

    it('persists and displays explicitly undated upcoming interests after dated ones in reads and live updates', async () => {
        await mockDb.setMovieInterest({ id: 'pending', title: 'Still in production', releasePending: true, media_type: 'movie' }, true);
        expect(firebase.setDoc).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
            movie: expect.objectContaining({ release_date: '', releasePending: true }),
        }));
        const snapshot = { docs: [...profileInterests.docs,
            document('pending', { status: 'interested', movie: { id: 'pending', title: 'Still in production', releasePending: true } }),
        ] };
        firebase.getDocs.mockResolvedValue(snapshot);
        expect((await mockDb.getUserMovieInterests('viewer')).map(item => item.movie.title))
            .toEqual(['Nearer', 'Middle', 'Farther', 'Still in production']);
        const publish = vi.fn();
        mockDb.subscribeToUserMovieInterests('viewer', publish);
        firebase.onSnapshot.mock.calls.at(-1)![1](snapshot);
        expect(publish.mock.lastCall![0].map((item: MovieInterest) => item.movie.title))
            .toEqual(['Nearer', 'Middle', 'Farther', 'Still in production']);
    });

    it('keeps live profile interests in release order when dates change', () => {
        const publish = vi.fn();
        const stop = mockDb.subscribeToUserMovieInterests('viewer', publish);
        const deliver = firebase.onSnapshot.mock.calls.at(-1)![1] as (snapshot: typeof profileInterests) => void;

        deliver(profileInterests);
        expect(publish.mock.lastCall![0].map((item: MovieInterest) => item.movie.title)).toEqual(['Nearer', 'Middle', 'Farther']);

        deliver({ docs: profileInterests.docs.map(item => item.id === 'farther'
            ? document(item.id, { ...item.data(), movie: { ...item.data()!.movie as object, release_date: '2998-11-01' } })
            : item) });
        expect(publish.mock.lastCall![0].map((item: MovieInterest) => item.movie.title)).toEqual(['Farther', 'Nearer', 'Middle']);
        stop();
    });
});
