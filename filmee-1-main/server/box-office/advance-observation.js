import {advanceFreshnessMs} from '../../utils/ramayanaAdvance.js';
import {newestReport} from './advance-report.js';

export function advanceFetchTime(movie) {
 return Math.max(0,Date.parse(movie?.source.advanceFetchedAt || '') || 0,
  ...(movie?.records || []).filter(row=>row.metric==='advance_booking_gross').map(row=>Date.parse(row.importedAt) || 0));
}
// A later HTTP response can contain an older cached source page. Compare the
// source revision first; use fetch time for equal or unavailable revisions.
export function compareAdvanceObservations(candidate,current) {
 const next=Date.parse(candidate?.source.advanceUpdatedAt || '');
 const before=Date.parse(current?.source.advanceUpdatedAt || '');
 const sameTracker=candidate?.source.advanceBookingUrl && candidate.source.advanceBookingUrl===current?.source.advanceBookingUrl;
 if(sameTracker && Number.isFinite(next) && Number.isFinite(before) && next!==before)return next-before;
 return advanceFetchTime(candidate)-advanceFetchTime(current);
}
export function activeAdvance(movie,now=Date.now()) {
 return !!movie?.source.advanceBookingUrl && !movie.source.advanceTrackingDisabled && movie.source.releaseDate>=new Date(now-30*86400000).toISOString().slice(0,10);
}
export function freshAdvanceBookings(movie,now=Date.now()) {
 const time=Date.parse(movie?.source.advanceFetchedAt || '');
 return !movie?.advanceUnavailable && Number.isFinite(time) && time<=now+60_000 && now-time<advanceFreshnessMs(movie)
  && movie.records.some(row=>row.metric==='advance_booking_gross' && Date.parse(row.importedAt)<=now+60_000 && now-Date.parse(row.importedAt)<advanceFreshnessMs(movie));
}
export function bookingRefreshStatus(movies,now=Date.now()) {
 const tracked=movies.filter(movie=>activeAdvance(movie,now));
 const refreshed=tracked.filter(movie=>freshAdvanceBookings(movie,now)).length;
 return {refreshed,delayed:tracked.length-refreshed};
}

/** Booking rows and article breakdowns have independent source clocks. */
export function sourceObservation(stored,live) {
 if(!live)return stored;
 if(stored.source.id!==live.source.id || stored.source.releaseDate!==live.source.releaseDate || stored.source.advanceBookingUrl!==live.source.advanceBookingUrl)return stored;
 const headline=newestReport(live.advanceHeadline,stored.advanceHeadline);
 const freshHeadline=!!live.advanceHeadline && headline===live.advanceHeadline;
 const freshReport=!live.stale && !!live.advanceReport && newestReport(live.advanceReport,stored.advanceReport)===live.advanceReport;
 const bookings=live.records.filter(row=>row.metric==='advance_booking_gross');
 const freshRows=!live.advanceUnavailable && bookings.length>0 && compareAdvanceObservations(live,stored)>0;
 if(!freshHeadline && !freshReport && !freshRows)return stored;
 const records=freshRows ? [...stored.records.filter(row=>row.metric!=='advance_booking_gross'),...bookings]
  : freshReport && !live.advanceUnavailable && compareAdvanceObservations(live,stored)>=0 ? [...stored.records.filter(row=>row.metric!=='advance_booking_gross'),...bookings] : stored.records;
 const completeDays=freshReport && !live.advanceDayReportsUnavailable;
 return {...stored,...(headline?{advanceHeadline:headline}:{}),...(freshReport?{advanceReport:live.advanceReport}:{}),
  ...(completeDays?{advanceDayReports:live.advanceDayReports}:{}),records,
  source:{...stored.source,...(freshRows?{advanceBookingUrl:live.source.advanceBookingUrl,advanceFetchedAt:live.source.advanceFetchedAt,advanceUpdatedAt:live.source.advanceUpdatedAt}:{}),
   lastSuccessfulFetch:live.source.lastSuccessfulFetch,lastDetailSuccessfulFetch:live.source.lastDetailSuccessfulFetch,sourceUpdatedAt:live.source.sourceUpdatedAt},
  lastCheckedAt:live.lastCheckedAt,storage:'live-source',stale:!!live.stale,
  advanceUnavailable:!freshRows && !!live.advanceUnavailable,
  advanceReportUnavailable:freshReport?false:!!stored.advanceReportUnavailable || !!live.advanceReportUnavailable,
  advanceDayReportsUnavailable:completeDays?false:!!stored.advanceDayReportsUnavailable || !!live.advanceDayReportsUnavailable};
}
