import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchTMDBMock = vi.hoisted(() => vi.fn());
vi.mock("../services/tmdbService", () => ({ fetchTMDB: fetchTMDBMock }));

import { fetchIndianPopularPages, mixRegionalTitles, type TMDBFeedResult } from "../services/regionalFeedService";
import { fetchTrendingMovies, normalizeTrendingMovies } from "../services/trendingMovieService";
import { fetchPopularWeek } from "../services/popularWeekService";

function titles(start: number, count: number, mediaType: "movie" | "tv" = "movie"): TMDBFeedResult[] {
  return Array.from({ length: count }, (_, index) => ({
    id: start + index,
    media_type: mediaType,
    ...(mediaType === "movie" ? { title: `Film ${start + index}` } : { name: `Series ${start + index}` }),
    poster_path: `/${start + index}.jpg`,
    backdrop_path: `/${start + index}-backdrop.jpg`,
    vote_average: 8.2,
    release_date: "2026-09-01",
  }));
}

beforeEach(() => {
  fetchTMDBMock.mockReset();
});

describe("regional feed blending", () => {
  it("alternates sources, counts overlaps as Indian, and preserves trending priority", () => {
    const mixed = mixRegionalTitles([1, 2, 3, 4, 5, 6], [9, 3, 10, 11], String, 6);
    expect(mixed).toEqual([3, 1, 9, 2, 10, 4]);
    expect(new Set(mixed).size).toBe(6);
  });

  it("backfills a scarce pool without duplicates or dropping available titles", () => {
    expect(mixRegionalTitles([1, 1, 2, 3, 4, 5], [9, 9], String, 6)).toEqual([9, 1, 2, 3, 4, 5]);
    expect(mixRegionalTitles([], [9, 9, 10], String, 10)).toEqual([9, 10]);
    expect(mixRegionalTitles([1, 2], [], String, 10)).toEqual([1, 2]);
  });

  it("uses country of origin and popularity, retaining successful discovery pages", async () => {
    fetchTMDBMock.mockResolvedValueOnce({ results: titles(100, 1) }).mockRejectedValueOnce(new Error("offline"));
    const pages = await fetchIndianPopularPages("movie", 2);
    expect(pages.flatMap((page) => page.results ?? [])).toEqual(titles(100, 1));
    expect(fetchTMDBMock).toHaveBeenCalledWith("/discover/movie", expect.objectContaining({
      with_origin_country: "IN", sort_by: "popularity.desc", language: "en-US", include_adult: "false", page: "1",
    }), undefined);
    expect(fetchTMDBMock.mock.calls[0][1]).not.toHaveProperty("with_original_language");
    expect(fetchTMDBMock.mock.calls[0][1]).not.toHaveProperty("region");
  });
});

describe("home trending feed", () => {
  it("shows five Indian and five worldwide movies, preferring Indian movies already trending", async () => {
    fetchTMDBMock.mockImplementation(async (endpoint: string) => ({
      results: endpoint === "/discover/movie" ? [...titles(100, 15), ...titles(2, 1)] : titles(1, 20),
    }));
    const movies = await fetchTrendingMovies();
    expect(movies.map((movie) => movie.id)).toEqual(["2", "1", "100", "3", "101", "4", "102", "5", "103", "6"]);
    expect(movies[0]).toMatchObject({ rating: 8.2, year: 2026, media_type: "movie", poster: "https://image.tmdb.org/t/p/w500/2.jpg" });
    expect(fetchTMDBMock).not.toHaveBeenCalledWith("/trending/movie/week", expect.anything(), undefined);
  });

  it("fills worldwide slots from weekly trends when the daily pool contains too few", async () => {
    fetchTMDBMock.mockImplementation(async (endpoint: string) => ({ results:
      endpoint === "/discover/movie" ? titles(100, 20) :
        endpoint.endsWith("/day") ? [...titles(100, 12), ...titles(1, 2)] : titles(1, 20),
    }));
    const movies = await fetchTrendingMovies();
    expect(movies.filter((movie) => Number(movie.id) >= 100)).toHaveLength(5);
    expect(movies.filter((movie) => Number(movie.id) < 100)).toHaveLength(5);
    expect(new Set(movies.map((movie) => movie.id)).size).toBe(10);
    expect(fetchTMDBMock).toHaveBeenCalledWith("/trending/movie/week", { language: "en-US" }, undefined);
  });

  it("uses weekly trends when the daily request fails", async () => {
    fetchTMDBMock.mockImplementation(async (endpoint: string) => {
      if (endpoint.endsWith("/day")) throw new Error("offline");
      return { results: endpoint === "/discover/movie" ? titles(100, 20) : titles(1, 20) };
    });
    expect(await fetchTrendingMovies()).toHaveLength(10);
    expect(fetchTMDBMock).toHaveBeenCalledWith("/trending/movie/week", { language: "en-US" }, undefined);
  });

  it.each(["indian", "worldwide"])("keeps displaying movies when the %s source fails", async (failedSource) => {
    fetchTMDBMock.mockImplementation(async (endpoint: string) => {
      if ((endpoint === "/discover/movie") === (failedSource === "indian")) throw new Error("offline");
      return { results: titles(endpoint === "/discover/movie" ? 100 : 1, 20) };
    });
    const movies = await fetchTrendingMovies();
    expect(movies).toHaveLength(10);
    expect(movies.every((movie) => (Number(movie.id) >= 100) === (failedSource === "worldwide"))).toBe(true);
  });

  it("filters unusable, adult and unrated titles before selecting the regional quota", () => {
    expect(normalizeTrendingMovies([
      null, ...titles(1, 1), ...titles(1, 1),
      { ...titles(2, 1)[0], adult: true }, { ...titles(3, 1)[0], vote_average: 0 },
      { ...titles(4, 1)[0], poster_path: null }, { ...titles(5, 1)[0], title: " " },
    ]).map((movie) => movie.id)).toEqual(["1"]);
  });

  it("returns an empty feed when all sources are unavailable", async () => {
    fetchTMDBMock.mockRejectedValue(new Error("offline"));
    expect(await fetchTrendingMovies()).toEqual([]);
  });
});

describe("popular weekly feed", () => {
  it("balances both media filters, keeps their proportions, and assigns consecutive display ranks", async () => {
    fetchTMDBMock.mockImplementation(async (endpoint: string, params: Record<string, string>) => {
      const secondPage = params.page === "2";
      if (endpoint === "/discover/movie") return { results: [...titles(100 + (secondPage ? 20 : 0), 20), ...titles(2, 1)] };
      if (endpoint === "/discover/tv") return { results: titles(200 + (secondPage ? 20 : 0), 20, "tv") };
      const series = titles(secondPage ? 7 : 1, 6, "tv");
      if (!secondPage) series[0].origin_country = ["IN"];
      return { results: [...titles(secondPage ? 15 : 1, 14), ...series] };
    });

    const results = await fetchPopularWeek();
    const movies = results.filter((item) => item.mediaType === "movie");
    const series = results.filter((item) => item.mediaType === "tv");
    expect(results).toHaveLength(40);
    expect(movies).toHaveLength(28);
    expect(series).toHaveLength(12);
    expect(movies.filter((item) => item.id >= 100 || item.id === 2)).toHaveLength(14);
    expect(series.filter((item) => item.id >= 200 || item.id === 1)).toHaveLength(6);
    expect(movies[0].id).toBe(2);
    expect(series[0].id).toBe(1);
    expect(results.map((item) => item.rank)).toEqual(Array.from({ length: 40 }, (_, index) => index + 1));
    expect(new Set(results.map((item) => `${item.mediaType}:${item.id}`)).size).toBe(40);
  });

  it("keeps worldwide rankings when discovery fails", async () => {
    fetchTMDBMock.mockImplementation(async (endpoint: string, params: Record<string, string>) => {
      if (endpoint.startsWith("/discover")) throw new Error("offline");
      return { results: titles(params.page === "1" ? 1 : 21, 20) };
    });
    expect((await fetchPopularWeek()).map((item) => item.id)).toEqual(Array.from({ length: 40 }, (_, index) => index + 1));
  });

  it("keeps Indian titles when worldwide trends fail", async () => {
    fetchTMDBMock.mockImplementation(async (endpoint: string, params: Record<string, string>) => {
      if (endpoint.startsWith("/trending")) throw new Error("offline");
      return { results: titles(params.page === "1" ? 100 : 120, 20, endpoint.endsWith("/tv") ? "tv" : "movie") };
    });
    const results = await fetchPopularWeek();
    expect(results).toHaveLength(40);
    expect(results.filter((item) => item.mediaType === "movie")).toHaveLength(20);
    expect(results.filter((item) => item.mediaType === "tv")).toHaveLength(20);
  });

  it("signals failure for the page retry when every request fails", async () => {
    fetchTMDBMock.mockRejectedValue(new Error("offline"));
    await expect(fetchPopularWeek()).rejects.toThrow("Popular titles are temporarily unavailable");
  });

  it("fills the grid with the available media type when the other type has no results", async () => {
    fetchTMDBMock.mockImplementation(async (endpoint: string, params: Record<string, string>) => {
      if (endpoint.startsWith("/trending")) throw new Error("offline");
      return { results: endpoint === "/discover/movie" ? titles(params.page === "1" ? 100 : 120, 20) : [] };
    });
    const results = await fetchPopularWeek();
    expect(results).toHaveLength(40);
    expect(results.every((item) => item.mediaType === "movie")).toBe(true);
  });

  it("does not publish a partially loaded feed after cancellation", async () => {
    fetchTMDBMock.mockResolvedValue({ results: titles(1, 20) });
    const controller = new AbortController();
    const request = fetchPopularWeek(controller.signal);
    controller.abort();
    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchTMDBMock.mock.calls.every((call) => call[2] === controller.signal)).toBe(true);
  });
});
