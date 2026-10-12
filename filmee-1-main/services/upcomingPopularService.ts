import { fetchTMDB } from "./tmdbService";
import type { PopularWeekTitle } from "./popularWeekService";
import { feedResults, type TMDBFeedPage } from "./regionalFeedService";
import { normalizeTitleLanguage } from "../utils/titleLanguages";

const PAGE_CONCURRENCY = 6;
const TMDB_MAX_PAGES = 500;
const UPCOMING_LANGUAGES = new Set(['en', 'hi', 'ta', 'te', 'kn', 'ml', 'pa']);
const formatDate = (date: Date) => [
  date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0"),
].join("-");

function upcomingWindow(now: Date) {
  const firstDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 7, 0).getDate();
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 6, Math.min(now.getDate(), lastDayOfMonth));
  return { earliest: formatDate(firstDay), latest: formatDate(lastDay) };
}

const isValidDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  return formatDate(new Date(year, month - 1, day)) === value;
};

let cachedUpcoming: { titles: PopularWeekTitle[]; savedAt: number; earliest: string } | null = null;
export function readUpcomingPopularCache() {
  const age = cachedUpcoming ? Date.now() - cachedUpcoming.savedAt : Infinity;
  return age >= 0 && age < 5 * 60_000 && cachedUpcoming?.earliest === upcomingWindow(new Date()).earliest
    ? cachedUpcoming.titles : undefined;
}

function normalizeUpcoming(pages: TMDBFeedPage[], earliest: string, latest: string) {
  const titles = new Map<number, PopularWeekTitle>();
  for (const item of pages.flatMap(feedResults)) {
    const originalLanguage = normalizeTitleLanguage(item.original_language);
    if (typeof item.id !== "number" || !Number.isSafeInteger(item.id) || item.id <= 0 || item.adult === true ||
      !originalLanguage || !UPCOMING_LANGUAGES.has(originalLanguage) ||
      typeof item.release_date !== "string" || !isValidDate(item.release_date) ||
      item.release_date < earliest || item.release_date > latest) continue;
    const title = item.title?.trim();
    if (!title || titles.has(item.id)) continue;
    titles.set(item.id, {
      id: item.id, mediaType: "movie", title, posterPath: item.poster_path || "",
      year: item.release_date.slice(0, 4), releaseDate: item.release_date,
      originalLanguage, score: null, rank: 0,
    });
  }
  return [...titles.values()]
    .sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!))
    .map((item, index) => ({ ...item, rank: index + 1 }));
}

/** Discover all dated movies in the seven supported languages; cache only complete catalogues. */
export async function fetchUpcomingPopularMovies(
  signal?: AbortSignal,
  onProgress?: (titles: PopularWeekTitle[]) => void,
): Promise<PopularWeekTitle[]> {
  const { earliest, latest } = upcomingWindow(new Date());
  const params = {
    language: "en-US", sort_by: "popularity.desc", include_adult: "false", include_video: "false",
    with_original_language: [...UPCOMING_LANGUAGES].join('|'),
    "primary_release_date.gte": earliest, "primary_release_date.lte": latest,
  };
  const aborted = () => { if (signal?.aborted) throw new DOMException("Aborted", "AbortError"); };
  const request = async (page: number, filters = params) => {
    // Retry a transient page error before treating the catalogue as incomplete.
    for (let attempt = 0; attempt < 2; attempt++) {
      aborted();
      try { return await fetchTMDB("/discover/movie", { ...filters, page: String(page) }, signal); }
      catch (error) { aborted(); if (attempt === 1) throw error; }
    }
  };
  const pages: TMDBFeedPage[] = [];
  const publish = () => { aborted(); onProgress?.(normalizeUpcoming(pages, earliest, latest)); };
  const collect = async (filters: typeof params) => {
    const first = await request(1, filters);
    aborted();
    const totalPages = Number.isFinite(first?.total_pages) ? Math.max(1, Math.floor(first.total_pages)) : 1;
    if (totalPages > TMDB_MAX_PAGES) return false;
    pages.push(first);
    publish();
    for (let start = 2; start <= totalPages; start += PAGE_CONCURRENCY) {
      const batch = await Promise.allSettled(Array.from({ length: Math.min(PAGE_CONCURRENCY, totalPages - start + 1) },
        (_, index) => request(start + index, filters)));
      aborted();
      const failure = batch.find(result => result.status === "rejected");
      if (failure?.status === "rejected") throw failure.reason;
      pages.push(...batch.flatMap(result => result.status === "fulfilled" ? [result.value] : []));
      publish();
    }
    return true;
  };
  try {
    if (!await collect(params)) {
      // TMDB permits 500 pages per query. Partition larger windows by month
      // instead of dropping their later or less popular releases.
      for (let start = earliest; start <= latest;) {
        const [year, month] = start.split("-").map(Number);
        const end = [formatDate(new Date(year, month, 0)), latest].sort()[0];
        if (!await collect({ ...params, "primary_release_date.gte": start, "primary_release_date.lte": end })) {
          throw new Error("Upcoming catalogue exceeds the source pagination limit");
        }
        start = formatDate(new Date(year, month, 1));
      }
    }
    aborted();
    const titles = normalizeUpcoming(pages, earliest, latest);
    cachedUpcoming = { titles, savedAt: Date.now(), earliest };
    return titles;
  } catch (error) {
    aborted();
    throw new Error("Upcoming movies are temporarily unavailable", { cause: error });
  }
}
