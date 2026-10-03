import { fetchTMDB } from './tmdbService';
import { searchTitlesWithPersonContext, type ContextualTitleResult } from './contextualTitleSearch';
import { expandSearchAliases, rankSearchResults } from './searchRelevance';
import { withDeadline } from '../utils/asyncRequest';

export interface CatalogueSearchPage {
    results: Record<string, any>[];
    lastPage: number;
    totalPages: number;
}

/** Show the first page immediately; refine it with nearby pages and verified credits. */
export async function searchCatalogue(rawQuery: string, options: {
    signal?: AbortSignal;
    startPage?: number;
    pages?: number;
    onResults?: (page: CatalogueSearchPage) => void;
} = {}): Promise<CatalogueSearchPage> {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const start = options.startPage ?? 1;
    const query = expandSearchAliases(rawQuery);
    const responses = new Map<number, any>();
    let contextual: ContextualTitleResult[] = [];
    let totalPages = start;
    const snapshot = (): CatalogueSearchPage => {
        let lastPage = start;
        while (responses.has(lastPage + 1)) lastPage++;
        return {
            results: rankSearchResults([...contextual, ...Array.from(responses.entries()).sort(([left], [right]) => left - right).flatMap(([, data]) => data.results || [])], query),
            lastPage, totalPages,
        };
    };
    const publish = () => {
        if (responses.has(start) && !options.signal?.aborted) options.onResults?.(snapshot());
    };
    const contextController = new AbortController();
    const cancelContext = () => contextController.abort();
    options.signal?.addEventListener('abort', cancelContext, { once: true });
    const timer = setTimeout(cancelContext, 6_000);
    const contextReady = start === 1
        ? withDeadline(searchTitlesWithPersonContext(rawQuery, { limit: 20, signal: contextController.signal }), { signal: contextController.signal, timeoutMs: 6_000 })
            .catch(() => []).then(results => { contextual = results; publish(); })
        : Promise.resolve();
    try {
        const first = await fetchTMDB('/search/multi', { query, page: String(start), include_adult: 'false' }, options.signal);
        if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        responses.set(start, first);
        totalPages = Math.min(500, Math.max(start, Number(first.total_pages) || start));
        publish();
        const count = Math.min(totalPages - start + 1, Math.max(1, options.pages ?? 3));
        await Promise.all([
            contextReady,
            ...Array.from({ length: count - 1 }, async (_, index) => {
                const page = start + index + 1;
                try {
                    const data = await fetchTMDB('/search/multi', { query, page: String(page), include_adult: 'false' }, options.signal);
                    if (options.signal?.aborted) return;
                    responses.set(page, data);
                    publish();
                } catch {
                    // Keep the first page usable. Failed pages remain reachable
                    // through Load more because only contiguous pages advance.
                }
            }),
        ]);
        if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        return snapshot();
    } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', cancelContext);
        contextController.abort();
    }
}
