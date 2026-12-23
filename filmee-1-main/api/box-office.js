import {KING_INDIA_ID} from '../utils/kingAdvance.js';
import {KING_ID} from '../utils/overseasAdvance.js';
import {collectKingIndia,collectKingOpening,trackingKingIndia,publishKingPage} from '../server/box-office/king-india.js';
import {boxOfficeToday} from '../utils/boxOfficeRelease.js';
import {collectKing} from '../server/box-office/king-overseas.js';
import {withVerifiedRamayanaAudience} from '../server/box-office/ramayana-audience-fallback.js';
import {withVerifiedRamayanaCollections} from '../server/box-office/ramayana-collection-fallback.js';
import {collectOverseas,overseasJobId} from '../server/box-office/overseas-pipeline.js';
import {jobState} from '../server/collection/runtime.js';
import {boxOfficeCatalogView} from '../utils/boxOfficeCatalogView.js';
import {markOverdue,publicBoxOfficeData,publicKingReport} from '../server/box-office/public-data.js';
import {manualCollections,readManualCollections,validationStore} from '../server/box-office/manual-refresh.js';
import {refreshRamayanaAdvance} from '../server/box-office/ramayana-advance.js';
import {readArtwork} from '../server/box-office/artwork.js';
import {readCatalog,readMovie,readAllReleases,matchedSource,ingestCatalog,hydrateAdvanceReports} from '../server/box-office/catalog-store.js';
import {LANGUAGES} from '../server/box-office/catalog-source.js';
import { timingSafeEqual } from 'node:crypto';
import { database } from '../server/box-office/store.js';
import { verifyGitHubToken } from '../server/box-office/github-auth.js';
import {compactReport} from '../server/box-office/advance-report.js';
import {createStoredReader} from '../server/box-office/stored-reader.js';
import {activeAdvance,bookingRefreshStatus,freshAdvanceBookings} from '../server/box-office/advance-observation.js';
import {waitUntil} from '@vercel/functions';
import {fetchTrackedCatalog} from '../server/box-office/upcoming-source.js';
import {refreshResult} from '../server/box-office/refresh-result.js';
import {diagnostic} from '../server/box-office/source-request.js';
import {ADVANCE_BATCH_COUNT} from '../server/box-office/advance-batch.js';
import {createKingIndiaRecovery,createOverseasRecovery,createRamayanaRecovery} from '../server/box-office/overseas-recovery.js';
export const config={maxDuration:60};
const readStored=createStoredReader(async key=>{
 const {language,movie}=JSON.parse(key);
 const db=process.env.FIREBASE_SERVICE_ACCOUNT_JSON ? database() : null;
 if(['All','Advance'].includes(language))return readAllReleases(db,{movie});
 return movie ? readMovie(db,movie,language,{readOnly:true}) : readCatalog(db,language,{readOnly:true});
},async key=>{
 const {language,movie}=JSON.parse(key);
 if(['All','Advance'].includes(language))return readAllReleases(null,{movie});
 return movie ? readMovie(null,movie,language,{readOnly:true}) : readCatalog(null,language,{readOnly:true});
});
// Return the saved report immediately; the existing transaction-backed producer
// coalesces refreshes and enforces its lease, cooldown and source backoff.
async function refreshPreparedReport(scope){
 const result=await manualCollections(database(),scope);
 readStored.clear();
 return result;
}
const recoverOverseas=createOverseasRecovery(refreshPreparedReport,work=>waitUntil(work));
const recoverKingIndia=createKingIndiaRecovery(refreshPreparedReport,work=>waitUntil(work));
const recoverRamayana=createRamayanaRecovery(refreshPreparedReport,work=>waitUntil(work));
async function authorized(req) {
 const expected=process.env.BOX_OFFICE_INGEST_SECRET || '';
 const actual=(req.headers?.authorization || '').replace(/^Bearer /,'');
 const a=Buffer.from(actual),b=Buffer.from(expected);
 if(expected.length>=32 && a.length===b.length && timingSafeEqual(a,b)) return {event_name:'manual'};
 return await verifyGitHubToken(actual);
}
export default async function handler(req,res) {
 const query=req.query || Object.fromEntries(new URL(req.url,'https://filmee.local').searchParams);
 const language=String(query.language || 'Hindi');
 if(!LANGUAGES.includes(language) && !(['All','Advance'].includes(language) && (req.method==='GET' || query.refresh==='1')))return res.status(400).json({error:'Unsupported language'});
 if(query.refresh==='1'){
  res.setHeader('Cache-Control','no-store');
  if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed'});}
  if(Object.keys(query).some(key=>!['language','movie','refresh'].includes(key)) || query.movie!=null && !/^[A-Za-z0-9_-]{1,160}$/.test(String(query.movie)) || req.body && Object.keys(req.body).length)return res.status(400).json({error:'Invalid refresh request'});
  const scope={language,...(query.movie?{movie:String(query.movie)}:{})};
  try{
   const db=database();
   const result=req.method==='POST'?await manualCollections(db,scope,{keepAlive:work=>{if(process.env.VERCEL)waitUntil(work);}}):await readManualCollections(db,scope);
   if(req.method==='POST')readStored.clear();
   if(result.retryAfter)res.setHeader('Retry-After',String(result.retryAfter));
   return res.status(result.status==='running'?202:result.status==='failed'?503:200).json(result);
  }catch(error){return res.status(error.statusCode || 503).json({status:'failed',error:'Refresh unavailable. Saved collections are preserved.'});}
 }
 if(req.method==='POST') {
  res.setHeader('Cache-Control','no-store');
  const identity=await authorized(req);
  if(!identity) return res.status(401).json({error:'Unauthorized'});
  if(query.health==='1'){
   const db=database(),ids=[overseasJobId(),...LANGUAGES.map(name=>`box-office-${name.toLowerCase()}`)];
   const jobs=await Promise.all(ids.map(async id=>({pipeline:id,...jobState((await db.doc(`collection_pipeline/${id}`).get()).data())})));
   return res.status(200).json({jobs});
  }
  if(query.target==='overseas'){
   const preview=identity.ref?.startsWith('refs/heads/preview/') || process.env.VERCEL_ENV==='preview' || query.mode==='validate';
   try{const [result,king]=await Promise.all([collectOverseas(database(),{preview:!!preview}),
    boxOfficeToday()<'2026-12-24'?collectKing(database(),{preview:!!preview}):null]);readStored.clear();const {snapshot,...status}=result;
    return res.status(200).json({...status,...(king?{kingStatus:king.status}:{}),preview:!!preview});
   }catch(error){return res.status(503).json({status:'failed',...diagnostic(error,'database')});}
  }
  if(query.batch!=null && !['0','1','2'].includes(String(query.batch)))return res.status(400).json({error:'Unsupported refresh batch'});
  const batch=query.batch==null?null:{index:Number(query.batch),total:ADVANCE_BATCH_COUNT};
  const validate=String(query.mode || '')==='validate';
  // This preview identity can exercise source validation but can never publish
  // into the shared production database, even with a forged query mode.
  if((identity.ref?.startsWith('refs/heads/preview/') || process.env.VERCEL_ENV==='preview') && !validate)return res.status(403).json({error:'Preview identity is validation-only'});
  if(query.target==='king-seats'){
   if(identity.ref!=='refs/heads/main' || !identity.workflow_ref?.endsWith('/box-office-refresh.yml@refs/heads/main') ||
      process.env.VERCEL_ENV!=='production' || query.mode!=='import' || !trackingKingIndia())return res.status(403).json({error:'Restricted refresh'});
   const {day,html}=req.body||{};
   if(day==='opening' && html===undefined){
    const {status}=await collectKingOpening(database(),{preview:false});
    readStored.clear();
    return res.status(200).json({day,status});
   }
   if((day!=='days'&&day!=='opening'&&day!=='pic'&&day!=='opening-gross')||typeof html!=='string'||Buffer.byteLength(html)>(day==='opening-gross'?600000:2_000_000))return res.status(400).json({error:'Invalid report'});
   try{
    const status=await publishKingPage(database(),day,html);
    readStored.clear();
    return res.status(200).json({day,status});
   }catch{return res.status(422).json({error:'Report rejected'});}
  }
  if(query.target!=null){
   if(query.target!=='ramayana-inr' || language!=='Hindi' || query.movie || query.batch)return res.status(400).json({error:'Unsupported refresh target'});
   const sourceReport=req.body?.sourceReport;
   if(req.body && (Object.keys(req.body).length!==1 || sourceReport?.format!=='rss' || typeof sourceReport.body!=='string' || Buffer.byteLength(sourceReport.body)>300000 || sourceReport.detailHtml!=null && (typeof sourceReport.detailHtml!=='string' || Buffer.byteLength(sourceReport.detailHtml)>2000000) || sourceReport.dailyReports!=null && (!Array.isArray(sourceReport.dailyReports) || sourceReport.dailyReports.length>7) || Buffer.byteLength(JSON.stringify(req.body))>3000000))return res.status(400).json({error:'Invalid publisher report'});
   if(sourceReport && (identity.event_name==='manual' || !identity.workflow_ref?.endsWith('/box-office-refresh.yml@'+identity.ref)))return res.status(403).json({error:'Publisher report requires scheduled workflow identity'});
   try{
    const result=await refreshRamayanaAdvance(validate?validationStore(database()):database(),...(sourceReport?[{sourceReport,force:true}]:[]));
    readStored.clear();
    return res.status(result.status==='failed'?503:200).json({mode:validate?'validate':'import',preview:validate,status:result.status,nextCheckAt:result.nextCheckAt,data:publicBoxOfficeData(result.movie,{language,movie:result.movie.source.id})});
   }catch(error){return res.status(503).json({error:'Ramayana refresh unavailable; saved figures preserved.',...diagnostic(error,'database')});}
  }
  if(validate){
   try{
    const previous=await readCatalog(database(),language,{readOnly:true});
    const known=await hydrateAdvanceReports(database(),previous.movies);
    const checked=await fetchTrackedCatalog(language,known,fetch,{batch,includeOverseas:false});
    return res.status(200).json({...refreshResult(checked,{mode:'validate'}),language});
   }catch(error){return res.status(503).json({error:'Validation failed; no data written',...diagnostic(error,'database')});}
  }
  // Only the authenticated workflow's bounded second/third attempts may retry
  // a failed import during its cooldown. An active lease is always respected.
  const retryFailedImport=identity.event_name!=='manual' && ['2','3'].includes(String(query.attempt || ''));
  if(language==='Hindi' && !batch?.index && !retryFailedImport && trackingKingIndia() && process.env.VERCEL_ENV==='production'){
   waitUntil(collectKingIndia(database()).then(()=>readStored.clear()));
  }
  try {const result=await ingestCatalog(database(),language,true,undefined,undefined,{retryFailedImport,batch,retryCount:retryFailedImport?Number(query.attempt)-1:0});readStored.clear();const tracked=result.movies.filter(movie=>movie.source.advanceBookingUrl);return res.status(200).json({...refreshResult(result),language,advanceBookings:{...bookingRefreshStatus(result.movies),delayedMovies:result.movies.filter(movie=>activeAdvance(movie) && !freshAdvanceBookings(movie)).map(movie=>({id:movie.source.id,title:movie.source.verifiedTitle})).slice(0,60)},advanceReports:{refreshed:tracked.filter(movie=>movie.advanceReport?.dates && !movie.advanceUnavailable && !movie.advanceReportUnavailable && !movie.advanceDayReportsUnavailable).length,delayed:tracked.filter(movie=>movie.advanceUnavailable || movie.advanceReportUnavailable || movie.advanceDayReportsUnavailable).length}});}
  catch(e) {const failure=diagnostic(e,'database');console.error(JSON.stringify({event:'box_office_import',language,...failure}));return res.status(failure.code==='import_overlap'?409:503).json({error:'Import unavailable; stored collections preserved.',...failure});}
 }
 if(req.method!=='GET') {res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed'});}
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=60, stale-while-revalidate=60');
 if(query.tmdb){try{return res.status(200).json({sourceId:await matchedSource(query.tmdb,process.env.FIREBASE_SERVICE_ACCOUNT_JSON ? database() : null)});}catch{return res.status(200).json({sourceId:null});}}
 try{
  const prepared=movie=>readStored(JSON.stringify({language,...(movie?{movie}:{})}),{fresh:!!query.verify});
  let data=await prepared(query.movie?String(query.movie):null);
  // A slow aggregate falls back to bundled figures. Recover the standalone
  // reports through their individually bounded, cached reads before display.
  if(!query.movie && language==='Advance' && process.env.FIREBASE_SERVICE_ACCOUNT_JSON && data?.movies){
   data={...data,movies:await Promise.all(data.movies.map(async movie=>{
    if(movie.storage!=='verified-snapshot' || ![KING_INDIA_ID,KING_ID].includes(movie.source.id))return movie;
    return await prepared(movie.source.id) || movie;
   }))};
  }
  if(query.artwork && query.movie){
   // Metadata is fetched separately so TMDB cannot delay prepared financial reads.
   return res.status(200).json(data ? await readArtwork(data.source) : {posterPath:null});
  }
  if(process.env.VERCEL_ENV==='production'&&process.env.VERCEL&&process.env.FIREBASE_SERVICE_ACCOUNT_JSON){recoverOverseas(language,data);recoverRamayana(language,data);recoverKingIndia(language,data);}
  // Other prepared collectors retain their scheduled/manual-only behavior.
  const preparedMovies=(query.movie ? (data?[data]:[]) : (data?.movies||[]).map(m=>({...m,lastCheckedAt:m.lastCheckedAt||data.lastCheckedAt,stale:m.stale ?? (!!data.lastFailure||!!m.advanceUnavailable),storage:m.storage||data.storage,refreshStatus:data.lastScheduledImportAt?'hourly':'pending'}))).map(markOverdue).map(movie=>withVerifiedRamayanaCollections(movie)).map(movie=>withVerifiedRamayanaAudience(movie));
  const movies=query.movie || language!=='Advance'?preparedMovies:boxOfficeCatalogView(preparedMovies,language);
  // Send only public source records; keep leases, failures and change history private.
  return res.status(200).json({language,year:2026,lastSuccessfulFetch:query.movie?data?.source.lastSuccessfulFetch:data?.lastSuccessfulFetch,movies:movies.map(publicKingReport).map(m=>({source:m.source,records:m.records,...(m.collectionInsights?{collectionInsights:m.collectionInsights}:{}),...(m.overseasAdvance?{overseasAdvance:m.overseasAdvance,overseasAdvanceUnavailable:!!m.overseasAdvanceUnavailable}:{}),...(m.advanceHeadline ? {advanceHeadline:m.advanceHeadline} : {}),...(m.advanceReport ? {advanceReport:query.movie ? m.advanceReport : compactReport(m.advanceReport)} : {}),...(query.movie && m.advanceDayReports ? {advanceDayReports:m.advanceDayReports,advanceReportStorage:m.advanceReportStorage,advanceDayReportsStorage:m.advanceDayReportsStorage} : {}),advanceReportUnavailable:!!m.advanceReportUnavailable,advanceDayReportsUnavailable:!!m.advanceDayReportsUnavailable,lastCheckedAt:m.lastCheckedAt,stale:!!m.stale,storage:m.storage,refreshStatus:m.refreshStatus,detailUnavailable:!!m.detailUnavailable})),refreshConfigured:query.movie ? data?.refreshStatus==='hourly' : !!data?.lastScheduledImportAt});
 }catch(e){console.error('Box office read failed:',e.message);return res.status(503).json({error:'Collections unavailable'});}
}
