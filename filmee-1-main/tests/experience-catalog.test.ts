import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixtureSnapshot from '../public/experience_weekly_snapshot.json';
import type { WeeklyExperienceSnapshot } from '../types/experience';

const snapshot: WeeklyExperienceSnapshot = fixtureSnapshot;
const currentWeek = new Date(2026, 9, 2, 12);
const response = (data: WeeklyExperienceSnapshot) => ({ ok: true, json: async () => data });

describe('canonical weekly Experience identity and availability', () => {
    beforeEach(() => vi.resetModules());
    afterEach(() => vi.unstubAllGlobals());

    it('shares every current catalog movie and its full verified data by TMDB ID', async () => {
        const fetchMock = vi.fn().mockResolvedValue(response(snapshot));
        vi.stubGlobal('fetch', fetchMock);
        const { getWeeklyExperienceCatalog, getWeeklyExperienceMovie } = await import('../services/experienceService');
        const catalog = await getWeeklyExperienceCatalog(undefined, currentWeek);

        expect(catalog.movies).toHaveLength(5);
        for (const movie of catalog.movies) {
            expect(movie.id).toMatch(/^\d+$/);
            expect(await getWeeklyExperienceMovie(movie.id, undefined, currentWeek)).toEqual(movie);
        }
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does not match another movie by title or use legacy technical records', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(snapshot)));
        const { getWeeklyExperienceMovie } = await import('../services/experienceService');

        expect(await getWeeklyExperienceMovie('sigma', undefined, currentWeek)).toBeNull();
        expect(await getWeeklyExperienceMovie('299534', undefined, currentWeek)).toBeNull();
        expect(await getWeeklyExperienceMovie('999999', undefined, currentWeek)).toBeNull();
    });

    it('hides expired and unverified records through the same current-week filter', async () => {
        const unverified = { ...snapshot.movies[0], id: '999999', presentationData: { ...snapshot.movies[0].presentationData, source: { name: 'Pending', verifiedAt: '' } } };
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ ...snapshot, movies: [...snapshot.movies, unverified] })));
        const { getWeeklyExperienceMovie } = await import('../services/experienceService');

        expect(await getWeeklyExperienceMovie('999999', undefined, currentWeek)).toBeNull();
        expect(await getWeeklyExperienceMovie('1395215', undefined, new Date(2026, 9, 9, 12))).toBeNull();
    });

    it('retries a failed snapshot instead of caching an empty catalog', async () => {
        const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValueOnce(response(snapshot));
        vi.stubGlobal('fetch', fetchMock);
        const { getWeeklyExperienceCatalog, getWeeklyExperienceMovie } = await import('../services/experienceService');

        await expect(getWeeklyExperienceCatalog(undefined, currentWeek)).rejects.toThrow('503');
        expect(await getWeeklyExperienceMovie('1395215', undefined, currentWeek)).toMatchObject({ id: '1395215', title: 'Sigma' });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('cancels one consumer without losing a shared successful catalog request', async () => {
        let resolveSnapshot!: (value: ReturnType<typeof response>) => void;
        const fetchMock = vi.fn().mockImplementation(() => new Promise((resolve) => { resolveSnapshot = resolve; }));
        vi.stubGlobal('fetch', fetchMock);
        const { getWeeklyExperienceCatalog, getWeeklyExperienceMovie } = await import('../services/experienceService');
        const controller = new AbortController();
        const cancelled = getWeeklyExperienceMovie('1395215', controller.signal, currentWeek);
        const guide = getWeeklyExperienceCatalog(undefined, currentWeek);
        controller.abort();
        resolveSnapshot(response(snapshot));

        await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
        expect((await guide).movies).toHaveLength(5);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});
