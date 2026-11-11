import {trackerEligible,validateTracker,validDate} from '../../utils/bmsTracker.js';
import {parseTrackerSource,parseTrackerHistory,fetchTrackerHtml,TRACKER_SOURCE} from './tracker-source.js';
import {LookupError} from './errors.js';
import {saveBmsObservation} from './tracker-history.js';
import {publishedInterestCount,bookMyShowMovieUrl,INTEREST_MAX_AGE_MS,interestRefreshBoundary} from '../../utils/bookMyShow.js';
// Verified BMS event ↔ existing Filmee/TMDB identity. No figures or dates live here.
// New events can also resolve through Filmee's already verified BMS cache.
export const TRACKER_IDENTITIES=Object.freeze({ET00439706:'1003596',ET00384768:'1235057',ET00451914:'656908',ET00452121:'881903',ET00452351:'1475768',ET00455480:'1145110',ET00311251:'645708',ET00471138:'920708',ET00118953:'1214368'});
// Observed official URLs, never a numeric data source or invented release date.
const TRACKER_URLS=Object.freeze({ET00439706:'chandigarh/avengers-doomsday',ET00384768:'chandigarh/love-war',ET00451914:'chandigarh/ramayana',ET00452121:'varanasi/spirit',ET00452351:'varanasi/maatrubhumi-may-war-rest-in-peace',ET00455480:'chandigarh/king',ET00311251:'varanasi/dragon',ET00471138:'chandigarh/varanasi',ET00118953:'chandigarh/golmaal-5'});
function cachedListing(record,eventId,now){
 const listing=record?.listings?.find(row=>row.eventId===eventId && bookMyShowMovieUrl(row.sourceUrl) && row.sourceUrl.split('/').pop()===eventId);
 const age=+now-Date.parse(listing?.checkedAt);
 return listing && Number.isFinite(age)&&age>=-300000&&age<INTEREST_MAX_AGE_MS && publishedInterestCount(listing.publishedCount)!==null?listing:null;
}
export async function trackerInventory(db,now=new Date()){
 const configured=Number(process.env.BMS_TRACKER_WINDOW_DAYS || 120),days=Number.isInteger(configured)&&configured>=1&&configured<=365?configured:120;
 const entries=await Promise.all(Object.entries(TRACKER_IDENTITIES).map(async([eventId,movieId])=>{
  const record=(await db.doc(`bookmyshow_interest_cache/movie-${movieId}`).get()).data();
  if(record?.movie && !trackerEligible({releaseDate:record.movie.releaseDate,upcoming:true},days,now))return null;
  return {movieId,eventId,sourceUrl:cachedListing(record,eventId,now)?.sourceUrl || `https://in.bookmyshow.com/movies/${TRACKER_URLS[eventId]}/${eventId}`};
 }));return entries.filter(Boolean);
}
export async function refreshTrackerMovie(db,getInterests,movieId,now=new Date(),{force=false}={}){
 const entry=(await trackerInventory(db,now)).find(row=>row.movieId===movieId);
 if(!entry)throw new LookupError('tracker_movie_not_eligible');
 return getInterests.refreshTrackedMovie(entry.movieId,entry.eventId,entry.sourceUrl,{force});
}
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
// Display deltas belong to the reference's calendar-day observation, never
// Filmee's newer BMS total or its independently collected timed snapshots.
function recentReference(data,now){
 const age=+now-Date.parse(data?.referenceUpdatedAt || '');
 return data?.gainSource==='filmsdiscourse' && Number.isFinite(age) && age>=-300000 && age<INTEREST_MAX_AGE_MS;
}
function referenceGains(movie,data,now){
 return recentReference(data,now)
  ? {dailyGain:movie.dailyGain ?? null,weeklyGain:movie.weeklyGain ?? null}
  : {dailyGain:null,weeklyGain:null};
}
function validateReferenceTracker(payload,now){
 const data=validateTracker(payload,now);if(!data)return null;
 return {...data,movies:data.movies.map(movie=>{
  const {gainApproximate:_legacyApproximation,...base}=movie;
  return {...base,...referenceGains(movie,data,now)};
 })};
}
export async function publishTracker(db,{clock=()=>new Date(),fetcher=fetch,reference=null}={}){
 const now=clock(),previous=(await db.doc('bookmyshow_tracker/current').get()).data();let source;
 try {
  source=reference?reference.source:parseTrackerSource(await fetchTrackerHtml(TRACKER_SOURCE,fetcher),now);
  if(!source)throw new LookupError('tracker_reference_unavailable');
  if(recentReference(previous,now) && Date.parse(source.updatedAt)<Date.parse(previous.referenceUpdatedAt))throw new LookupError('tracker_reference_older_revision');
 }
 catch {
  const pool=previous?.movies?.length?previous.movies:Object.keys(TRACKER_IDENTITIES).map(eventId=>({eventId}));
  const referenceAt=previous?.gainSource==='filmsdiscourse'?previous.referenceUpdatedAt:null;
  const keepGains=recentReference(previous,now);
  source={updatedAt:null,referenceAt:keepGains?referenceAt:null,movies:pool.map(row=>({eventId:row.eventId,dailyGain:keepGains?row.dailyGain:null,weeklyGain:keepGains?row.weeklyGain:null}))};
 }
 let referenceFailed=!source.updatedAt;
 const documents=await db.collection('bookmyshow_interest_cache').get();const records=new Map();const identities=new Map(Object.entries(TRACKER_IDENTITIES));
 for(const doc of documents.docs){if(!/^movie-[1-9]\d{0,8}$/.test(doc.id))continue;const id=doc.id.slice(6),record=doc.data();records.set(id,record);for(const row of record.listings || []){if(!identities.has(row.eventId))identities.set(row.eventId,id);}}
 const movies=[],unmatched=[];
 for(let start=0;start<source.movies.length;start+=4){
  const batch=await Promise.all(source.movies.slice(start,start+4).map(async row=>{
   const id=identities.get(row.eventId);if(!id){unmatched.push(row.eventId);return null;}
   const listing=cachedListing(records.get(id),row.eventId,now);
   // Current totals come from the same verified record as movie details.
   if(!listing){unmatched.push(row.eventId);return null;}
   const metadata=await storedMovie(records.get(id) || {},id,db,fetcher,now);
   const count=publishedInterestCount(listing.publishedCount);
   await saveBmsObservation(db,id,listing,count,clock);
   let history=[];
   if(source.updatedAt){try{history=reference?reference.histories.get(row.eventId) || []:parseTrackerHistory(await fetchTrackerHtml(`${TRACKER_SOURCE}?film=${row.eventId}`,fetcher),row.eventId);}catch{referenceFailed=true;}}
   // Validate the reference revision against its own dated count. A newer
   // BMS count is deliberately not used to calculate or verify these deltas.
   if(history.find(h=>h.period===source.period)?.count!==row.totalInterested)history=[];
   if(history.length)await saveDailySnapshots(db,id,row.eventId,history,source.updatedAt,clock);
   const daily=source.period?historicalGain(row.totalInterested,source.period,history,1):null;
   const weekly=source.period?historicalGain(row.totalInterested,source.period,history,7):null;
   if(source.updatedAt && (row.dailyGain!==null && daily!==row.dailyGain || row.weeklyGain!==null && weekly!==row.weeklyGain))referenceFailed=true;
   const gains=source.referenceAt?{dailyGain:row.dailyGain ?? null,weeklyGain:row.weeklyGain ?? null}
    :{dailyGain:daily===row.dailyGain?daily:null,weeklyGain:weekly===row.weeklyGain?weekly:null};
   return {movieId:id,title:metadata.title,posterPath:metadata.posterPath,releaseDate:metadata.releaseDate,eventId:row.eventId,upcoming:true,totalInterested:count,publishedCount:listing.publishedCount,...gains,observedAt:listing.checkedAt};
  }));movies.push(...batch.filter(Boolean));
 }
 if(!movies.length)throw new LookupError('tracker_no_matched_movies');
 const prepared={schemaVersion:1,countSource:'bookmyshow',gainSource:'filmsdiscourse',preparedAt:clock().toISOString(),sourceUpdatedAt:new Date(Math.max(...movies.map(m=>Date.parse(m.observedAt)))).toISOString(),referenceUpdatedAt:source.updatedAt || source.referenceAt,movies,lastFailure:movies.some(m=>trackerEligible(m,120,now) && Date.parse(m.observedAt)<+interestRefreshBoundary(now)),unmatched,snapshotTimezone:'Etc/GMT+5',snapshotCutoff:'10am/10pm-fixed-EST'};
 const validated=validateTracker(prepared,clock());if(!validated || validated.movies.length!==movies.length)throw new LookupError('server_tracker_data_invalid');
 await db.runTransaction(async tx=>{const ref=db.doc('bookmyshow_tracker/current'),old=(await tx.get(ref)).data();if(old?.countSource==='bookmyshow' && Date.parse(old.sourceUpdatedAt)>Date.parse(prepared.sourceUpdatedAt))throw new LookupError('tracker_source_older_revision');if(recentReference(old,clock()) && (!prepared.referenceUpdatedAt || Date.parse(old.referenceUpdatedAt)>Date.parse(prepared.referenceUpdatedAt)))throw new LookupError('tracker_reference_older_revision');tx.set(ref,prepared);});clearTrackerRead();
 return {status:'available',movies:movies.length,eligibleMovies:movies.filter(m=>trackerEligible(m,120,now)).length,preparedAt:prepared.preparedAt,sourceUpdatedAt:prepared.sourceUpdatedAt,referenceRefreshed:!referenceFailed,withDailyHistory:movies.filter(m=>m.dailyGain!==null).length,withWeeklyHistory:movies.filter(m=>m.weeklyGain!==null).length,unmatched};
}
let cached,pending;
export function clearTrackerRead(){cached=null;}
export async function readTracker(db,now=new Date()){
 if(cached?.expires>+now)return validateReferenceTracker(cached.data,now);
 if(pending)return pending;
 pending=(async()=>{let timer;try{
  const data=await Promise.race([(async()=>{
   const raw=(await db.doc('bookmyshow_tracker/current').get()).data(),data=raw?validateReferenceTracker(raw,now):null;if(!data)return null;
   // Reconcile newer successful movie readings without scraping on public reads.
   const records=await Promise.all(data.movies.map(m=>db.doc(`bookmyshow_interest_cache/movie-${m.movieId}`).get()));
   const movies=(await Promise.all(data.movies.map(async(movie,i)=>{
    const listing=cachedListing(records[i].data(),movie.eventId,now);
    if(!listing || Date.parse(listing.checkedAt)<Date.parse(movie.observedAt))return data.countSource==='bookmyshow'?[movie]:[];
    const count=publishedInterestCount(listing.publishedCount);
    return [{...movie,totalInterested:count,publishedCount:listing.publishedCount,observedAt:listing.checkedAt}];
   }))).flat();
   const sourceUpdatedAt=movies.length?new Date(Math.max(...movies.map(m=>Date.parse(m.observedAt)))).toISOString():data.sourceUpdatedAt;
   const days=Number(process.env.BMS_TRACKER_WINDOW_DAYS || 120);
   const lastFailure=movies.some(m=>trackerEligible(m,days,now) && Date.parse(m.observedAt)<+interestRefreshBoundary(now));
   return validateReferenceTracker({...data,movies,sourceUpdatedAt,lastFailure},now);
  })(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new LookupError('server_cache_read_failed')),2500);timer.unref?.();})]);
  if(data)cached={data,expires:+now+60000};return data;
 }catch{return cached?.data?validateReferenceTracker({...cached.data,lastFailure:true},now):null;}finally{clearTimeout(timer);pending=null;}})();return pending;
}
