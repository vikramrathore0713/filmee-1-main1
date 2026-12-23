import {KING_LEGACY_TRACKER} from './king-tracker.js';
import {KING_INDIA_ID} from '../../utils/kingAdvance.js';
import {readKingIndia,trackingKingIndia} from './king-india.js';
import {KING_ID} from '../../utils/overseasAdvance.js';
import {readKingOverseas} from './king-overseas.js';
import {withStoredRamayanaCollections} from './ramayana-collection-store.js';
import {changedRecords} from '../collection/records.js';
import {sourceTransport} from '../collection/provider.js';
import {recordOutcome} from '../collection/runtime.js';
import {refreshResult} from './refresh-result.js';
import {diagnostic} from './source-request.js';
import {withStoredOverseas} from './overseas-pipeline.js';
import {withRamayanaSeed} from './ramayana-seed.js';
import {isRamayanaIndia,selectRamayanaAdvance} from '../../utils/ramayanaAdvance.js';
import {withOverseasSeed,attachOverseas,OVERSEAS_ID} from './boxoffy.js';
import {latestOverseasAdvance} from '../../utils/overseasAdvance.js';
import {pendingCollectionSlot,deferPendingCollections} from './pending-collections.js';
import {awaitingCollections,hasPublishedCollections,collectionRecord,collectionHeadline} from '../../utils/boxOfficeCatalogView.js';
import {boxOfficeToday,coalesceReleasedMovies,mergeBoxOfficeRecords} from '../../utils/boxOfficeRelease.js';
import {mergeReleasedCollections,sameRelease} from './released-collections.js';
import {upgradedSource,upgradeCatalogMatches} from './match-metadata.js';
import {refreshDetail} from './detail-refresh.js';
import {randomUUID} from 'node:crypto';
import snapshot from './catalog-snapshot.json' with {type:'json'};
import {applyImport,failureState} from './store.js';
import {LANGUAGES} from './catalog-source.js';
import {fetchTrackedCatalog,withUpcomingSeed,upcomingMovies,registerAdvanceMovie} from './upcoming-source.js';
import {compactReport,newestReport,reportUrl} from './advance-report.js';
import {activeAdvance,advanceFetchTime,compareAdvanceObservations,freshAdvanceBookings} from './advance-observation.js';
const isRamayanaAdvance=movie=>isRamayanaIndia(movie) && movie.source.advanceOnly;
const refFor=(db,language)=>db.doc(`box_office_catalog/${language.toLowerCase()}-2026`);
export function compactCatalog(catalog){return {...catalog,movies:catalog.movies.map(movie=>{
 const {advanceDayReports,collectionInsights,...rest}=movie;
 // Full collection histories live in box_office_movies. Copying every daily
 // row into each language catalogue would grow its single document unbounded.
 const summary={...rest,records:movie.records.filter(row=>row.scope!=='daily'||row.metric==='advance_booking_gross')};
 return movie.advanceReport ? {...summary,advanceReport:compactReport(movie.advanceReport)} : summary;
})};}
export function mergeCatalog(previous,incoming,now){
 const before=new Map((previous?.movies || []).map(m=>[m.source.id,m]));
 const movies=incoming.movies.map(candidate=>{const old=before.get(candidate.source.id);
  // Archive placeholders and late pre-release observations cannot erase a
  // verified release report while its dedicated collector is unavailable.
  if(old && isRamayanaIndia(old) && !old.source.advanceOnly && hasPublishedCollections(old) && !hasPublishedCollections(candidate)
     && old.source.canonicalUrl===candidate.source.canonicalUrl && (!candidate.source.releaseDate || old.source.releaseDate===candidate.source.releaseDate)){
   const fields=['advanceOnly','sourceName','collectionSourceUrl','collectionsUpdatedAt','sourceUpdatedAt','lastSuccessfulFetch','lastDetailSuccessfulFetch'];
   candidate={...candidate,source:{...candidate.source,...Object.fromEntries(fields.filter(key=>Object.hasOwn(old.source,key)).map(key=>[key,old.source[key]]))},
    records:[...candidate.records.filter(row=>!collectionRecord(row)),...old.records.filter(collectionRecord)],stale:true};
  }
  const selected=isRamayanaAdvance(candidate) && !candidate.advanceUnavailable ? selectRamayanaAdvance(old,[candidate]) : null;
  const m=selected===old && old ? {...old,source:{...old.source,...Object.fromEntries(['advanceCheckAt','advanceNextCheckAt','advanceCheckStatus'].filter(key=>candidate.source[key]!==undefined).map(key=>[key,candidate.source[key]]))},...(candidate.refreshDiagnostics?{refreshDiagnostics:candidate.refreshDiagnostics}:{})} : candidate;if(m.advanceUnavailable && old?.source.advanceOnly && m.source.advanceOnly)return {...old,advanceUnavailable:true,...(isRamayanaIndia(m)?{source:{...old.source,advanceCheckAt:m.source.advanceCheckAt,advanceNextCheckAt:m.source.advanceNextCheckAt,advanceCheckStatus:m.source.advanceCheckStatus}}:{}),...(m.refreshDiagnostics?{refreshDiagnostics:m.refreshDiagnostics}:{})};
  const olderBookings=old?.records.some(record=>record.metric==='advance_booking_gross') && m.records.some(record=>record.metric==='advance_booking_gross') && m.source.advanceBookingUrl===old.source.advanceBookingUrl && compareAdvanceObservations(m,old)<0;
  const retained=(m.advanceUnavailable || olderBookings) && old ? {...m,records:m.records.filter(record=>record.metric!=='advance_booking_gross')} : m;const replaced=isRamayanaAdvance(m) && !!m.source.advanceBookingUrl && !m.advanceUnavailable;const base=replaced && old?{...old,records:old.records.filter(row=>row.metric!=='advance_booking_gross'),advanceHeadline:null}:old;const merged=applyImport(base,retained,now);if(isRamayanaIndia(m) && !m.source.advanceOnly)merged.records=mergeBoxOfficeRecords(merged.records,m.source.id);merged.history=merged.history.filter(change=>change.oldAmount!==null).slice(-5);merged.source={...old?.source,...m.source,availableLanguages:[...new Set([...(old?.source.availableLanguages||[]),...m.source.availableLanguages])],releaseDate:m.source.releaseDate||old?.source.releaseDate||null,filmeeMovieId:old?.source.filmeeMovieId||m.source.filmeeMovieId,tmdbId:old?.source.tmdbId||m.source.tmdbId,posterPath:old?.source.posterPath||m.source.posterPath,lastDetailSuccessfulFetch:m.source.lastDetailSuccessfulFetch||old?.source.lastDetailSuccessfulFetch||null,lastDetailAttemptAt:m.source.lastDetailAttemptAt||old?.source.lastDetailAttemptAt||null};
  if(isRamayanaIndia(m) && !m.source.advanceOnly && collectionHeadline(m)?.sourceUrl)merged.source.collectionSourceUrl=collectionHeadline(m).sourceUrl;
  const overseas=latestOverseasAdvance(old?.overseasAdvance,m.overseasAdvance);if(overseas)merged.overseasAdvance=overseas;
  if(overseas && overseas===old?.overseasAdvance &&
     Date.parse(m.overseasRefresh?.attemptedAt || m.overseasAdvance?.fetchedAt || '')<Date.parse(overseas.fetchedAt)){
    // A scheduled import can finish after a newer explicit overseas refresh.
    // Retain that newer observation's success state along with its figures.
    merged.overseasAdvanceUnavailable=!!old.overseasAdvanceUnavailable;
    if(old.overseasRefresh)merged.overseasRefresh=old.overseasRefresh;
  }
  const headline=newestReport(m.advanceHeadline,...(isRamayanaAdvance(m)?[]:[old?.advanceHeadline]));if(headline)merged.advanceHeadline=headline;else if(replaced)delete merged.advanceHeadline;
  if(olderBookings){
   merged.source.advanceFetchedAt=old.source.advanceFetchedAt || null;merged.source.advanceUpdatedAt=old.source.advanceUpdatedAt || null;
  }
  if(headline===old?.advanceHeadline && headline && (Date.parse(headline.dataAsOf)||0)>(Date.parse(m.source.sourceUpdatedAt || m.advanceReport?.dataAsOf || '')||0)){
   merged.records=[...merged.records.filter(record=>record.metric!=='advance_booking_gross'),...old.records.filter(record=>record.metric==='advance_booking_gross')];merged.source.sourceUpdatedAt=headline.dataAsOf;
  }
  return merged;});
 // Retain previously verified 2026 entries if the source removes an archive row.
 for(const old of before.values())if(!movies.some(m=>m.source.id===old.source.id))movies.push(old);
 const overseas=movies.find(movie=>movie.source.id===OVERSEAS_ID);
 return {...previous,...incoming,movies:coalesceReleasedMovies(overseas?attachOverseas({movies},overseas).movies:movies),lastCheckedAt:now,lastFailure:null,failureCount:0,nextAttemptAt:null,lease:null};
}
async function joinReleasedCatalog(db,catalog,language){
 const pending=catalog.movies.filter(movie=>(movie.source.advanceOnly || !movie.source.sourceMovieId && movie.source.advanceBookingUrl) && movie.source.releaseDate<=boxOfficeToday());
 if(!pending.length)return catalog;
 // Runtime discoveries must not depend on the checked-in seed knowing a film.
 const languages=LANGUAGES.filter(other=>other!==language);
 if(!languages.length)return catalog;
 const counterparts=(await Promise.all(languages.map(async other=>{try{return db ? (await refFor(db,other).get()).data()?.movies || [] : snapshot.catalogs[other].movies;}catch{return [];}}))).flat();
 return {...catalog,movies:await Promise.all(catalog.movies.map(async movie=>{
  if(!pending.includes(movie))return movie;
  const identities=new Map();
  for(const other of counterparts.filter(other=>!other.source.advanceOnly && other.source.sourceMovieId && sameRelease(movie.source,other.source))){
   const key=JSON.stringify([other.source.sourceMovieId,other.source.canonicalUrl]),old=identities.get(key);
   if(!old || (Date.parse(other.source.lastSuccessfulFetch)||0)>(Date.parse(old.source.lastSuccessfulFetch)||0))identities.set(key,other);
  }
  const matches=[...identities.values()];if(matches.length!==1)return movie;
  let collection=matches[0];let detail=snapshot.details[collection.source.id];
  if(db)try{detail=(await db.doc(`box_office_movies/${collection.source.id}`).get()).data() || detail;}catch{/* Prepared catalogue totals remain available without detail storage. */}
  if(detail?.source && sameRelease(collection.source,detail.source) && detail.source.canonicalUrl===collection.source.canonicalUrl){
   const records=new Map((detail.records || []).filter(row=>row.metric!=='advance_booking_gross').map(row=>[row.id,row]));
   for(const row of collection.records){const previous=records.get(row.id);if(!previous || (Date.parse(row.importedAt)||0)>=(Date.parse(previous.importedAt)||0))records.set(row.id,row);}
   collection={...collection,source:{...detail.source,...collection.source,identityEvidence:collection.source.identityEvidence || detail.source.identityEvidence},records:[...records.values()]};
  }
  const joined=mergeReleasedCollections(movie,collection);
  if(joined!==movie)return joined;
  // Legacy tracker slugs can retain an obsolete year after the verified release
  // date changes. Exact release identity can still resolve to one current film.
  const unified=coalesceReleasedMovies([collection,movie]);
  return unified.length===1 ? unified[0] : movie;
 }))};
}
export async function readCatalog(db,language,options={}){
 if(language!=='Hindi')return baseCatalog(db,language,options);
 const [catalog,overseas,india]=await Promise.all([
  baseCatalog(db,language,options),readKingOverseas(db),trackingKingIndia()?readKingIndia(db):null
 ]);
 const movies=catalog.movies.filter(m=>m.source.id!==KING_ID && (!india ||
  m.source.id!==KING_INDIA_ID && (!m.source.advanceOnly || ![KING_LEGACY_TRACKER,india.source.advanceBookingUrl].includes(m.source.advanceBookingUrl))));
 return {...catalog,movies:[...movies,overseas,...(india?[india]:[])]};
}
async function baseCatalog(db,language,{readOnly=false}={}){
 if(!LANGUAGES.includes(language))throw new Error('Unsupported language');
 const registered=(catalog,persisted=[])=>({...catalog,movies:catalog.movies.map(movie=>{
  const prepared=registerAdvanceMovie(movie,snapshot.details[movie.source.id]);const stored=persisted.find(item=>item.source.id===prepared.source.id);
  return prepared.advanceReport ? {...prepared,advanceReportStorage:stored?.advanceReport===prepared.advanceReport?'firestore':'verified-snapshot'} : prepared;
 })});
 const complete=catalog=>{const withOverseas=withOverseasSeed(withRamayanaSeed(catalog,language),language);return {...withOverseas,movies:coalesceReleasedMovies(withOverseas.movies)};};
 const seed=snapshot.catalogs[language];if(!db)return {...complete(await joinReleasedCatalog(null,registered(withUpcomingSeed(seed,language)),language)),storage:'verified-snapshot'};
 const ref=refFor(db,language);let stored=(await ref.get()).data();
 if(language==='Hindi' && stored?.movies)stored=await withStoredRamayanaCollections(db,await withStoredOverseas(db,stored));
 if(!stored?.movies)stored=readOnly ? seed : await db.runTransaction(async tx=>{const old=(await tx.get(ref)).data();if(old?.movies||old?.lease)return old;tx.set(ref,seed);return seed;});
 if(readOnly)return {...complete(await joinReleasedCatalog(db,registered(withUpcomingSeed(upgradeCatalogMatches(stored,seed),language),stored.movies),language)),storage:'firestore'};
 if(stored?.movies && !stored.lease && upgradeCatalogMatches(stored,seed)!==stored)stored=await db.runTransaction(async tx=>{const current=(await tx.get(ref)).data();if(!current?.movies || current.lease)return current;const next=upgradeCatalogMatches(current,seed);if(next!==current)tx.set(ref,next);return next;});
 return {...complete(registered(withUpcomingSeed(stored,language),stored.movies)),storage:'firestore'};
}
// A single-film read must not wait for unrelated language catalogues.
function standaloneReport(db,id){
 if(id===KING_ID)return readKingOverseas(db);
 if(id===KING_INDIA_ID && trackingKingIndia())return readKingIndia(db);
}
export async function readMovie(db,id,language,{readOnly=false}={}){
 if(language==='Hindi'){
  const report=standaloneReport(db,id);
  if(report)return report;
 }
 const catalog=await readCatalog(db,language,{readOnly});
 const summary=catalog.movies?.find(m=>m.source.id===id || m.source.aliasIds?.includes(id)) || Object.values(snapshot.catalogs).flatMap(c=>c.movies).find(m=>m.source.id===id);
 const resolvedId=summary?.source.id || id;
 const seed=snapshot.details[resolvedId] || upcomingMovies.find(movie=>movie.source.id===resolvedId);
 const [storedReports,storedDetail]=await Promise.all([
  db ? db.doc(`box_office_advance_reports/${resolvedId}`).get().then(doc=>doc.data()) : null,
  db ? db.doc(`box_office_movies/${resolvedId}`).get().then(doc=>doc.data()) : seed,
 ]);
 if(!summary&&!seed)return null;
 let detail=storedDetail;
 if(db && !detail?.source && snapshot.details[resolvedId])detail=readOnly ? seed : await db.runTransaction(async tx=>{const ref=db.doc(`box_office_movies/${resolvedId}`);const old=(await tx.get(ref)).data();if(old?.source||old?.lease)return old;tx.set(ref,seed);return seed;});
 if(detail?.source && seed?.source && upgradedSource(detail.source,seed.source)!==detail.source){
  if(readOnly)detail={...detail,source:upgradedSource(detail.source,seed.source)};
  else if(db){const ref=db.doc(`box_office_movies/${resolvedId}`);detail=await db.runTransaction(async tx=>{const current=(await tx.get(ref)).data();if(!current?.source || current.lease)return current;const source=upgradedSource(current.source,seed.source);const next=source===current.source?current:{...current,source};if(next!==current)tx.set(ref,next);return next;});}
 }
 const data=detail||summary||seed;const replaced=isRamayanaAdvance(summary) && !!summary.source.advanceBookingUrl;const records=new Map((data.records||[]).filter(row=>!replaced || row.metric!=='advance_booking_gross').map(r=>[r.id,r]));for(const r of summary?.records||[])records.set(r.id,r);
 const transitioned=summary?.source.aliasIds?.includes(id) || data.source.advanceOnly && summary?.source.advanceOnly===false && data.source.id===summary.source.id && data.source.advanceBookingUrl===summary.source.advanceBookingUrl;
 const displaySource={...(replaced?summary.source:transitioned ? {...data.source,...summary.source} : upgradedSource(data.source,summary?.source)),...(summary?.source.advanceBookingUrl ? {advanceBookingUrl:summary.source.advanceBookingUrl,advanceOnly:summary.source.advanceOnly,...(summary.source.advanceTrackingVerifiedAt?{advanceTrackingDisabled:summary.source.advanceTrackingDisabled,advanceAvailableLanguages:summary.source.advanceAvailableLanguages,advanceTrackingVerifiedAt:summary.source.advanceTrackingVerifiedAt}:{}),advanceFetchedAt:summary.source.advanceFetchedAt || data.source.advanceFetchedAt,advanceUpdatedAt:summary.source.advanceUpdatedAt || data.source.advanceUpdatedAt} : {})};
 const sameTracker=report=>!displaySource.advanceBookingUrl || !!reportUrl(report?.sourceUrl,displaySource.advanceBookingUrl) && (!replaced || report.period==='day' && report.showDate===displaySource.releaseDate && report.sourceUrl===summary.advanceReport?.sourceUrl);
 const advanceReport=newestReport(...[storedReports?.advanceReport,detail?.advanceReport,summary?.advanceReport?.dates ? summary.advanceReport : null,seed?.advanceReport].filter(report=>report && sameTracker(report)));
 const reportStored=!!db && !!advanceReport && (advanceReport===storedReports?.advanceReport || advanceReport===storedDetail?.advanceReport || advanceReport===summary?.advanceReport && summary.advanceReportStorage==='firestore');
 const availableDays=storedReports?.advanceDayReports || detail?.advanceDayReports || seed?.advanceDayReports || [];
 const daysStored=!!db && (availableDays===storedReports?.advanceDayReports || availableDays===storedDetail?.advanceDayReports);
 const advanceDayReports=replaced?[]:availableDays.filter(sameTracker);
 const advanceHeadline=replaced ? summary.advanceHeadline : newestReport(storedReports?.advanceHeadline,detail?.advanceHeadline,summary?.advanceHeadline,seed?.advanceHeadline);
 const bookingView=displaySource.advanceOnly || displaySource.releaseDate>boxOfficeToday();
 const unrelatedDetailFailure=bookingView && !summary?.advanceUnavailable && freshAdvanceBookings({source:displaySource,records:[...records.values()]});
 return {...data,...(summary?.overseasAdvance?{overseasAdvance:summary.overseasAdvance,overseasAdvanceUnavailable:!!summary.overseasAdvanceUnavailable}:{}),records:[...records.values()],...(advanceHeadline ? {advanceHeadline} : replaced?{advanceHeadline:undefined}:{}),...(advanceReport ? {advanceReport,advanceDayReports,advanceReportStorage:reportStored?'firestore':'verified-snapshot',advanceDayReportsStorage:daysStored?'firestore':'verified-snapshot'} : replaced?{advanceReport:summary.advanceReport,advanceDayReports:[]}:{}),advanceReportUnavailable:!!summary?.advanceReportUnavailable || !!(advanceReport && summary?.advanceReport && newestReport(advanceReport,summary.advanceReport)!==advanceReport),advanceDayReportsUnavailable:!!summary?.advanceDayReportsUnavailable,source:{...displaySource,lastSuccessfulFetch:summary?.source.lastSuccessfulFetch||data.source.lastSuccessfulFetch,lastDetailSuccessfulFetch:detail?.source.lastDetailSuccessfulFetch||summary?.source.lastDetailSuccessfulFetch||null,sourceUpdatedAt:bookingView && advanceHeadline && (Date.parse(advanceHeadline.dataAsOf)||0)>(Date.parse(advanceReport?.dataAsOf || advanceReport?.updatedAt || '')||0) ? advanceHeadline.dataAsOf : displaySource.sourceUpdatedAt},lastCheckedAt:catalog.lastCheckedAt,storage:catalog.storage,stale:!summary?.independentCollections && !!catalog.lastFailure||!!detail?.lastFailure && !unrelatedDetailFailure||!!summary?.advanceUnavailable,refreshStatus:catalog.lastScheduledImportAt?'hourly':'pending'};
}
/** Cached public aggregate; reads prepared records and never starts a producer. */
export async function readAllReleases(db,{movie}={}){
 const single=standaloneReport(db,movie);
 if(single)return single;
 const reads=new Map();
 // Cross-language reconciliation shares document reads within this request.
 const reader=db ? {doc:path=>({get:()=>{if(!reads.has(path))reads.set(path,db.doc(path).get());return reads.get(path);}})} : null;
 const results=await Promise.allSettled(LANGUAGES.map(async language=>({language,...await readCatalog(reader,language,{readOnly:true})})));
 const catalogs=results.filter(result=>result.status==='fulfilled').map(result=>result.value);
 if(!catalogs.length)throw new Error('Prepared catalogues unavailable');
 const byId=new Map();
 const prepared=catalogs.flatMap(catalog=>catalog.movies.map(item=>({...item,storage:item.storage || catalog.storage,stale:!!item.stale || !item.independentCollections && !!catalog.lastFailure,refreshStatus:catalog.lastScheduledImportAt?'hourly':'pending'})));
 const overseas=prepared.find(movie=>movie.source.id===OVERSEAS_ID);
 for(const item of coalesceReleasedMovies(overseas?attachOverseas({movies:prepared},overseas).movies:prepared)){
  const old=byId.get(item.source.id);
  if(!old){byId.set(item.source.id,item);continue;}
  // These are repeated observations of one source, not extra collections to add.
  if(old.source.canonicalUrl!==item.source.canonicalUrl || old.source.releaseDate!==item.source.releaseDate)continue;
  const newer=(Date.parse(item.source.lastSuccessfulFetch)||0)>(Date.parse(old.source.lastSuccessfulFetch)||0);
  const main=newer?item:old,other=newer?old:item;
  const report=newestReport(item.advanceReport,old.advanceReport),headline=newestReport(item.advanceHeadline,old.advanceHeadline);
  const overseas=latestOverseasAdvance(other.overseasAdvance,main.overseasAdvance);
  byId.set(item.source.id,{...other,...main,...(overseas?{overseasAdvance:overseas}:{}),source:{...other.source,...main.source,availableLanguages:[...new Set([...(old.source.availableLanguages || []),...(item.source.availableLanguages || [])])],aliasIds:[...new Set([...(old.source.aliasIds || []),...(item.source.aliasIds || [])])]},records:mergeBoxOfficeRecords([...old.records,...item.records],item.source.id),...(report?{advanceReport:report}:{}),...(headline?{advanceHeadline:headline}:{})});
 }
 const movies=[...byId.values()];
 if(movie){
  const summary=movies.find(item=>item.source.id===movie || item.source.aliasIds?.includes(movie));if(!summary)return null;
  const owner=catalogs.find(catalog=>catalog.movies.some(item=>item.source.id===summary.source.id)) || catalogs.find(catalog=>catalog.movies.some(item=>item.source.id===movie || item.source.aliasIds?.includes(movie)));
  const detail=await readMovie(reader,summary.source.id,owner.language,{readOnly:true});
  return detail ? {...detail,...(summary.overseasAdvance?{overseasAdvance:summary.overseasAdvance,overseasAdvanceUnavailable:!!summary.overseasAdvanceUnavailable}:{}),source:{...detail.source,...(summary.source.overseasBookingUrl?{overseasBookingUrl:summary.source.overseasBookingUrl}:{}),aliasIds:summary.source.aliasIds || []},records:mergeBoxOfficeRecords([...detail.records,...summary.records],summary.source.id)} : summary;
 }
 const latest=field=>catalogs.map(catalog=>catalog[field]).filter(value=>Number.isFinite(Date.parse(value))).sort().at(-1) || null;
 return {language:'All',year:2026,movies,storage:'prepared-catalogues',lastSuccessfulFetch:latest('lastSuccessfulFetch'),lastScheduledImportAt:catalogs.every(catalog=>catalog.lastScheduledImportAt)?latest('lastScheduledImportAt'):null,lastFailure:catalogs.length!==LANGUAGES.length || catalogs.some(catalog=>catalog.lastFailure)};
}
export async function matchedSource(tmdb,db){if(!/^\d+$/.test(String(tmdb)))return null;if(String(tmdb)==='1145110'&&boxOfficeToday()<'2026-12-24')return KING_ID;if(String(tmdb)==='656908'){const catalog=await readCatalog(db,'Hindi',{readOnly:true});return catalog.movies.find(movie=>movie.source.id===OVERSEAS_ID)?.source.id || OVERSEAS_ID;}const seed=[...Object.values(snapshot.details),...upcomingMovies].find(m=>String(m.source.tmdbId)===String(tmdb))?.source.id;if(seed)return seed;return db ? (await db.doc(`box_office_movie_matches/${tmdb}`).get()).data()?.sourceId || null : null;}
export async function hydrateAdvanceReports(db,movies){
 return Promise.all(movies.map(async movie=>{
  if(!activeAdvance(movie) || movie.advanceReport?.dates && movie.advanceDayReports)return movie;
  const saved=(await db.doc(`box_office_advance_reports/${movie.source.id}`).get()).data();
  if(!saved?.advanceReport)return movie;
  return {...movie,advanceReport:newestReport(saved.advanceReport,movie.advanceReport),advanceDayReports:saved.advanceDayReports || []};
 }));
}
export async function ingestCatalog(db,language,scheduled=false,fetchCatalog=fetchTrackedCatalog,refresh=refreshDetail,{retryFailedImport=false,onlyIfOverdue=false,detailMovieId,batch=null,preserveCatalogStatus=false,retryCount=0}={}){
 const started=Date.now();
 const ref=refFor(db,language),token=randomUUID(),now=new Date().toISOString();
 const acquired=await db.runTransaction(async tx=>{
  const old=(await tx.get(ref)).data()||snapshot.catalogs[language];
  const blocked=old.lease?.expiresAt>Date.now()||old.nextAttemptAt>now && !retryFailedImport;
  // Public recovery rechecks authoritative storage in the same transaction as
  // the import lease. A stale edge response cannot cause repeated imports.
  if(onlyIfOverdue){
   const tracked=old.movies.filter(movie=>!isRamayanaIndia(movie) && activeAdvance(movie));
   const detail=tracked.find(movie=>movie.source.id===detailMovieId);
   const retryDetail=detail?.advanceReport && (detail.advanceReportUnavailable || detail.advanceDayReportsUnavailable)
    && Date.now()-(advanceFetchTime(detail) || Date.parse(detail.advanceReport.importedAt || '') || 0)>=5*60_000;
   if(blocked || !retryDetail && !tracked.some(movie=>!freshAdvanceBookings(movie)))return false;
  }else if(blocked){
   const overlap=old.lease?.expiresAt>Date.now();
   throw Object.assign(new Error('Import locked or backing off'),{code:overlap?'import_overlap':'import_cooldown',stage:'lease',retryAfterMs:Math.max(0,(overlap?old.lease.expiresAt:Date.parse(old.nextAttemptAt))-Date.now())});
  }
  tx.set(ref,{...old,lease:{token,expiresAt:Date.now()+120000}});return true;
 });
 if(!acquired)return null;
 try{const previous=(await ref.get()).data();let known=coalesceReleasedMovies(previous?.movies || []).map(movie=>registerAdvanceMovie(movie,snapshot.details[movie.source.id]));if(fetchCatalog===fetchTrackedCatalog)known=await hydrateAdvanceReports(db,known);const transport=sourceTransport(db,fetch);let incoming=await fetchCatalog(language,known,...(fetchCatalog===fetchTrackedCatalog?[transport,{retryOnly:retryFailedImport,previousCatalog:previous,batch,includeOverseas:false,useSharedReports:scheduled}]:[]));
 // Pending zero-collection films are eligible twice daily, or on an explicit
 // manual refresh (which uses scheduled=false). Booking refreshes stay hourly.
 const pendingSlot=pendingCollectionSlot();
 const checkPending=!scheduled || previous?.pendingCollectionsCheckSlot!==pendingSlot && !(batch?.index>0);
 if(scheduled && !checkPending)incoming=deferPendingCollections(previous,incoming);
 if(scheduled && checkPending && incoming.refreshSummary?.collections?.status==='validated')incoming.pendingCollectionsCheckSlot=pendingSlot;
 // Rotate three detail pages per language, prioritising new / recently released
 // films. Detail freshness is explicitly separate from hourly headline totals.
 const enriched=mergeCatalog(previous,incoming,new Date().toISOString());
 const today=boxOfficeToday();
 const candidates=enriched.movies.filter(movie=>!isRamayanaIndia(movie) && !awaitingCollections(movie) && !movie.source.advanceOnly && !(movie.source.advanceBookingUrl && movie.source.releaseDate>today)
  && (!retryFailedImport || movie.detailRefresh?.status==='failed' && Date.now()-Date.parse(movie.detailRefresh.attemptedAt)<10*60_000)).sort((a,b)=>{
  const rank=m=>previous?.movies?.some(old=>old.source.id===m.source.id && old.source.advanceOnly && !m.source.advanceOnly) ? -1 : !m.source.lastDetailAttemptAt && !m.source.lastDetailSuccessfulFetch ? 0 : m.source.releaseDate>=new Date(Date.now()-30*86400000).toISOString().slice(0,10) ? 1 : 2;
  return rank(a)-rank(b)||String(a.source.lastDetailAttemptAt||a.source.lastDetailSuccessfulFetch||'').localeCompare(String(b.source.lastDetailAttemptAt||b.source.lastDetailSuccessfulFetch||''));
 }).slice(0,batch?.index>0?0:3);
 const refreshed=await Promise.all(candidates.map(m=>refresh(db,m)));
 for(const detail of refreshed)if(detail){
  const source=detail.source || detail;const m=incoming.movies.find(movie=>movie.source.id===source.id);if(!m)continue;
  const current=m.source;const bookings=(detail.records || []).filter(row=>row.metric==='advance_booking_gross');
  if(detail.detailRefresh)m.detailRefresh=detail.detailRefresh;
  if(detail.detailRefresh?.status==='validated'&&detail.records?.some(r=>r.metric!=='advance_booking_gross')){
   m.records=[...detail.records.filter(r=>r.metric!=='advance_booking_gross'),...m.records.filter(r=>r.metric==='advance_booking_gross')];
   if(detail.collectionInsights)m.collectionInsights=detail.collectionInsights;
  }
  const freshBookings=bookings.length>0 && compareAdvanceObservations(detail,m)>=0;
  m.source={...source,lastSuccessfulFetch:current.lastSuccessfulFetch,...(current.advanceFetchedAt && !freshBookings ? {advanceFetchedAt:current.advanceFetchedAt,advanceUpdatedAt:current.advanceUpdatedAt} : {})};
  // Newly discovered trackers must publish their verified rows with their
  // clocks in this import. Keep the independent listing's collection totals.
  if(freshBookings){m.records=[...m.records.filter(row=>row.metric!=='advance_booking_gross'),...bookings];m.advanceUnavailable=false;}
 }
if(scheduled && incoming.lastSuccessfulFetch)incoming.lastScheduledImportAt=incoming.lastSuccessfulFetch;
 await db.runTransaction(async tx=>{
  const old=(await tx.get(ref)).data();if(old?.lease?.token!==token)throw new Error('Lease lost');
  const reports=incoming.movies.filter(movie=>movie.advanceReport?.dates);
  const saved=await Promise.all(reports.map(movie=>tx.get(db.doc(`box_office_advance_reports/${movie.source.id}`))));
  const next=compactCatalog(mergeCatalog(old,incoming,new Date().toISOString()));
  if(preserveCatalogStatus)for(const key of ['lastCheckedAt','lastSuccessfulFetch','lastScheduledImportAt','lastFailure','failureCount','nextAttemptAt']){if(Object.hasOwn(old,key))next[key]=old[key];else delete next[key];}
  if(Buffer.byteLength(JSON.stringify(next))>900000)throw new Error('Catalog exceeds safe document budget');
  for(let index=0;index<reports.length;index++){
   const movie=reports[index];const savedBefore=saved[index].data();const before=isRamayanaAdvance(movie) && savedBefore?.advanceReport?.sourceUrl!==movie.advanceReport.sourceUrl?null:savedBefore;
   const summary=next.movies.find(item=>item.source.id===movie.source.id);
   // An absorbed legacy report cannot overwrite the canonical film's tracker.
   if(!summary)continue;
   if(isRamayanaAdvance(movie) && !movie.advanceUnavailable && selectRamayanaAdvance(summary,[movie])!==movie)continue;
   const lostSections=before?.advanceReport && movie.advanceReport.missingSections?.some(key=>before.advanceReport[key]?.length);
   const days=new Map((isRamayanaAdvance(movie)?[]:before?.advanceDayReports || []).map(report=>[report.sourceUrl,report]));
   for(const day of movie.advanceDayReports || []){
    const previous=days.get(day.sourceUrl);
    if(previous && day.missingSections?.some(key=>previous[key]?.length)){summary.advanceDayReportsUnavailable=true;movie.advanceDayReportsUnavailable=true;continue;}
    days.set(day.sourceUrl,newestReport(day,previous));
   }
   const headline=isRamayanaAdvance(movie)?movie.advanceHeadline || null:newestReport(movie.advanceHeadline,before?.advanceHeadline);
   const payload={advanceReport:lostSections ? before.advanceReport : newestReport(movie.advanceReport,before?.advanceReport),...(headline ? {advanceHeadline:headline} : {}),advanceDayReports:[...days.values()].sort((a,b)=>String(a.showDate).localeCompare(String(b.showDate))).slice(0,20)};
   summary.advanceReport=compactReport(payload.advanceReport);if(headline){summary.advanceHeadline=headline;if((Date.parse(headline.dataAsOf)||0)>(Date.parse(payload.advanceReport.dataAsOf || payload.advanceReport.updatedAt || '')||0))summary.source.sourceUpdatedAt=headline.dataAsOf;}
   if(lostSections){summary.advanceReportUnavailable=true;movie.advanceReportUnavailable=true;}
   if(Buffer.byteLength(JSON.stringify(payload))>900000)throw new Error('Advance reports exceed safe detail budget');
   tx.set(db.doc(`box_office_advance_reports/${movie.source.id}`),payload);
  }
  for(const movie of next.movies)if((movie.source.advanceBookingUrl || movie.source.overseasBookingUrl) && movie.source.tmdbId)tx.set(db.doc(`box_office_movie_matches/${movie.source.tmdbId}`),{sourceId:movie.source.id});tx.set(ref,next);
 });
 const result=refreshResult(incoming);
 const retrieved=incoming.movies.flatMap(m=>m.records).filter(row=>Date.parse(row.importedAt)>=Date.parse(result.attemptedAt));
 await recordOutcome(db,`box-office-${language.toLowerCase()}`,{status:result.status==='complete'&&result.detailsStatus==='complete'?'refreshed':'partial',failures:[...result.failures,...result.warnings.filter(w=>['report_sections','historical_reports'].includes(w.source))],attemptedAt:now,recordsRetrieved:retrieved.length,recordsUpdated:changedRecords(retrieved,previous.movies.flatMap(m=>m.records)),sourceName:'Sacnilk',recordsProcessed:incoming.movies.reduce((n,m)=>n+m.records.length,0),sourceResponseStatus:transport.metrics?.lastStatus??null,statusCounts:transport.metrics?.statusCounts||{},sourceTimestamp:incoming.movies.map(m=>m.source.sourceUpdatedAt).filter(Boolean).sort().at(-1)||null,durationMs:Date.now()-started,retryCount}).catch(()=>console.error(JSON.stringify({event:'collection_monitor_write_failed',pipeline:language})));
 return incoming;
 }catch(e){await db.runTransaction(async tx=>{const old=(await tx.get(ref)).data();if(old?.lease?.token===token)tx.set(ref,preserveCatalogStatus?{...old,lease:null}:failureState(old,new Date().toISOString(),String(e.message).slice(0,200)));});await recordOutcome(db,`box-office-${language.toLowerCase()}`,{status:'failed',failures:[diagnostic(e,'database')],durationMs:Date.now()-started,retryCount}).catch(()=>{});throw e;}
}
