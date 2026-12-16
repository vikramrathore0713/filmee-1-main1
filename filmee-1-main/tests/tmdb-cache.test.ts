import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let tmdb: typeof import('../services/tmdbService');
const response = (value: unknown) => ({ ok: true, json: async () => value });

beforeEach(async () => {
    vi.resetModules();
    tmdb = await import('../services/tmdbService');
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('public TMDB request reuse', () => {
    it('reuses a warm detail response across navigation and normalizes parameter order', async () => {
        const fetchMock = vi.fn().mockResolvedValue(response({ id: 42, title: 'Film' }));
        vi.stubGlobal('fetch', fetchMock);
        await tmdb.fetchTMDB('movie/42', { language: 'en', ...tmdb.MOVIE_DETAILS_PARAMS });
        expect(tmdb.readTMDBCache('/movie/42', { ...tmdb.MOVIE_DETAILS_PARAMS, language: 'en' })).toEqual({ id: 42, title: 'Film' });
        await tmdb.fetchTMDB('/movie/42', { ...tmdb.MOVIE_DETAILS_PARAMS, language: 'en' });
        expect(fetchMock).toHaveBeenCalledOnce();
    });

    it('shares one request and lets an aborted page leave without cancelling another consumer', async () => {
        let complete!: (value: unknown) => void;
        const fetchMock = vi.fn(() => new Promise(resolve => { complete = resolve; }));
        vi.stubGlobal('fetch', fetchMock);
        const page = new AbortController();
        const first = tmdb.fetchTMDB('/movie/42', {}, page.signal);
        const second = tmdb.fetchTMDB('/movie/42');
        const cancelled = expect(first).rejects.toMatchObject({ name: 'AbortError' });
        page.abort();
        expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
        complete(response({ id: 42 }));
        await cancelled;
        await expect(second).resolves.toEqual({ id: 42 });
        expect(fetchMock).toHaveBeenCalledOnce();
    });

    it('cancels unused work and starts a fresh request when returning immediately', async () => {
        const fetchMock = vi.fn().mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        })).mockResolvedValue(response({ id: 42 }));
        vi.stubGlobal('fetch', fetchMock);
        const page = new AbortController();
        const old = tmdb.fetchTMDB('/movie/42', {}, page.signal);
        const cancelled = expect(old).rejects.toMatchObject({ name: 'AbortError' });
        page.abort();
        await expect(tmdb.fetchTMDB('/movie/42')).resolves.toEqual({ id: 42 });
        await cancelled;
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('expires responses and never caches failures or mixes movie/TV identities', async () => {
        vi.useFakeTimers();
        const fetchMock = vi.fn().mockResolvedValue(response({ id: 42 }));
        vi.stubGlobal('fetch', fetchMock);
        await tmdb.fetchTMDB('/movie/42');
        await tmdb.fetchTMDB('/tv/42');
        expect(fetchMock).toHaveBeenCalledTimes(2);
        vi.advanceTimersByTime(5 * 60_000 + 1);
        expect(tmdb.readTMDBCache('/movie/42')).toBeUndefined();
        fetchMock.mockResolvedValueOnce({ ok: false, status: 503, statusText: 'Unavailable' });
        await expect(tmdb.fetchTMDB('/movie/42')).rejects.toThrow('503');
        await tmdb.fetchTMDB('/movie/42');
        expect(fetchMock).toHaveBeenCalledTimes(4);
    });
});

it('requests original-language videos and recent artwork in one shared detail request, rolling forward after expiry', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-16T23:59:00Z'));
    const fetchMock = vi.fn().mockResolvedValue(response({ id: 1145110 }));
    vi.stubGlobal('fetch', fetchMock);
    tmdb.prefetchMovieDetails('1145110');
    await tmdb.fetchTMDB('/movie/1145110', tmdb.MOVIE_DETAILS_PARAMS);
    expect(fetchMock).toHaveBeenCalledOnce();
    const params = new URL(fetchMock.mock.calls[0][0]).searchParams;
    expect(params.get('include_video_language')?.split(',')).toEqual(expect.arrayContaining(['hi','en']));
    expect(params.get('append_to_response')?.split(',')).toEqual(expect.arrayContaining(['videos','images','changes']));
    expect(params.get('start_date')).toBe('2026-12-03');
    expect(params.get('end_date')).toBe('2026-12-16');
    vi.advanceTimersByTime(301000);
    await tmdb.fetchTMDB('/movie/1145110', tmdb.MOVIE_DETAILS_PARAMS);
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get('end_date')).toBe('2026-12-17');
});
