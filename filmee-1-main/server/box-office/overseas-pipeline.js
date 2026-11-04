import {collectJob} from '../collection/runtime.js';
import {fetchOverseas,attachOverseas} from './boxoffy.js';
import {validOverseasAdvance} from '../../utils/overseasAdvance.js';

export const overseasJobId=(preview=process.env.VERCEL_ENV==='preview')=>preview?'preview-backend-reliability-overseas':'overseas';
export const OVERSEAS_ADAPTER_REVISION='boxoffy-declared-partial-blend-2026-11-04';
export async function collectOverseas(db,{fetcher=fetch,clock=Date.now,preview=process.env.VERCEL_ENV==='preview'}={}){
 let lastStatus=null;
 const previous=(await db.doc(`collection_pipeline/${overseasJobId(preview)}`).get()).data();
 // One diagnostic attempt replaces an opaque legacy parser incident. Existing
 // access/rate-limit backoff, source validation and active leases still apply.
 return collectJob(db,overseasJobId(preview),async({retry})=>{
  const attempts=new Map();const counted=async(url,options)=>{const key=String(url),before=attempts.get(key)||0;attempts.set(key,before+1);if(before)retry();const response=await fetcher(url,options);lastStatus=response.status;return response;};
  const movie=await fetchOverseas(previous?.snapshot?[previous.snapshot]:[],counted,{clock:()=>new Date(clock())});
  if(movie.overseasAdvanceUnavailable)throw movie.overseasRefresh;
  return movie;
 },{clock,adapterRevision:OVERSEAS_ADAPTER_REVISION,sourceName:'Boxoffy',responseStatus:()=>lastStatus,validate:movie=>{if(!validOverseasAdvance(movie.overseasAdvance))throw {code:'source_schema_invalid'};},sourceTimestamp:movie=>movie.overseasAdvance.usScanAt,records:movie=>movie.overseasAdvance.regions.length});
}
export async function withStoredOverseas(db,catalog){
 if(!db)return catalog;
 try{
  const record=(await db.doc(`collection_pipeline/${overseasJobId()}`).get()).data();
  if(!record?.snapshot)return record?.failure||record?.status==='failed'?{...catalog,movies:catalog.movies.map(movie=>movie.overseasAdvance?{...movie,overseasAdvanceUnavailable:true,overseasRefresh:{status:'failed',attemptedAt:record.lastAttemptAt,...record.failure}}:movie)}:catalog;
  const next=attachOverseas(catalog,{...record.snapshot,overseasAdvanceUnavailable:record.status==='failed'||!!record.failure,overseasRefresh:record.failure?{status:'failed',attemptedAt:record.lastAttemptAt,...record.failure}:{status:'validated',attemptedAt:record.lastAttemptAt}});
  return next;
 }catch{return catalog;}
}
