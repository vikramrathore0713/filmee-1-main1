import {isKingIndia} from '../../utils/kingAdvance.js';
import {freshAdvanceBookings} from './advance-observation.js';
import {boxOfficeToday} from '../../utils/boxOfficeRelease.js';
import {KING_ID} from '../../utils/overseasAdvance.js';
import {freshOverseasAdvance,standaloneOverseas} from '../../utils/overseasAdvance.js';
import {BOXOFFY_URL} from './boxoffy.js';
import {ramayanaCheckDue} from '../../utils/ramayanaAdvance.js';

// PIC and all-India gross refresh independently of the headline.
function kingPeriodDue(report,now){
 const periods=[report?.pic,report?.indiaWithoutBlocked].filter(Boolean);
 return periods.some(period=>!Number.isFinite(Date.parse(period.importedAt)) || now-Date.parse(period.importedAt)>=10*60_000);
}

export const createKingIndiaRecovery=(refresh,retain,options={})=>createOverseasRecovery(refresh,retain,{
 ...options,eligible:(movie,now)=>isKingIndia(movie) && movie.source.advanceOnly
  && (movie.source.releaseDate>boxOfficeToday(new Date(now)) ? !freshAdvanceBookings(movie,now) || kingPeriodDue(movie.advanceReport,now)
   : !!movie.advanceReport?.kingDays && (now-Date.parse(movie.advanceReport.kingDays.importedAt)>=600000
     || now-(Date.parse(movie.advanceReport.picDays?.importedAt || movie.advanceReport.pic?.importedAt)||0)>=60000))
});

export const createRamayanaRecovery=(refresh,retain,options={})=>createOverseasRecovery(refresh,retain,{
 ...options,eligible:ramayanaCheckDue
});

/** Reuse the explicit refresh job/lease in the background. Prepared reads never
 * wait for the source. Only a stored, overdue standalone report is eligible. */
export function createOverseasRecovery(refresh,retain,{clock=Date.now,onError=console.warn,eligible=(movie,now)=>standaloneOverseas(movie)&&(movie.source.overseasBookingUrl===BOXOFFY_URL||movie.source.id===KING_ID&&movie.source.releaseDate>boxOfficeToday(new Date(now)))&&!freshOverseasAdvance(movie,now)}={}){
 const running=new Set(),retryAt=new Map();
 return (language,data)=>{
  const movies=data?.source?[data]:data?.movies || [];
  let recovering=false;
  for(const movie of movies){
   if((movie.storage || data.storage)!=='firestore'||!eligible(movie,clock()))continue;
   const id=movie.source.id;
   if(running.has(id)){recovering=true;continue;}
   if((retryAt.get(id)||0)>clock())continue;
   running.add(id);retryAt.set(id,clock()+120000);recovering=true;
   const work=Promise.resolve().then(()=>refresh({language,movie:id})).then(result=>{
    retryAt.set(id,Math.max(retryAt.get(id),clock()+(result?.retryAfter || 0)*1000));
   }).catch(error=>{onError('Background advance recovery delayed:',error.code || 'unavailable');})
    .finally(()=>running.delete(id));
   retain(work);
  }
  return recovering;
 };
}
