import {collectTrackedInterest} from '../server/bookmyshow/pipeline.js';
import {jobState} from '../server/collection/runtime.js';
import {validationStore} from '../server/box-office/manual-refresh.js';
import {createInterestService} from '../server/bookmyshow/service.js';
import {createRefreshService} from '../server/bookmyshow/refresh.js';
import {verifyGitHubToken,validClaims,validTrackerClaims} from '../server/bookmyshow/github-auth.js';
import {publishTracker,trackerInventory,refreshTrackerMovie} from '../server/bookmyshow/tracker.js';
import {stageError} from '../server/bookmyshow/errors.js';
import {database} from '../server/box-office/store.js';
import {CATALOGUE_URLS} from '../server/bookmyshow/source.js';

export const config={maxDuration:60};
let discoverPage,getInterests;
const refreshDatabase=()=>process.env.VERCEL_ENV==='preview'?validationStore(database()):database();
export default async function handler(req,res){
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Method not allowed'});}
    const token=(req.headers?.authorization || '').replace(/^Bearer /,'');
    const query=req.query || Object.fromEntries(new URL(req.url,'https://filmee.local').searchParams);
    if(!await verifyGitHubToken(token,fetch,query.tracker==='1'?validTrackerClaims:validClaims))return res.status(401).json({error:'Unauthorized'});
    if(query.tracker==='1'){
        try{
            const db=refreshDatabase();
            if(query.inventory==='1')return res.status(200).json({movies:await trackerInventory(db)});
            if(query.health==='1'){const inventory=await trackerInventory(db);return res.status(200).json({jobs:await Promise.all(inventory.map(async row=>({pipeline:`bms-${row.movieId}`,...jobState((await db.doc(`collection_pipeline/bms-${row.movieId}`).get()).data())})))});}
            if(query.movie!==undefined){const movie=String(query.movie);if(!/^[1-9]\d{0,8}$/.test(movie))return res.status(400).json({error:'Invalid movie'});
                if(query.force!==undefined && query.force!=='1')return res.status(400).json({error:'Invalid refresh option'});
                const entry=(await trackerInventory(db)).find(row=>row.movieId===movie);if(!entry)return res.status(400).json({error:'Ineligible tracker movie'});return res.status(200).json(await collectTrackedInterest(db,movie,entry.eventId,entry.sourceUrl,{force:query.force==='1'}));}
            return res.status(200).json(await publishTracker(db));
        }
        catch(error){const reason=stageError(error,'tracker').reason;console.warn('BMS tracker refresh',{reason});
            try{const ref=refreshDatabase().doc('bookmyshow_tracker/current');if((await ref.get()).exists)await ref.set({lastFailure:true},{merge:true});}catch{/* Keep the prior successful publication. */}
            return res.status(503).json({status:'unavailable',reason});}
    }
    const source=query.source===undefined?null:String(query.source);
    const movie=query.movie===undefined?null:String(query.movie);
    if(source!==null && (movie!==null || !/^\d{1,2}$/.test(source) || Number(source)>=CATALOGUE_URLS.length))return res.status(400).json({error:'Invalid source'});
    if(movie!==null && !/^[1-9]\d{0,8}$/.test(movie))return res.status(400).json({error:'Invalid movie'});
    if(query.inventory==='1' && source===null && movie===null)return res.status(200).json({sources:CATALOGUE_URLS.map(({url},index)=>({index,url}))});
    const page=String(query.page || '1');
    if(!/^[1-9]\d{0,2}$/.test(page) || Number(page)>500)return res.status(400).json({error:'Invalid page'});
    try{
        if(!getInterests)getInterests=createInterestService({db:refreshDatabase()});
        if(source!==null)return res.status(200).json(await getInterests.refreshSource(Number(source)));
        if(movie!==null)return res.status(200).json({movie,...await getInterests(movie,{retryFailure:true})});
        if(!discoverPage)discoverPage=createRefreshService({getInterests});
        return res.status(200).json(await discoverPage(Number(page)));
    }catch(error){
        const reason=stageError(error,'refresh').reason;
        console.warn('BookMyShow daily refresh',{reason});
        return res.status(503).json({status:'unavailable',reason});
    }
}
