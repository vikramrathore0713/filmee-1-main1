import { fetchTMDB } from "./tmdbService";
import { normalizeTitleLanguage } from "../utils/titleLanguages";
import {
  feedResults,
  fetchIndianPopularPages,
  mixRegionalTitles,
  type TMDBFeedPage,
} from "./regionalFeedService";

export type PopularMediaType = "movie" | "tv";

export interface PopularWeekTitle {
  id: number;
  mediaType: PopularMediaType;
  title: string;
  posterPath: string;
  year: string;
  releaseDate?: string;
  originalLanguage?: string;
  score: number | null;
  rank: number;
}

let cachedChart: { titles: PopularWeekTitle[]; savedAt: number } | null = null;
export function readPopularWeekCache() {
  const age = cachedChart ? Date.now() - cachedChart.savedAt : Infinity;
  return age >= 0 && age < 5 * 60_000 ? cachedChart!.titles : undefined;
}

export function normalizePopularWeekPages(pages: TMDBFeedPage[]): PopularWeekTitle[] {
  const seen = new Set<string>();
  const titles: PopularWeekTitle[] = [];

  for (const result of pages.flatMap(feedResults)) {
    if (
      typeof result.id !== "number" ||
      (result.media_type !== "movie" && result.media_type !== "tv") ||
      result.adult === true ||
      !result.poster_path
    ) {
      continue;
    }

    const title = (result.media_type === "movie" ? result.title : result.name)?.trim();
    if (!title) continue;

    const key = `${result.media_type}:${result.id}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const date = result.media_type === "movie" ? result.release_date : result.first_air_date;
    const voteAverage = result.vote_average;

    titles.push({
      id: result.id,
      mediaType: result.media_type,
      title,
      posterPath: result.poster_path,
      year: date?.slice(0, 4) || "TBA",
      releaseDate: date || undefined,
      originalLanguage: normalizeTitleLanguage(result.original_language),
      score: typeof voteAverage === "number" && voteAverage > 0
        ? Math.min(100, Math.max(0, Math.round(voteAverage * 10)))
        : null,
      rank: titles.length + 1,
    });
  }

  return titles;
}

export async function fetchPopularWeek(signal?: AbortSignal): Promise<PopularWeekTitle[]> {
  const [worldwideRequests, indianMovies, indianSeries] = await Promise.all([
    Promise.allSettled([
      fetchTMDB("/trending/all/week", { language: "en-US", page: "1" }, signal),
      fetchTMDB("/trending/all/week", { language: "en-US", page: "2" }, signal),
    ]),
    fetchIndianPopularPages("movie", 2, signal),
    fetchIndianPopularPages("tv", 2, signal),
  ]);

  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const pages: TMDBFeedPage[] = worldwideRequests.flatMap((request) =>
    request.status === "fulfilled" ? [request.value] : [],
  );
  const worldwide = normalizePopularWeekPages(pages);
  const indian = normalizePopularWeekPages([
    { results: pages.flatMap(feedResults).filter((item) => item.origin_country?.includes("IN")) },
    ...indianMovies,
    ...indianSeries,
  ]);

  // Keep the existing movie/series proportions, and balance each filter separately.
  const targetCount = 40;
  const movieShare = worldwide.length > 0
    ? worldwide.filter((item) => item.mediaType === "movie").length / worldwide.length
    : 0.5;
  const keyOf = (item: PopularWeekTitle) => `${item.mediaType}:${item.id}`;
  const pools = {
    movie: mixRegionalTitles(worldwide.filter((item) => item.mediaType === "movie"),
      indian.filter((item) => item.mediaType === "movie"), keyOf, targetCount),
    tv: mixRegionalTitles(worldwide.filter((item) => item.mediaType === "tv"),
      indian.filter((item) => item.mediaType === "tv"), keyOf, targetCount),
  };
  const movieCount = Math.min(pools.movie.length,
    Math.max(Math.round(targetCount * movieShare), targetCount - pools.tv.length));
  pools.movie = pools.movie.slice(0, movieCount);
  pools.tv = pools.tv.slice(0, targetCount - movieCount);
  const titles: PopularWeekTitle[] = [];
  for (let index = 0; index < targetCount; index++) {
    const mediaType = worldwide.length > 0
      ? worldwide[index % worldwide.length].mediaType
      : (index % 2 === 0 ? "movie" : "tv");
    const item = pools[mediaType].shift() ?? pools[mediaType === "movie" ? "tv" : "movie"].shift();
    if (item) titles.push({ ...item, rank: titles.length + 1 });
  }

  if (titles.length === 0 && worldwideRequests.every((request) => request.status === "rejected") &&
    indianMovies.length === 0 && indianSeries.length === 0) {
    throw new Error("Popular titles are temporarily unavailable");
  }
  cachedChart = { titles, savedAt: Date.now() };
  return titles;
}
