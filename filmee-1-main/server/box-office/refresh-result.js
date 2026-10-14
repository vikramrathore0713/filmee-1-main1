import {activeAdvance,freshAdvanceBookings} from './advance-observation.js';
/** A checked but unchanged source is valid; retained data after failure is not. */
export function refreshResult(catalog,{mode='import',now=Date.now()}={}){
 const failures=[],warnings=[];
 for(const [source,result] of Object.entries(catalog.refreshSummary || {})){
  if(result?.status==='failed')failures.push({source,stage:result.stage,code:result.code,httpStatus:result.httpStatus,retryAfterMs:result.retryAfterMs || null});
 }
 if(catalog.advanceDiscoveryFailed)warnings.push({source:'discovery',code:'source_discovery_unavailable'});
 for(const movie of catalog.movies){
  const source=movie.source,detail=movie.refreshDiagnostics;
  if(movie.detailRefresh?.status==='failed' && (!catalog.refreshSummary?.attemptedAt || movie.detailRefresh.attemptedAt>=catalog.refreshSummary.attemptedAt))failures.push({movie:source.id,source:'collection_detail',...movie.detailRefresh});
  if(activeAdvance(movie,now) && !freshAdvanceBookings(movie,now))failures.push({movie:source.id,source:'tracker',elapsedMs:detail?.elapsedMs ?? null,...(detail?.tracker || {}),stage:detail?.tracker?.stage || 'validate',code:detail?.tracker?.code || 'missing_expected_data'});
  // Missing articles that have never been published are expected. A known
  // report or linked date failing validation must remain visible as partial.
  for(const section of ['report','days'])if(detail?.[section]?.status==='failed')failures.push({movie:source.id,source:section,elapsedMs:detail.elapsedMs ?? null,...detail[section]});
 }
 return {mode,status:failures.length?'partial':'complete',attemptedAt:catalog.refreshSummary?.attemptedAt || new Date(now).toISOString(),importedAt:mode==='import'?catalog.lastSuccessfulFetch || null:null,movies:catalog.movies.length,failures:failures.slice(0,100),warnings:warnings.slice(0,10)};
}
