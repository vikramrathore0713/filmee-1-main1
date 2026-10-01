import { fetchTMDB } from "./tmdbService";
import { normalizePopularWeekPages, type PopularWeekTitle } from "./popularWeekService";
import { feedResults, fetchIndianPopularPages, mixRegionalTitles, type TMDBFeedPage } from "./regionalFeedService";

const formatDate = (date: Date) => [
  date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0"),
].join("-");

function upcomingWindow(now: Date) {
  const firstDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 4, 0).getDate();
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 3, Math.min(now.getDate(), lastDayOfMonth));
  return { earliest: formatDate(firstDay), latest: formatDate(lastDay) };
}

const isValidDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  return formatDate(new Date(year, month - 1, day)) === value;
};

let cachedUpcoming: { titles: PopularWeekTitle[]; savedAt: number } | null = null;
export function readUpcomingPopularCache() {
  const age = cachedUpcoming ? Date.now() - cachedUpcoming.savedAt : Infinity;
  return age >= 0 && age < 5 * 60_000 ? cachedUpcoming!.titles : undefined;
}

/** Select popular upcoming movies from each region, then display earliest releases first. */
export async function fetchUpcomingPopularMovies(signal?: AbortSignal): Promise<PopularWeekTitle[]> {
  const { earliest, latest } = upcomingWindow(new Date());
  const params = {
    language: "en-US",
    sort_by: "popularity.desc",
    include_adult: "false",
    include_video: "false",
    "primary_release_date.gte": earliest,
    "primary_release_date.lte": latest,
  };
  const [worldwideRequests, indianPages] = await Promise.all([
    Promise.allSettled([1, 2].map((page) =>
      fetchTMDB("/discover/movie", { ...params, page: String(page) }, signal),
    )),
    fetchIndianPopularPages("movie", 2, signal, params),
  ]);
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (worldwideRequests.every((request) => request.status === "rejected") && indianPages.length === 0) {
    throw new Error("Upcoming movies are temporarily unavailable");
  }

  const pages: TMDBFeedPage[] = worldwideRequests.flatMap((request) => request.status === "fulfilled"
    ? [{ results: feedResults(request.value).map((item) => ({ ...item, media_type: "movie" })) }]
    : []);
  const normalize = (source: TMDBFeedPage[]) => normalizePopularWeekPages(source).filter((item) =>
    item.releaseDate && isValidDate(item.releaseDate) && item.releaseDate >= earliest && item.releaseDate <= latest,
  );
  const worldwide = normalize(pages);
  const indian = normalize([
    { results: pages.flatMap(feedResults).filter((item) => item.origin_country?.includes("IN")) },
    ...indianPages,
  ]);
  const titles = mixRegionalTitles(worldwide, indian, (item) => String(item.id), 40)
    .sort((a, b) => (a.releaseDate ?? "").localeCompare(b.releaseDate ?? ""))
    .map((item, index) => ({ ...item, rank: index + 1 }));
  cachedUpcoming = { titles, savedAt: Date.now() };
  return titles;
}
