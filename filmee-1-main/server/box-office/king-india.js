import daysSeed from './king-days-snapshot.json' with {type:'json'};
import detailSeed from './king-details-snapshot.json' with {type:'json'};
import {parseAdvanceReport,reportUrl} from './advance-report.js';
import {advanceDateReportLinks,parseKingDays,parseKingOpeningGross} from './advance.js';
import {parseKingPicDays} from './king-pic.js';
import picSeed from './king-pic-snapshot.json' with {type:'json'};
import {KING_ADVANCE_URL,KING_PIC_URL,KING_LEGACY_TRACKER} from './king-tracker.js';
import {requestSource} from './source-request.js';
import grossSeed from './king-gross-snapshot.json' with {type:'json'};
import {collectJob} from '../collection/runtime.js';
import {sourceTransport} from '../collection/provider.js';
import {boxOfficeToday} from '../../utils/boxOfficeRelease.js';
import {isKingIndia} from '../../utils/kingAdvance.js';
import {parseTrackKing} from './tracktollywood-ramayana.js';
import {extractKingAdvancePage} from './tracktollywood-extraction.js';
import seed from './king-india-snapshot.json' with {type:'json'};

const job=(name,preview=process.env.VERCEL_ENV==='preview')=>(preview?'preview-':'')+'king-india-'+name;
const openingKingIndia=()=>boxOfficeToday()<seed.source.releaseDate;
// Match the standard 30-day post-release tracking window.
export const trackingKingIndia=()=>Date.parse(boxOfficeToday())<=Date.parse(seed.source.releaseDate)+30*86400000;
export const KING_READER_REVISION='king-daywise-v8';

// The tracker and the linked breakdowns have independent publication clocks.
function latestDetails(days,...feeds){
 const reports=feeds.flat().filter(r=>r?.period==='day' && Date.parse(r.dataAsOf)<=Date.now()+60000);
 return days.filter(d=>d.day>1).flatMap(d=>reports.filter(r=>r.showDate===d.showDate && r.summary.releaseDay===d.day)
  .sort((a,b)=>Date.parse(b.dataAsOf)-Date.parse(a.dataAsOf)).slice(0,1));
}

async function loadDays(html,now,fetcher){
 const tracker=parseKingDays(html,now);
 const links=new Map(advanceDateReportLinks(html).map(row=>[row.showDate,reportUrl(row.url,KING_LEGACY_TRACKER)]));
 const deadline=AbortSignal.timeout(9000);
 const source={...seed.source,advanceBookingUrl:KING_LEGACY_TRACKER};
 const targets=tracker.days.filter(d=>d.day>1 && links.get(d.showDate)).slice(0,10);
 const results=await Promise.allSettled(targets.map(async day=>{
  const url=links.get(day.showDate);
  const page=await requestSource(url,{fetcher,deadline,options:{cache:'no-store',redirect:'error'}});
  const {dates,sourceUrl,...detail}=parseAdvanceReport(page,url,now,source);
  if(detail.showDate!==day.showDate)throw new Error('Mismatched booking date');
  delete detail.summary.reportUrl;
  return detail;
 }));
 return {...tracker,details:results.flatMap(result=>result.status==='fulfilled'?[result.value]:[])};
}

function retainDetails(snapshot,prior){
 snapshot.details=latestDetails(snapshot.days,snapshot.details,prior?.details);
}

export async function readKingIndia(db,preview){
 async function stored(name){
  try{if(db)return (await db.doc('collection_pipeline/'+job(name,preview)).get()).data();}catch{/* Verified fallback below. */}
 }
 const [record,gross,picRecord,daily]=await Promise.all([stored('opening'),stored('opening-gross'),stored('pic'),openingKingIndia()?null:stored('days')]);
 const latest=[daily?.snapshot,gross?.snapshot?.kingDays,daysSeed].filter(item=>item?.days?.length && Date.parse(item.dataAsOf)<=Date.now()+60000)
  .sort((a,b)=>Date.parse(b.dataAsOf)-Date.parse(a.dataAsOf))[0];
 const kingDays=latest && {days:latest.days,dataAsOf:latest.dataAsOf,importedAt:latest.importedAt};
 const advanceDayReports=latestDetails(kingDays?.days || [],daily?.snapshot?.details,detailSeed)
  .map(report=>({...report,sourceUrl:'/box-office/'+seed.source.id+'#day-'+report.summary.releaseDay}));
 const picDays=picRecord?.snapshot?.reports ? picRecord.snapshot : undefined;
 const savedPic=picDays?picDays.reports.find(row=>row.showDate===picSeed.showDate):picRecord?.snapshot;
 const pic=savedPic?.showDate===picSeed.showDate && savedPic.sold && savedPic.inclusive
  && Date.parse(savedPic.dataAsOf)>=Date.parse(picSeed.dataAsOf)?savedPic:picDays?undefined:picSeed;
 const {kingDays:_,...value}=gross?.snapshot || {};
 const indiaWithoutBlocked=value?.showDate===grossSeed.showDate && Number.isFinite(value.gross)
  && Date.parse(value.dataAsOf)>=Date.parse(grossSeed.dataAsOf)?value:grossSeed;
 const saved=record?.snapshot;
 const movie=isKingIndia(saved)&&saved.source.advanceBookingUrl===seed.source.advanceBookingUrl
  &&saved.source.releaseDate===seed.source.releaseDate&&saved.advanceReport?.chains
  &&Date.parse(saved.source.sourceUpdatedAt)>=Date.parse(seed.source.sourceUpdatedAt)?saved:seed;
 const released=!openingKingIndia() && !!kingDays;
 const source=released?{...movie.source,advanceFetchedAt:kingDays.importedAt,advanceUpdatedAt:kingDays.dataAsOf}:movie.source;
 return {...movie,source,advanceDayReports,storage:db?'firestore':'verified-snapshot',stale:!!(released?daily:record)?.failure,
  advanceReport:{...movie.advanceReport,pic,...(picDays?{picDays}:{}),indiaWithoutBlocked,...(kingDays?{kingDays}:{})},
  lastCheckedAt:(released?daily:record)?.lastAttemptAt || source.advanceFetchedAt};
}

function openingReport(html,now){
 const movie=parseTrackKing(html,now,seed);
 if(Buffer.byteLength(JSON.stringify(movie))>900000)throw {code:'database_report_size'};
 return movie;
}

async function fetchOpening(fetcher){
 // Prefer the publisher's HTML. Some hosts only receive the extractor version.
 const deadline=AbortSignal.timeout(35000);
 let html;
 try{
  html=await requestSource(KING_ADVANCE_URL,{fetcher,deadline:AbortSignal.timeout(7500),
   options:{cache:'no-store',headers:{'Cache-Control':'no-cache'}}});
 }catch(error){
  // A local 403 hold applies only to direct HTML, not the independent reader.
  const directHold=error.code==='source_http_403' && error.httpStatus===403;
  if(!directHold && (error.httpStatus===429 || error.retryAfterMs>0))throw error;
 }
 if(!html || !html.includes('tt-mv-card-data'))html=await extractKingAdvancePage(fetcher,deadline);
 return openingReport(html,new Date().toISOString());
}

export function collectKingOpening(db,{fetcher=sourceTransport(db,fetch),preview}={}){
 return collectJob(db,job('opening',preview),()=>fetchOpening(fetcher),{
   sourceTimestamp:m=>m.source.sourceUpdatedAt,cooldownMs:0,maxFailureDelayMs:30_000,
   adapterRevision:KING_READER_REVISION,transportRevision:KING_READER_REVISION,repairedTransportFailures:['source_access_restricted','source_http_403']
  });
}

export async function collectKingIndia(db,{fetcher=sourceTransport(db,fetch),preview}={}){
 const collectPic=()=>collectJob(db,job('pic',preview),async()=>{
   const html=await requestSource(KING_PIC_URL,{fetcher,options:{cache:'no-store',headers:{'Cache-Control':'no-cache'}},deadline:AbortSignal.timeout(16000)});
   const pic=parseKingPicDays(html,new Date().toISOString());
   if(Date.parse(pic.dataAsOf)<Date.parse(picSeed.dataAsOf))throw {code:'source_timestamp_regression'};
   return pic;
  },{sourceTimestamp:r=>r.dataAsOf,records:r=>r.reports.length,cooldownMs:0,maxFailureDelayMs:60_000});
 const jobs=!openingKingIndia()?[collectJob(db,job('days',preview),async()=>{
  const html=await requestSource(KING_LEGACY_TRACKER,{fetcher,options:{cache:'no-store',headers:{'Cache-Control':'no-cache'}},deadline:AbortSignal.timeout(16000)});
  return loadDays(html,new Date().toISOString(),fetcher);
 },{sourceTimestamp:r=>r.dataAsOf,publish:(_,value,old)=>retainDetails(value,old),records:r=>r.days.length,cooldownMs:0,maxFailureDelayMs:60_000}),collectPic()]:[
  collectKingOpening(db,{fetcher,preview}),
  collectJob(db,job('opening-gross',preview),async()=>{
   const html=await requestSource(KING_LEGACY_TRACKER,{fetcher,options:{cache:'no-store',headers:{'Cache-Control':'no-cache'}},deadline:AbortSignal.timeout(16000)});
   const report=parseKingOpeningGross(html,new Date().toISOString());
   if(Date.parse(report.dataAsOf)<Date.parse(grossSeed.dataAsOf))throw {code:'source_timestamp_regression'};
   return {...report,kingDays:parseKingDays(html,report.importedAt)};
  },{sourceTimestamp:r=>r.dataAsOf,records:()=>1,cooldownMs:60_000,maxFailureDelayMs:600_000}),
  collectPic(),
 ];
 const initial=Promise.allSettled(jobs);
 const results=(await initial).map(r=>r.status==='fulfilled'?r.value:{status:'failed',failure:{code:'database_import'}});
 // Separate supporting reports can still be fresh during a repeat headline check.
 const delayed=results.find((r,i)=>r.status!=='refreshed' && !(i>0 && r.status==='cooldown' && r.snapshot && !r.failure));
 if(!delayed)return results[0];
 if(results.some(r=>r.status==='refreshed'))return {status:'partial',failure:delayed.failure};
 return results.find(r=>r.status==='failed') || results[0];
}

// The authenticated workflow can supply the published page when the app
// host cannot retrieve it. Never replace a newer observation or a live lease.
export async function publishKingPage(db,day,html){
 const now=new Date().toISOString();
 if(day!=='days' && day!=='opening' && day!=='pic' && day!=='opening-gross')throw new Error('Invalid KING report');
 const pic=day==='pic',opening=day==='opening';
 const snapshot=opening?openingReport(html,now):pic?parseKingPicDays(html,now):day==='days'?await loadDays(html,now,sourceTransport(db,fetch))
  :{...parseKingOpeningGross(html,now),kingDays:parseKingDays(html,now)};
 const sourceTimestamp=opening?snapshot.source.sourceUpdatedAt:snapshot.dataAsOf;
 const baseline=day==='days'?daysSeed.dataAsOf:opening?seed.source.sourceUpdatedAt:pic?picSeed.dataAsOf:grossSeed.dataAsOf;
 const ref=db.doc('collection_pipeline/'+job(day,false));
 return db.runTransaction(async tx=>{
  const prior=(await tx.get(ref)).data()||{};
  if(prior.status==='running' && Date.parse(prior.leaseUntil)>Date.now())return 'running';
  if([prior.sourceTimestamp,baseline].some(t=>Date.parse(t)>Date.parse(sourceTimestamp)))return 'older';
  if(day==='days')retainDetails(snapshot,prior.snapshot);
  tx.set(ref,{...prior,status:'refreshed',outcome:'complete',snapshot,sourceTimestamp,
   lastAttemptAt:now,lastSuccessAt:now,nextAllowedAt:now,failure:null,failureCount:0,incident:null,leaseUntil:null,token:null,
   recordsProcessed:1,recordsRetrieved:1,recordsUpdated:1,recordsRejected:0,sourceResponseStatus:200});
  return 'refreshed';
 });
}
