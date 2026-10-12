import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchTMDBMock = vi.hoisted(() => vi.fn());
vi.mock("../services/tmdbService", () => ({ fetchTMDB: fetchTMDBMock }));
import { fetchUpcomingPopularMovies, readUpcomingPopularCache } from "../services/upcomingPopularService";

const movies = (start: number, count: number, releaseDate = "2026-11-01", language = "en") => Array.from({ length: count }, (_, index) => ({
  id: start + index, title: `Upcoming ${start + index}`, poster_path: `/${start + index}.jpg`,
  release_date: releaseDate, original_language: language, vote_average: 0,
}));

describe("popular upcoming movies", () => {
  beforeEach(() => {
    fetchTMDBMock.mockReset();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 12, 12));
  });
  afterEach(() => { vi.useRealTimers(); });

  it("loads every source page through six months for all seven supported languages without forty-title truncation", async () => {
    const languages = ['en', 'hi', 'ta', 'te', 'ml', 'kn', 'pa'];
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => ({
      total_pages: 7,
      results: movies(Number(params.page) * 100, 20, Number(params.page) > 2 ? "2027-03-01" : "2026-11-01", languages[Number(params.page) - 1]),
    }));
    const titles = await fetchUpcomingPopularMovies();
    expect(titles).toHaveLength(140);
    expect(new Set(titles.map(item => item.originalLanguage))).toEqual(new Set(languages));
    expect(titles.filter(item => item.releaseDate! > '2027-01-08')).toHaveLength(100);
    expect(titles.every(item => item.mediaType === "movie" && item.score === null)).toBe(true);
    expect(titles.map(item => item.rank)).toEqual(Array.from({ length: 140 }, (_, index) => index + 1));
    expect(fetchTMDBMock.mock.calls.map(call => call[1].page)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    for (const call of fetchTMDBMock.mock.calls) {
      expect(call[0]).toBe("/discover/movie");
      expect(call[1]).toEqual(expect.objectContaining({
        sort_by: "popularity.desc", include_adult: "false", include_video: "false",
        "primary_release_date.gte": "2026-10-13", "primary_release_date.lte": "2027-04-12",
      }));
      expect(new Set(call[1].with_original_language.split('|'))).toEqual(new Set(languages));
      expect(call[1]).not.toHaveProperty('region');
    }
  });

  it('excludes other languages and missing language metadata even if the source ignores its filter', async () => {
    fetchTMDBMock.mockResolvedValue({ results: [
      ...movies(1, 1, '2026-11-01', 'en'), ...movies(2, 1, '2026-11-01', 'pa'),
      ...movies(3, 1, '2026-11-01', 'bn'), ...movies(4, 1, '2026-11-01', 'fr'),
      { ...movies(5, 1)[0], original_language: undefined }, ...movies(6, 1, '2026-11-01', 'xx'),
    ] });
    expect((await fetchUpcomingPopularMovies()).map(item => item.id)).toEqual([1, 2]);
  });

  it.each([
    [new Date(2026, 7, 31, 12), "2026-09-01", "2027-02-28"],
    [new Date(2023, 7, 31, 12), "2023-09-01", "2024-02-29"],
    [new Date(2026, 9, 31, 12), "2026-11-01", "2027-04-30"],
  ])("clamps the six-month window across month ends for %s", async (now, earliest, latest) => {
    vi.setSystemTime(now);
    fetchTMDBMock.mockResolvedValue({ results: [] });
    await fetchUpcomingPopularMovies();
    expect(fetchTMDBMock.mock.calls[0][1]).toMatchObject({
      "primary_release_date.gte": earliest, "primary_release_date.lte": latest,
    });
  });

  it("validates exact dates and IDs, keeps both boundaries and missing artwork, and deduplicates", async () => {
    fetchTMDBMock.mockResolvedValue({ results: [
      ...movies(1, 1, "2026-10-12"), ...movies(2, 1, "2026-10-13"), ...movies(3, 1, "2027-04-12"),
      ...movies(4, 1, "2027-04-13"), ...movies(5, 1, "2026-11-31"), ...movies(6, 1, ""),
      { ...movies(7, 1)[0], adult: true }, { ...movies(8, 1)[0], poster_path: null },
      { ...movies(9, 1)[0], id: -1 }, { ...movies(10, 1)[0], id: 1.5 },
      { ...movies(11, 1)[0], title: ' ' }, ...movies(2, 1, "2026-10-13"),
    ] });
    const titles = await fetchUpcomingPopularMovies();
    expect(titles.map(item => item.id)).toEqual([2, 8, 3]);
    expect(titles[1].posterPath).toBe('');
  });

  it("orders all language releases nearest first and updates display ranks", async () => {
    fetchTMDBMock.mockResolvedValue({ results: [
      ...movies(101, 1, "2027-03-01", 'ta'), ...movies(102, 1, "2026-10-13", 'ml'),
      ...movies(1, 1, "2027-02-20", 'hi'), ...movies(2, 1, "2026-10-18", 'en'),
    ] });
    const titles = await fetchUpcomingPopularMovies();
    expect(titles.map(item => item.id)).toEqual([102, 2, 1, 101]);
    expect(titles.map(item => item.rank)).toEqual([1, 2, 3, 4]);
  });

  it("publishes initial titles before a later page completes and caches only the final catalogue", async () => {
    let finishPage!: (page: unknown) => void;
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => params.page === '1'
      ? { total_pages: 2, results: movies(1, 1) }
      : new Promise(resolve => { finishPage = resolve; }));
    const progress = vi.fn();
    const request = fetchUpcomingPopularMovies(undefined, progress);
    await vi.waitFor(() => expect(progress).toHaveBeenCalledOnce());
    expect(progress.mock.calls[0][0].map((item: { id: number }) => item.id)).toEqual([1]);
    finishPage({ results: movies(2, 1, '2027-03-01', 'te') });
    const titles = await request;
    expect(titles.map(item => item.id)).toEqual([1, 2]);
    expect(readUpcomingPopularCache()).toEqual(titles);
  });

  it("retries a failed page once without dropping its movies", async () => {
    let attempts = 0;
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => {
      if (params.page === '2' && attempts++ === 0) throw new Error('offline');
      return { total_pages: 2, results: movies(Number(params.page), 1) };
    });
    expect(await fetchUpcomingPopularMovies()).toHaveLength(2);
    expect(fetchTMDBMock.mock.calls.filter(call => call[1].page === '2')).toHaveLength(2);
  });

  it("does not cache an incomplete catalogue after an unrecovered later-page failure", async () => {
    fetchTMDBMock.mockResolvedValue({ results: movies(10, 1) });
    const previous = await fetchUpcomingPopularMovies();
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => {
      if (params.page === '2') throw new Error('offline');
      return { total_pages: 2, results: movies(20, 1) };
    });
    await expect(fetchUpcomingPopularMovies()).rejects.toThrow('Upcoming movies are temporarily unavailable');
    expect(readUpcomingPopularCache()).toEqual(previous);
  });

  it("partitions a window exceeding TMDB's 500-page maximum into months", async () => {
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => ({
      total_pages: params['primary_release_date.lte'] === '2027-04-12' && params['primary_release_date.gte'] === '2026-10-13' ? 501 : 1,
      results: movies(Number(params['primary_release_date.gte'].replaceAll('-', '')), 1, params['primary_release_date.gte']),
    }));
    const titles = await fetchUpcomingPopularMovies();
    expect(titles).toHaveLength(7);
    expect(fetchTMDBMock.mock.calls.slice(1).map(call => [call[1]['primary_release_date.gte'], call[1]['primary_release_date.lte']])).toEqual([
      ['2026-10-13', '2026-10-31'], ['2026-11-01', '2026-11-30'], ['2026-12-01', '2026-12-31'],
      ['2027-01-01', '2027-01-31'], ['2027-02-01', '2027-02-28'], ['2027-03-01', '2027-03-31'], ['2027-04-01', '2027-04-12'],
    ]);
  });

  it("expires the cache at a date change even within five minutes", async () => {
    vi.setSystemTime(new Date(2026, 9, 12, 23, 59));
    fetchTMDBMock.mockResolvedValue({ results: movies(1, 1) });
    await fetchUpcomingPopularMovies();
    vi.setSystemTime(new Date(2026, 9, 13, 0, 0));
    expect(readUpcomingPopularCache()).toBeUndefined();
  });

  it("distinguishes an empty catalogue from a complete outage", async () => {
    fetchTMDBMock.mockResolvedValue({ results: [] });
    expect(await fetchUpcomingPopularMovies()).toEqual([]);
    fetchTMDBMock.mockRejectedValue(new Error('offline'));
    await expect(fetchUpcomingPopularMovies()).rejects.toThrow('Upcoming movies are temporarily unavailable');
  });

  it("respects request cancellation without publishing or caching aborted results", async () => {
    fetchTMDBMock.mockResolvedValue({ results: movies(1, 20) });
    const controller = new AbortController();
    const progress = vi.fn();
    const request = fetchUpcomingPopularMovies(controller.signal, progress);
    controller.abort();
    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
    expect(progress).not.toHaveBeenCalled();
    expect(fetchTMDBMock.mock.calls.every(call => call[2] === controller.signal)).toBe(true);
  });
});
