import {fetchPage} from './sacnilk.js';
import {parseAdvanceReport,newestReport,reportUrl} from './advance-report.js';

/** Date breakdowns are needed on detail, not to refresh the catalogue headline. */
export function createAdvanceDetailReader(fetcher=fetch,clock=Date.now,entries=new Map()) {
 return async movie=>{
  const report=movie?.advanceReport;
  if(!report?.dates)return movie;
  const allUrls=[...new Set(report.dates.map(row=>reportUrl(row.reportUrl,movie.source.advanceBookingUrl)).filter(Boolean))].sort();
  const start=Math.floor(clock()/3600000)*7%Math.max(1,allUrls.length);
  const urls=allUrls.slice(start).concat(allUrls.slice(0,start)).slice(0,7);
  if(!urls.length || urls.every(url=>movie.advanceDayReports?.some(day=>day.sourceUrl===url && Date.parse(day.importedAt)>=Date.parse(report.importedAt))))return movie;
  const key=movie.source.id+':'+report.sourceUrl;
  const previous=entries.get(key);
  let entry=previous;
  if(!entry || entry.until<=clock() || entry.observation!==report.importedAt){
   const pending=(async()=>{
    const deadline=AbortSignal.timeout(15_000);
    const results=await Promise.all(urls.map(async url=>{
     try{return parseAdvanceReport(await fetchPage(url,fetcher,deadline),url,new Date(clock()).toISOString(),movie.source);}catch{return null;}
    }));
    const days=new Map((movie.advanceDayReports || []).map(day=>[day.sourceUrl,day]));
    for(const day of previous?.days || [])days.set(day.sourceUrl,newestReport(day,days.get(day.sourceUrl)));
    let delayed=results.some(day=>!day);
    for(const day of results.filter(Boolean)){
     const old=days.get(day.sourceUrl);
     if(old && day.missingSections?.some(section=>old[section]?.length)){delayed=true;continue;}
     days.set(day.sourceUrl,newestReport(day,old));
    }
    const data={days:[...days.values()].filter(day=>urls.includes(day.sourceUrl)).sort((a,b)=>String(a.showDate).localeCompare(String(b.showDate))),delayed,observation:report.importedAt,until:clock()+(delayed?60_000:300_000)};
    entries.set(key,data);return data;
   })();
   entry={...previous,pending,observation:report.importedAt,until:clock()+300_000};entries.set(key,entry);
   while(entries.size>12)entries.delete(entries.keys().next().value);
  }
  const result=entry.pending ? await entry.pending : entry;
  return {...movie,advanceDayReports:result.days,advanceDayReportsUnavailable:result.delayed};
 };
}
