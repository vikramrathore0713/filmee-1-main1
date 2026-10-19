import {freshOverseasAdvance,standaloneOverseas} from '../../utils/overseasAdvance.js';
import {BOXOFFY_URL} from './boxoffy.js';

/** Reuse the explicit refresh job/lease in the background. Prepared reads never
 * wait for the source. Only a stored, overdue standalone report is eligible. */
export function createOverseasRecovery(refresh,retain,{clock=Date.now,onError=console.warn}={}){
 const running=new Set(),retryAt=new Map();
 return (language,data)=>{
  const movies=data?.source?[data]:data?.movies || [];
  let recovering=false;
  for(const movie of movies){
   if(!standaloneOverseas(movie)||movie.source.overseasBookingUrl!==BOXOFFY_URL||(movie.storage || data.storage)!=='firestore'||freshOverseasAdvance(movie,clock()))continue;
   const id=movie.source.id;
   if(running.has(id)){recovering=true;continue;}
   if((retryAt.get(id)||0)>clock())continue;
   running.add(id);retryAt.set(id,clock()+120000);recovering=true;
   const work=Promise.resolve().then(()=>refresh({language,movie:id})).then(result=>{
    retryAt.set(id,Math.max(retryAt.get(id),clock()+(result?.retryAfter || 0)*1000));
   }).catch(error=>{onError('Background overseas recovery delayed:',error.code || 'unavailable');})
    .finally(()=>running.delete(id));
   retain(work);
  }
  return recovering;
 };
}
