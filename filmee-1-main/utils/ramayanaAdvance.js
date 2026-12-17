import {isKingIndia} from './kingAdvance.js';
// Preserve the existing canonical movie ID and independent overseas route.
import {REFRESH_INTERVAL_MS} from './refreshSchedule.js';
export const RAMAYANA_INDIA_ADVANCE_URL='https://tracktollywood.com/box-office-collection/ramayana-part-1/';
export const RAMAYANA_INDIA_LIVE_URL='https://www.sacnilk.com/livetracker/ramayana_part_1_2026_Advance-Booking-Live';
export const RAMAYANA_INR_ID='sacnilk-9986';
export const RAMAYANA_OVERSEAS_ID='overseas-ramayana-656908';
export const RAMAYANA_MOVIE_URL='https://www.sacnilk.com/movie/ramayana_part_1_2026';
export const RAMAYANA_RELEASE_URL='https://www.sacnilk.com/big-release/ramayana_part_1_2026';
export const RAMAYANA_START=Date.parse('2026-10-20T07:00:00+05:30');
export const RAMAYANA_INTERVAL=30*60000;
export const isRamayanaIndia=movie=>movie?.source?.id===RAMAYANA_INR_ID || movie?.source?.aliasIds?.includes(RAMAYANA_INR_ID) || movie?.source?.canonicalUrl===RAMAYANA_MOVIE_URL;
export const isRamayanaTracker=url=>{try{return new URL(url).origin==='https://www.sacnilk.com' && /^\/livetracker\/[A-Za-z0-9_%.-]*ramayana[A-Za-z0-9_%.-]*_Advance-Booking-Live$/i.test(new URL(url).pathname);}catch{return false;}};
export const advanceFreshnessMs=movie=>isRamayanaIndia(movie)||isKingIndia(movie)?RAMAYANA_INTERVAL:REFRESH_INTERVAL_MS;
export function ramayanaCheckDue(movie,now=Date.now()){
 const checked=Date.parse(movie?.source?.advanceCheckAt || '');
 return isRamayanaIndia(movie)&&movie.source.advanceOnly!==false&&now>=RAMAYANA_START&&movie.source.releaseDate>=new Date(now).toISOString().slice(0,10)&&
  (!Number.isFinite(checked)||checked>now+60000||now-checked>=RAMAYANA_INTERVAL||movie.source.advanceCheckStatus==='failed');
}
export const hasRamayanaIndiaAdvance=movie=>!!(movie?.advanceReport || movie?.advanceHeadline || movie?.records?.some(row=>row.metric==='advance_booking_gross' && row.territory==='India'));
export function ramayanaNextCheck(now=Date.now()){
 return new Date(Math.max(RAMAYANA_START,now+RAMAYANA_INTERVAL)).toISOString();
}

/** A bundle must be one provider's all-language, gross (including blocked
 * seats), opening-day India INR observation. Never add providers together. */
function observation(movie){
 const source=movie?.source,report=movie?.advanceReport,url=source?.advanceBookingUrl;
 if(![RAMAYANA_INDIA_ADVANCE_URL,RAMAYANA_INDIA_LIVE_URL].includes(url) || !report || report.period!=='day' || report.showDate!==source.releaseDate || report.sourceUrl!==(url===RAMAYANA_INDIA_ADVANCE_URL?url:RAMAYANA_INDIA_LIVE_URL.replace('/livetracker/','/quicknews/').replace('_Advance-Booking-Live','_First_Day_Advance_Booking_Report')))return null;
 const rows=movie.records.filter(row=>row.metric==='advance_booking_gross');
 if(rows.length!==1)return null;
 const row=rows[0],at=Date.parse(source.advanceUpdatedAt || '');
 if(row.territory!=='India' || row.currency!=='INR' || row.language!=='all' || row.scope!=='daily' || row.collectionDate!==report.showDate || !Number.isFinite(row.amount) || row.amount<0 || !Number.isFinite(at))return null;
 if(row.sourceUrl!==url && row.sourceUrl!==report.sourceUrl)return null;
 return {at,amount:row.amount,date:row.collectionDate};
}

// Keep the saved bundle if a source is older or its gross decreases. Equal
// figures can advance the verified source clock; equal revisions keep the
// current provider, avoiding needless switches. Import time never wins a tie.
export function selectRamayanaAdvance(previous,candidates){
 let selected=observation(previous)?previous:null;
 for(const candidate of [...candidates].sort((a,b)=>(observation(a)?.at || 0)-(observation(b)?.at || 0))){
  const next=observation(candidate);if(!next)continue;
  const old=observation(selected);
  if(!old || next.date===old.date && next.at>=old.at && next.amount>=old.amount && (next.at>old.at || next.amount>old.amount || candidate.source.advanceBookingUrl===selected.source.advanceBookingUrl))selected=candidate;
 }
 return selected;
}
