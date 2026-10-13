import {readCatalog,readMovie} from './catalog-store.js';
import {fetchUpcomingMovies,registerAdvanceMovie} from './upcoming-source.js';
import {newestReport,reportRecords} from './advance-report.js';
import {createAdvanceDetailReader} from './advance-detail-cache.js';

const cache=new Map();
const TTL=5*60_000;
const RETRY=60_000;

/** Storage outages must not turn a verified live advance back into the seed. */
export function createSourceFallback(fetchUpcoming=(language,known,_context={})=>fetchUpcomingMovies(language,known),clock=Date.now,entries=new Map()) {
 async function catalog(language,known=[]) {
  const previous=entries.get(language);
  if(previous?.until>clock() && (previous.pending || previous.catalog))return previous.pending || previous.catalog;
  const pending=(async()=>{
   const seed=await readCatalog(null,language);
   const base=previous?.catalog || seed;
   const registered=new Map(base.movies.map(movie=>[movie.source.id,movie]));
   for(const item of known){
    const movie=registerAdvanceMovie(item);const old=registered.get(movie.source.id);
    registered.set(movie.source.id,{...old,...movie,source:{...old?.source,...movie.source},advanceReport:newestReport(old?.advanceReport,movie.advanceReport) || undefined,advanceHeadline:newestReport(old?.advanceHeadline,movie.advanceHeadline) || undefined});
   }
   const baseline=[...registered.values()];
   const result=await fetchUpcoming(language,baseline,{discoveryNeeded:known.length===0});
   const updates=new Map(result.movies.map(movie=>[movie.source.id,movie]));
   const movies=baseline.map(old=>{
    const incoming=updates.get(old.source.id);
    if(!incoming)return {...old,stale:true};
    updates.delete(old.source.id);
    const report=newestReport(incoming.advanceReport,old.advanceReport);
    // Keep the last complete tables if a partial source response loses them.
    const lost=old.advanceReport?.dates && incoming.advanceReport?.missingSections?.some(key=>old.advanceReport[key]?.length);
    const advanceReport=lost ? old.advanceReport : report;
    const advanceHeadline=newestReport(incoming.advanceHeadline,old.advanceHeadline);
    const headlineTime=Date.parse(advanceHeadline?.dataAsOf || '') || 0;
    const reportTime=Date.parse(advanceReport?.dataAsOf || advanceReport?.updatedAt || '') || 0;
    const headlineNewer=advanceHeadline && headlineTime>reportTime;
    const retainedHeadline=headlineNewer && advanceHeadline!==incoming.advanceHeadline;
    const regressed=!!advanceReport && advanceReport!==incoming.advanceReport;
    const days=new Map((old.advanceDayReports || []).map(day=>[day.sourceUrl,day]));
    let dayDelayed=!!incoming.advanceDayReportsUnavailable;
    for(const day of incoming.advanceDayReports || []){
     const before=days.get(day.sourceUrl);
     if(before && day.missingSections?.some(key=>before[key]?.length)){dayDelayed=true;continue;}
     days.set(day.sourceUrl,newestReport(day,before));
    }
    return {...old,...incoming,...(advanceHeadline ? {advanceHeadline} : {}),...(advanceReport ? {advanceReport,source:{...incoming.source,lastSuccessfulFetch:headlineNewer ? advanceHeadline.importedAt : advanceReport.importedAt,lastDetailSuccessfulFetch:advanceReport.importedAt,sourceUpdatedAt:headlineNewer ? advanceHeadline.dataAsOf : incoming.source.advanceUpdatedAt || advanceReport.updatedAt}} : {}),
     records:retainedHeadline ? [...incoming.records.filter(record=>record.metric!=='advance_booking_gross'),...old.records.filter(record=>record.metric==='advance_booking_gross')] : !headlineNewer && advanceReport?.dates && advanceReport!==incoming.advanceReport ? [...incoming.records.filter(record=>record.metric!=='advance_booking_gross'),...reportRecords(advanceReport,incoming.source)] : incoming.records,
     advanceDayReports:[...days.values()].sort((a,b)=>String(a.showDate).localeCompare(String(b.showDate))).slice(0,20),
     storage:'live-source',lastCheckedAt:incoming.lastCheckedAt,
     stale:!!incoming.advanceUnavailable || !!incoming.advanceReportUnavailable || !!lost || regressed,
     advanceReportUnavailable:!!incoming.advanceUnavailable || !!incoming.advanceReportUnavailable || !!lost || regressed,
     advanceDayReportsUnavailable:!!incoming.advanceUnavailable || dayDelayed};
   });
   for(const movie of updates.values())movies.push({...movie,storage:'live-source',stale:!!movie.advanceUnavailable || !!movie.advanceReportUnavailable});
   const data={...seed,movies,storage:'verified-snapshot'};
   const checkedIds=new Set(result.movies.map(movie=>movie.source.id));
   const delayed=movies.some(movie=>checkedIds.has(movie.source.id) && movie.source.advanceBookingUrl && movie.stale);
   entries.set(language,{catalog:data,until:clock()+(delayed ? RETRY : TTL)});
   return data;
  })();
  entries.set(language,{...previous,pending,until:clock()+TTL});
  try{return await pending;}catch{
   const base=previous?.catalog || await readCatalog(null,language);
   const data={...base,movies:base.movies.map(movie=>({...movie,stale:true,advanceReportUnavailable:!!movie.source.advanceBookingUrl,advanceDayReportsUnavailable:!!movie.source.advanceBookingUrl}))};
   entries.set(language,{catalog:data,until:clock()+RETRY});return data;
  }
 }
 return async function read(language,id,known=[]) {
  const data=await catalog(language,known);
  if(!id)return data;
  const live=data.movies.find(movie=>movie.source.id===id && movie.storage==='live-source');
  if(!live){const saved=await readMovie(null,id,language);return saved ? {...saved,stale:true,advanceReportUnavailable:!!saved.source.advanceBookingUrl,advanceDayReportsUnavailable:!!saved.source.advanceBookingUrl} : null;}
  return {...live,refreshStatus:'pending'};
 };
}

const readSummary=createSourceFallback((language,known,{discoveryNeeded})=>fetchUpcomingMovies(language,known,fetch,{includeDayReports:false,discover:discoveryNeeded,matchArtwork:false}),Date.now,cache);
const readDetails=createAdvanceDetailReader();
export async function readSourceFallback(language,id,known=[]){
 const movie=await readSummary(language,id,known);
 return id ? readDetails(movie) : movie;
}
