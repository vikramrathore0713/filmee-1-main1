// Public TMDB artwork only. Neither callers nor reviews can choose a proxy host.
export const TMDB_ARTWORK_PATH = /^\/[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp|avif)$/i;
export const TMDB_ARTWORK_SIZES = new Set(['w780', 'w1280']);
export const MAX_TMDB_ARTWORK_BYTES = 8 * 1024 * 1024;

export function tmdbArtworkRequest(source) {
    if (typeof source !== 'string') return null;
    if (TMDB_ARTWORK_PATH.test(source)) return { path: source, size: 'w780' };
    try {
        const url = new URL(source);
        if (!['https:', 'http:'].includes(url.protocol) || url.hostname !== 'image.tmdb.org' || url.port || url.username || url.password) return null;
        const match = url.pathname.match(/^\/t\/p\/(w\d+|original)(\/[^/]+)$/);
        if (!match || !TMDB_ARTWORK_PATH.test(match[2])) return null;
        return { path: match[2], size: match[1] === 'w1280' ? 'w1280' : 'w780' };
    } catch { return null; }
}
