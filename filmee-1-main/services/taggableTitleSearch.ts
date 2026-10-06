import { searchCatalogue } from './catalogueSearch';

export interface TaggableTitleResult {
    id: number;
    title?: string;
    name?: string;
    poster_path?: string;
    backdrop_path?: string | null;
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

/**
 * Search enough of TMDB to find lower-ranked exact titles, then move those
 * exact matches ahead of loosely related popular titles. This mirrors the full
 * Search page's multi-page discovery. The returned boundary lets a picker keep
 * loading additional pages when the member scrolls through its results.
 */
export async function searchTaggableTitles(
    rawQuery: string,
    options: { signal?: AbortSignal; pages?: number; startPage?: number; onResults?: (page: TaggableTitlePage) => void } = {},
): Promise<TaggableTitlePage> {
    if (rawQuery.trim().length < 2) return { results: [], lastPage: 0, totalPages: 0 };
    const convert = (page: Awaited<ReturnType<typeof searchCatalogue>>): TaggableTitlePage => ({
        results: page.results.filter((result): result is TaggableTitleResult => result.media_type === 'movie' || result.media_type === 'tv'),
        lastPage: page.lastPage, totalPages: page.totalPages,
    });
    const page = await searchCatalogue(rawQuery, {
        signal: options.signal, startPage: options.startPage ?? 1, pages: options.pages ?? SEARCH_PAGES,
        onResults: page => options.onResults?.(convert(page)),
    });
    return convert(page);
}
