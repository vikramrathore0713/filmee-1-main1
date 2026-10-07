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
    try {
        // Public image reads are explicitly permitted by Firestore rules.
        // No server credentials, paid Firebase services or arbitrary upstream URLs.
        const response = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/media/${id}`, {
            signal: AbortSignal.timeout(8_000),
        });
        if (!response.ok) return res.status(response.status === 404 ? 404 : 502).end();
        const fields = (await response.json()).fields;
        const contentType = fields?.contentType?.stringValue;
        const data = fields?.data?.stringValue;
        if (!['image/webp', 'image/png', 'image/jpeg'].includes(contentType) || typeof data !== 'string' || data.length > 220_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return res.status(502).end();
        const bytes = Buffer.from(data, 'base64');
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
