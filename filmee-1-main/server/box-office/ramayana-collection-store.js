import {refreshBoundary,nextRefresh} from '../../utils/refreshSchedule.js';
import {randomUUID} from 'node:crypto';
import {RAMAYANA_INR_ID,isRamayanaIndia} from '../../utils/ramayanaAdvance.js';
import {hasPublishedCollections} from '../../utils/boxOfficeCatalogView.js';
import {mergeBoxOfficeRecords} from '../../utils/boxOfficeRelease.js';
import {applyImport} from './store.js';
import {fetchRamayanaCollections} from './ramayana-collections.js';
const path=`box_office_movies/${RAMAYANA_INR_ID}`;

/** Released-film checks use their own detail lease. A failed/oversized language
 * catalogue cannot block this independently scheduled movie refresh. */
export async function refreshRamayanaCollections(db,previous,{fetcher=fetch,clock=()=>new Date(),force=false,sourceReport=null}={}){
 const ref=db.doc(path),token=randomUUID(),now=+clock();let current=previous;
 const acquired=await db.runTransaction(async tx=>{
  const stored=(await tx.get(ref)).data();
  if(stored?.lease?.expiresAt>now)return false;
  if(stored?.source && isRamayanaIndia(stored))current=stored;
  if(!force && Date.parse(current.source.advanceCheckAt || '')>=+refreshBoundary(new Date(now)))return false;
  tx.set(ref,{...current,lease:{token,expiresAt:now+90000}});return true;
 });
 if(!acquired)return {status:'already_checked',movie:current,nextCheckAt:nextRefresh(new Date(now)).toISOString()};
 try{
  const checked=await fetchRamayanaCollections(current,{fetcher,clock,sourceReport});
  await db.runTransaction(async tx=>{
   const before=(await tx.get(ref)).data();if(before?.lease?.token!==token)throw new Error('Ramayana collection lease lost');
   // The reconciler returns one authoritative financial bundle. Generic
   // imports retain missing rows, which would resurrect a cumulative total
   // from the previously selected provider beside newer daily figures.
   const retained={...before,records:(before.records || []).filter(row=>row.metric==='advance_booking_gross')};
   const detail=applyImport(retained,checked,clock().toISOString());
   detail.records=mergeBoxOfficeRecords(detail.records,checked.source.id);
   if(Buffer.byteLength(JSON.stringify(detail))>900000)throw new Error('Ramayana collection detail exceeds safe document budget');
   tx.set(ref,detail);
   if(checked.source.advanceCheckStatus==='validated' && checked.source.tmdbId)tx.set(db.doc(`box_office_movie_matches/${checked.source.tmdbId}`),{sourceId:RAMAYANA_INR_ID});
  });
  return {status:checked.source.advanceCheckStatus==='validated'?'refreshed':'failed',movie:checked,nextCheckAt:checked.source.advanceNextCheckAt,...(checked.source.advanceCheckStatus==='failed'?{failure:checked.refreshDiagnostics.ramayana}:{})};
 }catch(error){
  await db.runTransaction(async tx=>{const stored=(await tx.get(ref)).data();if(stored?.lease?.token===token)tx.set(ref,{...stored,lease:null});});
  throw error;
 }
}

/** Prepared reads project the separate movie report without writing the catalogue. */
export async function withStoredRamayanaCollections(db,catalog){
 const detail=(await db.doc(path).get()).data();
 if(!isRamayanaIndia(detail) || detail.source.advanceOnly || !hasPublishedCollections(detail))return catalog;
 const old=catalog.movies.find(isRamayanaIndia);
 if(old && (old.source.canonicalUrl!==detail.source.canonicalUrl || old.source.releaseDate!==detail.source.releaseDate))return catalog;
 if(old && !old.source.advanceOnly && hasPublishedCollections(old) && Date.parse(old.source.lastSuccessfulFetch)>Date.parse(detail.source.lastSuccessfulFetch))return catalog;
 const {lease,history,advanceDayReports,...summary}=detail;
 const movie={...old,...summary,source:{...old?.source,...detail.source},records:detail.records.filter(row=>row.scope!=='daily' || row.metric==='advance_booking_gross'),storage:'firestore',independentCollections:true,stale:!!detail.stale || !!detail.advanceUnavailable || detail.source.advanceCheckStatus==='failed'};
 return {...catalog,movies:old?catalog.movies.map(item=>item===old?movie:item):[...catalog.movies,movie]};
}
