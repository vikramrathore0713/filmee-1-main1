import {parseKingOpeningGross} from './advance.js';
import {parseKingPic} from './king-pic.js';
import picSeed from './king-pic-snapshot.json' with {type:'json'};
import {KING_PIC_URL,KING_LEGACY_TRACKER} from './king-tracker.js';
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
export const trackingKingIndia=()=>boxOfficeToday()<seed.source.releaseDate;
export const KING_READER_REVISION='king-pic-refresh-v4';

export async function readKingIndia(db,preview){
 async function stored(name){
  try{if(db)return (await db.doc('collection_pipeline/'+job(name,preview)).get()).data();}catch{/* Verified fallback below. */}
 }
 const [record,gross,picRecord]=await Promise.all([stored('opening'),stored('opening-gross'),stored('pic')]);
 const savedPic=picRecord?.snapshot;
 const pic=savedPic?.showDate===picSeed.showDate && savedPic.sold && savedPic.inclusive
  && Date.parse(savedPic.dataAsOf)>=Date.parse(picSeed.dataAsOf)?savedPic:picSeed;
 const value=gross?.snapshot;
 const indiaWithoutBlocked=value?.showDate===grossSeed.showDate && Number.isFinite(value.gross)
  && Date.parse(value.dataAsOf)>=Date.parse(grossSeed.dataAsOf)?value:grossSeed;
 const saved=record?.snapshot;
 const movie=isKingIndia(saved)&&saved.source.advanceBookingUrl===seed.source.advanceBookingUrl
  &&saved.source.releaseDate===seed.source.releaseDate&&saved.advanceReport?.chains
  &&Date.parse(saved.source.sourceUpdatedAt)>=Date.parse(seed.source.sourceUpdatedAt)?saved:seed;
 return {...movie,storage:db?'firestore':'verified-snapshot',stale:!!record?.failure,
  advanceReport:{...movie.advanceReport,pic,indiaWithoutBlocked},lastCheckedAt:record?.lastAttemptAt || movie.source.advanceFetchedAt};
}

export async function collectKingIndia(db,{fetcher=sourceTransport(db,fetch),preview}={}){
 const initial=Promise.allSettled([
  collectJob(db,job('opening',preview),async()=>{
   const html=await extractKingAdvancePage(fetcher,AbortSignal.timeout(35000));
   const movie=parseTrackKing(html,new Date().toISOString(),seed);
   if(Buffer.byteLength(JSON.stringify(movie))>900000)throw {code:'database_report_size'};
   return movie;
  },{sourceTimestamp:m=>m.source.sourceUpdatedAt,cooldownMs:60_000,transportRevision:KING_READER_REVISION,repairedTransportFailures:['source_access_restricted']}),
  collectJob(db,job('opening-gross',preview),async()=>{
   const html=await requestSource(KING_LEGACY_TRACKER,{fetcher,options:{cache:'no-store',headers:{'Cache-Control':'no-cache'}},deadline:AbortSignal.timeout(16000)});
   const report=parseKingOpeningGross(html,new Date().toISOString());
   if(Date.parse(report.dataAsOf)<Date.parse(grossSeed.dataAsOf))throw {code:'source_timestamp_regression'};
   return report;
  },{sourceTimestamp:r=>r.dataAsOf,records:()=>1,cooldownMs:60_000,maxFailureDelayMs:600_000}),
  collectJob(db,job('pic',preview),async()=>{
   const html=await requestSource(KING_PIC_URL,{fetcher,options:{cache:'no-store',headers:{'Cache-Control':'no-cache'}},deadline:AbortSignal.timeout(16000)});
   const pic=parseKingPic(html,new Date().toISOString());
   if(Date.parse(pic.dataAsOf)<Date.parse(picSeed.dataAsOf))throw {code:'source_timestamp_regression'};
   return pic;
  },{sourceTimestamp:r=>r.dataAsOf,records:()=>1,cooldownMs:60_000,maxFailureDelayMs:600_000}),
 ]);
 const results=(await initial).map(r=>r.status==='fulfilled'?r.value:{status:'failed',failure:{code:'database_import'}});
 const refreshed=results.filter(r=>r.status==='refreshed').length;
 if(refreshed===results.length)return results[0];
 if(refreshed)return {status:'partial',failure:results.find(r=>r.status!=='refreshed').failure};
 return results.find(r=>r.status==='failed') || results[0];
}

// The authenticated workflow can supply the published page when the app
// host cannot retrieve it. Never replace a newer observation or a live lease.
export async function publishKingPage(db,day,html){
 const now=new Date().toISOString();
 if(day!=='pic' && day!=='opening-gross')throw new Error('Invalid KING report');
 const pic=day==='pic';
 const snapshot=pic?parseKingPic(html,now):parseKingOpeningGross(html,now);
 const ref=db.doc('collection_pipeline/'+job(day,false));
 return db.runTransaction(async tx=>{
  const prior=(await tx.get(ref)).data()||{};
  if(prior.status==='running' && Date.parse(prior.leaseUntil)>Date.now())return 'running';
  if([prior.sourceTimestamp,pic?picSeed.dataAsOf:grossSeed.dataAsOf].some(t=>Date.parse(t)>Date.parse(snapshot.dataAsOf)))return 'older';
  tx.set(ref,{...prior,status:'refreshed',outcome:'complete',snapshot,sourceTimestamp:snapshot.dataAsOf,
   lastAttemptAt:now,lastSuccessAt:now,nextAllowedAt:now,failure:null,failureCount:0,incident:null,leaseUntil:null,token:null,
   recordsProcessed:1,recordsRetrieved:1,recordsUpdated:1,recordsRejected:0,sourceResponseStatus:200});
  return 'refreshed';
 });
}
