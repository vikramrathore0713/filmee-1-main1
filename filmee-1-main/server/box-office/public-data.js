import {isKingIndia} from '../../utils/kingAdvance.js';
import {withVerifiedRamayanaAudience} from './ramayana-audience-fallback.js';
import {withVerifiedRamayanaCollections} from './ramayana-collection-fallback.js';
import {REFRESH_INTERVAL_MS} from '../../utils/refreshSchedule.js';
import {hasPublishedCollections} from '../../utils/boxOfficeCatalogView.js';
import {advanceFreshnessMs,isRamayanaIndia,hasRamayanaIndiaAdvance} from '../../utils/ramayanaAdvance.js';
import {boxOfficeCatalogView} from '../../utils/boxOfficeCatalogView.js';
import {activeAdvance,advanceFetchTime,freshAdvanceBookings} from './advance-observation.js';
import {compactReport} from './advance-report.js';
import {KING_ID,KING_PUBLIC_URL,freshOverseasAdvance,standaloneOverseas} from '../../utils/overseasAdvance.js';
export function markOverdue(movie){
 if(standaloneOverseas(movie))return {...movie,lastCheckedAt:movie.overseasAdvance.fetchedAt,stale:!freshOverseasAdvance(movie)};
 if(isRamayanaIndia(movie) && !movie.source.advanceOnly && hasPublishedCollections(movie)){
  const checked=movie.source.advanceCheckAt || movie.source.lastSuccessfulFetch;
  return {...movie,lastCheckedAt:checked,stale:!!movie.stale || movie.source.advanceCheckStatus==='failed' || !Number.isFinite(Date.parse(checked)) || Date.now()-Date.parse(checked)>=REFRESH_INTERVAL_MS};
 }
 if(isRamayanaIndia(movie))return {...movie,lastCheckedAt:movie.source.advanceFetchedAt || movie.source.advanceCheckAt || '',stale:hasRamayanaIndiaAdvance(movie) && (movie.source.advanceCheckStatus==='failed' || !freshAdvanceBookings(movie))};
 if(!activeAdvance(movie))return movie;
 const checked=advanceFetchTime(movie) || Date.parse(movie.advanceHeadline?.importedAt || movie.advanceReport?.importedAt || '');
 return !Number.isFinite(checked) || Date.now()-checked>=advanceFreshnessMs(movie) ? {...movie,stale:true,advanceReportUnavailable:true,advanceDayReportsUnavailable:true} : movie;
}
/** Explicit refresh responses exclude internal import state. */
export function publicBoxOfficeData(data,{language,movie}){
 const movies=movie?(data?[data]:[]):(data?.movies || []).map(item=>({...item,lastCheckedAt:item.lastCheckedAt || data.lastCheckedAt,stale:item.stale ?? (!!data.lastFailure || !!item.advanceUnavailable),storage:item.storage || data.storage,refreshStatus:data.lastScheduledImportAt?'hourly':'pending'}));
 const visible=movie || language!=='Advance'?movies:boxOfficeCatalogView(movies,language);
 return {language,year:2026,movies:visible.map(markOverdue).map(item=>withVerifiedRamayanaCollections(item)).map(item=>withVerifiedRamayanaAudience(item)).map(publicKingReport).map(item=>({source:item.source,records:item.records,...(item.collectionInsights?{collectionInsights:item.collectionInsights}:{}),...(item.overseasAdvance?{overseasAdvance:item.overseasAdvance,overseasAdvanceUnavailable:!!item.overseasAdvanceUnavailable}:{}),...(item.advanceHeadline?{advanceHeadline:item.advanceHeadline}:{}),...(item.advanceReport?{advanceReport:movie?item.advanceReport:compactReport(item.advanceReport)}:{}),...(movie && item.advanceDayReports?{advanceDayReports:item.advanceDayReports}:{}),advanceReportUnavailable:!!item.advanceReportUnavailable,advanceDayReportsUnavailable:!!item.advanceDayReportsUnavailable,lastCheckedAt:item.lastCheckedAt,stale:!!item.stale,storage:item.storage,refreshStatus:item.refreshStatus,detailUnavailable:!!item.detailUnavailable}))};
}

// Keep publisher attribution and upstream links on the server. Stable public
// paths still distinguish the live total, overall report and individual days.
export function publicKingReport(movie){
 const {source}=movie;
 const overseas=source.id===KING_ID;
 if(!overseas && (!isKingIndia(movie)||!source.advanceOnly))return movie;
 const path=overseas?KING_PUBLIC_URL:'/box-office/'+source.id;
 const identity={...source,sourceName:'Filmee',canonicalUrl:path,aliasIds:[]};
 if(overseas){
  const data=movie.overseasAdvance;
  const regions=data.regions.map(r=>({...r,note:r.note.replace(/^Boxoffy presales/i,'Presales')}));
  return {...movie,source:{...identity,overseasBookingUrl:path},overseasAdvance:{...data,sourceUrl:path,regions}};
 }
 const reportPath=path+'#all';
 const bookingPath=source.advanceBookingUrl==='https://tracktollywood.com/box-office-collection/king/'?path+'#opening-day':path;
 const report=r=>({...r,sourceUrl:r.showDate?path+'#'+r.showDate:reportPath,
  ...(r.dates?{dates:r.dates.map(row=>row.reportUrl?{...row,reportUrl:path+'#'+row.showDate}:row)}:{})});
 return {...movie,source:{...identity,advanceBookingUrl:bookingPath,advanceReportUrl:reportPath},
  records:movie.records.map(row=>({...row,id:[source.id,row.collectionDate,row.language,row.metric,row.scope].join('|'),
   sourceUrl:row.sourceUrl===source.advanceBookingUrl?bookingPath:reportPath})),
  ...(movie.advanceHeadline?{advanceHeadline:{...movie.advanceHeadline,sourceUrl:path}}:{}),
  ...(movie.advanceReport?{advanceReport:report(movie.advanceReport)}:{}),
  ...(movie.advanceDayReports?{advanceDayReports:movie.advanceDayReports.map(report)}:{})};
}
