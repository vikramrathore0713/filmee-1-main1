import { TITLE_MEDIA_PARAMS } from '../utils/movieMedia';

const REQUEST_TIMEOUT_MS = 5_000;
const CACHE_MAX_ENTRIES = 100;
const responses = new Map<string, { value: any; expiresAt: number }>();
const requests = new Map<string, {
    controller: AbortController;
    promise: Promise<any>;
    consumers: number;
    settled: boolean;
}>();

export const MOVIE_DETAILS_PARAMS = {
    ...TITLE_MEDIA_PARAMS,
    append_to_response: TITLE_MEDIA_PARAMS.append_to_response + ',release_dates,content_ratings,external_ids,keywords,recommendations',
};

function requestKey(endpoint: string, params: Record<string, string>) {
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const query = new URLSearchParams(params);
    query.sort();
    return `${cleanEndpoint}?${query}`;
}

/** Public catalogue data only; account-specific actions always read their own source. */
export function readTMDBCache(endpoint: string, params: Record<string, string> = {}) {
    const key = requestKey(endpoint, params);
    const cached = responses.get(key);
    if (!cached) return undefined;
    if (cached.expiresAt <= Date.now()) {
        responses.delete(key);
        return undefined;
    }
    responses.delete(key);
    responses.set(key, cached);
    return cached.value;
}

/** Reuse fresh responses and concurrent requests, with cancellation isolated per consumer. */
export function fetchTMDB(endpoint: string, params: Record<string, string> = {}, signal?: AbortSignal): Promise<any> {
    const aborted = () => new DOMException('Aborted', 'AbortError');
    if (signal?.aborted) return Promise.reject(aborted());
    const cached = readTMDBCache(endpoint, params);
    if (cached !== undefined) return Promise.resolve(cached);
    const key = requestKey(endpoint, params);
    let request = requests.get(key);
    if (!request) {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        const url = new URL('/api/tmdb', window.location.origin);
        url.searchParams.set('endpoint', endpoint.startsWith('/') ? endpoint : `/${endpoint}`);
        Object.entries(params).forEach(([name, value]) => url.searchParams.set(name, value));
        // Include the last 14 UTC calendar days in the existing detail request.
        // Compute on a cache miss so long-running PWA sessions roll forward too.
        if (params.append_to_response?.split(',').includes('changes') && !params.start_date && !params.end_date) {
            const now = Date.now();
            url.searchParams.set('start_date', new Date(now - 13 * 86400000).toISOString().slice(0, 10));
            url.searchParams.set('end_date', new Date(now).toISOString().slice(0, 10));
        }
        const entry = { controller, consumers: 0, settled: false, promise: Promise.resolve() as Promise<any> };
        entry.promise = (async () => {
            try {
                const response = await fetch(url.toString(), { signal: controller.signal });
                if (!response.ok) throw new Error(`TMDB API Error: ${response.status} ${response.statusText}`);
                const value = await response.json();
                if (controller.signal.aborted) throw aborted();
                const maxAge = endpoint.includes('/search/') ? 30_000 : 5 * 60_000;
                responses.set(key, { value, expiresAt: Date.now() + maxAge });
                while (responses.size > CACHE_MAX_ENTRIES) responses.delete(responses.keys().next().value!);
                return value;
            } finally {
                entry.settled = true;
                window.clearTimeout(timeout);
                if (requests.get(key) === entry) requests.delete(key);
            }
        })();
        requests.set(key, entry);
        request = entry;
    }
    const shared = request;
    shared.consumers++;
    return new Promise((resolve, reject) => {
        let released = false;
        const release = () => {
            if (released) return;
            released = true;
            signal?.removeEventListener('abort', cancel);
            shared.consumers--;
            if (!shared.settled && shared.consumers === 0) {
                if (requests.get(key) === shared) requests.delete(key);
                shared.controller.abort();
            }
        };
        const cancel = () => { release(); reject(aborted()); };
        signal?.addEventListener('abort', cancel, { once: true });
        shared.promise.then(value => {
            if (!released) { release(); resolve(value); }
        }, error => {
            if (!released) { release(); reject(error); }
        });
    });
}

export function prefetchMovieDetails(id: string | number, mediaType: 'movie' | 'tv' = 'movie') {
    if (!/^\d+$/.test(String(id))) return;
    void fetchTMDB(`/${mediaType}/${id}`, MOVIE_DETAILS_PARAMS).catch(() => undefined);
}
