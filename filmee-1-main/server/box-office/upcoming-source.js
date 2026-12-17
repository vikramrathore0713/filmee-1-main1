import kingIndia from './king-india-snapshot.json' with {type:'json'};
import {isRamayanaIndia,isRamayanaTracker} from '../../utils/ramayanaAdvance.js';
import {fetchOverseas,attachOverseas} from './boxoffy.js';
import {boxOfficeToday,coalesceReleasedMovies,mergeBoxOfficeRecords} from '../../utils/boxOfficeRelease.js';
import {load} from 'cheerio';
import seed from './upcoming-snapshot.json' with {type:'json'};
import {advanceMetadata,parseAdvance,parseAdvanceHeadline} from './advance.js';
import {fetchLanguageCatalog,YEAR} from './catalog-source.js';
import {fetchPage} from './sacnilk.js';
import {matchMovie} from './match.js';
import {overallReportUrl,discoverReports,parseAdvanceReport,reportRecords,newestReport,reportMetadata,reportUrl as reportUrlFor} from './advance-report.js';
import {createSourceQueue} from './source-queue.js';
import {diagnostic} from './source-request.js';
import {createReportCache} from './report-cache.js';
import {activeAdvance,freshAdvanceBookings} from './advance-observation.js';
import {parseTrackerCollections,trackerCollectionUrl} from './released-collections.js';
import {advanceBatchIndex} from './advance-batch.js';
import {refreshRotationStart} from '../../utils/refreshSchedule.js';

export const ADVANCE_LISTING_URL='https://www.sacnilk.com/advance-booking-live';
export const upcomingMovies=seed.movies;
const nativeFetch=globalThis.fetch,sharedReports=createReportCache();
export function requiredDayReport(report,url,today=new Date().toISOString().slice(0,10),verifiedDay=null){
 const overview=report?.dates?.find(row=>row.reportUrl===url);
 const day=verifiedDay?.sourceUrl===url && verifiedDay.showDate<today && /^Final\b/i.test(verifiedDay.summary?.status || '') ? {showDate:verifiedDay.showDate,status:verifiedDay.summary.status} : overview;
 return !(day?.showDate<today && /^Final\b/i.test(day.status || ''));
}
export function advanceUrl(value) {
 try {const url=new URL(value,ADVANCE_LISTING_URL);return url.origin==='https://www.sacnilk.com' && /^\/livetracker\/[A-Za-z0-9_%.-]+_Advance-Booking-Live$/.test(url.pathname) && !url.search && !url.hash ? url.href : null;}catch{return null;}
}
export function discoverUpcoming(html) {
 const $=load(html);const urls=new Set();
 $('a[href]').each((_,link)=>{
  const url=advanceUrl($(link).attr('href'));if(!url)return;
  const caption=$(link).closest('li,article,tr').text().replace(/\s+/g,' ');
  if(/Releases(?!\s+today)|days?\s+(?:to|before)\s+release/i.test(caption) && !/Day\s+\d+\s+in cinemas/i.test(caption))urls.add(url);
 });
 return [...urls];
}
// Released films still sell advance tickets for later show dates.
export function discoverTrackedAdvance(html) {
 const $=load(html);return [...new Set($('a[href]').toArray().map(link=>advanceUrl($(link).attr('href'))).filter(Boolean))];
}
export function registerAdvanceMovie(movie,previous=null) {
 if(advanceUrl(movie.source.advanceBookingUrl))return movie;
 const same=previous?.source.id===movie.source.id && previous.source.verifiedTitle===movie.source.verifiedTitle && previous.source.releaseDate===movie.source.releaseDate;
 const records=[...(movie.records || []),...(same ? previous.records || [] : [])];
 const urls=[...new Set(records.filter(row=>row.metric==='advance_booking_gross' && row.movieId===movie.source.id).map(row=>advanceUrl(row.sourceUrl)).filter(Boolean))];
 if(urls.length!==1)return movie;
 return {...movie,source:{...movie.source,advanceBookingUrl:urls[0],advanceOnly:movie.source.advanceOnly ?? false}};
}
export function withUpcomingSeed(catalog,language) {
 if(!catalog?.movies)return catalog;
 const additions=upcomingMovies.filter(movie=>movie.source.availableLanguages.includes(language) && !catalog.movies.some(old=>old.source.id===movie.source.id || old.source.aliasIds?.includes(movie.source.id) || old.source.advanceBookingUrl===movie.source.advanceBookingUrl));
 let upgraded=false;
 const movies=catalog.movies.map(movie=>{
  const seed=upcomingMovies.find(item=>item.source.id===movie.source.id || item.source.advanceBookingUrl===movie.source.advanceBookingUrl);
  if(!seed?.advanceReport || newestReport(seed.advanceReport,movie.advanceReport)!==seed.advanceReport)return movie;
  upgraded=true;return {...movie,advanceReport:seed.advanceReport};
 });
 return additions.length || upgraded ? {...catalog,movies:[...movies,...additions]} : catalog;
}
export function parseUpcomingMovie(html,url,at,expected=null) {
 if(!advanceUrl(url))throw new Error('Invalid advance source URL');
 const film=advanceMetadata(html);
 if(!film.releaseDate.startsWith(`${YEAR}-`))throw new Error('Advance source release year not verified');
 if(film.releaseDate<=at.slice(0,10) && film.sourceUpdatedAt && Date.parse(film.sourceUpdatedAt)>Date.parse(at)+60_000)throw new Error('Advance source observation time invalid');
 // A legacy language-scoped report title is not the canonical tracker title.
 // Require the exact base title, explicit known language and the same release.
 const scoped=expected?.verifiedTitle?.match(/^(.*) \((Hindi|Tamil|Telugu|Kannada|Malayalam|English)\)$/);
 const canonicalScope=scoped && scoped[1]===film.name && film.availableLanguages.includes(scoped[2]);
 if(expected && ((!canonicalScope && film.name!==expected.verifiedTitle) || film.releaseDate!==expected.releaseDate))throw new Error('Advance source movie identity changed');
 const id=expected?.id || `sacnilk-advance-${new URL(url).pathname.split('/').pop().replace(/_Advance-Booking-Live$/,'')}`;
 const source={...expected,id,sourceName:'Sacnilk',sourceMovieId:expected?.sourceMovieId || null,canonicalUrl:expected?.canonicalUrl || url,advanceBookingUrl:url,advanceOnly:expected?.advanceOnly ?? true,verifiedTitle:film.name,releaseDate:film.releaseDate,releaseYear:YEAR,availableLanguages:film.availableLanguages,filmeeMovieId:expected?.filmeeMovieId || null,tmdbId:expected?.tmdbId || null,posterPath:expected?.posterPath || null,lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at,sourceUpdatedAt:film.sourceUpdatedAt,advanceFetchedAt:at,advanceUpdatedAt:film.sourceUpdatedAt};
 const records=parseAdvance(html,url,at,source);let advanceHeadline=null;
 try{advanceHeadline=parseAdvanceHeadline(html,url,at,source);}catch{/* Keep verified date rows without an unverified headline clock. */source.sourceUpdatedAt=null;}
 Object.assign(source,{advanceAvailableLanguages:film.availableLanguages,advanceTrackingVerifiedAt:at,advanceTrackingDisabled:false});
 return {source,records,...(advanceHeadline ? {advanceHeadline} : {}),lastCheckedAt:at,history:[],advanceUnavailable:false};
}

export async function fetchUpcomingMovies(language,known=[],fetcher=fetch,{includeDayReports=true,discover=true,matchArtwork=true,includeSeed=true,retryOnly=false,pageSpacingMs=400,batch=null,includeRamayana=false,force=false,useSharedReports=false}={}) {
 const queue=createSourceQueue(2,{spacingMs:pageSpacingMs});
 const reports=!force&&(fetcher===nativeFetch||useSharedReports)?sharedReports:null;
 // Queue overviews before their linked reports. With paced starts, repeatedly
 // jumping new day work ahead would starve later registered trackers.
 const page=(url,signal,priority=false)=>queue(()=>fetchPage(url,fetcher,priority?AbortSignal.any([signal,AbortSignal.timeout(15000)]):signal),signal);
 const today=boxOfficeToday();const recent=new Date(Date.now()-30*86400000).toISOString().slice(0,10);
 const retiredSeeds=upcomingMovies.filter(seed=>known.some(movie=>movie.source.aliasIds?.includes(seed.source.id)));
 const registered=[...known,...(includeSeed?upcomingMovies.filter(seed=>!retiredSeeds.includes(seed)):[])].map(movie=>registerAdvanceMovie(movie)).filter(movie=>(includeRamayana || !isRamayanaIndia(movie) && !isRamayanaTracker(movie.source.advanceBookingUrl)) && movie.source.advanceBookingUrl && movie.source.availableLanguages?.includes(language) && movie.source.releaseDate>=recent);
 const prioritised=[...registered].sort((a,b)=>Number(a.source.releaseDate<today)-Number(b.source.releaseDate<today)
  || (a.source.releaseDate>=today ? a.source.releaseDate.localeCompare(b.source.releaseDate) : b.source.releaseDate.localeCompare(a.source.releaseDate)));
 const registeredUrls=[...new Set(prioritised.map(movie=>advanceUrl(movie.source.advanceBookingUrl)).filter(Boolean))];
 const urls=new Set(registeredUrls);
 let discoveryFailed=false;
 // Discovery is optional for already registered films. A slow listing must not
 // spend their tracker budget before those reads even begin.
 if(discover)try {for(const url of discoverTrackedAdvance(await page(ADVANCE_LISTING_URL,AbortSignal.timeout(5000))))if(!retiredSeeds.some(seed=>seed.source.advanceBookingUrl===url))urls.add(url);}catch{discoveryFailed=true;}
 // Batch zero also rotates collection details after this phase; leave their
 // 15-second budget and storage commit room within the 60-second invocation.
 const importDeadline=AbortSignal.timeout(batch?.index===0?30000:40000);
 const deadline=AbortSignal.any([importDeadline,AbortSignal.timeout(25000)]);
 // Refresh every registered tracker each time; rotate discovery only. Otherwise
 // a film can miss several hourly imports simply because its slot was skipped.
 // Before release the standalone India collector owns King's tracker.
 if(today<kingIndia.source.releaseDate && !registeredUrls.includes(kingIndia.source.advanceBookingUrl))urls.delete(kingIndia.source.advanceBookingUrl);
 const newUrls=[...urls].filter(url=>!registeredUrls.includes(url)).sort();const start=refreshRotationStart(newUrls.length,12);
 const selected=[...registeredUrls,...newUrls.slice(start).concat(newUrls.slice(0,start)).slice(0,12)].filter(url=>(includeRamayana || !isRamayanaTracker(url)) && (!batch || advanceBatchIndex(url)===batch.index));
 const movies=await Promise.all(selected.map(async url=>{
  const previous=registered.find(movie=>movie.source.advanceBookingUrl===url);
  const recentFailure=previous?.refreshDiagnostics;
  const retryAfter=Math.max(0,...['tracker','report','days'].flatMap(key=>[recentFailure?.[key]?.retryAfterMs || 0,...(recentFailure?.[key]?.failures || []).map(failure=>failure.retryAfterMs || 0)]));
  if(retryAfter && Date.now()<Date.parse(recentFailure.attemptedAt)+retryAfter)return previous;
  if(!force && retryOnly && previous && freshAdvanceBookings(previous) && Date.now()-Date.parse(previous.refreshDiagnostics?.attemptedAt || '')<10*60_000 && !Object.values(previous.refreshDiagnostics || {}).some(value=>value?.status==='failed'))return previous;
  const attemptedAt=new Date().toISOString(),started=performance.now();
  const refreshDiagnostics={attemptedAt,tracker:{status:'pending'},report:{status:'pending'},days:{status:'not_published'}};
  const failed=(error,stage)=>({...diagnostic(error,stage),status:'failed'});
  try {
   const reportLink=overallReportUrl(url);
   const cachedReport=reports?.get(reportLink,previous?.source);
   const cachedFailure=reports?.failure(reportLink,previous?.source);
   const [live,overall]=await Promise.allSettled([page(url,deadline),cachedReport||cachedFailure?Promise.resolve(''):page(reportLink,deadline)]);
   const at=new Date().toISOString();let movie=null;let report=cachedReport || null;
   if(report)refreshDiagnostics.report={status:'validated'};
   if(live.status==='fulfilled'){try{movie=parseUpcomingMovie(live.value,url,at,previous?.source);refreshDiagnostics.tracker={status:'validated'};}catch(error){refreshDiagnostics.tracker=failed(error,'parse');}}
   else refreshDiagnostics.tracker=failed(live.reason,'fetch');
   let source=movie?.source || previous?.source;
   if(!source && live.status==='fulfilled'){
    try {const film=advanceMetadata(live.value);if(film.releaseDate.startsWith(`${YEAR}-`))source={id:`sacnilk-advance-${new URL(url).pathname.split('/').pop().replace(/_Advance-Booking-Live$/,'')}`,sourceName:'Sacnilk',sourceMovieId:null,canonicalUrl:url,advanceBookingUrl:url,advanceOnly:true,verifiedTitle:film.name,releaseDate:film.releaseDate,releaseYear:YEAR,availableLanguages:film.availableLanguages,filmeeMovieId:null,tmdbId:null,posterPath:null};}catch{/* Identity must be verified before accepting any figures. */}
   }
   if(!source && overall.status==='fulfilled'){
    try{const film=reportMetadata(overall.value);if(film.releaseDate.startsWith(`${YEAR}-`))source={id:`sacnilk-advance-${new URL(url).pathname.split('/').pop().replace(/_Advance-Booking-Live$/,'')}`,sourceName:'Sacnilk',sourceMovieId:null,canonicalUrl:url,advanceBookingUrl:url,advanceOnly:true,verifiedTitle:film.name,releaseDate:film.releaseDate,releaseYear:YEAR,availableLanguages:film.availableLanguages,filmeeMovieId:null,tmdbId:null,posterPath:null};}catch{/* A source without verified metadata is not accepted. */}
   }
   if(!report && source && overall.status==='fulfilled'){try{if(cachedFailure)throw cachedFailure;report=parseAdvanceReport(overall.value,reportLink,at,source);reports?.put(reportLink,source,report);refreshDiagnostics.report={status:'validated'};}catch(error){if(!cachedFailure)reports?.reject(reportLink,source,error,discoverReports(overall.value,url));refreshDiagnostics.report=failed(error,'parse');}}
   if(overall.status==='rejected')refreshDiagnostics.report=failed(overall.reason,'fetch');
   // A separate article is optional until this film has published one. Once
   // published, losing it is a real partial failure, never a successful refresh.
   if(!report && !previous?.advanceReport && refreshDiagnostics.tracker.status==='validated' && refreshDiagnostics.report.httpStatus===404)refreshDiagnostics.report={...refreshDiagnostics.report,status:'not_published'};
   let retainedTracker=false;
   if(!movie && report){
    const priorRows=(previous?.records || []).filter(row=>row.metric==='advance_booking_gross' && row.sourceUrl===url);
    const priorClock=Date.parse(previous?.source.advanceUpdatedAt || '') || Math.max(0,...priorRows.map(row=>Date.parse(row.importedAt)||0));
    retainedTracker=priorRows.length>0 && priorClock>(Date.parse(report.dataAsOf || report.updatedAt || '')||0);
    movie={source:{...source,lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at,sourceUpdatedAt:retainedTracker ? previous.source.advanceUpdatedAt || previous.source.sourceUpdatedAt : report.updatedAt,...(!retainedTracker ? {advanceUpdatedAt:report.dataAsOf || report.updatedAt,advanceFetchedAt:report.importedAt} : {})},records:retainedTracker ? priorRows : reportRecords(report,source),lastCheckedAt:at,history:[],advanceUnavailable:retainedTracker};
   }
   if(!movie)throw new Error('Advance figures unavailable');
   movie.source.advanceReportUrl=reportLink;
   const lostReportSections=report?.missingSections?.filter(key=>previous?.advanceReport?.[key]?.length) || [];
   movie.advanceReportUnavailable=!report || lostReportSections.length>0;
   if(lostReportSections.length){
    // Geographic drilldowns can disappear while the validated date totals,
    // formats and operational tables remain present. Preserve the old full
    // report and expose partial details without failing financial freshness.
    const geographic=lostReportSections.every(key=>['states','cities'].includes(key)) && ['formats','showTimes','fillBands'].every(key=>report[key]?.length);
    refreshDiagnostics.report={status:geographic?'partial':'failed',stage:'validate',code:geographic?'report_sections_unavailable':'missing_expected_data',sections:lostReportSections,httpStatus:null};
   }
   if(!movie.source.availableLanguages.includes(language)){
    if(!previous)return null;
    // A verified tracker can stop offering this language. Keep its historical
    // observations, but do not pretend they were refreshed or require fresh
    // sales for a language the source no longer publishes. Recheck next hour.
    return {...previous,source:{...previous.source,advanceTrackingDisabled:true,advanceAvailableLanguages:movie.source.availableLanguages,advanceTrackingVerifiedAt:at},advanceUnavailable:false,refreshDiagnostics:{attemptedAt,tracker:{status:'not_applicable'},report:{status:'not_applicable'},days:{status:'not_applicable'},elapsedMs:Math.round(performance.now()-started)}};
   }
   // Start independent collection/artwork work before waiting for linked day
   // articles. An exhausted booking-overview signal must not starve posters.
   const collectionUrl=trackerCollectionUrl(movie.source);
   const collections=collectionUrl && movie.source.releaseDate<=today && (movie.source.advanceOnly || movie.source.collectionFromTracker)
    ? page(collectionUrl,importDeadline).then(html=>({html,at:new Date().toISOString()})).catch(()=>null) : Promise.resolve(null);
   const artwork=matchArtwork && (!movie.source.tmdbId || !movie.source.posterPath)
    ? collections.then(collected=>{let source=movie.source;if(collected)try{source=parseTrackerCollections(collected.html,collectionUrl,collected.at,movie).source;}catch{}return matchMovie(source,importDeadline,fetcher);}).catch(()=>null) : Promise.resolve(null);
   // Linked day reports have their own identity and scope. A rejected overall
   // article must not prevent independently verified day observations.
   if(report || includeDayReports){
    // Catalogue summaries cannot replace full tables in the report document.
    const freshest=newestReport(report,previous?.advanceReport?.dates ? previous.advanceReport : null);
    if(freshest)movie.advanceReport=freshest;
    if(report && !retainedTracker && freshest?.dates && (!movie.source.sourceUpdatedAt || movie.source.sourceUpdatedAt<=(freshest.dataAsOf || freshest.updatedAt || ''))){
     movie.records=reportRecords(freshest,movie.source);
     movie.source.advanceUpdatedAt=freshest.dataAsOf || freshest.updatedAt;
     movie.source.advanceFetchedAt=freshest.importedAt;
    }
    const allLinked=[...new Set([...discoverReports(overall.status==='fulfilled'?overall.value:'',url),...(cachedFailure?.reportLinks||[]),...(report?.dates||previous?.advanceReport?.dates||[]).map(day=>day.reportUrl).filter(Boolean),...(previous?.advanceDayReports||[]).map(day=>day.sourceUrl)])].filter(link=>link!==reportLink&&reportUrlFor(link,url)).sort();
    const dayStart=refreshRotationStart(allLinked.length,7);
    const linked=allLinked.slice(dayStart).concat(allLinked.slice(0,dayStart)).slice(0,7);
    if(includeDayReports){
     // Tracker discovery and overview reads may use the whole first budget.
     // Linked reports need their own bounded budget rather than an expired signal.
     const dayDeadline=importDeadline;
     const observation=report?.dataAsOf || report?.updatedAt;
     const sameRevision=observation && observation===(previous?.advanceReport?.dataAsOf || previous?.advanceReport?.updatedAt) && !previous?.advanceReportUnavailable && !previous?.advanceDayReportsUnavailable;
     const retained=new Map((previous?.advanceDayReports || []).filter(day=>!day.missingSections?.length && Date.now()-Date.parse(day.importedAt)<(day.showDate<today?24:1)*60*60_000).map(day=>[day.sourceUrl,day]));
     const failures=[];
     const days=await Promise.all(linked.map(async link=>{if(sameRevision && retained.has(link))return retained.get(link);try{
      const cached=reports?.get(link,movie.source);if(cached)return cached;
      const invalid=reports?.failure(link,movie.source);if(invalid)throw invalid;
      let day;try{day=parseAdvanceReport(await page(link,dayDeadline,true),link,new Date().toISOString(),movie.source);}catch(error){if(!error.httpStatus && !/timeout|queue|unavailable/i.test(error.code||error.message))reports?.reject(link,movie.source,error);throw error;}
      reports?.put(link,movie.source,day);
      const old=previous?.advanceDayReports?.find(report=>report.sourceUrl===link);
      if(old && day.missingSections?.some(key=>old[key]?.length)){failures.push({stage:'validate',code:'missing_expected_data',httpStatus:null,sourcePath:new URL(link).pathname,required:requiredDayReport(report,link,today,old)});return old;}
      return day;
     }catch(error){failures.push({...diagnostic(error,'parse'),sourcePath:new URL(link).pathname,required:requiredDayReport(report,link,today,previous?.advanceDayReports?.find(day=>day.sourceUrl===link))});return null;}}));
     refreshDiagnostics.days=failures.length ? {status:'failed',failures} : {status:linked.length?'validated':'not_published'};
     movie.advanceDayReports=days.filter(Boolean);
     movie.advanceDayReportsUnavailable=failures.length>0;
    }
    movie.source.lastDetailSuccessfulFetch=at;
   }
   if(movie.source.releaseDate<recent)return null;
   const collected=await collections;let collectionValidated=false;
   if(collected)try{movie=parseTrackerCollections(collected.html,collectionUrl,collected.at,movie);collectionValidated=true;}catch{/* An unpublished or mismatched collection page cannot supply figures. */}
   if(collectionUrl && movie.source.releaseDate<=today && (movie.source.advanceOnly || movie.source.collectionFromTracker))refreshDiagnostics.collections={status:collectionValidated?'validated':previous?.source.collectionFromTracker?'failed':'not_published',stage:'validate',code:collectionValidated?null:'collection_unavailable'};
   if(previous?.source.collectionFromTracker && !collectionValidated){
    // Retain last-good collections independently from fresh booking clocks.
    movie={...movie,source:{...previous.source,...movie.source,canonicalUrl:previous.source.canonicalUrl,sourceMovieId:previous.source.sourceMovieId,advanceOnly:false,collectionFromTracker:true,identityEvidence:previous.source.identityEvidence},records:[...previous.records.filter(row=>row.metric!=='advance_booking_gross'),...movie.records]};
   }
   const matched=await artwork;if(matched?.tmdbId)Object.assign(movie.source,matched);
   movie.refreshDiagnostics={...refreshDiagnostics,elapsedMs:Math.round(performance.now()-started)};
   return movie;
  }catch(error){
   const detail={...refreshDiagnostics,tracker:refreshDiagnostics.tracker.status==='pending'?failed(error,'parse'):refreshDiagnostics.tracker,elapsedMs:Math.round(performance.now()-started)};
   return previous ? {...previous,advanceUnavailable:true,refreshDiagnostics:detail} : null;
  }
 }));
 return {movies:movies.filter(Boolean),discoveryFailed};
}

// A prepared-read recovery should not depend on archive pagination, discovery,
// artwork or unrelated films. The importer merges these observations into the
// existing catalogue under the same lease and preserves every untouched movie.
export async function fetchBookingRecoveryCatalog(language,known,detailMovieId,fetcher=fetch,{force=false}={}) {
 const targets=known.filter(movie=>!isRamayanaIndia(movie) && (activeAdvance(movie) || movie.source.overseasBookingUrl) && (detailMovieId ? movie.source.id===detailMovieId
  : force || !freshAdvanceBookings(movie) || movie.advanceReport && (movie.advanceReportUnavailable || movie.advanceDayReportsUnavailable)));
 const advance=await fetchUpcomingMovies(language,targets.filter(movie=>!movie.source.overseasBookingUrl || movie.source.advanceBookingUrl),fetcher,{discover:false,matchArtwork:false,includeSeed:false,force});
 const overseas=language==='Hindi' && targets.some(movie=>movie.overseasAdvance || movie.source.overseasBookingUrl) ? await fetchOverseas(known,fetcher) : null;
 return overseas?attachOverseas({language,year:YEAR,lastSuccessfulFetch:new Date().toISOString(),movies:advance.movies},overseas):{language,year:YEAR,lastSuccessfulFetch:new Date().toISOString(),movies:advance.movies};
}

export function combineTrackedCatalog(catalog,advance,known=[]) {
 const movies=coalesceReleasedMovies(catalog.movies);
 for(const booking of advance.movies){
  const matches=movies.filter(movie=>movie.source.verifiedTitle===booking.source.verifiedTitle && movie.source.releaseYear===booking.source.releaseYear && (!movie.source.releaseDate || movie.source.releaseDate===booking.source.releaseDate));
  if(matches.length!==1){movies.push(booking);continue;}
  const listed=matches[0];const old=[...known,...upcomingMovies].find(movie=>movie.source.advanceBookingUrl===booking.source.advanceBookingUrl);
  const id=booking.source.releaseDate<=boxOfficeToday() && listed.source.sourceMovieId && listed.source.canonicalUrl.includes('/movie/') ? listed.source.id : old?.source.id || listed.source.id;
  // Keep a pre-release entry's route and booking identities when collection totals arrive.
  const source={...booking.source,...listed.source,id,...(old && old.source.id!==id ? {aliasIds:[...new Set([...(listed.source.aliasIds || []),old.source.id,...(old.source.aliasIds || [])])]} : {}),releaseDate:booking.source.releaseDate,advanceBookingUrl:booking.source.advanceBookingUrl,advanceFetchedAt:booking.source.advanceFetchedAt || listed.source.advanceFetchedAt || null,advanceUpdatedAt:booking.source.advanceUpdatedAt || listed.source.advanceUpdatedAt || null,sourceUpdatedAt:booking.source.sourceUpdatedAt || listed.source.sourceUpdatedAt || null,...(booking.source.advanceTrackingVerifiedAt?{advanceTrackingDisabled:booking.source.advanceTrackingDisabled,advanceAvailableLanguages:booking.source.advanceAvailableLanguages,advanceTrackingVerifiedAt:booking.source.advanceTrackingVerifiedAt}:{}),advanceOnly:false,collectionFromTracker:false,advanceRecordId:old?.source.advanceRecordId || old?.source.sourceMovieId || old?.source.id || listed.source.sourceMovieId || listed.source.id,availableLanguages:[...new Set([...listed.source.availableLanguages,...booking.source.availableLanguages])],filmeeMovieId:listed.source.filmeeMovieId || booking.source.filmeeMovieId,tmdbId:listed.source.tmdbId || booking.source.tmdbId,posterPath:listed.source.posterPath || booking.source.posterPath,lastDetailSuccessfulFetch:booking.source.lastDetailSuccessfulFetch};
  const records=[...listed.records.filter(record=>record.metric!=='advance_booking_gross').map(record=>({...record,movieId:id})),...booking.records.map(record=>record.metric==='advance_booking_gross' ? {...record,movieId:id,id:['sacnilk',source.advanceRecordId,record.collectionDate,'India',record.language,'advance_booking_gross','daily'].join('|')} : {...record,movieId:id})];
  movies[movies.indexOf(listed)]={...listed,...booking,source,records:mergeBoxOfficeRecords(records,id),advanceUnavailable:!!booking.advanceUnavailable};
 }
 return {...catalog,movies:coalesceReleasedMovies(movies),advanceDiscoveryFailed:advance.discoveryFailed};
}
export async function fetchTrackedCatalog(language,known=[],fetcher=fetch,{retryOnly=false,previousCatalog=null,batch=null,includeOverseas=true,useSharedReports=false}={}) {
 const attemptedAt=new Date().toISOString();
 const reuseListing=(retryOnly || batch?.index>0) && previousCatalog?.refreshSummary?.collections?.status==='validated' && Date.now()-Date.parse(previousCatalog.refreshSummary.attemptedAt)<10*60_000;
 const [listing,bookings,overseas]=await Promise.allSettled([reuseListing?Promise.resolve({...previousCatalog,movies:previousCatalog.movies.filter(movie=>!movie.source.advanceOnly)}):fetchLanguageCatalog(language,fetcher),fetchUpcomingMovies(language,known,fetcher,{retryOnly,discover:!retryOnly,batch,useSharedReports}),includeOverseas&&language==='Hindi'&&(!batch||batch.index===0)?fetchOverseas(known,fetcher):Promise.resolve(null)]);
 if(listing.status==='rejected' && bookings.status==='rejected')throw listing.reason;
 const catalog=listing.status==='fulfilled' ? listing.value : {language,year:YEAR,movies:known.filter(movie=>!movie.source.advanceOnly)};
 const advance=bookings.status==='fulfilled' ? bookings.value : {movies:known.filter(movie=>movie.source.advanceBookingUrl).map(movie=>({...movie,advanceUnavailable:true})),discoveryFailed:true};
 let result=combineTrackedCatalog(catalog,advance,known);
 if(overseas.status==='fulfilled'&&overseas.value)result=attachOverseas(result,overseas.value);
 if(batch)result.refreshBatch=batch;
 result.refreshSummary={attemptedAt,collections:listing.status==='fulfilled'?{status:'validated'}:{status:'failed',...diagnostic(listing.reason,'fetch')},bookings:bookings.status==='fulfilled'?{status:'checked'}:{status:'failed',...diagnostic(bookings.reason,'fetch')}};
 return result;
}
