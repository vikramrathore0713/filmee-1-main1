import {activeAdvance,freshAdvanceBookings} from './advance-observation.js';

/** Keep prepared reads fast while recovering from a missed scheduler run. */
export function createRefreshRecovery(refresh,retain,{clock=Date.now,onError=console.warn}={}) {
 const running=new Map(),retryAt=new Map();
 return function recover(language,data) {
  const movies=data?.movies || (data?.source ? [data] : []);
  const partial=data?.source && data.advanceReport && (data.advanceReportUnavailable || data.advanceDayReportsUnavailable) ? data.source.id : undefined;
  if(!movies.some(movie=>(movie.storage || data.storage)==='firestore' && activeAdvance(movie,clock()) && (!freshAdvanceBookings(movie,clock()) || partial===movie.source.id)))return false;
  if(running.has(language) || (retryAt.get(language) || 0)>clock())return true;
  const pending=Promise.resolve().then(()=>refresh(language,{detailMovieId:data?.source?.id})).catch(error=>{
   onError('Background booking recovery delayed:',error.code || 'unavailable');
  }).finally(()=>running.delete(language));
  running.set(language,pending);
  retryAt.set(language,clock()+60_000);
  retain(pending);
  return true;
 };
}
