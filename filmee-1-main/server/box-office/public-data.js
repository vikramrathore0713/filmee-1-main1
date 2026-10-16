import {compactReport} from './advance-report.js';
/** One allowlist for prepared and explicit-refresh financial responses. */
export function publicBoxOfficeData(data,{language,movie}){
 const movies=movie?(data?[data]:[]):(data?.movies || []).map(item=>({...item,lastCheckedAt:item.lastCheckedAt || data.lastCheckedAt,stale:item.stale ?? (!!data.lastFailure || !!item.advanceUnavailable),storage:item.storage || data.storage,refreshStatus:data.lastScheduledImportAt?'hourly':'pending'}));
 return {language,year:2026,movies:movies.map(item=>({source:item.source,records:item.records,...(item.advanceHeadline?{advanceHeadline:item.advanceHeadline}:{}),...(item.advanceReport?{advanceReport:movie?item.advanceReport:compactReport(item.advanceReport)}:{}),...(movie && item.advanceDayReports?{advanceDayReports:item.advanceDayReports}:{}),advanceReportUnavailable:!!item.advanceReportUnavailable,advanceDayReportsUnavailable:!!item.advanceDayReportsUnavailable,lastCheckedAt:item.lastCheckedAt,stale:!!item.stale,storage:item.storage,refreshStatus:item.refreshStatus,detailUnavailable:!!item.detailUnavailable}))};
}
