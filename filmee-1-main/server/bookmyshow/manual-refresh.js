import {loadTrackerReference} from './tracker-source.js';
import {validationStore} from '../box-office/manual-refresh.js';
import {collectTrackedInterest} from './pipeline.js';
import {randomUUID} from 'node:crypto';
import {createInterestService} from './service.js';
import {trackerInventory,TRACKER_IDENTITIES,publishTracker,readTracker,clearTrackerRead} from './tracker.js';

const jobPath=()=>process.env.VERCEL_ENV==='preview'?'bookmyshow_tracker/preview-manual-refresh':'bookmyshow_tracker/manual-refresh';
export const MANUAL_REFRESH_COOLDOWN_MS=120000;
const LEASE_MS=90000;

async function figures(db,now){
 clearTrackerRead();const data=await readTracker(db,now);if(!data)return null;
 const days=Number(process.env.BMS_TRACKER_WINDOW_DAYS || 120);
 return {schemaVersion:1,status:data.status,movies:data.movies,preparedAt:data.preparedAt,sourceUpdatedAt:data.sourceUpdatedAt,referenceUpdatedAt:data.referenceUpdatedAt || null,lastFailure:!!data.lastFailure,windowDays:Number.isInteger(days)&&days>=1&&days<=365?days:120};
}
function state(record,now){
 const active=record?.status==='running' && Date.parse(record.leaseUntil)>+now;
 return {status:active?'running':record?.status==='running'?'failed':record?.status || 'idle',retryAfter:Math.max(0,Math.ceil((Date.parse(active?record.leaseUntil:record?.nextAllowedAt)-+now)/1000)) || 0,completedAt:record?.completedAt || null,failures:record?.failures||[],preview:process.env.VERCEL_ENV==='preview'};
}
export async function readManualRefresh(db,now=new Date()){
 const record=(await db.doc(jobPath()).get()).data();const result=state(record,now);
 if(result.status==='running')return result;
 return {...result,data:await figures(db,now)};
}

/** Explicit public button only: fixed verified pool, global lease and cooldown. */
export async function manualRefresh(db,{clock=()=>new Date(),fetcher=fetch,serviceFactory=createInterestService,publish=publishTracker,keepAlive=()=>{}}={}){
 const ref=db.doc(jobPath()),now=clock(),token=randomUUID();
 const claim=await db.runTransaction(async tx=>{
  const old=(await tx.get(ref)).data();
  if(old?.status==='running' && Date.parse(old.leaseUntil)>+now)return {started:false,...state(old,now)};
  if(Date.parse(old?.nextAllowedAt)>+now)return {started:false,...state(old,now),status:'cooldown'};
  tx.set(ref,{status:'running',token,startedAt:now.toISOString(),leaseUntil:new Date(+now+LEASE_MS).toISOString(),nextAllowedAt:new Date(+now+MANUAL_REFRESH_COOLDOWN_MS).toISOString()});
  return {started:true};
 });
 if(!claim.started)return {...claim,data:claim.status==='running'?undefined:await figures(db,clock())};
 const work=(async()=>{
  let status='failed';
  const store=process.env.VERCEL_ENV==='preview'?validationStore(db):db;
  try{
   // Shared request budget leaves time to persist state before the 60s function
   // limit. The established extractor and independent identity checks are reused.
   const signal=AbortSignal.timeout(42000);
   const boundedFetch=(url,options={})=>fetcher(url,{...options,signal:options.signal?AbortSignal.any([signal,options.signal]):signal});
   const service=serviceFactory===createInterestService?{refreshTrackedMovie:(movie,event,url,options)=>collectTrackedInterest(store,movie,event,url,{...options,fetcher:boundedFetch,clock})}:serviceFactory({db:store,fetcher:boundedFetch,clock});
   const inventory=await trackerInventory(store,clock());
   const referenceWork=publish===publishTracker?loadTrackerReference(boundedFetch,clock(),[...Object.keys(TRACKER_IDENTITIES),...inventory.map(row=>row.eventId)]):Promise.resolve(null);
   let delayed=0,cursor=0;const failures=[];
   const worker=async()=>{while(cursor<inventory.length){const row=inventory[cursor++];
    try{const result=await service.refreshTrackedMovie(row.movieId,row.eventId,row.sourceUrl,{force:true});if(result.status!=='available'){delayed++;failures.push({movie:row.movieId,reason:result.reason||'source_refresh_delayed',retryAfter:result.retryAfter||0});}}
    catch{delayed++;}
   }};
   await Promise.all([worker(),worker()]);
   const result=await publish(store,{clock,fetcher:boundedFetch,reference:await referenceWork});
   status=!inventory.length||delayed===inventory.length?'failed':delayed||result.referenceRefreshed===false?'partial':'refreshed';
   if(failures.length)await ref.set({failures},{merge:true});
  }catch{/* Keep previously verified figures; never replace them with zeros. */}
  const completed=clock();
  await db.runTransaction(async tx=>{const current=(await tx.get(ref)).data();if(current?.token!==token)return;
   tx.set(ref,{...current,status,completedAt:completed.toISOString(),leaseUntil:null,...(status==='failed'?{nextAllowedAt:new Date(+completed+30000).toISOString()}:{})});
  });
  return {status,...state((await ref.get()).data(),completed),data:await figures(store,completed)};
 })();
 keepAlive(work);
 return work;
}
