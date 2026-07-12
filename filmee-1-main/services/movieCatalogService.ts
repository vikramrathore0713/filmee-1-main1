import { fetchTMDB } from "./tmdbService";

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

const POSTER_BASE_URL = "https://image.tmdb.org/t/p/w500";
const BACKDROP_BASE_URL = "https://image.tmdb.org/t/p/w1280";
const CACHE_PREFIX = "filmee:current-movie-showcase:v2";
const MAX_MOVIES_PER_STATUS = 6;

// These are only shown when the live catalog is unavailable. Keeping them local
// to the service means the landing experience never collapses into an empty box.
const STATIC_FALLBACK: ShowcaseMovie[] = [
  {
    id: 1233413,
    title: "Sinners",
    poster: `${POSTER_BASE_URL}/jYfMTSiFFK7ffbY2lay4zyvTkEk.jpg`,
    releaseDate: "2025-04-16",
    rating: 7.6,
    status: "recent",
    isFallback: true,
  },
  {
    id: 911430,
    title: "F1",
    poster: `${POSTER_BASE_URL}/9PXZIUsSDh4alB80jheWX4fhZmy.jpg`,
    releaseDate: "2025-06-25",
    rating: 7.7,
    status: "recent",
    isFallback: true,
  },
  {
    id: 1061474,
    title: "Superman",
    poster: `${POSTER_BASE_URL}/ombsmhYUqR4qqOLOxAyr5V8hbyv.jpg`,
    releaseDate: "2025-07-09",
    rating: 7.4,
    status: "recent",
    isFallback: true,
  },
  {
    id: 575265,
    title: "Mission: Impossible - The Final Reckoning",
    poster: `${POSTER_BASE_URL}/z53D72EAOxGRqdr7KXXWp9dJiDe.jpg`,
    releaseDate: "2025-05-17",
    rating: 7.2,
    status: "recent",
    isFallback: true,
  },
  {
    id: 693134,
    title: "Dune: Part Two",
    poster: `${POSTER_BASE_URL}/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg`,
    releaseDate: "2024-02-27",
    rating: 8.1,
    status: "recent",
    isFallback: true,
  },
  {
    id: 1022789,
    title: "Inside Out 2",
    poster: `${POSTER_BASE_URL}/vpnVM9B6NMmQpWeZvzLvDESb2QY.jpg`,
    releaseDate: "2024-06-11",
    rating: 7.6,
    status: "recent",
    isFallback: true,
  },
  {
    id: 533535,
    title: "Deadpool & Wolverine",
    poster: `${POSTER_BASE_URL}/8cdWjvZQUExUUTzyp4t6EDMubfO.jpg`,
    releaseDate: "2024-07-24",
    rating: 7.6,
    status: "recent",
    isFallback: true,
  },
  {
    id: 1184918,
    title: "The Wild Robot",
    poster: `${POSTER_BASE_URL}/wTnV3PCVW5O92JMrFvvrRcV39RU.jpg`,
    releaseDate: "2024-09-12",
    rating: 8.3,
    status: "recent",
    isFallback: true,
  },
];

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

const readCache = (key: string) => {
  if (typeof window === "undefined") return undefined;

  for (const storage of [window.sessionStorage, window.localStorage]) {
    try {
      const cached = storage.getItem(key);
      if (!cached) continue;
      const parsed: unknown = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0 && parsed.every(isShowcaseMovie)) {
        return parsed;
      }
    } catch {
      // Storage or a stale cache entry can be unavailable without blocking the page.
    }
  }

  return undefined;
};

const writeCache = (key: string, movies: ShowcaseMovie[]) => {
  if (typeof window === "undefined") return;

  const serializedMovies = JSON.stringify(movies);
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
    writeCache(cacheKey, lastGoodMovies);
    return lastGoodMovies;
  }

  console.warn("Current movie showcase unavailable; using curated poster fallback.");
  return STATIC_FALLBACK;
};
