import { MAX_MEDIA_PARTS, MAX_POST_IMAGE_BYTES } from '../shared/sparkMediaPolicy.js';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Some local configurations supply the Firebase bucket name in this variable.
// Firestore uses the project ID without the bucket's domain suffix.
const PROJECT = (process.env.VITE_FIREBASE_PROJECT_ID || 'filmee-1-61498837-5c8e4')
    .replace(/\.(?:firebasestorage\.app|appspot\.com)$/, '');

export default async function handler(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        return res.status(405).end();
    }
    const id = req.query?.id;
    if (typeof id !== 'string' || !ID.test(id)) return res.status(400).end();
    const extra = req.query?.parts;
    if (extra !== undefined && (typeof extra !== 'string' || !extra)) return res.status(400).end();
    const ids = [id, ...(extra ? extra.split(',') : [])];
    if (ids.length > MAX_MEDIA_PARTS || new Set(ids).size !== ids.length || ids.some(value => !ID.test(value))) return res.status(400).end();
    try {
        // Public image reads are explicitly permitted by Firestore rules.
        // No server credentials, paid Firebase services or arbitrary upstream URLs.
        const signal = AbortSignal.timeout(8_000);
        const responses = await Promise.all(ids.map(value => fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/media/${value}`, { signal })));
        if (responses.some(response => !response.ok)) return res.status(responses.some(response => response.status === 404) ? 404 : 502).end();
        const documents = await Promise.all(responses.map(async response => (await response.json()).fields));
        const contentType = documents[0]?.contentType?.stringValue;
        if (!['image/webp', 'image/png', 'image/jpeg'].includes(contentType)) return res.status(502).end();
        const owner = documents[0]?.ownerId?.stringValue;
        const chunks = [];
        for (const fields of documents) {
            const data = fields?.data?.stringValue;
            if (fields?.contentType?.stringValue !== contentType || typeof data !== 'string' || data.length > 220_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return res.status(502).end();
            if (ids.length > 1 && (!owner || fields?.ownerId?.stringValue !== owner || fields?.kind?.stringValue !== 'post')) return res.status(502).end();
            const chunk = Buffer.from(data, 'base64');
            if (chunk.toString('base64') !== data) return res.status(502).end();
            chunks.push(chunk);
        }
        const bytes = Buffer.concat(chunks);
        if (bytes.length > MAX_POST_IMAGE_BYTES) return res.status(502).end();
        const valid = contentType === 'image/webp'
            ? bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
            : contentType === 'image/png' ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
                : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
        if (!valid) return res.status(502).end();
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Length', bytes.length);
        res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300, must-revalidate');
        return req.method === 'HEAD' ? res.status(200).end() : res.status(200).send(bytes);
    } catch { return res.status(502).end(); }
}
