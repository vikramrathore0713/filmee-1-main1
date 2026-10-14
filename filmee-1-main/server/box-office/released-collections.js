import {normalize} from './match.js';
import {parseSourceMovie} from './sacnilk.js';

// Sacnilk's tracker builds its Movie link from the same slug. The destination
// is only a discovery hint: canonical URL, source ID, title AND date must verify.
export function trackerCollectionUrl(source){
 try{const url=new URL(source.advanceBookingUrl);if(url.origin!=='https://www.sacnilk.com' || url.search || url.hash || !/^\/livetracker\/[A-Za-z0-9_%.-]+_Advance-Booking-Live$/.test(url.pathname))return null;url.pathname=url.pathname.replace('/livetracker/','/movie/').replace(/_Advance-Booking-Live$/,'');return url.href;}catch{return null;}
}
export function sameRelease(left,right){
 return !!left.releaseDate && left.releaseDate===right.releaseDate && left.releaseYear===right.releaseYear && normalize(left.verifiedTitle)===normalize(right.verifiedTitle);
}
export function mergeReleasedCollections(booking,collection){
 if(!sameRelease(booking.source,collection.source) || collection.source.canonicalUrl!==trackerCollectionUrl(booking.source) || collection.source.advanceOnly || !collection.source.sourceMovieId || !collection.records.some(row=>row.metric==='worldwide_gross' && row.scope==='cumulative' && row.language==='all'))return booking;
 const source={...booking.source,...collection.source,id:booking.source.id,advanceOnly:false,collectionFromTracker:true,advanceRecordId:booking.source.advanceRecordId || booking.source.sourceMovieId || booking.source.id,availableLanguages:[...new Set([...(booking.source.availableLanguages || []),...(collection.source.availableLanguages || [])])]};
 for(const key of ['advanceBookingUrl','advanceReportUrl','advanceFetchedAt','advanceUpdatedAt','advanceTrackingDisabled','advanceAvailableLanguages','advanceTrackingVerifiedAt'])if(booking.source[key]!==undefined)source[key]=booking.source[key];
 for(const key of ['filmeeMovieId','tmdbId','posterPath','filmeeTitle','matchVersion','matchCheckedAt','matchEvidence'])if(booking.source[key])source[key]=booking.source[key];
 return {...booking,source,records:[...collection.records.filter(row=>row.metric!=='advance_booking_gross').map(row=>({...row,movieId:source.id})),...booking.records.filter(row=>row.metric==='advance_booking_gross')]};
}
export function parseTrackerCollections(html,url,at,booking){
 const expected={id:booking.source.id,...(booking.source.collectionFromTracker ? {sourceMovieId:booking.source.sourceMovieId} : {})};
 const collection=parseSourceMovie(html,url,at,expected);
 if(!sameRelease(booking.source,collection.source) || !collection.source.sourceMovieId)throw new Error('Collection movie identity changed');
 const merged=mergeReleasedCollections(booking,collection);
 if(merged===booking)throw new Error('Released collection totals unavailable');
 return merged;
}
