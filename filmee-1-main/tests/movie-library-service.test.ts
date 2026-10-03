import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Movie, UserMovie } from '../types';

const firebase = vi.hoisted(() => ({
    getDocs: vi.fn(), onSnapshot: vi.fn(), where: vi.fn((...parts: unknown[]) => ({ parts })), commit: vi.fn(), batches: [] as { set: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> }[],
}));
vi.mock('../src/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
    collection: (...parts: unknown[]) => ({ parts }),
    doc: (_db: unknown, _collection: string, id: string) => ({ id }),
    query: (...parts: unknown[]) => ({ parts }),
    where: firebase.where,
    getDocs: firebase.getDocs, onSnapshot: firebase.onSnapshot,
    writeBatch: () => {
        const batch = { set: vi.fn(), delete: vi.fn(), commit: firebase.commit };
        firebase.batches.push(batch);
        return batch;
    },
}));

const movie: Movie = { id: '42', title: 'Saved Film', year: 2026, poster: '/poster.png' };
const document = (id: string, status = 'watchlist', userId = 'viewer') => ({
    id, ref: { id }, data: () => ({ userId, movieId: '42', status, movie, dateAdded: '2026-10-02' }),
});
const snapshot = (...docs: ReturnType<typeof document>[]) => ({ docs });
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

describe('watched and watchlist saves', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.clearAllMocks();
        firebase.batches.length = 0;
        firebase.getDocs.mockResolvedValue(snapshot());
        firebase.commit.mockResolvedValue(undefined);
        firebase.onSnapshot.mockImplementation((_query, callback) => { callback(snapshot()); return vi.fn(); });
    });

    it('distinguishes a pending initial library from a loaded empty one and reuses snapshots on return', async () => {
        let emit!: (value: ReturnType<typeof snapshot>) => void;
        firebase.onSnapshot.mockImplementation((_query, callback) => { emit = callback; return vi.fn(); });
        const library = await import('../services/movieLibraryService');
        const first = vi.fn();
        const stop = library.subscribeToLibraryMovies('viewer', 'watchlist', first);
        expect(first).toHaveBeenLastCalledWith([], false);
        emit(snapshot(document('viewer_42')));
        expect(first).toHaveBeenLastCalledWith([expect.objectContaining({ movieId: '42' })], true);
        stop();
        const returned = vi.fn();
        const stopReturned = library.subscribeToLibraryMovies('viewer', 'watchlist', returned);
        expect(returned).toHaveBeenLastCalledWith([expect.objectContaining({ movieId: '42' })], true);
        emit(snapshot());
        expect(returned).toHaveBeenLastCalledWith([], true);
        stopReturned();
    });

    it('switches status atomically without deleting the canonical record or an interest', async () => {
        firebase.getDocs.mockResolvedValue(snapshot(document('viewer_42'), document('legacy'), document('viewer_42_interest', 'interested')));
        const library = await import('../services/movieLibraryService');
        expect(await library.getLibraryStatus('viewer', '42')).toBe('watchlist');
        await library.setLibraryStatus('viewer', movie, 'watched');
        expect(firebase.getDocs).toHaveBeenCalledTimes(1);
        expect(firebase.batches[0].set).toHaveBeenCalledWith({ id: 'viewer_42' }, expect.objectContaining({ status: 'watched' }));
        expect(firebase.batches[0].delete.mock.calls).toEqual([[{ id: 'legacy' }]]);
        expect(firebase.commit).toHaveBeenCalledTimes(1);
    });

    it('shares an in-flight status lookup across remounts and the first save', async () => {
        let resolve!: (value: ReturnType<typeof snapshot>) => void;
        firebase.getDocs.mockReturnValue(new Promise(r => { resolve = r; }));
        const library = await import('../services/movieLibraryService');
        const first = library.getLibraryStatus('viewer', '42');
        const second = library.getLibraryStatus('viewer', '42');
        const save = library.setLibraryStatus('viewer', movie, 'watched');
        expect(firebase.getDocs).toHaveBeenCalledTimes(1);
        resolve(snapshot(document('viewer_42')));
        await Promise.all([first, second, save]);
        expect(firebase.getDocs).toHaveBeenCalledTimes(1);
        expect(firebase.batches[0].delete).not.toHaveBeenCalled();
    });

    it('discovers older numeric movie IDs without deleting the canonical replacement', async () => {
        const old = document('viewer_42');
        firebase.getDocs.mockResolvedValue({ docs: [{ ...old, data: () => ({ ...old.data(), movieId: 42 }) }] });
        const library = await import('../services/movieLibraryService');
        expect(await library.getLibraryStatus('viewer', '42')).toBe('watchlist');
        expect(firebase.where).toHaveBeenCalledWith('movieId', 'in', ['42', 42]);
        await library.setLibraryStatus('viewer', movie, 'watched');
        expect(firebase.batches[0].set).toHaveBeenCalledWith({ id: 'viewer_42' }, expect.objectContaining({ movieId: '42', status: 'watched' }));
        expect(firebase.batches[0].delete).not.toHaveBeenCalled();
    });

    it.each(['watched', 'watchlist'])('removes %s once, together with legacy duplicates', async status => {
        firebase.getDocs.mockResolvedValue(snapshot(document('viewer_42', status), document('legacy', status), document('viewer_42_interest', 'interested')));
        const library = await import('../services/movieLibraryService');
        await library.setLibraryStatus('viewer', movie, null);
        expect(firebase.batches[0].set).not.toHaveBeenCalled();
        expect(firebase.batches[0].delete.mock.calls).toEqual([[{ id: 'viewer_42' }], [{ id: 'legacy' }]]);
    });

    it('does not delete a nonexistent record on removal or repeated removal', async () => {
        const library = await import('../services/movieLibraryService');
        await library.setLibraryStatus('viewer', movie, null);
        await library.setLibraryStatus('viewer', movie, null);
        expect(firebase.batches.every(batch => batch.delete.mock.calls.length === 0)).toBe(true);
    });

    it('immediately updates both profile lists before reads or acknowledgements finish, and saves in click order', async () => {
        let resolveRead!: (value: ReturnType<typeof snapshot>) => void;
        let resolveFirst!: () => void;
        firebase.getDocs.mockReturnValue(new Promise(resolve => { resolveRead = resolve; }));
        firebase.commit.mockReturnValueOnce(new Promise<void>(resolve => { resolveFirst = resolve; }));
        const library = await import('../services/movieLibraryService');
        const watched = vi.fn();
        const watchlist = vi.fn();
        library.subscribeToLibraryMovies('viewer', 'watched', watched);
        library.subscribeToLibraryMovies('viewer', 'watchlist', watchlist);
        const add = library.setLibraryStatus('viewer', movie, 'watchlist');
        expect(watchlist).toHaveBeenLastCalledWith([expect.objectContaining({ movieId: '42' })], true);
        const change = library.setLibraryStatus('viewer', movie, 'watched');
        expect(watchlist).toHaveBeenLastCalledWith([], true);
        expect(watched).toHaveBeenLastCalledWith([expect.objectContaining({ movieId: '42' })], true);
        const remove = library.setLibraryStatus('viewer', movie, null);
        expect(watched).toHaveBeenLastCalledWith([], true);
        await flush();
        resolveRead(snapshot());
        await flush();
        expect(firebase.commit).toHaveBeenCalledTimes(1);
        resolveFirst();
        await Promise.all([add, change, remove]);
        expect(firebase.getDocs).toHaveBeenCalledTimes(1);
        expect(firebase.batches.map(batch => batch.set.mock.calls[0]?.[1].status ?? null)).toEqual(['watchlist', 'watched', null]);
        expect(firebase.batches[1].delete).not.toHaveBeenCalled();
        expect(firebase.batches[2].delete.mock.calls).toEqual([[{ id: 'viewer_42' }]]);
    });

    it('rolls a rejected save back in the profile and allows retry', async () => {
        const before = snapshot(document('viewer_42', 'watchlist'));
        firebase.getDocs.mockResolvedValue(before);
        firebase.onSnapshot.mockImplementation((_q, callback) => { callback(before); return vi.fn(); });
        firebase.commit.mockRejectedValueOnce(new Error('permission denied'));
        const library = await import('../services/movieLibraryService');
        const watched = vi.fn();
        const watchlist = vi.fn();
        library.subscribeToLibraryMovies('viewer', 'watched', watched);
        library.subscribeToLibraryMovies('viewer', 'watchlist', watchlist);
        const save = library.setLibraryStatus('viewer', movie, 'watched');
        expect(watched).toHaveBeenLastCalledWith([expect.objectContaining({ status: 'watched' })], true);
        await expect(save).rejects.toThrow('permission denied');
        expect(watched).toHaveBeenLastCalledWith([], true);
        expect(watchlist).toHaveBeenLastCalledWith([expect.objectContaining({ status: 'watchlist' })], true);
        await library.setLibraryStatus('viewer', movie, 'watched');
        expect(watched).toHaveBeenLastCalledWith([expect.objectContaining({ status: 'watched' })], true);
    });

    it('continues a later click after an earlier request is rejected', async () => {
        firebase.getDocs.mockResolvedValue(snapshot(document('viewer_42', 'watchlist')));
        firebase.commit.mockRejectedValueOnce(new Error('rejected'));
        const library = await import('../services/movieLibraryService');
        const first = library.setLibraryStatus('viewer', movie, 'watched');
        const second = library.setLibraryStatus('viewer', movie, null);
        await expect(first).rejects.toThrow('rejected');
        await second;
        expect(firebase.batches[1].delete.mock.calls).toEqual([[{ id: 'viewer_42' }]]);
        expect(await library.getLibraryStatus('viewer', '42')).toBeNull();
    });

    it('ignores stale profile snapshots during a pending save and isolates another viewer', async () => {
        let emit!: (value: ReturnType<typeof snapshot>) => void;
        let resolve!: () => void;
        firebase.onSnapshot.mockImplementation((_q, callback) => { emit = callback; callback(snapshot()); return vi.fn(); });
        firebase.commit.mockReturnValue(new Promise<void>(r => { resolve = r; }));
        const library = await import('../services/movieLibraryService');
        const watched = vi.fn();
        library.subscribeToLibraryMovies('viewer', 'watched', watched);
        const save = library.setLibraryStatus('viewer', movie, 'watched');
        emit(snapshot());
        expect(watched).toHaveBeenLastCalledWith([expect.objectContaining({ status: 'watched' })], true);
        expect(await library.getLibraryMovies('another-viewer', 'watched')).toEqual([]);
        await flush();
        resolve();
        await save;
        const remounted = vi.fn();
        // The new listener must retain the saved override until it receives a snapshot.
        firebase.onSnapshot.mockImplementation(() => vi.fn());
        library.subscribeToLibraryMovies('viewer', 'watched', remounted);
        expect(remounted).toHaveBeenLastCalledWith([expect.objectContaining({ status: 'watched' })], true);
    });

    it('prefers canonical status over stale legacy duplicates in lists', async () => {
        firebase.getDocs.mockResolvedValue(snapshot(document('legacy', 'watchlist'), document('viewer_42', 'watched'), document('viewer_42_interest', 'interested')));
        const library = await import('../services/movieLibraryService');
        expect(await library.getLibraryMovies('viewer', 'watchlist')).toEqual([]);
        expect(await library.getLibraryMovies('viewer', 'watched')).toEqual([expect.objectContaining({ id: 'viewer_42' })]);
    });

    it('stops local and remote profile callbacks after unsubscribe', async () => {
        const stop = vi.fn();
        firebase.onSnapshot.mockReturnValue(stop);
        const library = await import('../services/movieLibraryService');
        const callback = vi.fn<(movies: UserMovie[]) => void>();
        const unsubscribe = library.subscribeToLibraryMovies('viewer', 'watchlist', callback);
        unsubscribe();
        const count = callback.mock.calls.length;
        await library.setLibraryStatus('viewer', movie, 'watchlist');
        expect(callback).toHaveBeenCalledTimes(count);
        expect(stop).toHaveBeenCalledOnce();
    });
});
