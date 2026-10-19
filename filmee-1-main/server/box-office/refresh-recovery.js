import {isRamayanaIndia} from '../../utils/ramayanaAdvance.js';
import {activeAdvance,freshAdvanceBookings} from './advance-observation.js';

/** Keep prepared reads fast while recovering from a missed scheduler run. */
export function createRefreshRecovery(refresh,retain,{clock=Date.now,onError=console.warn}={}) {
 const running=new Map(),retryAt=new Map();
 return function recover(language,data) {
  const movies=data?.movies || (data?.source ? [data] : []);
  const partial=data?.source && data.advanceReport && (data.advanceReportUnavailable || data.advanceDayReportsUnavailable) ? data.source.id : undefined;
  if(!movies.some(movie=>!isRamayanaIndia(movie) && (movie.storage || data.storage)==='firestore' && activeAdvance(movie,clock()) && (!freshAdvanceBookings(movie,clock()) || partial===movie.source.id)))return false;
  const detailMovieId=data?.source?.id,key=JSON.stringify([language,detailMovieId || null]);
  const current=running.get(language);
  // A catalogue recovery includes its overdue films. Distinct detail readers
  // queue behind the language lease instead of suppressing one another.
  if(current?.catalogue || (retryAt.get(key) || 0)>clock())return true;
  retryAt.set(key,clock()+60_000);
  if(current){current.queue.push({detailMovieId});if(!detailMovieId)current.catalogue=true;return true;}
  const state={queue:[{detailMovieId}],catalogue:!detailMovieId};
  running.set(language,state);
  const pending=Promise.resolve().then(async()=>{
   while(state.queue.length){
    const scope=state.queue.shift();
    try{await refresh(language,scope);}catch(error){onError('Background booking recovery delayed:',error.code || 'unavailable');}
   }
  }).finally(()=>running.delete(language));
  retain(pending);
  return true;
 };
}
