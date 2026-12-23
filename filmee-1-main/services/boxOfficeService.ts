import {kingNextDay,isKingIndia} from '../utils/kingAdvance.js';
import {collectionView} from '../utils/collectionModel.js';
export interface OverseasRow {label:string;tickets:number;seats:number|null;shows:number|null;estimatedGross?:number}
export interface OverseasRegion {cities?:OverseasRow[];id:string;label:string;currency:'USD'|'AUD'|'GBP';tickets:number;estimatedGross:number;partial:boolean;scope:string;note:string;countryCount?:number;usdEquivalent?:number;shows?:number;cinemas?:number;listedShows?:number;listedCinemas?:number;dates?:OverseasRow[];countLabel?:string;datesScope?:string}
export interface OverseasAdvance {schemaVersion:1;sourceUrl:string;fetchedAt:string;usScanAt:string;regions:OverseasRegion[];dates:OverseasRow[];formats:OverseasRow[];languages:OverseasRow[];cities:OverseasRow[];detailScope:string;formatScope?:string;languageScope?:string}
import {boxOfficeToday,coalesceReleasedMovies} from '../utils/boxOfficeRelease.js';
export interface BoxOfficeRecord {
 footfalls?:number|null;financialUpdatedAt?:string|null;sourceUpdatedAt?:string|null;reportingCutoff?:string|null;coverage?:'reported'|'partial';id:string; movieId:string; collectionDate:string|null; reportingPeriod:string; releaseDay:number|null;
 territory:string; language:string; currency:'INR'; metric:'worldwide_gross'|'india_net'|'india_gross'|'overseas_gross'|'advance_booking_gross'; scope:'daily'|'cumulative'; amount:number; unit:'crore'; status:'live_estimate'|'early_estimate'|'final'|null; sourceUrl:string; importedAt:string;occupancyPercent?:number|null;tickets?:number|null;shows?:number|null;periodLabel?:string;sourceStatus?:string|null;
}
export interface AdvanceObservation { value:number|null; withoutBlocked:number|null }
export interface AdvanceRow {
 label:string; gross:AdvanceObservation; tickets:AdvanceObservation; shows:number|null; occupancy:AdvanceObservation; soldOut:number|null;
 language?:string;format?:string|null;averageTicketPrice?:number|null;sharePercent?:number|null;showDate?:string;releaseDay?:number;status?:string|null;reportUrl?:string|null;housefull?:number|null;
}
export interface PicTotals { gross:number;net:number;tickets:number;seats:number }
export type KingPicReport = {showDate:string;dataAsOf:string;importedAt:string;shows:number;theatres:number;sold:PicTotals;inclusive:PicTotals;trackedTickets:number;trackedGross:number};
export interface AdvanceReport {
 kingDays?:{dataAsOf:string;importedAt:string;days:{day:number;showDate:string;gross:number;tickets:number;occupancy:number;shows:number;soldGross:number;soldTickets:number;soldOccupancy:number;final:boolean}[]};
 pic?:KingPicReport;
 picDays?:{dataAsOf:string;importedAt:string;reports:KingPicReport[]};
 indiaWithoutBlocked?:{showDate:string;gross:number;tickets:number;shows:number;dataAsOf:string;importedAt:string};
 sourceUrl:string;importedAt:string;updatedAt:string|null;dataAsOf:string|null;breakdownDataAsOf?:string|null;period:'all'|'day';periodLabel:string;showDate:string|null;
 summary:AdvanceRow & {cinemas:number|null;cities:number|null;fastFilling?:number};
 chains?:AdvanceRow & {cinemas:number};areas?:AdvanceRow[];areaTotal?:AdvanceRow;
 dateCount?:number;blockedSeatAdjustments?:boolean;
 states?:AdvanceRow[];cities?:AdvanceRow[];formats?:AdvanceRow[];languageTotals?:AdvanceRow[];showTimes?:AdvanceRow[];fillBands?:AdvanceRow[];dates?:AdvanceRow[];missingSections?:string[];
}
export interface AdvanceHeadline {
 sourceUrl:string;importedAt:string;dataAsOf:string;dateCount:number;
 summary:AdvanceRow & {cinemas:number|null;cities:number|null};languageTotals:AdvanceRow[];
}
export interface BoxOfficeMovie {
 source:{id:string;aliasIds?:string[];sourceName:string;collectionSourceUrl?:string;collectionsUpdatedAt?:string;collectionSources?:Array<{name:string;url:string;observedAt?:string;role?:string}>;selectionRule?:string;sourceMovieId:string|null;canonicalUrl:string;overseasBookingUrl?:string;advanceBookingUrl?:string;advanceOnly?:boolean;advanceFetchedAt?:string|null;advanceUpdatedAt?:string|null;advanceCheckAt?:string;advanceNextCheckAt?:string;advanceCheckStatus?:'validated'|'not_published'|'failed';verifiedTitle:string;filmeeTitle?:string;releaseYear:number;releaseDate:string|null;filmeeMovieId:string|null;tmdbId:number|null;posterPath:string|null;availableLanguages?:string[];lastDetailSuccessfulFetch?:string|null;lastSuccessfulFetch:string;sourceUpdatedAt:string|null};
 collectionInsights?:Array<{savedReport?:boolean;date:string;language:string;footfalls?:number|null;tickets:number|null;shows:number|null;occupancyPercent:number|null;averageTicketPrice:number|null;financialUpdatedAt?:string;coverage?:string;breakdowns:Array<{kind:string;label:string;amount:number|null;tickets:number|null;shows:number|null;occupancyPercent:number|null}>}>;
 overseasAdvance?:OverseasAdvance;overseasAdvanceUnavailable?:boolean;
 advanceHeadline?:AdvanceHeadline;advanceReport?:AdvanceReport;advanceDayReports?:AdvanceReport[];advanceReportUnavailable?:boolean;advanceDayReportsUnavailable?:boolean;
 detailUnavailable?:boolean;records:BoxOfficeRecord[];lastCheckedAt:string;stale:boolean;storage:string;refreshStatus?:'hourly'|'pending';
}
export const BOX_OFFICE_LANGUAGES=['Hindi','Tamil','Telugu','Kannada','Malayalam','English'] as const;
export const BOX_OFFICE_FILTERS=['All','Advance',...BOX_OFFICE_LANGUAGES] as const;
export async function fetchBoxOffice(signal?:AbortSignal,language='All',movie?:string):Promise<BoxOfficeMovie[]> {
 const res=await fetch(`/api/box-office?language=${encodeURIComponent(language)}${movie ? '&movie='+encodeURIComponent(movie) : ''}`,{signal});if(!res.ok) throw new Error('Box office unavailable');
 return sortBoxOfficeMovies((await res.json()).movies);
}
export function crore(amount:number|undefined) {return amount===undefined ? 'Unavailable' : `₹${new Intl.NumberFormat('en-IN',{maximumFractionDigits:20}).format(amount)} cr`;}
export function total(movie:BoxOfficeMovie,metric:BoxOfficeRecord['metric']) {return collectionView(movie,'all',metric).amount;}

export const isUpcomingBoxOfficeMovie=(movie:BoxOfficeMovie,today=boxOfficeToday())=>Boolean(movie.source.releaseDate && movie.source.releaseDate>today);
export const showsAdvanceSummary=(movie:BoxOfficeMovie)=>isKingIndia(movie) && !!movie.advanceReport?.kingDays || isUpcomingBoxOfficeMovie(movie) || !!movie.source.advanceOnly && !movie.source.releaseDate;
export function newerAdvanceHeadline(movie:BoxOfficeMovie):AdvanceHeadline|null {
 const headline=movie.advanceHeadline;
 if(!headline || !Number.isFinite(Date.parse(headline.dataAsOf)))return null;
 const reportTime=Date.parse(movie.advanceReport?.dataAsOf || movie.advanceReport?.updatedAt || '');
 return !Number.isFinite(reportTime) || Date.parse(headline.dataAsOf)>reportTime ? headline : null;
}
export function advanceHeadlineForLanguage(movie:BoxOfficeMovie,headline:AdvanceHeadline,language:string):AdvanceRow|null {
 const selected=language.toLowerCase()==='advance'?'all':language.toLowerCase();
 if(selected==='all')return headline.summary;
 const row=headline.languageTotals.find(item=>item.language===selected);
 const available=movie.source.availableLanguages || [];
 // With one verified language, the whole-film observations belong to that
 // language too. Multi-language totals must never be attributed to one version.
 return row && available.length===1 && available[0].toLowerCase()===selected && headline.languageTotals.length===1
  ? headline.summary : row || null;
}
export function advanceBookingSummary(movie:BoxOfficeMovie,language='all') {
 const daily=kingNextDay(movie,boxOfficeToday());
 if(daily)return {amount:daily.gross,tickets:daily.tickets,shows:daily.shows,dates:1};
 const headline=newerAdvanceHeadline(movie);
 if(headline){
  const row=advanceHeadlineForLanguage(movie,headline,language);
  return {amount:row?.gross.value ?? undefined,tickets:row?.tickets.value ?? undefined,shows:row?.shows ?? undefined,dates:headline.dateCount};
 }
 const dates=new Map<string,Map<string,BoxOfficeRecord>>();
 for(const record of movie.records){
  if(record.metric!=='advance_booking_gross' || record.scope!=='daily' || !record.collectionDate)continue;
  const languages=dates.get(record.collectionDate) || new Map<string,BoxOfficeRecord>();
  languages.set(record.language,record);dates.set(record.collectionDate,languages);
 }
 // An all-language row already includes the language versions for that date.
 const rows=[...dates.values()].flatMap(languages=>languages.has('all') ? [languages.get('all')!] : [...languages.values()]);
 const sum=(field:'amount'|'tickets'|'shows')=>rows.length && rows.every(row=>row[field]!=null) ? rows.reduce((value,row)=>value+(row[field] as number),0) : undefined;
 const report=movie.advanceReport;
 const newerLive=movie.source.sourceUpdatedAt && report && rows.some(row=>row.sourceUrl!==report.sourceUrl) && movie.source.sourceUpdatedAt>(report.dataAsOf || report.updatedAt || '');
 const summary=report?.period==='all' && !newerLive ? report.summary : null;
 if(!['all','advance'].includes(language.toLowerCase())){
  const formats=report?.formats?.filter(row=>row.language===language.toLowerCase()) || [];
  const add=(field:'gross'|'tickets'|'shows')=>formats.length && formats.every(row=>field==='shows'?row.shows!=null:row[field].value!=null) ? Number(formats.reduce((value,row)=>value+(field==='shows'?row.shows!:row[field].value!),0).toFixed(8)) : undefined;
  const published=report?.languageTotals?.find(row=>row.language===language.toLowerCase());
  return {amount:published?.gross.value ?? add('gross'),tickets:published?.tickets.value ?? add('tickets'),shows:published?.shows ?? add('shows'),dates:report?.dateCount || report?.dates?.length || dates.size};
 }
 return {amount:summary ? summary.gross.value ?? undefined : sum('amount'),tickets:summary ? summary.tickets.value ?? undefined : sum('tickets'),shows:summary ? summary.shows ?? undefined : sum('shows'),dates:summary ? report?.dateCount || report?.dates?.length || dates.size : dates.size};
}

export function sortBoxOfficeMovies(movies:BoxOfficeMovie[],today=boxOfficeToday()) {
 // Active advance trackers must not be buried beyond the first 30 released films.
 const group=(movie:BoxOfficeMovie)=>{if(kingNextDay(movie,today))return 0;const date=movie.source.releaseDate;return !date || !/^2026-\d{2}-\d{2}$/.test(date) ? 3 : date<=today ? 1 : (movie.source.advanceBookingUrl || movie.source.overseasBookingUrl) ? 0 : 2;};
 return (coalesceReleasedMovies(movies,today) as BoxOfficeMovie[]).sort((a,b)=>group(a)-group(b) || (group(a)===1 ? (b.source.releaseDate || '').localeCompare(a.source.releaseDate || '') : group(a)<3 ? (a.source.releaseDate || '').localeCompare(b.source.releaseDate || '') : 0) || (a.source.filmeeTitle || a.source.verifiedTitle).localeCompare(b.source.filmeeTitle || b.source.verifiedTitle));
}

export const boxOfficeFilterLabel=(filter:string)=>filter==='All'?'All releases':filter==='Advance'?'Advance bookings':filter;
export const boxOfficeTitle=(movie:BoxOfficeMovie)=>movie.source.filmeeTitle || movie.source.verifiedTitle;

export interface CollectionsRefresh {
 status:'refreshed'|'partial'|'failed'|'running'|'cooldown'|'idle';retryAfter:number;scopeMatched:boolean;preview:boolean;data?:{movies:BoxOfficeMovie[]};
}
export async function refreshBoxOffice(signal:AbortSignal,language:string,movie?:string,checkOnly=false):Promise<CollectionsRefresh>{
 const response=await fetch(`/api/box-office?language=${encodeURIComponent(language)}${movie?'&movie='+encodeURIComponent(movie):''}&refresh=1`,{method:checkOnly?'GET':'POST',cache:'no-store',signal});
 const body=await response.json();
 if(!response.ok && body.status!=='failed')throw new Error('Refresh unavailable');
 if(!['refreshed','partial','failed','running','cooldown','idle'].includes(body.status))throw new Error('Refresh unavailable');
 return {...body,retryAfter:Number.isFinite(body.retryAfter)?Math.min(86400,Math.max(0,body.retryAfter)):30};
}
