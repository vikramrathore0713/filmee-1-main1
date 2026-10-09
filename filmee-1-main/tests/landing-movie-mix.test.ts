import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchTMDB } = vi.hoisted(() => ({ fetchTMDB: vi.fn() }));
vi.mock('../services/tmdbService', () => ({ fetchTMDB }));

const film = (id: number, country: string, language: string) => ({
  id, title: `Film ${id}`, original_language: language, origin_country: [country],
  poster_path: `/${id}.jpg`, backdrop_path: `/${id}-wide.jpg`,
  release_date: '2026-10-08', vote_average: 7.5, popularity: 100 - id,
});
const indian = [film(2, 'IN', 'hi'), film(4, 'IN', 'ta'), film(6, 'IN', 'te'), film(8, 'IN', 'ml'), film(10, 'IN', 'kn')];
const hollywood = [1, 3, 5, 7, 9].map(id => film(id, 'US', 'en'));

describe('landing Indian and Hollywood artwork', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-09T12:00:00Z'));
    fetchTMDB.mockReset();
    fetchTMDB.mockImplementation(async (endpoint: string, params: Record<string, string> = {}) => {
      if (params['primary_release_date.gte'] > '2026-10-09' || endpoint === '/movie/upcoming') return { results: [] };
      if (endpoint.startsWith('/trending/')) return { results: [hollywood[0], indian[0]] };
      return { results: params.with_origin_country === 'IN' ? indian : hollywood };
    });
  });
  afterEach(() => vi.useRealTimers());

  it('alternates popular Indian industries with Hollywood independently of browser region', async () => {
    const { getLandingMovieShowcase, getInitialLandingMovieShowcase, getInitialMovieShowcase } = await import('../services/movieCatalogService');
    const movies = await getLandingMovieShowcase({ refresh: true });
    expect(movies.map(movie => movie.id)).toEqual([2, 1, 4, 3, 6, 5, 8, 7, 10, 9]);
    expect(movies[0].backdrop).toBe('https://image.tmdb.org/t/p/w1280/2-wide.jpg');
    expect(getInitialLandingMovieShowcase()).toEqual(movies);
    expect(getInitialMovieShowcase()).toEqual([]);
  });

  it('retains the mixed artwork during a temporary catalogue outage', async () => {
    const { getLandingMovieShowcase } = await import('../services/movieCatalogService');
    const mixed = await getLandingMovieShowcase();
    fetchTMDB.mockRejectedValue(new Error('offline'));
    expect(await getLandingMovieShowcase({ refresh: true })).toEqual(mixed);
  });

  it('keeps the existing sign-in and welcome catalogue unchanged', async () => {
    const { getCurrentMovieShowcase } = await import('../services/movieCatalogService');
    expect((await getCurrentMovieShowcase()).map(movie => movie.id)).toEqual([1, 3, 5, 7, 9]);
    expect(fetchTMDB.mock.calls.map(([endpoint]) => endpoint)).toEqual(['/movie/now_playing', '/movie/upcoming']);
  });

  it('does not recover artwork after its caller cancels the request', async () => {
    const { getLandingMovieShowcase } = await import('../services/movieCatalogService');
    const controller = new AbortController();
    controller.abort();
    await expect(getLandingMovieShowcase({ signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
