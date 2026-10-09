import { fetchTMDB } from "./tmdbService";
import { fetchTrendingMovies } from "./trendingMovieService";

export interface ShowcaseMovie {
  id: number;
  title: string;
  poster: string;
  backdrop?: string;
  releaseDate: string;
  rating?: number;
  status: "recent" | "upcoming";
  isFallback?: boolean;
}

interface TMDBMovie {
  id?: number;
  title?: string;
  original_title?: string;
  adult?: boolean;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  vote_average?: number;
  popularity?: number;
}

interface RankedShowcaseMovie extends ShowcaseMovie {
  popularity: number;
}

interface CachedShowcase {
  cachedAt: string;
  movies: ShowcaseMovie[];
}

const POSTER_BASE_URL = "https://image.tmdb.org/t/p/w500";
const BACKDROP_BASE_URL = "https://image.tmdb.org/t/p/w1280";
const CACHE_PREFIX = "filmee:current-movie-showcase:v2";
const MAX_MOVIES_PER_STATUS = 6;
const BROWSER_CACHE_TTL_MS = 150 * 24 * 60 * 60 * 1000;

// Do not ship a permanent snapshot of TMDB metadata. The existing rail already
// has an empty/loading state for the rare case where both live data and a fresh
// browser cache are unavailable.
const STATIC_FALLBACK: ShowcaseMovie[] = [];

const formatLocalDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const shiftLocalDate = (date: Date, days: number) => {
  const shifted = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  shifted.setDate(shifted.getDate() + days);
  return formatLocalDate(shifted);
};

const getBrowserRegion = () => {
  if (typeof navigator === "undefined") return undefined;

  const locales = navigator.languages?.length ? navigator.languages : [navigator.language];

  for (const locale of locales) {
    if (!locale) continue;

    try {
      const region = new Intl.Locale(locale).region;
      if (region && /^[A-Z]{2}$/.test(region)) return region;
    } catch {
      const match = locale.match(/[-_]([a-z]{2})(?:$|[-_])/i);
      if (match) return match[1].toUpperCase();
    }
  }

  return undefined;
};

const isShowcaseMovie = (value: unknown): value is ShowcaseMovie => {
  if (!value || typeof value !== "object") return false;
  const movie = value as Partial<ShowcaseMovie>;
  return (
    typeof movie.id === "number" &&
    typeof movie.title === "string" &&
    typeof movie.poster === "string" &&
    typeof movie.releaseDate === "string" &&
    (movie.status === "recent" || movie.status === "upcoming")
  );
};

const isCachedShowcase = (value: unknown): value is CachedShowcase => {
  if (!value || typeof value !== "object") return false;
  const cache = value as Partial<CachedShowcase>;
  return (
    typeof cache.cachedAt === "string" &&
    Array.isArray(cache.movies) &&
    cache.movies.length > 0 &&
    cache.movies.every(isShowcaseMovie)
  );
};

const isFreshCache = (cache: CachedShowcase, now = Date.now()) => {
  const cachedAt = new Date(cache.cachedAt).getTime();
  return Number.isFinite(cachedAt) && now - cachedAt >= 0 && now - cachedAt < BROWSER_CACHE_TTL_MS;
};

const purgeExpiredMovieCaches = () => {
  if (typeof window === "undefined") return;

  for (const storage of [window.sessionStorage, window.localStorage]) {
    try {
      const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index))
        .filter((key): key is string => Boolean(key?.startsWith(CACHE_PREFIX)));
      keys.forEach((key) => {
        try {
          const parsed: unknown = JSON.parse(storage.getItem(key) || "null");
          if (!isCachedShowcase(parsed) || !isFreshCache(parsed)) storage.removeItem(key);
        } catch {
          storage.removeItem(key);
        }
      });
    } catch {
      // Storage can be unavailable in private/locked-down browsing contexts.
    }
  }
};

const readCache = (key: string) => {
  if (typeof window === "undefined") return undefined;

  for (const storage of [window.sessionStorage, window.localStorage]) {
    try {
      const cached = storage.getItem(key);
      if (!cached) continue;
      const parsed: unknown = JSON.parse(cached);
      if (isCachedShowcase(parsed) && isFreshCache(parsed)) {
        return parsed.movies;
      }
      storage.removeItem(key);
    } catch {
      // Storage or a stale cache entry can be unavailable without blocking the page.
    }
  }

  return undefined;
};

const writeCache = (key: string, movies: ShowcaseMovie[]) => {
  if (typeof window === "undefined") return;

  const serializedMovies = JSON.stringify({
    cachedAt: new Date().toISOString(),
    movies,
  } satisfies CachedShowcase);
  for (const storage of [window.sessionStorage, window.localStorage]) {
    try {
      storage.setItem(key, serializedMovies);
    } catch {
      // Storage may be blocked by the browser. The live result can still be used.
    }
  }
};

const collectResults = (result: PromiseSettledResult<unknown>) => {
  if (result.status !== "fulfilled" || !result.value || typeof result.value !== "object") {
    return [] as TMDBMovie[];
  }

  const results = (result.value as { results?: unknown }).results;
  return Array.isArray(results) ? (results as TMDBMovie[]) : [];
};

const normalizeMovie = (
  movie: TMDBMovie,
  earliestDate: string,
  today: string,
  latestDate: string,
): RankedShowcaseMovie | undefined => {
  const releaseDate = movie.release_date;
  if (
    typeof movie.id !== "number" ||
    movie.adult === true ||
    !movie.poster_path ||
    !releaseDate ||
    releaseDate < earliestDate ||
    releaseDate > latestDate
  ) {
    return undefined;
  }

  const title = movie.title?.trim() || movie.original_title?.trim();
  if (!title) return undefined;

  return {
    id: movie.id,
    title,
    poster: `${POSTER_BASE_URL}${movie.poster_path}`,
    backdrop: movie.backdrop_path ? `${BACKDROP_BASE_URL}${movie.backdrop_path}` : undefined,
    releaseDate,
    rating: typeof movie.vote_average === "number" ? movie.vote_average : undefined,
    popularity: typeof movie.popularity === "number" ? movie.popularity : 0,
    status: releaseDate <= today ? "recent" : "upcoming",
  };
};

const interleaveMovies = (movies: RankedShowcaseMovie[]): ShowcaseMovie[] => {
  const recent = movies
    .filter((movie) => movie.status === "recent")
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, MAX_MOVIES_PER_STATUS);
  const upcoming = movies
    .filter((movie) => movie.status === "upcoming")
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, MAX_MOVIES_PER_STATUS);

  const mixed: RankedShowcaseMovie[] = [];
  for (let index = 0; index < MAX_MOVIES_PER_STATUS; index += 1) {
    if (recent[index]) mixed.push(recent[index]);
    if (upcoming[index]) mixed.push(upcoming[index]);
  }

  return mixed.map(({ popularity: _popularity, ...movie }) => movie);
};

const getCacheKeys = () => {
  purgeExpiredMovieCaches();
  const now = new Date();
  const today = formatLocalDate(now);
  const region = getBrowserRegion();
  return {
    now,
    today,
    region,
    cacheKey: `${CACHE_PREFIX}:${today}:${region ?? "worldwide"}`,
    lastGoodCacheKey: `${CACHE_PREFIX}:last-good:${region ?? "worldwide"}`,
  };
};

/** Returns usable artwork synchronously so the landing rail never starts empty. */
export const getInitialMovieShowcase = (): ShowcaseMovie[] => {
  const { cacheKey, lastGoodCacheKey } = getCacheKeys();
  return readCache(cacheKey) ?? readCache(lastGoodCacheKey) ?? STATIC_FALLBACK;
};

interface MovieShowcaseOptions {
  signal?: AbortSignal;
  refresh?: boolean;
}

export const getCurrentMovieShowcase = async (
  options: MovieShowcaseOptions = {},
): Promise<ShowcaseMovie[]> => {
  const { now, today, region, cacheKey, lastGoodCacheKey } = getCacheKeys();
  const earliestDate = shiftLocalDate(now, -30);
  const latestDate = shiftLocalDate(now, 90);
  const cached = readCache(cacheKey);
  if (cached && !options.refresh) return cached;

  const params: Record<string, string> = { page: "1" };
  if (region) params.region = region;

  const responses = await Promise.allSettled([
    fetchTMDB("/movie/now_playing", params, options.signal),
    fetchTMDB("/movie/upcoming", params, options.signal),
  ]);

  const deduplicated = new Map<number, RankedShowcaseMovie>();
  responses.flatMap(collectResults).forEach((rawMovie) => {
    const movie = normalizeMovie(rawMovie, earliestDate, today, latestDate);
    if (!movie) return;

    const existing = deduplicated.get(movie.id);
    if (!existing || movie.popularity > existing.popularity) {
      deduplicated.set(movie.id, movie);
    }
  });

  const movies = interleaveMovies([...deduplicated.values()]);
  if (movies.length > 0) {
    writeCache(cacheKey, movies);
    writeCache(lastGoodCacheKey, movies);
    return movies;
  }

  const lastGoodMovies = readCache(lastGoodCacheKey);
  if (lastGoodMovies) {
    return lastGoodMovies;
  }

  console.warn("Current movie showcase unavailable; no fresh cached TMDB data remains.");
  return STATIC_FALLBACK;
};

const getLandingCacheKeys = () => {
  const keys = getCacheKeys();
  return {
    cacheKey: `${keys.cacheKey}:regional-mix`,
    lastGoodCacheKey: `${keys.lastGoodCacheKey}:regional-mix`,
  };
};

/** Keep the landing's regional mix separate from sign-in/welcome artwork. */
export const getInitialLandingMovieShowcase = (): ShowcaseMovie[] => {
  const { cacheKey, lastGoodCacheKey } = getLandingCacheKeys();
  return readCache(cacheKey) ?? readCache(lastGoodCacheKey) ?? getInitialMovieShowcase();
};

export const getLandingMovieShowcase = async (options: MovieShowcaseOptions = {}): Promise<ShowcaseMovie[]> => {
  const { cacheKey, lastGoodCacheKey } = getLandingCacheKeys();
  const cached = readCache(cacheKey);
  if (cached && !options.refresh) return cached;
  try {
    // Reuse the current Indian/Hollywood trending mix, covering every Indian
    // film industry by country of origin rather than the browser's language.
    const trends = await fetchTrendingMovies(options.signal);
    const movies: ShowcaseMovie[] = trends.flatMap((movie) => movie.releaseDate && Number.isFinite(Number(movie.id)) ? [{
      id: Number(movie.id), title: movie.title, poster: movie.poster, backdrop: movie.backdrop,
      releaseDate: movie.releaseDate, rating: movie.rating,
      status: movie.isUpcoming ? "upcoming" as const : "recent" as const,
    }] : []);
    if (movies.length) {
      writeCache(cacheKey, movies);
      writeCache(lastGoodCacheKey, movies);
      return movies;
    }
  } catch (error) {
    if (options.signal?.aborted) throw error;
  }
  return readCache(lastGoodCacheKey) ?? getCurrentMovieShowcase(options);
};
