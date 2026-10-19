import {advanceFreshnessMs} from '../utils/ramayanaAdvance.js';
import {pathToFileURL} from 'node:url';
import {freshOverseasAdvance} from '../utils/overseasAdvance.js';
const languages=['Hindi','Tamil','Telugu','Kannada','Malayalam','English'];
export async function checkBookingFreshness(endpoint,{fetcher=fetch,now=Date.now(),log=console.log,includeOverseas=true}={}){
 const failures=[];
 for(const language of languages){
  try{
   const url=new URL(endpoint);url.searchParams.set('language',language);url.searchParams.set('verify',`${process.env.GITHUB_SHA || 'audit'}-${now}`);
   const response=await fetcher(url,{signal:AbortSignal.timeout(40000)});if(!response.ok)throw new Error(`HTTP ${response.status}`);
   const catalog=await response.json();if(!Array.isArray(catalog.movies) || !catalog.movies.length)throw new Error('Empty or malformed catalogue');
   const tracked=catalog.movies.filter(movie=>movie.source?.advanceBookingUrl && !movie.source.advanceTrackingDisabled && movie.source.releaseDate>=new Date(now-30*86400000).toISOString().slice(0,10));
   const fresh=(time,movie)=>Number.isFinite(Date.parse(time)) && Date.parse(time)>now-advanceFreshnessMs(movie) && Date.parse(time)<=now+60000;
   const overseas=(includeOverseas?catalog.movies:[]).filter(movie=>movie.overseasAdvance && movie.source.releaseDate>=new Date(now-30*86400000).toISOString().slice(0,10));
   const delayed=[...new Set([...tracked.filter(movie=>!fresh(movie.source.advanceFetchedAt,movie) || !movie.records?.some(row=>row.metric==='advance_booking_gross' && Number.isFinite(row.amount) && fresh(row.importedAt,movie))),...overseas.filter(movie=>!freshOverseasAdvance(movie,now))])];
   log(JSON.stringify({language,tracked:new Set([...tracked,...overseas]).size,delayed:delayed.map(movie=>({id:movie.source.id,bookingFetchedAt:movie.source.advanceFetchedAt,...(movie.overseasAdvance?{overseasFetchedAt:movie.overseasAdvance.fetchedAt,overseasUnavailable:!!movie.overseasAdvanceUnavailable}:{})}))}));
   if(delayed.length)failures.push(language);
  }catch{failures.push(language);log(JSON.stringify({language,stage:'public_read',status:'failed'}));}
 }
 return failures;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 const failed=await checkBookingFreshness(process.argv[2],{includeOverseas:process.env.SKIP_OVERSEAS!=='true'});if(failed.length){console.error(`::error::Booking freshness failed: ${failed.join(', ')}`);process.exitCode=1;}
}
