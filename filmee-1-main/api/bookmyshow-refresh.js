import {validationStore} from '../server/box-office/manual-refresh.js';
import {createInterestService} from '../server/bookmyshow/service.js';
import {createRefreshService} from '../server/bookmyshow/refresh.js';
import {verifyGitHubToken,validClaims} from '../server/bookmyshow/github-auth.js';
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
    if(!await verifyGitHubToken(token,fetch,validClaims))return res.status(401).json({error:'Unauthorized'});
    if('tracker' in query)return res.status(410).json({error:'Retired endpoint'});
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
