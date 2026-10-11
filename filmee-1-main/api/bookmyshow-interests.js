import { createInterestService } from '../server/bookmyshow/service.js';
import { database } from '../server/box-office/store.js';

export const config = { maxDuration: 30 };
let getInterests;
export default async function handler(req, res) {
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'Method not allowed' }); }
    const query = req.query || Object.fromEntries(new URL(req.url, 'https://filmee.local').searchParams);
    const movieId = String(query.movie || '');
    if (!/^[1-9]\d{0,8}$/.test(movieId)) return res.status(400).json({ error: 'Invalid movie ID' });
    if (!getInterests) {
        let db = null;
        try { if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) db = database(); } catch {}
        getInterests = createInterestService({ db });
    }
    const result = await getInterests(movieId);
    res.setHeader('Cache-Control', result.status === 'available' ? 'public, s-maxage=3600, stale-while-revalidate=3600' : 'public, s-maxage=60');
    return res.status(200).json(result);
}
