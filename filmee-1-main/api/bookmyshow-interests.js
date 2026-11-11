import {validationStore} from '../server/box-office/manual-refresh.js';
import { createInterestService } from '../server/bookmyshow/service.js';
import { database } from '../server/box-office/store.js';
import { nextInterestRefresh } from '../utils/bookMyShow.js';
import {readTracker} from '../server/bookmyshow/tracker.js';
import {manualRefresh,readManualRefresh} from '../server/bookmyshow/manual-refresh.js';
import {waitUntil} from '@vercel/functions';

export const config = { maxDuration: 60 };
let getInterests;
export default async function handler(req, res) {
    const query = req.query || Object.fromEntries(new URL(req.url, 'https://filmee.local').searchParams);
    if(query.tracker==='1' && (req.method==='POST' || query.refresh==='1')){
        res.setHeader('Cache-Control','no-store');
        if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed'});}
        // Public callers can only refresh the fixed server-verified tracker pool.
        // No caller-provided movie, URL, identity or figures reach the producer.
        if(Object.keys(query).some(key=>!['tracker','refresh'].includes(key)))return res.status(400).json({error:'Invalid refresh request'});
        try{
            const db=database();
            const result=req.method==='POST'?await manualRefresh(db,{keepAlive:work=>{if(process.env.VERCEL)waitUntil(work);}}):await readManualRefresh(db);
            if(result.retryAfter)res.setHeader('Retry-After',String(result.retryAfter));
            return res.status(result.status==='failed'?503:result.status==='running'?202:200).json(result);
        }catch{return res.status(503).json({status:'failed',error:'Refresh is temporarily unavailable. Saved figures are preserved.'});}
    }
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'Method not allowed' }); }
    if(query.tracker==='1'){
        let data=null;
        try {data=await readTracker(database());} catch { /* Serve a bounded public error without diagnostics or scraping. */ }
        res.setHeader('Cache-Control',data?'public, max-age=0, s-maxage=60, stale-while-revalidate=60':'no-store');
        if(!data)return res.status(503).json({status:'unavailable',movies:[]});
        const days=Number(process.env.BMS_TRACKER_WINDOW_DAYS || 120);
        return res.status(200).json({schemaVersion:1,status:data.status,movies:data.movies,preparedAt:data.preparedAt,sourceUpdatedAt:data.sourceUpdatedAt,referenceUpdatedAt:data.referenceUpdatedAt || null,lastFailure:!!data.lastFailure,windowDays:Number.isInteger(days)&&days>=1&&days<=365?days:120});
    }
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
