// One verified Sacnilk film; Boxoffy's overseas observation keeps its own route.
export const RAMAYANA_INR_ID='sacnilk-9986';
export const RAMAYANA_OVERSEAS_ID='overseas-ramayana-656908';
export const RAMAYANA_MOVIE_URL='https://www.sacnilk.com/movie/ramayana_part_1_2026';
export const RAMAYANA_RELEASE_URL='https://www.sacnilk.com/big-release/ramayana_part_1_2026';
export const RAMAYANA_START=Date.parse('2026-10-20T07:00:00+05:30');
export const RAMAYANA_INTERVAL=3*60*60_000;
export const isRamayanaIndia=movie=>movie?.source?.id===RAMAYANA_INR_ID || movie?.source?.aliasIds?.includes(RAMAYANA_INR_ID) || movie?.source?.canonicalUrl===RAMAYANA_MOVIE_URL;
export const isRamayanaTracker=url=>{try{return new URL(url).origin==='https://www.sacnilk.com' && /^\/livetracker\/[A-Za-z0-9_%.-]*ramayana[A-Za-z0-9_%.-]*_Advance-Booking-Live$/i.test(new URL(url).pathname);}catch{return false;}};
export const advanceFreshnessMs=movie=>isRamayanaIndia(movie)?RAMAYANA_INTERVAL:60*60_000;
export const hasRamayanaIndiaAdvance=movie=>!!(movie?.advanceReport || movie?.advanceHeadline || movie?.records?.some(row=>row.metric==='advance_booking_gross' && row.territory==='India'));
export function ramayanaNextCheck(now=Date.now()){
 return new Date(now<RAMAYANA_START?RAMAYANA_START:RAMAYANA_START+(Math.floor((now-RAMAYANA_START)/RAMAYANA_INTERVAL)+1)*RAMAYANA_INTERVAL).toISOString();
}
