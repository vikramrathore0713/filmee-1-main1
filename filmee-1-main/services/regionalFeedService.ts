import { fetchTMDB } from "./tmdbService";

export type FeedMediaType = "movie" | "tv";

export interface TMDBFeedResult {
  id?: number;
  media_type?: string;
  title?: string | null;
  name?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string | null;
  release_date?: string | null;
  first_air_date?: string | null;
  vote_average?: number | null;
  adult?: boolean;
  origin_country?: string[];
  original_language?: string;
}

export interface TMDBFeedPage {
  results?: TMDBFeedResult[];
}

export function feedResults(page: TMDBFeedPage | undefined): TMDBFeedResult[] {
  return Array.isArray(page?.results) ? page.results.filter((item) => item && typeof item === "object") : [];
}

/** Country of origin includes every Indian film industry, independent of language. */
export async function fetchIndianPopularPages(
  mediaType: FeedMediaType,
  pageCount = 1,
  signal?: AbortSignal,
  filters: Record<string, string> = {},
): Promise<TMDBFeedPage[]> {
  const requests = await Promise.allSettled(Array.from({ length: pageCount }, (_, index) =>
    fetchTMDB(`/discover/${mediaType}`, {
      ...filters,
      language: "en-US",
      with_origin_country: "IN",
      sort_by: "popularity.desc",
      include_adult: "false",
      ...(mediaType === "movie" ? { include_video: "false" } : {}),
      page: String(index + 1),
    }, signal),
  ));

  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  return requests.flatMap((request) => request.status === "fulfilled"
    ? [{ results: feedResults(request.value).map((item) => ({ ...item, media_type: mediaType })) }]
    : []);
}

/**
 * Alternate India-origin and worldwide titles, preserving order within each pool.
 * An Indian title in the worldwide trends takes priority over discovery results
 * and counts toward the Indian half. A short or failed pool is backfilled.
 */
export function mixRegionalTitles<T>(
  worldwide: T[],
  indian: T[],
  keyOf: (item: T) => string,
  limit: number,
): T[] {
  const unique = (items: T[]) => {
    const seen = new Set<string>();
    return items.filter((item) => {
      const key = keyOf(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  const indianKeys = new Set(indian.map(keyOf));
  const indianPool = unique([...worldwide.filter((item) => indianKeys.has(keyOf(item))), ...indian]);
  const worldwidePool = unique(worldwide.filter((item) => !indianKeys.has(keyOf(item))));
  const mixed: T[] = [];
  let indianIndex = 0;
  let worldwideIndex = 0;

  while (mixed.length < limit && (indianIndex < indianPool.length || worldwideIndex < worldwidePool.length)) {
    if (indianIndex < indianPool.length) mixed.push(indianPool[indianIndex++]);
    if (mixed.length < limit && worldwideIndex < worldwidePool.length) mixed.push(worldwidePool[worldwideIndex++]);
  }

  return mixed;
}
