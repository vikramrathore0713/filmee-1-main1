import type { CarouselMovie } from "../components/LiquidCarousel";
import { fetchTMDB } from "./tmdbService";
import { feedResults, fetchIndianPopularPages, mixRegionalTitles, type TMDBFeedPage } from "./regionalFeedService";

const TARGET_COUNT = 10;
const WORLDWIDE_TARGET_COUNT = TARGET_COUNT / 2;
const POSTER_BASE_URL = "https://image.tmdb.org/t/p/w500";
const BACKDROP_BASE_URL = "https://image.tmdb.org/t/p/w1280";

export function normalizeTrendingMovies(results: unknown): CarouselMovie[] {
  if (!Array.isArray(results)) return [];
  const seenIds = new Set<string>();
  const movies: CarouselMovie[] = [];

  for (const result of results) {
    if (!result || typeof result !== "object") continue;
    const movie = result as Record<string, unknown>;
    const id = typeof movie.id === "number" || typeof movie.id === "string" ? String(movie.id) : "";
    const title = typeof movie.title === "string" ? movie.title.trim() : "";
    const posterPath = typeof movie.poster_path === "string" ? movie.poster_path : "";
    const voteAverage = Number(movie.vote_average);
    if (!id || !title || !posterPath || movie.adult === true ||
      !Number.isFinite(voteAverage) || voteAverage <= 0 || seenIds.has(id)) continue;

    const releaseDate = typeof movie.release_date === "string" ? movie.release_date : undefined;
    const releaseYear = releaseDate ? Number.parseInt(releaseDate.slice(0, 4), 10) : undefined;
    const backdropPath = typeof movie.backdrop_path === "string" ? movie.backdrop_path : "";
    seenIds.add(id);
    movies.push({
      id,
      title,
      media_type: "movie",
      rating: Number(voteAverage.toFixed(1)),
      poster: `${POSTER_BASE_URL}${posterPath}`,
      backdrop: backdropPath ? `${BACKDROP_BASE_URL}${backdropPath}` : undefined,
      year: releaseYear && Number.isFinite(releaseYear) ? releaseYear : undefined,
      description: typeof movie.overview === "string" ? movie.overview : undefined,
      releaseDate,
    });
  }
  return movies;
}

async function fetchTrends(window: "day" | "week", signal?: AbortSignal): Promise<TMDBFeedPage> {
  try {
    return await fetchTMDB(`/trending/movie/${window}`, { language: "en-US" }, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    return { results: [] };
  }
}

export async function fetchTrendingMovies(signal?: AbortSignal): Promise<CarouselMovie[]> {
  const [daily, indianPages] = await Promise.all([
    fetchTrends("day", signal),
    fetchIndianPopularPages("movie", 1, signal),
  ]);
  let worldwide = normalizeTrendingMovies(feedResults(daily));
  let indian = normalizeTrendingMovies([
    ...feedResults(daily).filter((item) => item.origin_country?.includes("IN")),
    ...indianPages.flatMap(feedResults),
  ]);
  const indianIds = new Set(indian.map((movie) => String(movie.id)));

  // Weekly trends fill any missing worldwide slots after Indian titles are counted.
  if (worldwide.filter((movie) => !indianIds.has(String(movie.id))).length < WORLDWIDE_TARGET_COUNT) {
    const weekly = await fetchTrends("week", signal);
    worldwide = [...worldwide, ...normalizeTrendingMovies(feedResults(weekly))];
    indian = [...indian, ...normalizeTrendingMovies(
      feedResults(weekly).filter((item) => item.origin_country?.includes("IN")),
    )];
  }

  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  return mixRegionalTitles(worldwide, indian, (movie) => String(movie.id), TARGET_COUNT);
}
