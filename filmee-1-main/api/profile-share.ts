import { loadPublicProfile, profileMetadata } from '../server/profile-share.js';

export default async function handler(req: any, res: any) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return res.status(405).end(); }
    const query = req.query || Object.fromEntries(new URL(req.url || '/', 'http://localhost').searchParams);
    const username = typeof query.username === 'string' ? query.username : '';
    const userId = typeof query.userId === 'string' ? query.userId : '';
    res.setHeader('Cache-Control', 'no-store');
    if (!(username && /^[a-zA-Z0-9_]{1,64}$/.test(username)) && !(userId && /^[a-zA-Z0-9_-]{1,128}$/.test(userId))) return res.status(400).end('Invalid profile');
    try {
        const data = await loadPublicProfile(username, userId);
        if (!data) return res.status(404).end('Profile unavailable');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Vary', 'User-Agent');
        res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
        return res.status(200).end(req.method === 'HEAD' ? undefined : profileMetadata(data));
    } catch { return res.status(503).end('Profile preview temporarily unavailable'); }
}
