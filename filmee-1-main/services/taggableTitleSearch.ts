import { fetchTMDB } from './tmdbService';

export interface TaggableTitleResult {
    id: number;
    title?: string;
    name?: string;
    poster_path?: string;
    media_type: 'movie' | 'tv';
    release_date?: string;
    first_air_date?: string;
    popularity?: number;
}

const SEARCH_PAGES = 3;

export interface TaggableTitlePage {
    results: TaggableTitleResult[];
    lastPage: number;
    totalPages: number;
}

const normalize = (value: string) => value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');

const titleOf = (result: TaggableTitleResult) => result.title || result.name || '';
const releaseDateOf = (result: TaggableTitleResult) => result.release_date || result.first_air_date || '';

function matchRank(result: TaggableTitleResult, query: string) {
    const title = normalize(titleOf(result));
    if (title === query) return 0;
    if (title.startsWith(query)) return 1;
    if (title.split(' ').some(word => word.startsWith(query))) return 2;
    if (title.includes(query)) return 3;
    return 4;
}

/**
 * Search enough of TMDB to find lower-ranked exact titles, then move those
 * exact matches ahead of loosely related popular titles. This mirrors the full
 * Search page's multi-page discovery. The returned boundary lets a picker keep
 * loading additional pages when the member scrolls through its results.
 */
export async function searchTaggableTitles(
    rawQuery: string,
    options: { signal?: AbortSignal; pages?: number; startPage?: number } = {},
): Promise<TaggableTitlePage> {
    const query = rawQuery.trim();
    const normalizedQuery = normalize(query);
    if (normalizedQuery.length < 2) return { results: [], lastPage: 0, totalPages: 0 };

    const startPage = options.startPage ?? 1;
    const firstPage = await fetchTMDB('/search/multi', {
        query,
        page: String(startPage),
        include_adult: 'false',
    }, options.signal);
    // TMDB search allows at most 500 pages.
    const totalPages = Math.min(500, Math.max(startPage, Number(firstPage.total_pages) || startPage));
    const pageCount = Math.min(
        totalPages - startPage + 1,
        Math.max(1, options.pages ?? SEARCH_PAGES),
    );
    const remainingPages = pageCount > 1
        ? await Promise.all(Array.from({ length: pageCount - 1 }, (_, index) => fetchTMDB('/search/multi', {
            query,
            page: String(startPage + index + 1),
            include_adult: 'false',
        }, options.signal)))
        : [];

    const seen = new Set<string>();
    const results: TaggableTitleResult[] = [firstPage, ...remainingPages]
        .flatMap(page => page.results || [])
        .filter((result: any): result is TaggableTitleResult => (
            result?.media_type === 'movie' || result?.media_type === 'tv'
        ))
        .filter(result => {
            const key = `${result.media_type}:${result.id}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        })
        .sort((left, right) => {
            const rankDifference = matchRank(left, normalizedQuery) - matchRank(right, normalizedQuery);
            if (rankDifference) return rankDifference;
            // For identical title matches, make current/upcoming versions easy
            // to find (for example Shah Rukh Khan's 2026 “King”).
            const dateDifference = releaseDateOf(right).localeCompare(releaseDateOf(left));
            if (dateDifference) return dateDifference;
            return Number(right.popularity || 0) - Number(left.popularity || 0);
        });
    return { results, lastPage: startPage + pageCount - 1, totalPages };
}
