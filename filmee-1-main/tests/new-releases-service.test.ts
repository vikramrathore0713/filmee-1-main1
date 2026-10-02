import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchTMDBMock = vi.hoisted(() => vi.fn());
vi.mock("../services/tmdbService", () => ({ fetchTMDB: fetchTMDBMock }));

const movie = (id: number, releaseDate: string) => ({
  id, title: `Release ${id}`, poster_path: `/${id}.jpg`, release_date: releaseDate, vote_average: 0,
});

describe("new release movies", () => {
  beforeEach(() => {
    vi.resetModules();
    fetchTMDBMock.mockReset();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 2, 12));
  });
  afterEach(() => vi.useRealTimers());

  it("covers each date for Indian and Hollywood movies then sorts the entire mix newest first", async () => {
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => ({
      results: [movie(Number(params["primary_release_date.gte"].replaceAll("-", "")) * 10
        + (params.with_origin_country === "IN" ? 1 : 2), params["primary_release_date.gte"])],
    }));
    const { fetchNewReleases } = await import("../services/newReleasesService");
    const titles = await fetchNewReleases();
    expect(fetchTMDBMock).toHaveBeenCalledTimes(30);
    expect(titles).toHaveLength(30);
    const releaseDates = titles.map((item) => item.releaseDate!);
    expect(releaseDates).toEqual([...releaseDates].sort().reverse());
    expect(releaseDates.slice(0, 2)).toEqual(["2026-10-02", "2026-10-02"]);
    expect(releaseDates.slice(-2)).toEqual(["2026-09-18", "2026-09-18"]);
    expect(new Set(releaseDates).size).toBe(15);
    expect(titles.every((item) => item.mediaType === "movie" && item.score === null)).toBe(true);
    expect(titles.map((item) => item.rank)).toEqual(Array.from({ length: 30 }, (_, index) => index + 1));
    for (const [endpoint, params] of fetchTMDBMock.mock.calls) {
      expect(endpoint).toBe("/discover/movie");
      expect(params).toMatchObject({ sort_by: "popularity.desc", include_adult: "false", include_video: "false", page: "1" });
      expect(["IN", "US"]).toContain(params.with_origin_country);
      expect(params["primary_release_date.gte"]).toBe(params["primary_release_date.lte"]);
    }
  });

  it("keeps both boundaries, deduplicates coproductions and excludes future, old, invalid and undated entries", async () => {
    fetchTMDBMock.mockResolvedValue({ results: [
      movie(1, "2026-10-02"), movie(2, "2026-09-18"), movie(3, "2026-10-03"), movie(4, "2026-09-17"),
      movie(5, "2026-09-31"), movie(6, ""), { ...movie(7, "2026-10-02"), adult: true },
      { ...movie(8, "2026-10-02"), poster_path: null }, { ...movie(9, "2026-10-02"), title: " " },
    ] });
    const { fetchNewReleases } = await import("../services/newReleasesService");
    expect((await fetchNewReleases()).map((item) => item.id)).toEqual([1, 2]);
  });

  it("shows previous dates even when today's discovery reports hundreds of movies", async () => {
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => ({
      total_pages: 30,
      results: Array.from({ length: 20 }, (_, index) => movie(
        Number(params["primary_release_date.gte"].replaceAll("-", "")) * 100
          + (params.with_origin_country === "IN" ? 20 : 0) + index,
        params["primary_release_date.gte"],
      )),
    }));
    const { fetchNewReleases } = await import("../services/newReleasesService");
    const titles = await fetchNewReleases();
    expect(titles).toHaveLength(600);
    expect(new Set(titles.map((item) => item.releaseDate)).size).toBe(15);
    expect(titles.filter((item) => item.releaseDate === "2026-09-18")).toHaveLength(40);
  });

  it.each([
    [new Date(2026, 0, 3, 12), "2025-12-20", "2026-01-03"],
    [new Date(2024, 2, 3, 12), "2024-02-18", "2024-03-03"],
    [new Date(2026, 2, 8, 12), "2026-02-22", "2026-03-08"],
  ])("uses local calendar boundaries across month, year, leap day and DST for %s", async (now, earliest, latest) => {
    vi.setSystemTime(now);
    const { newReleasesWindow } = await import("../services/newReleasesService");
    expect(newReleasesWindow()).toEqual({ earliest, latest });
  });

  it("reuses fresh releases but invalidates the cache at local midnight even before five minutes", async () => {
    vi.setSystemTime(new Date(2026, 9, 2, 23, 59));
    fetchTMDBMock.mockResolvedValue({ results: [movie(1, "2026-10-02")] });
    const { fetchNewReleases, readNewReleasesCache } = await import("../services/newReleasesService");
    await fetchNewReleases();
    await fetchNewReleases();
    expect(fetchTMDBMock).toHaveBeenCalledTimes(30);
    expect(readNewReleasesCache()).toHaveLength(1);
    vi.setSystemTime(new Date(2026, 9, 3, 0, 1));
    expect(readNewReleasesCache()).toBeUndefined();
    await fetchNewReleases();
    expect(fetchTMDBMock).toHaveBeenCalledTimes(60);
    expect(fetchTMDBMock.mock.calls[30][1]["primary_release_date.gte"]).toBe("2026-10-03");
  });

  it("keeps confirmed movies from available dates and regions during a partial outage", async () => {
    fetchTMDBMock.mockImplementation(async (_endpoint: string, params: Record<string, string>) => {
      if (params.with_origin_country === "IN" || params["primary_release_date.gte"] !== "2026-09-26") throw new Error("offline");
      return { results: [movie(1, "2026-09-26")] };
    });
    const { fetchNewReleases } = await import("../services/newReleasesService");
    expect((await fetchNewReleases()).map((item) => item.id)).toEqual([1]);
  });

  it("distinguishes a legitimate empty week from a complete outage and permits retry", async () => {
    fetchTMDBMock.mockRejectedValue(new Error("offline"));
    const { fetchNewReleases } = await import("../services/newReleasesService");
    await expect(fetchNewReleases()).rejects.toThrow("New releases are temporarily unavailable");
    fetchTMDBMock.mockResolvedValue({ results: [] });
    expect(await fetchNewReleases()).toEqual([]);
  });

  it("cancels all date/country requests without caching the aborted result", async () => {
    fetchTMDBMock.mockResolvedValue({ results: [movie(1, "2026-10-02")] });
    const { fetchNewReleases, readNewReleasesCache } = await import("../services/newReleasesService");
    const controller = new AbortController();
    const request = fetchNewReleases(controller.signal);
    controller.abort();
    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchTMDBMock.mock.calls.every((call) => call[2] === controller.signal)).toBe(true);
    expect(readNewReleasesCache()).toBeUndefined();
  });
});
