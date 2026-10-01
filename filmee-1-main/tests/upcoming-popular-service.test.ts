import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchTMDBMock = vi.hoisted(() => vi.fn());
vi.mock("../services/tmdbService", () => ({ fetchTMDB: fetchTMDBMock }));
import { fetchUpcomingPopularMovies } from "../services/upcomingPopularService";

const movies = (start: number, count: number, releaseDate = "2026-11-01") => Array.from({ length: count }, (_, index) => ({
  id: start + index, title: `Upcoming ${start + index}`, poster_path: `/${start + index}.jpg`,
  release_date: releaseDate, vote_average: 0,
}));

describe("popular upcoming movies", () => {
  beforeEach(() => {
    fetchTMDBMock.mockReset();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 8, 30, 12));
  });
  afterEach(() => { vi.useRealTimers(); });

  it("requests the next three months ordered by popularity and balances Indian/worldwide movies", async () => {
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => ({
      results: movies((params.with_origin_country === "IN" ? 100 : 1) + (params.page === "2" ? 20 : 0), 20),
    }));
    const titles = await fetchUpcomingPopularMovies();
    expect(titles).toHaveLength(40);
    expect(titles.filter((item) => item.id >= 100)).toHaveLength(20);
    expect(titles.slice(0, 4).map((item) => item.id)).toEqual([100, 1, 101, 2]);
    expect(titles.every((item) => item.mediaType === "movie" && item.score === null)).toBe(true);
    expect(titles[0].releaseDate).toBe("2026-11-01");
    expect(titles.map((item) => item.rank)).toEqual(Array.from({ length: 40 }, (_, index) => index + 1));
    for (const call of fetchTMDBMock.mock.calls) {
      expect(call[0]).toBe("/discover/movie");
      expect(call[1]).toEqual(expect.objectContaining({
        sort_by: "popularity.desc", include_adult: "false", include_video: "false",
        "primary_release_date.gte": "2026-10-01", "primary_release_date.lte": "2026-12-30",
      }));
    }
  });

  it.each([
    [new Date(2026, 10, 30, 12), "2026-12-01", "2027-02-28"],
    [new Date(2023, 10, 30, 12), "2023-12-01", "2024-02-29"],
    [new Date(2026, 9, 31, 12), "2026-11-01", "2027-01-31"],
  ])("clamps the date window across month ends for %s", async (now, earliest, latest) => {
    vi.setSystemTime(now);
    fetchTMDBMock.mockResolvedValue({ results: [] });
    await fetchUpcomingPopularMovies();
    expect(fetchTMDBMock.mock.calls[0][1]).toMatchObject({
      "primary_release_date.gte": earliest, "primary_release_date.lte": latest,
    });
  });

  it("excludes released, distant, invalid and undated movies while keeping both date boundaries", async () => {
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => ({ results:
      params.with_origin_country ? [] : [
        ...movies(1, 1, "2026-09-30"), ...movies(2, 1, "2026-10-01"), ...movies(3, 1, "2026-12-30"),
        ...movies(4, 1, "2026-12-31"), ...movies(5, 1, "2026-11-31"), ...movies(6, 1, ""),
        { ...movies(7, 1)[0], adult: true }, { ...movies(8, 1)[0], poster_path: null },
      ],
    }));
    expect((await fetchUpcomingPopularMovies()).map((item) => item.id)).toEqual([2, 3]);
  });

  it("sorts the entire regional mix by release date, earliest first, and updates display ranks", async () => {
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => ({ results:
      params.with_origin_country === "IN"
        ? [...movies(101, 1, "2026-12-01"), ...movies(102, 1, "2026-10-03")]
        : [...movies(1, 1, "2026-12-20"), ...movies(2, 1, "2026-10-08")],
    }));
    const titles = await fetchUpcomingPopularMovies();
    expect(titles.map((item) => item.id)).toEqual([102, 2, 101, 1]);
    expect(titles.map((item) => item.releaseDate)).toEqual(["2026-10-03", "2026-10-08", "2026-12-01", "2026-12-20"]);
    expect(titles.map((item) => item.rank)).toEqual([1, 2, 3, 4]);
  });

  it.each(["indian", "worldwide"])("uses available movies when the %s source fails", async (source) => {
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => {
      const indian = params.with_origin_country === "IN";
      if (indian === (source === "indian")) throw new Error("offline");
      return { results: movies((indian ? 100 : 1) + (params.page === "2" ? 20 : 0), 20) };
    });
    expect(await fetchUpcomingPopularMovies()).toHaveLength(40);
  });

  it("retains a successful page when another page fails", async () => {
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => {
      if (params.page === "2") throw new Error("offline");
      return { results: movies(params.with_origin_country ? 100 : 1, 20) };
    });
    expect(await fetchUpcomingPopularMovies()).toHaveLength(40);
  });

  it("distinguishes empty results from a complete outage", async () => {
    fetchTMDBMock.mockResolvedValue({ results: [] });
    expect(await fetchUpcomingPopularMovies()).toEqual([]);
    fetchTMDBMock.mockRejectedValue(new Error("offline"));
    await expect(fetchUpcomingPopularMovies()).rejects.toThrow("Upcoming movies are temporarily unavailable");
  });

  it("respects request cancellation", async () => {
    fetchTMDBMock.mockResolvedValue({ results: movies(1, 20) });
    const controller = new AbortController();
    const request = fetchUpcomingPopularMovies(controller.signal);
    controller.abort();
    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchTMDBMock.mock.calls.every((call) => call[2] === controller.signal)).toBe(true);
  });
});
