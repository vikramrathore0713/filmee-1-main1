import type { CarouselMovie } from "../components/LiquidCarousel";
import { fetchTMDB } from "./tmdbService";
import { feedResults, fetchIndianPopularPages, mixRegionalTitles, type TMDBFeedPage, type TMDBFeedResult } from "./regionalFeedService";

const TARGET_COUNT = 10;
const WORLDWIDE_TARGET_COUNT = TARGET_COUNT / 2;
const POSTER_BASE_URL = "https://image.tmdb.org/t/p/w500";
const BACKDROP_BASE_URL = "https://image.tmdb.org/t/p/w1280";
const INDIAN_LANGUAGES = new Set(["hi", "ta", "te", "ml", "kn", "mr", "bn", "pa", "gu", "or", "as"]);

let cachedTrends: { movies: CarouselMovie[]; savedAt: number; day: string } | null = null;

const calendarDate = (date: Date) => [
  date.getFullYear(),
  String(date.getMonth() + 1).padStart(2, "0"),
  String(date.getDate()).padStart(2, "0"),
].join("-");

export function readTrendingMoviesCache() {
  const age = cachedTrends ? Date.now() - cachedTrends.savedAt : Infinity;
  return age >= 0 && age < 5 * 60_000 && cachedTrends?.day === calendarDate(new Date())
    ? cachedTrends.movies : undefined;
}

function releaseWindow(now: Date) {
  // Release dates are calendar dates. Use the member's local day so a title
  // does not disappear from Upcoming merely because UTC crossed midnight.
  const today = calendarDate(now);
  const year = now.getFullYear();
  const tomorrow = new Date(year, now.getMonth(), now.getDate() + 1);
  const nextWeek = new Date(year, now.getMonth(), now.getDate() + 7);
  return {
    today,
    year,
    yearStart: `${year}-01-01`,
    tomorrow: calendarDate(tomorrow),
    through: [calendarDate(nextWeek), `${year}-12-31`].sort()[0],
  };
}

export function normalizeTrendingMovies(results: unknown, now = new Date()): CarouselMovie[] {
  if (!Array.isArray(results)) return [];
  const window = releaseWindow(now);
  const seenIds = new Set<string>();
  const movies: CarouselMovie[] = [];

  for (const result of results) {
    if (!result || typeof result !== "object") continue;
    const movie = result as Record<string, unknown>;
    const id = typeof movie.id === "number" || typeof movie.id === "string" ? String(movie.id) : "";
    const title = typeof movie.title === "string" ? movie.title.trim() : "";
    const posterPath = typeof movie.poster_path === "string" ? movie.poster_path : "";
    const voteAverage = Number(movie.vote_average);
    const releaseDate = typeof movie.release_date === "string" ? movie.release_date : "";
    const parsedRelease = new Date(`${releaseDate}T00:00:00Z`);
    // Never backfill Home with older, undated, or distant-future films.
    if (!id || !title || !posterPath || movie.adult === true || seenIds.has(id) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(releaseDate) || !Number.isFinite(parsedRelease.getTime()) ||
      parsedRelease.toISOString().slice(0, 10) !== releaseDate ||
      releaseDate < window.yearStart || releaseDate > window.through) continue;
    const isUpcoming = releaseDate > window.today;
    if (!isUpcoming && (!Number.isFinite(voteAverage) || voteAverage <= 0 || voteAverage > 10)) continue;
    const backdropPath = typeof movie.backdrop_path === "string" ? movie.backdrop_path : "";
    seenIds.add(id);
    movies.push({
      id,
      title,
      media_type: "movie",
      // Early premiere votes must never masquerade as a released-film score.
      rating: isUpcoming ? undefined : Number(voteAverage.toFixed(1)),
      poster: `${POSTER_BASE_URL}${posterPath}`,
      backdrop: backdropPath ? `${BACKDROP_BASE_URL}${backdropPath}` : undefined,
      year: window.year,
      description: typeof movie.overview === "string" ? movie.overview : undefined,
      releaseDate,
      isUpcoming,
    });
  }
  return movies;
}

const isIndian = (movie: TMDBFeedResult) => movie.origin_country?.length
  ? movie.origin_country.includes("IN")
  : INDIAN_LANGUAGES.has(movie.original_language || "");
const isHollywood = (movie: TMDBFeedResult) => movie.original_language === "en" && !isIndian(movie) &&
  (!movie.origin_country?.length || movie.origin_country.includes("US"));

async function fetchHollywoodPopular(filters: Record<string, string>, signal?: AbortSignal): Promise<TMDBFeedPage> {
  try {
    return await fetchTMDB("/discover/movie", {
      ...filters,
      language: "en-US",
      with_original_language: "en",
      with_origin_country: "US",
      sort_by: "popularity.desc",
      include_adult: "false",
      include_video: "false",
      page: "1",
    }, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    return { results: [] };
  }
}

/** One near-term popular release per region, after its first two released films. */
function includeWeeklyRelease(pool: CarouselMovie[], upcoming: CarouselMovie[]): CarouselMovie[] {
  const seen = new Set<string>();
  const released = pool.filter((movie) => {
    const id = String(movie.id);
    if (movie.isUpcoming || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const release = [...pool, ...upcoming]
    .filter((movie) => movie.isUpcoming && movie.releaseDate)
    .sort((left, right) => left.releaseDate!.localeCompare(right.releaseDate!))[0];
  if (release) released.splice(Math.min(2, released.length), 0, release);
  return released;
}

/** Preserve each visible slot while making upcoming releases chronological. */
function orderUpcomingReleases(movies: CarouselMovie[]): CarouselMovie[] {
  const upcoming = movies
    .filter((movie) => movie.isUpcoming && movie.releaseDate)
    .sort((left, right) => left.releaseDate!.localeCompare(right.releaseDate!));
  let upcomingIndex = 0;
  return movies.map((movie) => movie.isUpcoming ? upcoming[upcomingIndex++] || movie : movie);
}

async function fetchTrends(window: "day" | "week", signal?: AbortSignal): Promise<TMDBFeedPage> {
  try {
    return await fetchTMDB(`/trending/movie/${window}`, { language: "en-US" }, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    return { results: [] };
  }
}

export async function fetchTrendingMovies(signal?: AbortSignal, now = new Date()): Promise<CarouselMovie[]> {
  const window = releaseWindow(now);
  const releasedFilters = {
    "primary_release_date.gte": window.yearStart,
    "primary_release_date.lte": window.today,
  };
  const upcomingFilters = {
    "primary_release_date.gte": window.tomorrow,
    "primary_release_date.lte": window.through,
  };
  const [daily, indianPages, indianUpcomingPages, hollywoodUpcoming] = await Promise.all([
    fetchTrends("day", signal),
    fetchIndianPopularPages("movie", 1, signal, releasedFilters),
    window.tomorrow <= window.through ? fetchIndianPopularPages("movie", 1, signal, upcomingFilters) : Promise.resolve([]),
    window.tomorrow <= window.through ? fetchHollywoodPopular(upcomingFilters, signal) : Promise.resolve({ results: [] }),
  ]);
  let worldwide = normalizeTrendingMovies(feedResults(daily).filter(isHollywood), now);
  let indian = normalizeTrendingMovies([
    ...feedResults(daily).filter(isIndian),
    ...indianPages.flatMap(feedResults),
  ], now);
  const indianIds = new Set(indian.map((movie) => String(movie.id)));

  // Weekly trends and current-year English discovery fill short pools, never older films.
  if (worldwide.filter((movie) => !movie.isUpcoming && !indianIds.has(String(movie.id))).length < WORLDWIDE_TARGET_COUNT ||
    indian.filter((movie) => !movie.isUpcoming).length < WORLDWIDE_TARGET_COUNT) {
    const [weekly, hollywoodReleased] = await Promise.all([
      fetchTrends("week", signal),
      fetchHollywoodPopular(releasedFilters, signal),
    ]);
    worldwide = [...worldwide, ...normalizeTrendingMovies([
      ...feedResults(weekly).filter(isHollywood),
      ...feedResults(hollywoodReleased),
    ], now)];
    indian = [...indian, ...normalizeTrendingMovies(
      feedResults(weekly).filter(isIndian), now,
    )];
  }

  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const indianUpcoming = normalizeTrendingMovies(indianUpcomingPages.flatMap(feedResults), now);
  const allIndianIds = new Set([...indian, ...indianUpcoming].map((movie) => String(movie.id)));
  const movies = orderUpcomingReleases(mixRegionalTitles(
    includeWeeklyRelease(
      worldwide.filter((movie) => !movie.isUpcoming || !allIndianIds.has(String(movie.id))),
      normalizeTrendingMovies(feedResults(hollywoodUpcoming), now).filter((movie) => !allIndianIds.has(String(movie.id))),
    ),
    includeWeeklyRelease(indian, indianUpcoming),
    (movie) => String(movie.id), TARGET_COUNT,
  ));
  cachedTrends = { movies, savedAt: Date.now(), day: calendarDate(now) };
  return movies;
}
