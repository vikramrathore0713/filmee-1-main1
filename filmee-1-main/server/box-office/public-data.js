import {boxOfficeCatalogView} from '../../utils/boxOfficeCatalogView.js';
import {activeAdvance,advanceFetchTime} from './advance-observation.js';
import {compactReport} from './advance-report.js';
import {freshOverseasAdvance,standaloneOverseas} from '../../utils/overseasAdvance.js';
export function markOverdue(movie){
 if(standaloneOverseas(movie))return {...movie,lastCheckedAt:movie.overseasAdvance.fetchedAt,stale:!freshOverseasAdvance(movie)};
 if(!activeAdvance(movie))return movie;
 const checked=advanceFetchTime(movie) || Date.parse(movie.advanceHeadline?.importedAt || movie.advanceReport?.importedAt || '');
 return !Number.isFinite(checked) || Date.now()-checked>=60*60_000 ? {...movie,stale:true,advanceReportUnavailable:true,advanceDayReportsUnavailable:true} : movie;
}
/** Explicit refresh responses exclude internal import state. */
export function publicBoxOfficeData(data,{language,movie}){
 const movies=movie?(data?[data]:[]):(data?.movies || []).map(item=>({...item,lastCheckedAt:item.lastCheckedAt || data.lastCheckedAt,stale:item.stale ?? (!!data.lastFailure || !!item.advanceUnavailable),storage:item.storage || data.storage,refreshStatus:data.lastScheduledImportAt?'hourly':'pending'}));
 const visible=movie || language!=='Advance'?movies:boxOfficeCatalogView(movies,language);
 return {language,year:2026,movies:visible.map(markOverdue).map(item=>({source:item.source,records:item.records,...(item.overseasAdvance?{overseasAdvance:item.overseasAdvance,overseasAdvanceUnavailable:!!item.overseasAdvanceUnavailable}:{}),...(item.advanceHeadline?{advanceHeadline:item.advanceHeadline}:{}),...(item.advanceReport?{advanceReport:movie?item.advanceReport:compactReport(item.advanceReport)}:{}),...(movie && item.advanceDayReports?{advanceDayReports:item.advanceDayReports}:{}),advanceReportUnavailable:!!item.advanceReportUnavailable,advanceDayReportsUnavailable:!!item.advanceDayReportsUnavailable,lastCheckedAt:item.lastCheckedAt,stale:!!item.stale,storage:item.storage,refreshStatus:item.refreshStatus,detailUnavailable:!!item.detailUnavailable}))};
}
