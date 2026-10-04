import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchTMDBMock = vi.hoisted(() => vi.fn());

vi.mock("../services/tmdbService", () => ({
  fetchTMDB: fetchTMDBMock,
}));

import { getUpcomingReleases } from "../services/releaseCalendarService";

describe("release calendar service", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 6, 12, 12));
    fetchTMDBMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses exact primary movie and new-series date windows", async () => {
    fetchTMDBMock.mockResolvedValue({ page: 1, total_pages: 1, results: [] });

    await getUpcomingReleases({ region: "us" });

    const movieCall = fetchTMDBMock.mock.calls.find((call) => call[0] === "/discover/movie");
    expect(movieCall?.[1]).toEqual(expect.objectContaining({
      page: "1",
      include_adult: "false",
      "primary_release_date.gte": "2026-07-12",
      "primary_release_date.lte": "2027-01-12",
    }));
    expect(movieCall?.[1]).not.toHaveProperty("region");
    expect(movieCall?.[1]).not.toHaveProperty("release_date.gte");
    expect(movieCall?.[1]).not.toHaveProperty("release_date.lte");
    expect(fetchTMDBMock).toHaveBeenCalledWith(
      "/discover/tv",
      expect.objectContaining({
        page: "1",
        include_null_first_air_dates: "false",
        "first_air_date.gte": "2026-07-12",
        "first_air_date.lte": "2027-01-12",
      }),
      undefined,
    );
  });

  it("normalizes, filters, deduplicates, and chronologically sorts confirmed dates", async () => {
    fetchTMDBMock.mockImplementation((endpoint: string) => {
      if (endpoint === "/discover/movie") {
        return Promise.resolve({
          total_pages: 1,
          results: [
            {
              id: 11,
              title: "Lower priority",
              release_date: "2026-08-01",
              popularity: 10,
              poster_path: "/old.jpg",
              original_language: " HI ",
            },
            {
              id: 11,
              title: "Complete duplicate",
              release_date: "2026-08-01",
              popularity: 8,
              poster_path: "/new.jpg",
              backdrop_path: "/new-backdrop.jpg",
            },
            { id: 12, title: "Past", release_date: "2026-07-11" },
            { id: 13, title: "Impossible", release_date: "2026-02-30" },
            { id: 14, title: "Adult", release_date: "2026-07-12", adult: true },
          ],
        });
      }

      return Promise.resolve({
        total_pages: 1,
        results: [
          {
            id: 21,
            name: "Series first",
            first_air_date: "2026-07-12",
            popularity: 7,
            vote_average: 8.5,
            overview: "  A new series.  ",
            original_language: "ja",
          },
          { id: 22, name: "No confirmed date", first_air_date: null },
          { id: 23, name: "Too late", first_air_date: "2027-01-13" },
        ],
      });
    });

    const releases = await getUpcomingReleases({ region: "GB" });

    expect(releases).toEqual([
      {
        id: "21",
        mediaType: "tv",
        title: "Series first",
        originalLanguage: "ja",
        releaseDate: "2026-07-12",
        overview: "A new series.",
        rating: 8.5,
        popularity: 7,
      },
      {
        id: "11",
        mediaType: "movie",
        title: "Complete duplicate",
        originalLanguage: "hi",
        releaseDate: "2026-08-01",
        poster: "https://image.tmdb.org/t/p/w500/new.jpg",
        backdrop: "https://image.tmdb.org/t/p/w1280/new-backdrop.jpg",
        popularity: 8,
      },
    ]);
  });

  it("fetches useful coverage while capping pagination per media type", async () => {
    fetchTMDBMock.mockImplementation((_endpoint: string, params: Record<string, string>) =>
      Promise.resolve({
        page: Number(params.page),
        total_pages: 99,
        results: [],
      }),
    );

    await getUpcomingReleases({ region: "US" });

    expect(fetchTMDBMock).toHaveBeenCalledTimes(8);
    const requestedPages = fetchTMDBMock.mock.calls.map((call) => call[1].page);
    expect(requestedPages.filter((page) => page === "4")).toHaveLength(2);
    expect(requestedPages).not.toContain("5");
  });

  it("ignores malformed or missing language metadata without requesting title details", async () => {
    fetchTMDBMock.mockImplementation((endpoint: string) => Promise.resolve({
      total_pages: 1,
      results: endpoint === "/discover/movie" ? [
        { id: 40, title: "Unknown language", release_date: "2026-08-02", original_language: "xx" },
        { id: 41, title: "Malformed language", release_date: "2026-08-02", original_language: "english" },
        { id: 42, title: "Missing language", release_date: "2026-08-02" },
      ] : [],
    }));

    const releases = await getUpcomingReleases();
    expect(releases).toHaveLength(3);
    expect(releases.every(release => release.originalLanguage === undefined)).toBe(true);
    expect(fetchTMDBMock).toHaveBeenCalledTimes(2);
  });

  it("keeps successful pages when a later page fails", async () => {
    fetchTMDBMock.mockImplementation((endpoint: string, params: Record<string, string>) => {
      if (endpoint === "/discover/movie" && params.page === "2") {
        return Promise.reject(new Error("page unavailable"));
      }

      return Promise.resolve({
        total_pages: endpoint === "/discover/movie" ? 2 : 1,
        results: endpoint === "/discover/movie" && params.page === "1"
          ? [{ id: 31, title: "Still included", release_date: "2026-08-02" }]
          : [],
      });
    });

    const releases = await getUpcomingReleases({ region: "US" });

    expect(releases).toEqual([
      expect.objectContaining({ id: "31", mediaType: "movie", title: "Still included" }),
    ]);
  });

  it("clamps month-end windows without rolling into the following month", async () => {
    vi.setSystemTime(new Date(2026, 0, 31, 12));
    fetchTMDBMock.mockResolvedValue({ total_pages: 1, results: [] });

    await getUpcomingReleases({ monthsAhead: 1, region: "US" });

    const movieCall = fetchTMDBMock.mock.calls.find((call) => call[0] === "/discover/movie");
    expect(movieCall?.[1]).toEqual(expect.objectContaining({
      "primary_release_date.gte": "2026-01-31",
      "primary_release_date.lte": "2026-02-28",
    }));
  });
});
