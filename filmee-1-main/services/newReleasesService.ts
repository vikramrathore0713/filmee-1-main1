import { fetchTMDB } from "./tmdbService";
import { normalizePopularWeekPages, type PopularWeekTitle } from "./popularWeekService";
import { feedResults, mixRegionalTitles, type TMDBFeedPage } from "./regionalFeedService";

const formatDate = (date: Date) => [
  date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0"),
].join("-");

/** Calendar dates use the viewer's day, including today and the previous fourteen days. */
export function newReleasesWindow(now = new Date()) {
  return {
    earliest: formatDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14)),
    latest: formatDate(now),
  };
}

const isValidDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  return formatDate(new Date(year, month - 1, day)) === value;
};

let cachedReleases: { titles: PopularWeekTitle[]; savedAt: number; day: string } | null = null;
export function readNewReleasesCache() {
  const age = cachedReleases ? Date.now() - cachedReleases.savedAt : Infinity;
  return age >= 0 && age < 5 * 60_000 && cachedReleases?.day === newReleasesWindow().latest
    ? cachedReleases.titles : undefined;
}

/** Indian cinema and US-origin movies, globally ordered from today's releases backward. */
export async function fetchNewReleases(signal?: AbortSignal): Promise<PopularWeekTitle[]> {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const cached = readNewReleasesCache();
  if (cached) return cached;
  const today = new Date();
  const { latest } = newReleasesWindow(today);
  const params = {
    language: "en-US",
    sort_by: "popularity.desc",
    include_adult: "false",
    include_video: "false",
    page: "1",
  };
  const dates = Array.from({ length: 15 }, (_, index) =>
    formatDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - index)),
  );
  // Query each date independently: a busy release day (including shorts) must
  // not consume the page budget and hide earlier releases in the two-week window. Each
  // date gets up to twenty popular movies from each industry before merging.
  const requests = await Promise.allSettled(dates.flatMap((day) => ["IN", "US"].map((country) =>
    fetchTMDB("/discover/movie", {
      ...params, with_origin_country: country,
      "primary_release_date.gte": day, "primary_release_date.lte": day,
    }, signal),
  )));
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (requests.every((request) => request.status === "rejected")) {
    throw new Error("New releases are temporarily unavailable");
  }
  const normalize = (request: PromiseSettledResult<TMDBFeedPage>, day: string) => request.status === "fulfilled"
    ? normalizePopularWeekPages([{ results: feedResults(request.value).map((item) => ({ ...item, media_type: "movie" })) }])
      .filter((item) => item.releaseDate && isValidDate(item.releaseDate) && item.releaseDate === day)
    : [];
  const titles = dates.flatMap((day, index) => mixRegionalTitles(
    normalize(requests[index * 2 + 1], day), normalize(requests[index * 2], day), (item) => String(item.id), 40,
  ))
    .sort((a, b) => b.releaseDate!.localeCompare(a.releaseDate!))
    .map((item, index) => ({ ...item, rank: index + 1 }));
  cachedReleases = { titles, savedAt: Date.now(), day: latest };
  return titles;
}
