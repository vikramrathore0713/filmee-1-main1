import { act, renderHook } from '@testing-library/react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { filmeeInterestMovies } from '../utils/filmeeInterest';
import { beginInterestIntent, cancelInterestIntent, confirmInterestAuthentication, interestAuthDestination, takeInterestIntent } from '../utils/interestIntent';
import type { TrackerMovie } from '../services/bmsTrackerService';
import type { MovieInterestState } from '../services/movieInterestSubscription';
const mocks = vi.hoisted(() => ({ subscribe: vi.fn(), save: vi.fn(), currentUser: { id: 'viewer' } }));
vi.mock('../services/movieInterestSubscription', () => ({ subscribeMovieInterests: mocks.subscribe }));
vi.mock('../mockDb', () => ({ mockDb: { setMovieInterest: mocks.save, get currentUser() { return mocks.currentUser; } } }));
import { useFilmeeInterest } from '../hooks/useFilmeeInterest';
const movie = { id: '42', title: 'Future Film', releasePending: true };
let deliver: (states: Record<string, MovieInterestState>) => void;
beforeEach(() => {
    cancelInterestIntent(); mocks.save.mockReset(); mocks.currentUser = { id: 'viewer' };
    mocks.subscribe.mockReset().mockImplementation((_ids, _uid, callback) => { deliver = callback; return vi.fn(); });
});
afterEach(() => { cancelInterestIntent(); vi.useRealTimers(); });

it('combines verified tracker/prediction movies by canonical ID without transferring BMS counts', () => {
    const row = { movieId: '42', title: 'Movie', releaseDate: null, posterPath: '/poster.jpg', upcoming: true, totalInterested: 987654 } as TrackerMovie;
    expect(filmeeInterestMovies([row], [{ ...row }, { ...row, movieId: '99', title: 'Another' }, { ...row, movieId: 'ET00000001' }, { ...row, movieId: '1', releaseDate: '2000-01-01' }]))
        .toEqual([expect.objectContaining({ id: '42', releasePending: true }), expect.objectContaining({ id: '99' })]);
    expect(filmeeInterestMovies([row], [])[0]).not.toHaveProperty('totalInterested');
});

it('requires successful authentication for the one-use, account-bound interest intent', () => {
    beginInterestIntent(movie); expect(interestAuthDestination()).toContain('/bms-tracker');
    expect(takeInterestIntent('viewer')).toBeNull();
    beginInterestIntent(movie); confirmInterestAuthentication('viewer');
    expect(takeInterestIntent('different-account')).toBeNull();
    beginInterestIntent(movie); confirmInterestAuthentication('viewer');
    expect(takeInterestIntent('viewer')).toEqual(movie); expect(takeInterestIntent('viewer')).toBeNull();
    beginInterestIntent(movie); cancelInterestIntent(); expect(interestAuthDestination()).toBeNull();
});

it('expires abandoned authentication intents', () => {
    vi.useFakeTimers(); beginInterestIntent(movie); vi.advanceTimersByTime(3600001);
    confirmInterestAuthentication('viewer'); expect(takeInterestIntent('viewer')).toBeNull();
});

it('bounds unconfirmed loading and recovers when a real empty snapshot arrives', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useFilmeeInterest(['42'], undefined, true));
    expect(result.current.loading).toBe(true);
    act(() => vi.advanceTimersByTime(12001));
    expect(result.current.error).toMatch(/could not load/);
    act(() => deliver({ '42': { count: 0, interested: false } }));
    expect(result.current.loading).toBe(false); expect(result.current.error).toBe('');
    expect(result.current.states['42'].count).toBe(0);
});

it('updates optimistically, locks rapid taps and does not double count a local Firestore snapshot', async () => {
    let finish!: () => void;
    mocks.save.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
    const { result } = renderHook(() => useFilmeeInterest(['42'], 'viewer', true));
    act(() => deliver({ '42': { count: 17, interested: false } }));
    let saved!: Promise<boolean>;
    act(() => { saved = result.current.save(movie, true); void result.current.save(movie, true); });
    expect(result.current.states['42']).toEqual({ count: 18, interested: true }); expect(mocks.save).toHaveBeenCalledOnce();
    act(() => deliver({ '42': { count: 18, interested: true } }));
    expect(result.current.states['42'].count).toBe(18);
    await act(async () => { finish(); await saved; });
    expect(result.current.states['42']).toEqual({ count: 18, interested: true });
    expect(result.current.pending).toEqual({});
});

it('rolls back failed saves and never lets a previous account update the current viewer', async () => {
    let reject!: (error: Error) => void;
    mocks.save.mockReturnValueOnce(new Promise<void>((_resolve, fail) => { reject = fail; }));
    const { result, rerender } = renderHook(({ uid }) => useFilmeeInterest(['42'], uid, true), { initialProps: { uid: 'viewer' } });
    act(() => deliver({ '42': { count: 17, interested: false } }));
    let saved!: Promise<boolean>;
    act(() => { saved = result.current.save(movie, true); });
    await act(async () => { reject(new Error('denied')); await saved; });
    expect(result.current.states['42']).toEqual({ count: 17, interested: false }); expect(result.current.error).toMatch(/could not be saved/);
    const oldDeliver = deliver;
    rerender({ uid: 'other' });
    act(() => { oldDeliver({ '42': { count: 999, interested: true } }); deliver({ '42': { count: 17, interested: false } }); });
    expect(result.current.states['42']).toEqual({ count: 17, interested: false });
    await act(async () => { await result.current.save(movie, true); });
    expect(mocks.save).toHaveBeenCalledOnce();
});
