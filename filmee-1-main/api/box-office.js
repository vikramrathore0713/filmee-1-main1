import {readCatalog,readMovie,matchedSource,ingestCatalog} from '../server/box-office/catalog-store.js';
import {LANGUAGES} from '../server/box-office/catalog-source.js';
import { timingSafeEqual } from 'node:crypto';
import { database } from '../server/box-office/store.js';
import { verifyGitHubToken } from '../server/box-office/github-auth.js';
import {compactReport,newestReport} from '../server/box-office/advance-report.js';
import {readSourceFallback} from '../server/box-office/source-fallback.js';
export const config={maxDuration:60};
let readRetryAt=0;
const ADVANCE_REFRESH_AGE=90*60_000;
function overdueAdvance(movie){
 if(!movie?.source.advanceBookingUrl || !movie.source.advanceOnly && !(movie.source.releaseDate>new Date().toISOString().slice(0,10)))return false;
 const checked=Date.parse(movie.advanceReport?.importedAt || movie.source.lastDetailSuccessfulFetch || movie.source.lastSuccessfulFetch || '');
 return !Number.isFinite(checked) || Date.now()-checked>=ADVANCE_REFRESH_AGE;
}
function delayedAdvance(movie){return !!movie?.source.advanceBookingUrl && (overdueAdvance(movie) || movie.stale || movie.advanceUnavailable || movie.advanceReportUnavailable || movie.advanceDayReportsUnavailable);}
function markOverdue(movie){return overdueAdvance(movie) ? {...movie,stale:true,advanceReportUnavailable:true,advanceDayReportsUnavailable:true} : movie;}
function sourceObservation(stored,live){
 if(!live || live.stale || !live.advanceReport || newestReport(live.advanceReport,stored.advanceReport)!==live.advanceReport)return stored;
 return {...stored,advanceReport:live.advanceReport,advanceDayReports:live.advanceDayReports,
  records:[...stored.records.filter(record=>record.metric!=='advance_booking_gross'),...live.records.filter(record=>record.metric==='advance_booking_gross')],
  source:{...stored.source,lastSuccessfulFetch:live.source.lastSuccessfulFetch,lastDetailSuccessfulFetch:live.source.lastDetailSuccessfulFetch,sourceUpdatedAt:live.source.sourceUpdatedAt},
  lastCheckedAt:live.lastCheckedAt,storage:'live-source',stale:false,advanceReportUnavailable:false,advanceDayReportsUnavailable:!!live.advanceDayReportsUnavailable};
}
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
  try {const result=await ingestCatalog(database(),language,identity.event_name==='schedule');const tracked=result.movies.filter(movie=>movie.source.advanceBookingUrl);return res.status(200).json({importedAt:result.lastSuccessfulFetch,movies:result.movies.length,language,advanceReports:{refreshed:tracked.filter(movie=>movie.advanceReport?.dates && !movie.advanceUnavailable && !movie.advanceReportUnavailable && !movie.advanceDayReportsUnavailable).length,delayed:tracked.filter(movie=>movie.advanceUnavailable || movie.advanceReportUnavailable || movie.advanceDayReportsUnavailable).length}});}
  catch(e) {console.error('Box office import failed:',e.message);return res.status(503).json({error:'Import unavailable; stored collections preserved.'});}
 }
 if(req.method!=='GET') {res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed'});}
 let db=null,stale=false;try{if(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)db=database();}catch{stale=true;}
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=300, stale-while-revalidate=60');
 if(query.tmdb){try{return res.status(200).json({sourceId:await matchedSource(query.tmdb,db)});}catch{return res.status(200).json({sourceId:null});}}
 try{
  let data;
  try{
   if(readRetryAt>Date.now() || stale || !db && process.env.VERCEL==='1')throw new Error('Stored reads unavailable');
   data=query.movie ? await readMovie(db,String(query.movie),language) : await readCatalog(db,language);
   // A healthy stored read does not establish freshness when a scheduled job is late.
   if(query.movie && data && delayedAdvance(data))data=sourceObservation(markOverdue(data),await readSourceFallback(language,String(query.movie)));
   else if(!query.movie && data?.movies.some(movie=>delayedAdvance(movie) || data.lastFailure && movie.source.advanceBookingUrl)){
    const live=await readSourceFallback(language);const updates=new Map(live.movies.map(movie=>[movie.source.id,movie]));
    data={...data,movies:data.movies.map(movie=>movie.source.advanceBookingUrl ? sourceObservation(markOverdue(movie),updates.get(movie.source.id)) : movie)};
   }
  }catch(error){
   console.warn('Box office stored read unavailable:',error.code || 'unavailable');
   readRetryAt=Date.now()+60_000;stale=true;
   data=await readSourceFallback(language,query.movie ? String(query.movie) : undefined);
  }
  const movies=query.movie ? (data?[data]:[]) : (data?.movies||[]).map(m=>({...m,lastCheckedAt:m.lastCheckedAt||data.lastCheckedAt,stale:m.stale ?? (stale||!!data.lastFailure||!!m.advanceUnavailable),storage:m.storage||data.storage,refreshStatus:data.lastScheduledImportAt?'hourly':'pending'}));
  // Send only public source records; keep leases, failures and change history private.
  return res.status(200).json({language,year:2026,lastSuccessfulFetch:query.movie?data?.source.lastSuccessfulFetch:data?.lastSuccessfulFetch,movies:movies.map(m=>({source:m.source,records:m.records,...(m.advanceReport ? {advanceReport:query.movie ? m.advanceReport : compactReport(m.advanceReport)} : {}),...(query.movie && m.advanceDayReports ? {advanceDayReports:m.advanceDayReports} : {}),advanceReportUnavailable:!!m.advanceReportUnavailable,advanceDayReportsUnavailable:!!m.advanceDayReportsUnavailable,lastCheckedAt:m.lastCheckedAt,stale:m.stale ?? stale,storage:m.storage,refreshStatus:m.refreshStatus,detailUnavailable:!!m.detailUnavailable})),refreshConfigured:!!data?.lastScheduledImportAt});
 }catch(e){console.error('Box office read failed:',e.message);return res.status(503).json({error:'Collections unavailable'});}
}
