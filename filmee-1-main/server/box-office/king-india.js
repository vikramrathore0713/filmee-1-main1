import {collectJob} from '../collection/runtime.js';
import {sourceTransport} from '../collection/provider.js';
import {boxOfficeToday} from '../../utils/boxOfficeRelease.js';
import {isKingIndia} from '../../utils/kingAdvance.js';
import {parseTrackKing} from './tracktollywood-ramayana.js';
import {extractKingAdvancePage} from './tracktollywood-extraction.js';
import {fetchKingSeats} from './king-excluding-blocked.js';
import seed from './king-india-snapshot.json' with {type:'json'};
import seatsSeed from './king-seats-snapshot.json' with {type:'json'};

const job=(name,preview=process.env.VERCEL_ENV==='preview')=>(preview?'preview-':'')+'king-india-'+name;
export const trackingKingIndia=()=>boxOfficeToday()<seed.source.releaseDate;
export const KING_READER_REVISION='king-opening-day-one-v2';

export async function readKingIndia(db,preview){
 async function stored(name){
  try{if(db)return (await db.doc('collection_pipeline/'+job(name,preview)).get()).data();}catch{/* Verified fallback below. */}
 }
 const [record,seats]=await Promise.all([stored('opening'),stored('seats')]);
 const saved=record?.snapshot;
 const movie=isKingIndia(saved)&&saved.source.advanceBookingUrl===seed.source.advanceBookingUrl
  &&saved.source.releaseDate===seed.source.releaseDate&&saved.advanceReport?.chains
  &&Date.parse(saved.source.sourceUpdatedAt)>=Date.parse(seed.source.sourceUpdatedAt)?saved:seed;
 const other=seats?.snapshot;
 const excludingBlocked=other?.showDate===movie.advanceReport.showDate && other.chains
  &&Date.parse(other.dataAsOf)>=Date.parse(seatsSeed.dataAsOf)?other:seatsSeed;
 return {...movie,storage:db?'firestore':'verified-snapshot',stale:!!record?.failure,
  advanceReport:{...movie.advanceReport,excludingBlocked},lastCheckedAt:record?.lastAttemptAt || movie.source.advanceFetchedAt};
}

// Coverage and clocks differ. Neither observation may replace the other, and a
// failure in either job must not prevent publication by the other one.
export async function collectKingIndia(db,{fetcher=sourceTransport(db,fetch),preview}={}){
 const [opening,seats]=await Promise.allSettled([
  collectJob(db,job('opening',preview),async()=>{
   const html=await extractKingAdvancePage(fetcher,AbortSignal.timeout(35000));
   const movie=parseTrackKing(html,new Date().toISOString(),seed);
   if(Buffer.byteLength(JSON.stringify(movie))>900000)throw {code:'database_report_size'};
   return movie;
  },{sourceTimestamp:m=>m.source.sourceUpdatedAt,transportRevision:KING_READER_REVISION,repairedTransportFailures:['source_access_restricted']}),
  collectJob(db,job('seats',preview),async()=>{
   const report=await fetchKingSeats(fetcher);
   if(Date.parse(report.dataAsOf)<Date.parse(seatsSeed.dataAsOf))throw {code:'source_timestamp_regression'};
   return report;
  },{sourceTimestamp:r=>r.dataAsOf,records:()=>1,adapterRevision:KING_READER_REVISION})
 ]);
 const results=[opening,seats].map(r=>r.status==='fulfilled'?r.value:{status:'failed',failure:{code:'database_import'}});
 const refreshed=results.filter(r=>r.status==='refreshed').length;
 if(refreshed===2)return results[0];
 if(refreshed===1)return {status:'partial',failure:results.find(r=>r.status!=='refreshed').failure};
 return results.find(r=>r.status==='failed') || results[0];
}
