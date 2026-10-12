import { fetchTMDB } from "./tmdbService";
import { normalizeTitleLanguage } from "../utils/titleLanguages";

export interface ReleaseCalendarItem {
  id: string;
  mediaType: "movie" | "tv";
  title: string;
  originalLanguage?: string;
  releaseDate: string;
  poster?: string;
  backdrop?: string;
  overview?: string;
  rating?: number;
  popularity?: number;
}

export interface UpcomingReleasesOptions {
  signal?: AbortSignal;
  /**
   * @deprecated TMDB discover does not return a reliably matching regional
   * release date. Kept for call-site compatibility; primary dates are used.
   */
  region?: string;
  monthsAhead?: number;
  /** A complete January–December calendar instead of the rolling window. */
  year?: number;
  /** Allows callers to offer a retry while retaining successful source pages. */
  onPartialCoverage?: () => void;
}

interface TMDBRelease {
  id?: number;
  adult?: boolean;
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  original_language?: string;
  release_date?: string | null;
  first_air_date?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string | null;
  vote_average?: number;
  popularity?: number;
}

interface TMDBPage {
  page?: number;
  total_pages?: number;
  results?: unknown;
}

export const RELEASE_CALENDAR_LANGUAGES = ["en", "hi", "ta", "te", "kn", "ml", "pa"] as const;
const supportedLanguages = new Set<string>(RELEASE_CALENDAR_LANGUAGES);
const POSTER_BASE_URL = "https://image.tmdb.org/t/p/w500";
const BACKDROP_BASE_URL = "https://image.tmdb.org/t/p/w1280";
const DEFAULT_MONTHS_AHEAD = 6;
const MAX_MONTHS_AHEAD = 12;
const TMDB_MAX_PAGE = 500;
// Movie and TV discovery run together: at most six catalogue requests at once.
const PAGE_CONCURRENCY_PER_MEDIA_TYPE = 3;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const formatLocalDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const addLocalMonthsClamped = (date: Date, months: number) => {
  const targetMonthStart = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDayOfTargetMonth = new Date(
    targetMonthStart.getFullYear(),
    targetMonthStart.getMonth() + 1,
    0,
  ).getDate();

  return new Date(
    targetMonthStart.getFullYear(),
    targetMonthStart.getMonth(),
    Math.min(date.getDate(), lastDayOfTargetMonth),
  );
};

const isConfirmedDate = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const candidate = new Date(year, month - 1, day);

  return (
    candidate.getFullYear() === year &&
    candidate.getMonth() === month - 1 &&
    candidate.getDate() === day
  );
};

const getResults = (page: unknown): TMDBRelease[] => {
  if (!page || typeof page !== "object") return [];
  const results = (page as TMDBPage).results;
  return Array.isArray(results) ? (results as TMDBRelease[]) : [];
};

const getAvailablePageCount = (page: unknown) => {
  if (!page || typeof page !== "object") return 1;
  const totalPages = (page as TMDBPage).total_pages;
  if (typeof totalPages !== "number" || !Number.isFinite(totalPages)) return 1;
  return Math.max(1, Math.floor(totalPages));
};

interface ReleasePages {
  releases: TMDBRelease[];
  partial: boolean;
}

const throwIfAborted = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
};

const fetchReleasePages = async (
  endpoint: "/discover/movie" | "/discover/tv",
  params: Record<string, string>,
  signal?: AbortSignal,
): Promise<ReleasePages> => {
  throwIfAborted(signal);
  const firstPage = await fetchTMDB(endpoint, { ...params, page: "1" }, signal);
  throwIfAborted(signal);
  const pageCount = getAvailablePageCount(firstPage);

  // TMDB exposes only pages 1–500. Split a dense date window, rather than
  // dropping lower-popularity languages after an arbitrary page limit.
  if (pageCount > TMDB_MAX_PAGE) {
    const dateField = endpoint === "/discover/movie" ? "primary_release_date" : "first_air_date";
    const start = Date.parse(`${params[`${dateField}.gte`]}T00:00:00Z`);
    const end = Date.parse(`${params[`${dateField}.lte`]}T00:00:00Z`);
    if (start >= end) throw new Error("Too many releases for one calendar date");
    const middle = start + Math.floor((end - start) / 86_400_000 / 2) * 86_400_000;
    const left = await fetchReleasePages(endpoint, {
      ...params, [`${dateField}.lte`]: new Date(middle).toISOString().slice(0, 10),
    }, signal);
    const right = await fetchReleasePages(endpoint, {
      ...params, [`${dateField}.gte`]: new Date(middle + 86_400_000).toISOString().slice(0, 10),
    }, signal);
    return { releases: [...left.releases, ...right.releases], partial: left.partial || right.partial };
  }

  const pages: TMDBRelease[][] = [getResults(firstPage)];
  let nextPage = 2;
  let partial = false;
  await Promise.all(Array.from({ length: Math.min(PAGE_CONCURRENCY_PER_MEDIA_TYPE, pageCount - 1) }, async () => {
    while (nextPage <= pageCount) {
      throwIfAborted(signal);
      const page = nextPage++;
      try {
        pages[page - 1] = getResults(await fetchTMDB(endpoint, { ...params, page: String(page) }, signal));
      } catch (error) {
        throwIfAborted(signal);
        partial = true;
      }
    }
  }));
  throwIfAborted(signal);
  return { releases: pages.flat(), partial };
};

const normalizeRelease = (
  raw: TMDBRelease,
  mediaType: ReleaseCalendarItem["mediaType"],
  earliestDate: string,
  latestDate: string,
): ReleaseCalendarItem | undefined => {
  const releaseDate = mediaType === "movie" ? raw.release_date : raw.first_air_date;
  if (
    typeof raw.id !== "number" ||
    !Number.isSafeInteger(raw.id) ||
    raw.id <= 0 ||
    raw.adult === true ||
    !isConfirmedDate(releaseDate) ||
    releaseDate < earliestDate ||
    releaseDate > latestDate
  ) {
    return undefined;
  }

  const originalLanguage = normalizeTitleLanguage(raw.original_language);
  if (!originalLanguage || !supportedLanguages.has(originalLanguage)) return undefined;

  const title = mediaType === "movie"
    ? raw.title?.trim() || raw.original_title?.trim()
    : raw.name?.trim() || raw.original_name?.trim();
  if (!title) return undefined;

  const overview = raw.overview?.trim();
  const rating = typeof raw.vote_average === "number" && Number.isFinite(raw.vote_average)
    ? raw.vote_average
    : undefined;
  const popularity = typeof raw.popularity === "number" && Number.isFinite(raw.popularity)
    ? raw.popularity
    : undefined;

  return {
    id: String(raw.id),
    mediaType,
    title,
    originalLanguage,
    releaseDate,
    poster: raw.poster_path ? `${POSTER_BASE_URL}${raw.poster_path}` : undefined,
    backdrop: raw.backdrop_path ? `${BACKDROP_BASE_URL}${raw.backdrop_path}` : undefined,
    overview: overview || undefined,
    rating,
    popularity,
  };
};

const isBetterDuplicate = (candidate: ReleaseCalendarItem, current: ReleaseCalendarItem) => {
  const candidateCompleteness = Number(Boolean(candidate.poster)) + Number(Boolean(candidate.backdrop));
  const currentCompleteness = Number(Boolean(current.poster)) + Number(Boolean(current.backdrop));
  if (candidateCompleteness !== currentCompleteness) return candidateCompleteness > currentCompleteness;
  return (candidate.popularity ?? 0) > (current.popularity ?? 0);
};

/**
 * Returns confirmed upcoming movie release dates and new-series premiere dates.
 * TV entries intentionally use `first_air_date`; future seasons of an existing
 * series are not represented by TMDB's discover response and are not fabricated.
 */
export const getUpcomingReleases = async (
  options: UpcomingReleasesOptions = {},
): Promise<ReleaseCalendarItem[]> => {
  const now = new Date();
  const selectedYear = options.year;
  if (selectedYear !== undefined && (!Number.isSafeInteger(selectedYear) || selectedYear < 1900 || selectedYear > 9999)) {
    throw new Error("Invalid release calendar year");
  }
  const earliestDate = selectedYear === undefined ? formatLocalDate(now) : `${selectedYear}-01-01`;
  const requestedMonths = Number.isFinite(options.monthsAhead)
    ? Math.floor(options.monthsAhead as number)
    : DEFAULT_MONTHS_AHEAD;
  const monthsAhead = Math.min(MAX_MONTHS_AHEAD, Math.max(1, requestedMonths));
  const latestDate = selectedYear === undefined
    ? formatLocalDate(addLocalMonthsClamped(now, monthsAhead))
    : `${selectedYear}-12-31`;

  const movieParams: Record<string, string> = {
    sort_by: "popularity.desc",
    include_adult: "false",
    with_original_language: RELEASE_CALENDAR_LANGUAGES.join("|"),
    include_video: "false",
    "primary_release_date.gte": earliestDate,
    "primary_release_date.lte": latestDate,
  };

  const tvParams: Record<string, string> = {
    sort_by: "popularity.desc",
    include_adult: "false",
    with_original_language: RELEASE_CALENDAR_LANGUAGES.join("|"),
    include_null_first_air_dates: "false",
    "first_air_date.gte": earliestDate,
    "first_air_date.lte": latestDate,
  };

  const responses = await Promise.allSettled([
    fetchReleasePages("/discover/movie", movieParams, options.signal),
    fetchReleasePages("/discover/tv", tvParams, options.signal),
  ]);

  if (options.signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }

  if (responses.every((response) => response.status === "rejected")) {
    throw responses[0].status === "rejected" ? responses[0].reason : new Error("TMDB unavailable");
  }

  if (responses.some(response => response.status === "rejected" || response.value.partial)) {
    options.onPartialCoverage?.();
  }
  const movieResults = responses[0].status === "fulfilled" ? responses[0].value.releases : [];
  const tvResults = responses[1].status === "fulfilled" ? responses[1].value.releases : [];
  const deduplicated = new Map<string, ReleaseCalendarItem>();

  const addRelease = (raw: TMDBRelease, mediaType: ReleaseCalendarItem["mediaType"]) => {
    const release = normalizeRelease(raw, mediaType, earliestDate, latestDate);
    if (!release) return;

    const key = `${mediaType}:${release.id}`;
    const existing = deduplicated.get(key);
    if (!existing) {
      deduplicated.set(key, release);
    } else {
      const preferred = isBetterDuplicate(release, existing) ? release : existing;
      deduplicated.set(key, {
        ...preferred,
        originalLanguage: preferred.originalLanguage ?? existing.originalLanguage ?? release.originalLanguage,
      });
    }
  };

  movieResults.forEach((raw) => addRelease(raw, "movie"));
  tvResults.forEach((raw) => addRelease(raw, "tv"));

  return [...deduplicated.values()].sort((a, b) =>
    a.releaseDate.localeCompare(b.releaseDate) ||
    (b.popularity ?? 0) - (a.popularity ?? 0) ||
    a.title.localeCompare(b.title),
  );
};
