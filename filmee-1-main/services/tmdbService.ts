const BASE_URL = "/api/tmdb";
const REQUEST_TIMEOUT_MS = 5_000;

/**
 * Fetches data from TMDB via the backend proxy.
 * @param endpoint The TMDB API endpoint (e.g., "/movie/popular")
 * @param params Query parameters as a record
 * @returns The JSON response
 */
export const fetchTMDB = async (
    endpoint: string,
    params: Record<string, string> = {},
    signal?: AbortSignal,
) => {
    const controller = new AbortController();
    const abortFromCaller = () => controller.abort();
    const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    if (signal?.aborted) {
        controller.abort();
    } else {
        signal?.addEventListener("abort", abortFromCaller, { once: true });
    }

    try {
        // Construct the proxy URL
        // We use window.location.origin to ensure a valid base for the relative URL
        const url = new URL(BASE_URL, window.location.origin);

        // Pass the actual TMDB endpoint as a query parameter
        // Ensure endpoint starts with /
        const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        url.searchParams.append("endpoint", cleanEndpoint);

        // Add other parameters
        Object.keys(params).forEach(key => {
            url.searchParams.append(key, params[key]);
        });

        const response = await fetch(url.toString(), { signal: controller.signal });

        if (!response.ok) {
            throw new Error(`TMDB API Error: ${response.status} ${response.statusText}`);
        }

        return await response.json();
    } catch (error) {
        if (!controller.signal.aborted) {
            console.error("TMDB Fetch Error:", error);
        }
        throw error;
    } finally {
        window.clearTimeout(timeoutId);
        signal?.removeEventListener("abort", abortFromCaller);
    }
};
