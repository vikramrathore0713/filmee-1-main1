import {validationStore} from '../server/box-office/manual-refresh.js';
import { createInterestService } from '../server/bookmyshow/service.js';
import { database } from '../server/box-office/store.js';
import { nextInterestRefresh } from '../utils/bookMyShow.js';

export const config = { maxDuration: 60 };
let getInterests;
export default async function handler(req, res) {
    const query = req.query || Object.fromEntries(new URL(req.url, 'https://filmee.local').searchParams);
    if ('tracker' in query) return res.status(410).json({error:'Retired endpoint'});
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'Method not allowed' }); }
    const movieId = String(query.movie || '');
    if (!/^[1-9]\d{0,8}$/.test(movieId)) return res.status(400).json({ error: 'Invalid movie ID' });
    if (!getInterests) {
        let db = null;
        let cacheReason = 'server_persistent_cache_missing';
        try { if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) db = database(); }
        catch { cacheReason = 'server_persistent_cache_invalid'; console.warn('BookMyShow lookup', { reason: cacheReason }); }
        if (process.env.VERCEL && !db) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(200).json({ status: 'unavailable', listings: [], reason: cacheReason });
        }
        getInterests = createInterestService({ db:db&&process.env.VERCEL_ENV==='preview'?validationStore(db):db, reportFailure: reason => console.warn('BookMyShow lookup', { reason }) });
    }
    const result = await getInterests(movieId,{readOnly:true});
    const ttl = Math.max(0, Math.min(300, Math.floor((+nextInterestRefresh() - Date.now()) / 1000)));
    res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${result.status === 'available' ? ttl : Math.min(ttl, 60)}`);
    return res.status(200).json(result);
}
