import {readCatalog,readMovie,matchedSource,ingestCatalog} from '../server/box-office/catalog-store.js';
import {LANGUAGES} from '../server/box-office/catalog-source.js';
import { timingSafeEqual } from 'node:crypto';
import { database } from '../server/box-office/store.js';
import { verifyGitHubToken } from '../server/box-office/github-auth.js';
import {compactReport} from '../server/box-office/advance-report.js';
export const config={maxDuration:60};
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
 res.setHeader('Cache-Control','public, s-maxage=900, stale-while-revalidate=900');
 if(query.tmdb){try{return res.status(200).json({sourceId:await matchedSource(query.tmdb,db)});}catch{return res.status(200).json({sourceId:null});}}
 try{
  let data;
  try{data=query.movie ? await readMovie(db,String(query.movie),language) : await readCatalog(db,language);}catch{stale=true;data=query.movie ? await readMovie(null,String(query.movie),language) : await readCatalog(null,language);}
  const movies=query.movie ? (data?[data]:[]) : (data?.movies||[]).map(m=>({...m,lastCheckedAt:data.lastCheckedAt,stale:stale||!!data.lastFailure||!!m.advanceUnavailable,storage:data.storage,refreshStatus:data.lastScheduledImportAt?'hourly':'pending'}));
  // Send only public source records; keep leases, failures and change history private.
  return res.status(200).json({language,year:2026,lastSuccessfulFetch:query.movie?data?.source.lastSuccessfulFetch:data?.lastSuccessfulFetch,movies:movies.map(m=>({source:m.source,records:m.records,...(m.advanceReport ? {advanceReport:query.movie ? m.advanceReport : compactReport(m.advanceReport)} : {}),...(query.movie && m.advanceDayReports ? {advanceDayReports:m.advanceDayReports} : {}),advanceReportUnavailable:!!m.advanceReportUnavailable,advanceDayReportsUnavailable:!!m.advanceDayReportsUnavailable,lastCheckedAt:m.lastCheckedAt,stale:m.stale||stale,storage:m.storage,refreshStatus:m.refreshStatus,detailUnavailable:!!m.detailUnavailable})),refreshConfigured:!!data?.lastScheduledImportAt});
 }catch(e){console.error('Box office read failed:',e.message);return res.status(503).json({error:'Collections unavailable'});}
}
