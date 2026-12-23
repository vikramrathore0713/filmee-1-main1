import {isKingIndia,kingNextDay} from './kingAdvance.js';
import {isRamayanaIndia} from './ramayanaAdvance.js';
import {boxOfficeToday} from './boxOfficeRelease.js';
const financial=new Set(['worldwide_gross','india_net','india_gross','overseas_gross']);
export const collectionRecord=row=>financial.has(row.metric);
export function collectionHeadline(movie){
 for(const metric of ['worldwide_gross','india_net','india_gross','overseas_gross']){
  const row=(movie.records || []).find(row=>row.metric===metric && row.scope==='cumulative' && row.language==='all' && Number.isFinite(row.amount) && row.amount>0);
  if(row)return row;
 }
 return null;
}
export const hasPublishedCollections=movie=>!!collectionHeadline(movie);
export const awaitingCollections=(movie,today=boxOfficeToday())=>!hasPublishedCollections(movie) && !(movie.source.releaseDate>today) && (!movie.source.advanceOnly || !!movie.source.releaseDate);
export function upcomingWithBookings(movie,today=boxOfficeToday()){
 if(kingNextDay(movie,today))return true;
 if(isRamayanaIndia(movie) && movie.source.releaseDate>today)return true;
 if(!(movie.source.releaseDate>today) || !(movie.source.advanceBookingUrl || movie.source.overseasBookingUrl) || movie.source.advanceTrackingDisabled)return false;
 if(movie.overseasAdvance?.regions?.some(region=>region.tickets>0))return true;
 const summary=movie.advanceHeadline?.summary || movie.advanceReport?.summary;
 return summary?.gross?.value>0 || summary?.tickets?.value>0 || (movie.records || []).some(row=>row.metric==='advance_booking_gross' && (row.amount>0 || row.tickets>0) && (!row.collectionDate || row.collectionDate>=today));
}
/** A published collection establishes release when an archive omits its date. */
export function boxOfficeCatalogView(movies,filter='All',today=boxOfficeToday()){
 return movies.filter(movie=>filter==='Advance' ? upcomingWithBookings(movie,today) : !(isKingIndia(movie)&&movie.source.advanceOnly) && !(movie.source.releaseDate>today) && ((!movie.source.advanceOnly && hasPublishedCollections(movie)) || (movie.source.advanceOnly && awaitingCollections(movie,today) && (!!movie.source.advanceBookingUrl || isRamayanaIndia(movie)) && !!movie.source.releaseDate)));
}
