import { loadPublicProfile, renderProfilePng } from '../server/profile-share.js';

export default async function handler(req: any, res: any) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return res.status(405).end(); }
    const query = req.query || Object.fromEntries(new URL(req.url || '/', 'http://localhost').searchParams);
    const username = typeof query.username === 'string' ? query.username : '';
    res.setHeader('Cache-Control', 'no-store');
    if (!/^[a-zA-Z0-9_]{1,64}$/.test(username)) return res.status(400).end('Invalid profile');
    try {
        const data = await loadPublicProfile(username);
        if (!data) return res.status(404).end('Profile unavailable');
        const png = await renderProfilePng(data);
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
        return res.status(200).end(req.method === 'HEAD' ? undefined : png);
    } catch { return res.status(503).end('Profile image temporarily unavailable'); }
}
