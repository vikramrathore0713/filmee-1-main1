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
      with_original_language: "en|hi|ta|te|kn|ml|pa",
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
              original_language: "hi",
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
            original_language: "te",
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
        originalLanguage: "te",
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

  it("fetches every source page without a popularity cutoff", async () => {
    fetchTMDBMock.mockImplementation((_endpoint: string, params: Record<string, string>) =>
      Promise.resolve({
        page: Number(params.page),
        total_pages: 99,
        results: [],
      }),
    );

    await getUpcomingReleases({ region: "US" });

    expect(fetchTMDBMock).toHaveBeenCalledTimes(198);
    const requestedPages = fetchTMDBMock.mock.calls.map((call) => call[1].page);
    expect(requestedPages.filter((page) => page === "99")).toHaveLength(2);
    expect(requestedPages).toContain("5");
  });

  it("excludes unsupported, malformed and missing languages without requesting title details", async () => {
    fetchTMDBMock.mockImplementation((endpoint: string) => Promise.resolve({
      total_pages: 1,
      results: endpoint === "/discover/movie" ? [
        { id: 40, title: "Unknown language", release_date: "2026-08-02", original_language: "xx" },
        { id: 41, title: "Malformed language", release_date: "2026-08-02", original_language: "english" },
        { id: 42, title: "Missing language", release_date: "2026-08-02" },
        { id: 43, title: "French", release_date: "2026-08-02", original_language: "fr" },
        { id: 44, title: "Punjabi", release_date: "2026-08-02", original_language: " PA " },
      ] : [],
    }));

    const releases = await getUpcomingReleases();
    expect(releases).toEqual([expect.objectContaining({id: "44", originalLanguage: "pa"})]);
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
          ? [{ id: 31, title: "Still included", original_language: "en", release_date: "2026-08-02" }]
          : [],
      });
    });

    const partial = vi.fn();
    const releases = await getUpcomingReleases({ region: "US", onPartialCoverage: partial });

    expect(partial).toHaveBeenCalledOnce();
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
  it("covers the complete selected year through December across original languages", async () => {
    fetchTMDBMock.mockImplementation((endpoint: string, params: Record<string, string>) => Promise.resolve({
      total_pages: endpoint === "/discover/movie" ? 5 : 1,
      results: endpoint === "/discover/movie" && params.page === "5" ? [
        ...["en", "hi", "ta", "te", "ml", "kn", "pa"].map((language, index) => ({
          id: 100 + index, title: `${language} film`, original_language: language, release_date: "2027-12-31",
        })),
        { id: 120, title: "New Year", original_language: "en", release_date: "2027-01-01" },
        { id: 121, title: "Wrong year", original_language: "en", release_date: "2028-01-01" },
        { id: 122, title: "Invalid date", original_language: "en", release_date: "2027-02-29" },
        { id: 123, title: "Year only", original_language: "en", release_date: "2027" },
        { id: 124, title: "TBA", original_language: "en", release_date: null },
      ] : endpoint === "/discover/tv" ? [{ id: 201, name: "December premiere", first_air_date: "2027-12-30", original_language: "pa" }] : [],
    }));
    const releases = await getUpcomingReleases({ year: 2027 });
    expect(releases).toHaveLength(9);
    expect(releases[0].releaseDate).toBe("2027-01-01");
    expect(releases.at(-1)?.releaseDate).toBe("2027-12-31");
    expect(releases.map(release => release.originalLanguage)).toEqual(expect.arrayContaining(["en", "hi", "ta", "te", "ml", "kn", "pa"]));
    expect(fetchTMDBMock.mock.calls.every(([endpoint, params]) => params[endpoint === "/discover/movie" ? "primary_release_date.gte" : "first_air_date.gte"] === "2027-01-01" &&
      params[endpoint === "/discover/movie" ? "primary_release_date.lte" : "first_air_date.lte"] === "2027-12-31")).toBe(true);
    expect(fetchTMDBMock.mock.calls.every(([, params]) => params.with_original_language === "en|hi|ta|te|kn|ml|pa" && !params.region)).toBe(true);
  });

  it("bounds concurrent requests while retaining languages on the last source page", async () => {
    let running = 0;
    let peak = 0;
    fetchTMDBMock.mockImplementation(async (endpoint: string, params: Record<string, string>) => {
      peak = Math.max(peak, ++running);
      await new Promise(resolve => setTimeout(resolve, 0));
      running--;
      return { total_pages: 7, results: params.page === "7" ? [{ id: endpoint === "/discover/movie" ? 701 : 702,
        title: "Last Malayalam film", name: "Last Punjabi series", original_language: endpoint === "/discover/movie" ? "ml" : "pa",
        release_date: "2027-12-31", first_air_date: "2027-12-30" }] : [] };
    });
    const releases = await getUpcomingReleases({ year: 2027 });
    expect(peak).toBeLessThanOrEqual(6);
    expect(fetchTMDBMock).toHaveBeenCalledTimes(14);
    expect(releases.map(release => release.originalLanguage)).toEqual(["pa", "ml"]);
  });

  it("splits date windows beyond TMDB's accessible page limit", async () => {
    fetchTMDBMock.mockImplementation((endpoint: string, params: Record<string, string>) => Promise.resolve({
      total_pages: endpoint === "/discover/movie" && params["primary_release_date.gte"] === "2027-01-01" && params["primary_release_date.lte"] === "2027-12-31" ? 501 : 1,
      results: endpoint === "/discover/movie" && params["primary_release_date.lte"] === "2027-12-31" && params["primary_release_date.gte"] !== "2027-01-01"
        ? [{ id: 800, title: "Late Punjabi film", release_date: "2027-12-31", original_language: "pa" }] : [],
    }));
    const releases = await getUpcomingReleases({ year: 2027 });
    expect(releases).toEqual([expect.objectContaining({ id: "800", originalLanguage: "pa" })]);
    const movieCalls = fetchTMDBMock.mock.calls.filter(([endpoint]) => endpoint === "/discover/movie");
    expect(movieCalls).toHaveLength(3);
    expect(movieCalls[1][1]["primary_release_date.lte"]).toBe("2027-07-02");
    expect(movieCalls[2][1]["primary_release_date.gte"]).toBe("2027-07-03");
    expect(movieCalls.every(([, params]) => Number(params.page) <= 500)).toBe(true);
  });

  it("rejects invalid years before requesting catalogue pages", async () => {
    await expect(getUpcomingReleases({ year: 2027.5 })).rejects.toThrow("Invalid release calendar year");
    expect(fetchTMDBMock).not.toHaveBeenCalled();
  });

  it("stops pagination when the caller cancels", async () => {
    const controller = new AbortController();
    fetchTMDBMock.mockImplementation(async () => { controller.abort(); return { total_pages: 7, results: [] }; });
    await expect(getUpcomingReleases({ signal: controller.signal })).rejects.toHaveProperty("name", "AbortError");
    expect(fetchTMDBMock).toHaveBeenCalledTimes(1);
  });

  it("preserves films with a retry signal when the new-series source is unavailable", async () => {
    const partial = vi.fn();
    fetchTMDBMock.mockImplementation((endpoint: string) => endpoint === "/discover/tv" ? Promise.reject(new Error("offline")) :
      Promise.resolve({total_pages: 1, results: [{id: 501, title: "Hindi December film", release_date: "2027-12-31", original_language: "hi"}]}));
    const releases = await getUpcomingReleases({year: 2027, onPartialCoverage: partial});
    expect(releases).toEqual([expect.objectContaining({id: "501", originalLanguage: "hi"})]);
    expect(partial).toHaveBeenCalledOnce();
  });

});
