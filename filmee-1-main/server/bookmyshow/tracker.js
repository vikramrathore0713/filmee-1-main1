import {trackerEligible,validateTracker,validDate} from '../../utils/bmsTracker.js';
import {parseTrackerSource,parseTrackerHistory,fetchTrackerHtml,TRACKER_SOURCE} from './tracker-source.js';
import {LookupError} from './errors.js';
// Verified BMS event ↔ existing Filmee/TMDB identity. No figures or dates live here.
// New events can also resolve through Filmee's already verified BMS cache.
export const TRACKER_IDENTITIES=Object.freeze({ET00439706:'1003596',ET00384768:'1235057',ET00451914:'656908',ET00452121:'881903',ET00452351:'1475768',ET00455480:'1145110',ET00311251:'645708',ET00471138:'920708',ET00118953:'1214368'});
export async function saveDailySnapshots(db,movieId,eventId,history,sourceUpdatedAt,clock=()=>new Date()){
 await Promise.all(history.map(async row=>{
  const ref=db.doc(`bookmyshow_daily_snapshots/${movieId}_${eventId}_${row.period}`);
  await db.runTransaction(async tx=>{const existing=(await tx.get(ref)).data();
   // Append a correction; keep every recorded count and never replace history.
   if(existing?.observations?.some(o=>o.count===row.count))return;
   const observation={count:row.count,sourceUpdatedAt,recordedAt:clock().toISOString()};
   tx.set(ref,{movieId,eventId,period:row.period,timezone:'Asia/Kolkata',cutoff:'source-calendar-day',origin:TRACKER_SOURCE,observations:[...(existing?.observations || []),observation]});
  });
 }));
}
export function historicalGain(count,period,history,days){
 const date=new Date(period+'T00:00:00Z');date.setUTCDate(date.getUTCDate()-days);const baseline=history.find(row=>row.period===date.toISOString().slice(0,10));
 return baseline?count-baseline.count:null;
}
async function storedMovie(record,id,db,fetcher,now){
 if(record.movie?.id===id && +now-Date.parse(record.movie.updatedAt)<12*3600000)return record.movie;
 const key=(process.env.TMDB_KEY || process.env.TMDB_API_KEY || '').trim();if(!key)throw new LookupError('server_tmdb_missing');
 const url=new URL(`https://api.themoviedb.org/3/movie/${id}`);url.searchParams.set('api_key',key);
 let movie;try{const response=await fetcher(url,{signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error();movie=await response.json();}catch{throw new LookupError('tmdb_request_failed');}
 if(String(movie.id)!==id || typeof movie.title!=='string' || movie.release_date && !validDate(movie.release_date))throw new LookupError('tmdb_identity_mismatch');
 const metadata={id,title:movie.title,releaseDate:movie.release_date || null,posterPath:movie.poster_path || null,updatedAt:now.toISOString()};
 await db.doc(`bookmyshow_interest_cache/movie-${id}`).set({movie:metadata},{merge:true});return metadata;
}
export async function publishTracker(db,{clock=()=>new Date(),fetcher=fetch}={}){
 const now=clock(),source=parseTrackerSource(await fetchTrackerHtml(TRACKER_SOURCE,fetcher),now);
 const documents=await db.collection('bookmyshow_interest_cache').get();const records=new Map();const identities=new Map(Object.entries(TRACKER_IDENTITIES));
 for(const doc of documents.docs){if(!/^movie-[1-9]\d{0,8}$/.test(doc.id))continue;const id=doc.id.slice(6),record=doc.data();records.set(id,record);for(const row of record.listings || []){if(!identities.has(row.eventId))identities.set(row.eventId,id);}}
 const movies=[],unmatched=[];
 for(let start=0;start<source.movies.length;start+=4){
  const batch=await Promise.all(source.movies.slice(start,start+4).map(async row=>{
   const id=identities.get(row.eventId);if(!id){unmatched.push(row.eventId);return null;}
   const metadata=await storedMovie(records.get(id) || {},id,db,fetcher,now);
   let history;try{history=parseTrackerHistory(await fetchTrackerHtml(`${TRACKER_SOURCE}?film=${row.eventId}`,fetcher),row.eventId);}catch{history=[];}
   // Do not combine different source revisions or extrapolate absent days.
   if(history.find(h=>h.period===source.period)?.count!==row.totalInterested)history=[];
   if(history.length)await saveDailySnapshots(db,id,row.eventId,history,source.updatedAt,clock);
   const baselineDates=[1,7].map(days=>{const d=new Date(source.period+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-days);return d.toISOString().slice(0,10);});
   const saved=await Promise.all(baselineDates.map(period=>db.doc(`bookmyshow_daily_snapshots/${id}_${row.eventId}_${period}`).get()));
   const baselines=saved.flatMap((doc,i)=>{const data=doc.data(),value=data?.observations?.at(-1)?.count;return Number.isSafeInteger(value)?[{period:baselineDates[i],count:value}]:[];});
   // Prefer the current published dated history; persisted history is a fallback.
   const comparable=history.length?history:baselines;
   const daily=historicalGain(row.totalInterested,source.period,comparable,1),weekly=historicalGain(row.totalInterested,source.period,comparable,7);
   return {movieId:id,title:metadata.title,posterPath:metadata.posterPath,releaseDate:metadata.releaseDate,eventId:row.eventId,upcoming:true,totalInterested:row.totalInterested,dailyGain:daily===row.dailyGain?daily:null,weeklyGain:weekly===row.weeklyGain?weekly:null,observedAt:source.updatedAt};
  }));movies.push(...batch.filter(Boolean));
 }
 if(!movies.length)throw new LookupError('tracker_no_matched_movies');
 const prepared={schemaVersion:1,preparedAt:clock().toISOString(),sourceUpdatedAt:source.updatedAt,movies,lastFailure:null,unmatched,snapshotTimezone:'Asia/Kolkata',snapshotCutoff:'source-calendar-day'};
 const validated=validateTracker(prepared,clock());if(!validated || validated.movies.length!==movies.length)throw new LookupError('server_tracker_data_invalid');
 await db.runTransaction(async tx=>{const ref=db.doc('bookmyshow_tracker/current'),old=(await tx.get(ref)).data();if(old && Date.parse(old.sourceUpdatedAt)>Date.parse(source.updatedAt))throw new LookupError('tracker_source_older_revision');tx.set(ref,prepared);});clearTrackerRead();
 return {status:'available',movies:movies.length,eligibleMovies:movies.filter(m=>trackerEligible(m,120,now)).length,preparedAt:prepared.preparedAt,sourceUpdatedAt:source.updatedAt,withDailyHistory:movies.filter(m=>m.dailyGain!==null).length,withWeeklyHistory:movies.filter(m=>m.weeklyGain!==null).length,unmatched};
}
let cached,pending;
export function clearTrackerRead(){cached=null;}
export async function readTracker(db,now=new Date()){
 if(cached?.expires>+now)return validateTracker(cached.data,now);
 if(pending)return pending;
 pending=(async()=>{let timer;try{const data=await Promise.race([(async()=>{const raw=(await db.doc('bookmyshow_tracker/current').get()).data();return raw?validateTracker(raw,now):null;})(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new LookupError('server_cache_read_failed')),2500);timer.unref?.();})]);
  if(data)cached={data,expires:+now+60000};return data;
 }catch{return cached?.data?validateTracker({...cached.data,lastFailure:true},now):null;}finally{clearTimeout(timer);pending=null;}})();return pending;
}
