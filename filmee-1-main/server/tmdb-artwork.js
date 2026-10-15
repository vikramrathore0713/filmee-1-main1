import { MAX_TMDB_ARTWORK_BYTES, TMDB_ARTWORK_PATH, TMDB_ARTWORK_SIZES } from '../shared/tmdbArtwork.js';

function validImage(bytes, type) {
    if (type === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    if (type === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (type === 'image/webp') return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    return type === 'image/avif' && bytes.toString('ascii', 4, 8) === 'ftyp' && /avif|avis/.test(bytes.toString('ascii', 8, 32));
}

async function readImage(response) {
    if (Number(response.headers.get('content-length')) > MAX_TMDB_ARTWORK_BYTES) throw new Error('Image too large');
    const reader = response.body?.getReader();
    if (!reader) {
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.length > MAX_TMDB_ARTWORK_BYTES) throw new Error('Image too large');
        return bytes;
    }
    const chunks = []; let length = 0;
    try {
        while (true) {
            const { done, value } = await reader.read(); if (done) break;
            length += value.length;
            if (length > MAX_TMDB_ARTWORK_BYTES) { await reader.cancel(); throw new Error('Image too large'); }
            chunks.push(Buffer.from(value));
        }
    } finally { reader.releaseLock(); }
    return Buffer.concat(chunks, length);
}

/** Cached public image delivery through Filmee, using the existing TMDB API. */
export async function serveTmdbArtwork(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const path = req.query?.image, size = req.query?.size ?? 'w780';
    if (typeof path !== 'string' || path !== path.trim() || !TMDB_ARTWORK_PATH.test(path) || typeof size !== 'string' || !TMDB_ARTWORK_SIZES.has(size) || req.query?.endpoint !== undefined) {
        return res.status(400).json({ error: 'Invalid artwork request' });
    }
    try {
        const response = await fetch(`https://image.tmdb.org/t/p/${size}${path}`, {
            signal: AbortSignal.timeout(6_000), redirect: 'error',
        });
        if (!response.ok) return res.status(response.status === 404 ? 404 : 502).json({ error: 'Movie artwork is temporarily unavailable' });
        const type = (response.headers.get('content-type') || '').split(';')[0].toLowerCase().trim();
        if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(type)) throw new Error('Unsupported image type');
        const bytes = await readImage(response);
        if (!validImage(bytes, type)) throw new Error('Invalid image data');
        res.setHeader('Content-Type', type);
        res.setHeader('Content-Length', bytes.length);
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400');
        return res.status(200).send(bytes);
    } catch { return res.status(502).json({ error: 'Movie artwork is temporarily unavailable' }); }
}
