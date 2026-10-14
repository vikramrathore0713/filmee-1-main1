import {readCatalog,readMovie,matchedSource,ingestCatalog} from '../server/box-office/catalog-store.js';
import {LANGUAGES} from '../server/box-office/catalog-source.js';
import { timingSafeEqual } from 'node:crypto';
import { database } from '../server/box-office/store.js';
import { verifyGitHubToken } from '../server/box-office/github-auth.js';
import {compactReport} from '../server/box-office/advance-report.js';
import {createStoredReader} from '../server/box-office/stored-reader.js';
import {activeAdvance,advanceFetchTime,bookingRefreshStatus,freshAdvanceBookings} from '../server/box-office/advance-observation.js';
import {waitUntil} from '@vercel/functions';
import {createRefreshRecovery} from '../server/box-office/refresh-recovery.js';
import {fetchBookingRecoveryCatalog} from '../server/box-office/upcoming-source.js';
export const config={maxDuration:60};
const readStored=createStoredReader(async key=>{
 const {language,movie}=JSON.parse(key);
 const db=process.env.FIREBASE_SERVICE_ACCOUNT_JSON ? database() : null;
 return movie ? readMovie(db,movie,language,{readOnly:true}) : readCatalog(db,language,{readOnly:true});
},async key=>{
 const {language,movie}=JSON.parse(key);
 return movie ? readMovie(null,movie,language,{readOnly:true}) : readCatalog(null,language,{readOnly:true});
});
const recoverRefresh=createRefreshRecovery(async(language,{detailMovieId})=>{
 // Recovery fetches the trusted active tracker and its linked tables without
 // depending on unrelated collection pagination, discovery or archive details.
 await ingestCatalog(database(),language,true,(language,known)=>fetchBookingRecoveryCatalog(language,known,detailMovieId),async()=>null,{onlyIfOverdue:true,detailMovieId});
 readStored.clear();
},waitUntil);
const ADVANCE_REFRESH_AGE=60*60_000;
function overdueAdvance(movie){
 if(!activeAdvance(movie))return false;
 const checked=advanceFetchTime(movie) || Date.parse(movie.advanceHeadline?.importedAt || movie.advanceReport?.importedAt || '');
 return !Number.isFinite(checked) || Date.now()-checked>=ADVANCE_REFRESH_AGE;
}
function markOverdue(movie){return overdueAdvance(movie) ? {...movie,stale:true,advanceReportUnavailable:true,advanceDayReportsUnavailable:true} : movie;}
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
 if(!LANGUAGES.includes(language))return res.status(400).json({error:'Unsupported language'});
 if(req.method==='POST') {
  res.setHeader('Cache-Control','no-store');
  const identity=await authorized(req);
  if(!identity) return res.status(401).json({error:'Unauthorized'});
  // Only the authenticated workflow's bounded second/third attempts may retry
  // a failed import during its cooldown. An active lease is always respected.
  const retryFailedImport=identity.event_name!=='manual' && ['2','3'].includes(String(query.attempt || ''));
  try {const result=await ingestCatalog(database(),language,true,undefined,undefined,{retryFailedImport});readStored.clear();const tracked=result.movies.filter(movie=>movie.source.advanceBookingUrl);return res.status(200).json({importedAt:result.lastSuccessfulFetch,movies:result.movies.length,language,advanceBookings:{...bookingRefreshStatus(result.movies),delayedMovies:result.movies.filter(movie=>activeAdvance(movie) && !freshAdvanceBookings(movie)).map(movie=>({id:movie.source.id,title:movie.source.verifiedTitle})).slice(0,60)},advanceReports:{refreshed:tracked.filter(movie=>movie.advanceReport?.dates && !movie.advanceUnavailable && !movie.advanceReportUnavailable && !movie.advanceDayReportsUnavailable).length,delayed:tracked.filter(movie=>movie.advanceUnavailable || movie.advanceReportUnavailable || movie.advanceDayReportsUnavailable).length}});}
  catch(e) {console.error('Box office import failed:',e.message);return res.status(503).json({error:'Import unavailable; stored collections preserved.'});}
 }
 if(req.method!=='GET') {res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed'});}
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=60, stale-while-revalidate=60');
 if(query.tmdb){try{return res.status(200).json({sourceId:await matchedSource(query.tmdb,process.env.FIREBASE_SERVICE_ACCOUNT_JSON ? database() : null)});}catch{return res.status(200).json({sourceId:null});}}
 try{
  const data=await readStored(JSON.stringify({language,...(query.movie ? {movie:String(query.movie)} : {})}),{fresh:!!query.verify});
  const recovering=recoverRefresh(language,data);
  if(recovering)res.setHeader('Cache-Control','no-store');
  const movies=(query.movie ? (data?[data]:[]) : (data?.movies||[]).map(m=>({...m,lastCheckedAt:m.lastCheckedAt||data.lastCheckedAt,stale:m.stale ?? (!!data.lastFailure||!!m.advanceUnavailable),storage:m.storage||data.storage,refreshStatus:data.lastScheduledImportAt?'hourly':'pending'}))).map(markOverdue);
  // Send only public source records; keep leases, failures and change history private.
  return res.status(200).json({language,year:2026,lastSuccessfulFetch:query.movie?data?.source.lastSuccessfulFetch:data?.lastSuccessfulFetch,movies:movies.map(m=>({source:m.source,records:m.records,...(m.advanceHeadline ? {advanceHeadline:m.advanceHeadline} : {}),...(m.advanceReport ? {advanceReport:query.movie ? m.advanceReport : compactReport(m.advanceReport)} : {}),...(query.movie && m.advanceDayReports ? {advanceDayReports:m.advanceDayReports,advanceReportStorage:m.advanceReportStorage,advanceDayReportsStorage:m.advanceDayReportsStorage} : {}),advanceReportUnavailable:!!m.advanceReportUnavailable,advanceDayReportsUnavailable:!!m.advanceDayReportsUnavailable,lastCheckedAt:m.lastCheckedAt,stale:!!m.stale,storage:m.storage,refreshStatus:m.refreshStatus,detailUnavailable:!!m.detailUnavailable})),refreshConfigured:query.movie ? data?.refreshStatus==='hourly' : !!data?.lastScheduledImportAt});
 }catch(e){console.error('Box office read failed:',e.message);return res.status(503).json({error:'Collections unavailable'});}
}
