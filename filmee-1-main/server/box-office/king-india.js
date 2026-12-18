import {collectJob} from '../collection/runtime.js';
import {sourceTransport} from '../collection/provider.js';
import {boxOfficeToday} from '../../utils/boxOfficeRelease.js';
import {isKingIndia} from '../../utils/kingAdvance.js';
import {parseTrackKing} from './tracktollywood-ramayana.js';
import {extractKingAdvancePage} from './tracktollywood-extraction.js';
import {KING_ADVANCE_URL} from './king-tracker.js';
import {requestSource} from './source-request.js';
import seed from './king-india-snapshot.json' with {type:'json'};

const job=(preview=process.env.VERCEL_ENV==='preview')=>preview?'preview-king-india-opening':'king-india-opening';
export const trackingKingIndia=()=>boxOfficeToday()<seed.source.releaseDate;

export async function readKingIndia(db,preview){
 let record;
 try{if(db)record=(await db.doc('collection_pipeline/'+job(preview)).get()).data();}catch{/* Verified fallback below. */}
 const saved=record?.snapshot;
 const movie=isKingIndia(saved)&&saved.source.advanceBookingUrl===seed.source.advanceBookingUrl
  &&saved.source.releaseDate===seed.source.releaseDate&&saved.advanceReport?.dates
  &&Date.parse(saved.source.sourceUpdatedAt)>=Date.parse(seed.source.sourceUpdatedAt)?saved:seed;
 return {...movie,storage:db?'firestore':'verified-snapshot',stale:!!record?.failure,
  lastCheckedAt:record?.lastAttemptAt || movie.source.advanceFetchedAt};
}

// The catalogue lease and document size must not gate a single-film refresh.
// The same leased collector serves the schedule, recovery and the refresh button.
export function collectKingIndia(db,{fetcher=sourceTransport(db,fetch),preview}={}){
 return collectJob(db,job(preview),async()=>{
  const deadline=AbortSignal.timeout(35000);
  const parse=html=>parseTrackKing(html,new Date().toISOString(),seed);
  let movie;
  try{
   const html=await requestSource(KING_ADVANCE_URL,{fetcher,deadline,timeoutMs:6000,
    options:{headers:{Accept:'text/html','User-Agent':'FILMEE-BoxOffice/1.0 (authorized import)','Cache-Control':'no-cache'}}});
   movie=parse(html);
  }catch(error){
   // Use Ramayana's free HTML reader for transient failures. Both paths
   // validate the same opening-day page and respect access and rate limits.
   if([401,403,429].includes(error.httpStatus) || error.retryAfterMs>0 || deadline.aborted)throw error;
   movie=parse(await extractKingAdvancePage(fetcher,deadline));
  }
  if(Buffer.byteLength(JSON.stringify(movie))>900000)throw {code:'database_report_size'};
  return movie;
 },{sourceTimestamp:m=>m.source.sourceUpdatedAt});
}
