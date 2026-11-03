import {interestCountFailure} from './count-verification.js';
import {providerFetcher} from './provider.js';
import {collectJob} from '../collection/runtime.js';
import {validationStore} from '../box-office/manual-refresh.js';
import {createInterestService} from './service.js';
import {publishedInterestCount,interestRefreshBoundary} from '../../utils/bookMyShow.js';
import {interestSnapshotPeriod} from './tracker-history.js';

/** The adapter stages its work first. Verified counts, history and job success
 * become visible in one transaction; failures retain the published cache. */
export async function collectTrackedInterest(db,movieId,eventId,sourceUrl,{force=false,preview=process.env.VERCEL_ENV==='preview',fetcher=fetch,clock=()=>new Date()}={}){
 const transport=providerFetcher(db,fetcher,clock);
 const path=`bookmyshow_interest_cache/movie-${movieId}`;
 const old=(await db.doc(path).get()).data();
 const existing=old?.listings?.find(row=>row.eventId===eventId);
 if(!force && !old?.failed && existing && Date.parse(existing.checkedAt)>=+interestRefreshBoundary(clock()))return {status:'available',movie:movieId,checkedAt:existing.checkedAt,cached:true,attempted:false};
 const result=await collectJob(db,`${preview?'preview-backend-reliability-':''}bms-${movieId}`,async()=>{
  const staged=validationStore(db),service=createInterestService({db:staged,fetcher:transport,clock});
  const outcome=await service.refreshTrackedMovie(movieId,eventId,sourceUrl,{force:true});
  if(outcome.status!=='available')throw {reason:outcome.reason||'source_observation_unavailable',retryAfterMs:(outcome.retryAfter||0)*1000};
  return (await staged.doc(path).get()).data();
 },{sourceName:'BookMyShow',validationRevision:'bms-confirmed-increase-2026-11-03',repairedValidationFailures:['source_count_abnormal_increase'],...(process.env.BMS_SOURCE_PROVIDER!=='direct'?{transportRevision:'bms-free-basic-v2',repairedTransportFailures:['source_http_403','extractor_credentials_missing','source_authorization_missing',...(old?.movie?.id===String(movieId)&&existing?.releaseDate?['source_release_mismatch']:[])]}:{}),responseStatus:()=>transport.metrics?.lastStatus??null,clock:()=>+clock(),sourceTimestamp:value=>value.listings.find(row=>row.eventId===eventId).checkedAt,records:value=>value.listings.length,
  validate:value=>{
   const next=value.listings.find(row=>row.eventId===eventId),count=publishedInterestCount(next.publishedCount),before=publishedInterestCount(existing?.publishedCount);
   const failure=interestCountFailure(before,next);if(failure)throw {code:failure};
  },
  publish:preview?undefined:async(tx,value)=>{
   const latest=(await tx.get(db.doc(path))).data();
   if(Date.parse(latest?.checkedAt)>Date.parse(value.checkedAt))throw {code:'source_timestamp_regression'};
   const updates=await Promise.all(value.listings.map(async listing=>{
    const period=interestSnapshotPeriod(listing.checkedAt),ref=db.doc(`bookmyshow_daily_snapshots/${movieId}_${listing.eventId}_${period}_EST`);
    const previous=(await tx.get(ref)).data(),count=publishedInterestCount(listing.publishedCount);
    const observations=previous?.observations||[];
    if(observations.some(row=>row.observedAt===listing.checkedAt&&row.count===count))return null;
    return {ref,value:{movieId,eventId:listing.eventId,period,timezone:'Etc/GMT+5',origin:'bookmyshow',observations:[...observations,{count,publishedCount:listing.publishedCount,observedAt:listing.checkedAt,recordedAt:clock().toISOString()}].slice(-1000)}};
   }));
   tx.set(db.doc(path),value);for(const update of updates)if(update)tx.set(update.ref,update.value);
  }});
 return {status:result.status==='refreshed'?'available':'stale',movie:movieId,attempted:result.attempted,cached:false,checkedAt:result.status==='refreshed'?result.sourceTimestamp:existing?.checkedAt||null,...(result.failure?{reason:result.failure.code,failure:result.failure}:{}),retryAfter:result.retryAfter,preview};
}
