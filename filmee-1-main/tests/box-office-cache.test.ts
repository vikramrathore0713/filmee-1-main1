import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoxOfficeMovie } from '../services/boxOfficeService';
import {movieWithLiveHeadline} from './helpers/advanceHeadline';

const film = (id = 'film-1'): BoxOfficeMovie => ({
    source: { id, sourceName: 'Verified source', sourceMovieId: id, canonicalUrl: '', verifiedTitle: id,
        releaseYear: 2026, releaseDate: '2026-10-01', filmeeMovieId: null, tmdbId: null, posterPath: null,
        lastSuccessfulFetch: '2026-10-01T10:00:00Z', sourceUpdatedAt: null },
    records: [], lastCheckedAt: '2026-10-01T10:00:00Z', stale: false, storage: 'firestore',
});

describe('optional public Box Office cache', () => {
    beforeEach(() => { vi.resetModules(); localStorage.clear(); vi.restoreAllMocks(); });
    it('retains a validated live headline across reloads and rejects corrupt counts',async()=>{
        const cache=await import('../utils/boxOfficeCache');const movie=movieWithLiveHeadline();cache.cacheBoxOffice([movie],'Tamil');vi.resetModules();
        const restored=(await import('../utils/boxOfficeCache')).getCachedBoxOffice('Tamil')!;expect(restored[0].advanceHeadline).toEqual(movie.advanceHeadline);
        const corrupt=structuredClone(movie);corrupt.advanceHeadline!.summary.gross.value=NaN;cache.cacheBoxOffice([corrupt],'Tamil','corrupt');expect(cache.getCachedBoxOffice('Tamil','corrupt')).toBeNull();
    });
    it('retains valid detailed reports in session memory and rejects corrupt report arrays', async () => {
        const cache = await import('../utils/boxOfficeCache');
        const {default:seed} = await import('../server/box-office/upcoming-snapshot.json');
        const detailed={...seed.movies[0],stale:false,storage:'verified-snapshot'} as BoxOfficeMovie;
        cache.cacheBoxOffice([detailed], 'Tamil', detailed.source.id);
        expect(cache.getCachedBoxOffice('Tamil', detailed.source.id)?.[0].advanceReport?.cities).toHaveLength(27);
        const corrupt=structuredClone(detailed) as any;corrupt.advanceReport.cities='broken';
        cache.cacheBoxOffice([corrupt], 'Tamil', 'corrupt');
        expect(cache.getCachedBoxOffice('Tamil', 'corrupt')).toBeNull();
        localStorage.setItem('filmee_box_office_v1:Hindi',JSON.stringify({savedAt:Date.now(),movies:[corrupt]}));
        expect(cache.getCachedBoxOffice('Hindi')).toBeNull();
    });

    it('restores a public catalogue after a reload without changing source timestamps', async () => {
        const cache = await import('../utils/boxOfficeCache');
        cache.cacheBoxOffice([film()], 'Hindi');
        vi.resetModules();
        const restored = (await import('../utils/boxOfficeCache')).getCachedBoxOffice('Hindi');
        expect(restored).toEqual([film()]);
        expect((await import('../utils/boxOfficeCache')).getCachedBoxOffice('Tamil')).toBeNull();
    });

    it('labels older cached figures delayed and expires them after one day', async () => {
        let now = Date.now();
        vi.spyOn(Date, 'now').mockImplementation(() => now);
        const cache = await import('../utils/boxOfficeCache');
        cache.cacheBoxOffice([film()], 'Hindi');
        now += 16 * 60 * 1000;
        expect(cache.getCachedBoxOffice('Hindi')?.[0]).toEqual({ ...film(), stale: true });
        now += 24 * 60 * 60 * 1000;
        expect(cache.getCachedBoxOffice('Hindi')).toBeNull();
    });

    it('keeps film details separate from summaries, with only bounded session retention', async () => {
        const cache = await import('../utils/boxOfficeCache');
        cache.cacheBoxOffice([film('summary')], 'Hindi');
        for (let index = 0; index < 13; index++) cache.cacheBoxOffice([film(`detail-${index}`)], 'Hindi', `detail-${index}`);
        expect(cache.getCachedBoxOffice('Hindi', 'detail-0')).toBeNull();
        expect(cache.getCachedBoxOffice('Hindi', 'detail-12')?.[0].source.id).toBe('detail-12');
        expect(cache.getCachedBoxOffice('Hindi')?.[0].source.id).toBe('summary');
        vi.resetModules();
        expect((await import('../utils/boxOfficeCache')).getCachedBoxOffice('Hindi', 'detail-12')).toBeNull();
    });

    it('survives denied storage reads and writes while retaining the session result', async () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Blocked'); });
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Full'); });
        const cache = await import('../utils/boxOfficeCache');
        expect(cache.getCachedBoxOffice('Hindi')).toBeNull();
        expect(() => cache.cacheBoxOffice([film()], 'Hindi')).not.toThrow();
        expect(cache.getCachedBoxOffice('Hindi')).toEqual([film()]);
    });

    it('invalidates only the successful empty catalogue, including its saved browser copy', async () => {
        const cache = await import('../utils/boxOfficeCache');
        cache.cacheBoxOffice([film('hindi')], 'Hindi');
        cache.cacheBoxOffice([film('tamil')], 'Tamil');
        cache.cacheBoxOffice([], 'Hindi');
        expect(cache.getCachedBoxOffice('Hindi')).toBeNull();
        expect(cache.getCachedBoxOffice('Tamil')?.[0].source.id).toBe('tamil');
        vi.resetModules();
        expect((await import('../utils/boxOfficeCache')).getCachedBoxOffice('Hindi')).toBeNull();
    });

    it('invalidates a removed film without clearing the catalogue or another detail', async () => {
        const cache = await import('../utils/boxOfficeCache');
        cache.cacheBoxOffice([film('summary')], 'Hindi');
        cache.cacheBoxOffice([film('removed')], 'Hindi', 'removed');
        cache.cacheBoxOffice([film('retained')], 'Hindi', 'retained');
        cache.cacheBoxOffice([], 'Hindi', 'removed');
        expect(cache.getCachedBoxOffice('Hindi', 'removed')).toBeNull();
        expect(cache.getCachedBoxOffice('Hindi', 'retained')?.[0].source.id).toBe('retained');
        expect(cache.getCachedBoxOffice('Hindi')?.[0].source.id).toBe('summary');
    });

    it.each([
        'broken JSON',
        JSON.stringify({ savedAt: Date.now(), movies: [{ source: { id: 'bad', verifiedTitle: 7 }, records: [] }] }),
        JSON.stringify({ savedAt: Date.now() + 86400000, movies: [film()] }),
        JSON.stringify({ savedAt: Date.now(), movies: [{ ...film(), records: [null] }] }),
    ])('ignores damaged or invalid persistent data: %s', async value => {
        localStorage.setItem('filmee_box_office_v1:Hindi', value);
        expect((await import('../utils/boxOfficeCache')).getCachedBoxOffice('Hindi')).toBeNull();
    });
});
