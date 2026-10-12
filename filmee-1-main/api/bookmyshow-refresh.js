import {createInterestService} from '../server/bookmyshow/service.js';
import {createRefreshService} from '../server/bookmyshow/refresh.js';
import {verifyGitHubToken} from '../server/bookmyshow/github-auth.js';
import {stageError} from '../server/bookmyshow/errors.js';
import {database} from '../server/box-office/store.js';

export const config={maxDuration:60};
let discoverPage;
export default async function handler(req,res){
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Method not allowed'});}
    const token=(req.headers?.authorization || '').replace(/^Bearer /,'');
    if(!await verifyGitHubToken(token))return res.status(401).json({error:'Unauthorized'});
    const query=req.query || Object.fromEntries(new URL(req.url,'https://filmee.local').searchParams);
    const page=String(query.page || '1');
    if(!/^[1-9]\d{0,2}$/.test(page) || Number(page)>500)return res.status(400).json({error:'Invalid page'});
    try{
        if(!discoverPage)discoverPage=createRefreshService({getInterests:createInterestService({db:database()})});
        return res.status(200).json(await discoverPage(Number(page)));
    }catch(error){
        const reason=stageError(error,'refresh').reason;
        console.warn('BookMyShow daily refresh',{reason});
        return res.status(503).json({status:'unavailable',reason});
    }
}
