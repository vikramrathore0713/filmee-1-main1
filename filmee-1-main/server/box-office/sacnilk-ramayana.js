import {RAMAYANA_INDIA_LIVE_URL} from '../../utils/ramayanaAdvance.js';
import {ramayanaIndia} from './ramayana-seed.js';
import {advanceMetadata,advanceDateReportLinks} from './advance.js';
import {parseUpcomingMovie} from './upcoming-source.js';
import {parseAdvanceReport,reportRecords,reportUrl} from './advance-report.js';
import {fetchPage} from './sacnilk.js';
import {SourceError} from './source-request.js';

const requireValue=(ok)=>{if(!ok)throw new SourceError('parser_ramayana_live_scope_changed','validate');};
/** Reuse the existing free tracker/report parsers. Only opening-day India INR
 * is comparable with the other provider; an all-dates headline is not Day 1. */
export async function fetchSacnilkRamayana(previous,{fetcher=fetch,at,deadline}={}){
 const url=RAMAYANA_INDIA_LIVE_URL,html=await fetchPage(url,fetcher,deadline),film=advanceMetadata(html);
 requireValue(['ramayana','ramayanapart1','ramayanariseofalegend'].includes(film.name.toLowerCase().replace(/[^a-z0-9]/g,'')) && film.releaseDate===ramayanaIndia.source.releaseDate);
 const live=parseUpcomingMovie(html,url,at,{...previous.source,verifiedTitle:film.name});
 const links=[...new Set(advanceDateReportLinks(html).filter(day=>day.showDate===film.releaseDate).map(day=>reportUrl(day.url,url)).filter(Boolean))];
 requireValue(links.length===1);
 const report=parseAdvanceReport(await fetchPage(links[0],fetcher,deadline),links[0],at,live.source);
 requireValue(report.period==='day' && report.showDate===film.releaseDate && !report.missingSections.length);
 const observed=Date.parse(report.dataAsOf || report.updatedAt || '');
 requireValue(Number.isFinite(observed) && observed<=Date.parse(at)+60000);
 requireValue(report.formats.length && report.formats.every(row=>film.availableLanguages.some(language=>language.toLowerCase()===row.language)));
 // Day articles also contain an overall date table. Never publish later dates
 // alongside a headline and breakdowns explicitly scoped to opening day.
 report.dates=report.dates.filter(day=>day.showDate===report.showDate);
 requireValue(report.dates.length===1);
 report.dates=[{...report.dates[0],...report.summary}];
 const singleDay=live.records.length===1 && live.records[0].collectionDate===report.showDate && live.records[0].language==='all';
 const headline=singleDay && live.advanceHeadline && Date.parse(live.advanceHeadline.dataAsOf)>observed ? live.advanceHeadline : null;
 const records=headline?live.records:reportRecords(report,live.source);
 requireValue(records.every(row=>row.territory==='India' && row.currency==='INR' && row.language==='all'));
 const {advanceHeadline:_oldHeadline,...base}=previous;
 const updatedAt=headline?.dataAsOf || report.dataAsOf || report.updatedAt;
 return {...base,source:{...live.source,advanceReportUrl:report.sourceUrl,advanceUpdatedAt:updatedAt,sourceUpdatedAt:updatedAt},
  records:[...previous.records.filter(row=>row.metric!=='advance_booking_gross'),...records],
  ...(headline?{advanceHeadline:headline}:{}),advanceReport:report,advanceDayReports:[],
  advanceUnavailable:false,advanceReportUnavailable:false,advanceDayReportsUnavailable:false,lastCheckedAt:at,stale:false};
}
