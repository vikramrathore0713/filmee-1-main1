import {collectJob} from '../collection/runtime.js';
import {fetchOverseas,attachOverseas} from './boxoffy.js';
import {validOverseasAdvance} from '../../utils/overseasAdvance.js';

export const overseasJobId=(preview=process.env.VERCEL_ENV==='preview')=>preview?'preview-backend-reliability-overseas':'overseas';
export async function collectOverseas(db,{fetcher=fetch,clock=Date.now,preview=process.env.VERCEL_ENV==='preview'}={}){
 const previous=(await db.doc(`collection_pipeline/${overseasJobId(preview)}`).get()).data();
 return collectJob(db,overseasJobId(preview),async()=>{
  const movie=await fetchOverseas(previous?.snapshot?[previous.snapshot]:[],fetcher,{clock:()=>new Date(clock())});
  if(movie.overseasAdvanceUnavailable)throw movie.overseasRefresh;
  return movie;
 },{clock,validate:movie=>{if(!validOverseasAdvance(movie.overseasAdvance))throw {code:'source_schema_invalid'};},sourceTimestamp:movie=>movie.overseasAdvance.usScanAt,records:movie=>movie.overseasAdvance.regions.length});
}
export async function withStoredOverseas(db,catalog){
 if(!db)return catalog;
 try{
  const record=(await db.doc(`collection_pipeline/${overseasJobId()}`).get()).data();
  if(!record?.snapshot)return catalog;
  const next=attachOverseas(catalog,{...record.snapshot,overseasAdvanceUnavailable:record.status==='failed',overseasRefresh:record.failure?{status:'failed',attemptedAt:record.lastAttemptAt,...record.failure}:{status:'validated',attemptedAt:record.lastAttemptAt}});
  return next;
 }catch{return catalog;}
}
