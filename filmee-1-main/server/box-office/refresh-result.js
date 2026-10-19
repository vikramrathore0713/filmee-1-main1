import {isRamayanaIndia} from '../../utils/ramayanaAdvance.js';
import {activeAdvance,freshAdvanceBookings} from './advance-observation.js';
import {inAdvanceBatch} from './advance-batch.js';
/** A checked but unchanged source is valid; retained data after failure is not. */
export function refreshResult(catalog,{mode='import',now=Date.now()}={}){
 const failures=[],warnings=[];
 for(const [source,result] of Object.entries(catalog.refreshSummary || {})){
  if(result?.status==='failed')failures.push({source,stage:result.stage,code:result.code,httpStatus:result.httpStatus,retryAfterMs:result.retryAfterMs || null});
 }
 if(catalog.advanceDiscoveryFailed)warnings.push({source:'discovery',code:'source_discovery_unavailable'});
 for(const movie of catalog.movies){
  const source=movie.source,detail=movie.refreshDiagnostics;
  if(movie.overseasRefresh?.status==='failed' && (!catalog.refreshBatch || catalog.refreshBatch.index===0) && (!catalog.refreshSummary?.attemptedAt || movie.overseasRefresh.attemptedAt>=catalog.refreshSummary.attemptedAt))failures.push({movie:source.id,source:'overseas',stage:movie.overseasRefresh.stage || 'fetch',code:movie.overseasRefresh.code,httpStatus:movie.overseasRefresh.httpStatus || null,retryAfterMs:movie.overseasRefresh.retryAfterMs || null});
  if(movie.detailRefresh?.status==='failed' && (!catalog.refreshSummary?.attemptedAt || movie.detailRefresh.attemptedAt>=catalog.refreshSummary.attemptedAt))failures.push({movie:source.id,source:'collection_detail',...movie.detailRefresh});
  if(isRamayanaIndia(movie) || !inAdvanceBatch(movie,catalog.refreshBatch))continue;
  if(source.advanceTrackingDisabled){warnings.push({movie:source.id,source:'tracking',code:'language_not_available',availableLanguages:source.advanceAvailableLanguages});continue;}
  // Retained archive entries are not part of the current booking refresh.
  // Their old attempt diagnostics must not fail a later batch that reuses the
  // catalogue listing. Current collection-detail failures were checked above.
  if(!activeAdvance(movie,now))continue;
  if(detail?.report?.status==='partial')warnings.push({movie:source.id,source:'report_sections',...detail.report});
  if(activeAdvance(movie,now) && !freshAdvanceBookings(movie,now))failures.push({movie:source.id,source:'tracker',elapsedMs:detail?.elapsedMs ?? null,...(detail?.tracker || {}),stage:detail?.tracker?.stage || 'validate',code:detail?.tracker?.code || 'missing_expected_data'});
  // Missing articles that have never been published are expected. A known
  // report or linked date failing validation must remain visible as partial.
  for(const section of ['report','days','collections'])if(detail?.[section]?.status==='failed'){
   const outcome={movie:source.id,source:section,elapsedMs:detail.elapsedMs ?? null,...detail[section]};
   if(section==='days' && outcome.failures?.length){
    const historical=outcome.failures.filter(failure=>failure.required===false);
    if(historical.length)warnings.push({movie:source.id,source:'historical_reports',code:'historical_report_unavailable',failures:historical});
    const required=outcome.failures.filter(failure=>failure.required!==false);
    if(required.length)failures.push({...outcome,failures:required});
   }else failures.push(outcome);
  }
  if(movie.advanceReport && movie.advanceReportUnavailable && !['failed','not_published','partial'].includes(detail?.report?.status))failures.push({movie:source.id,source:'report',stage:'validate',code:'missing_expected_data'});
  if(movie.advanceDayReportsUnavailable && detail?.days?.status!=='failed')failures.push({movie:source.id,source:'days',stage:'validate',code:'missing_expected_data'});
 }
 return {mode,status:failures.length?'partial':'complete',detailsStatus:failures.some(failure=>['report','days','collection_detail'].includes(failure.source)) || warnings.some(warning=>['historical_reports','report_sections'].includes(warning.source))?'partial':'complete',attemptedAt:catalog.refreshSummary?.attemptedAt || new Date(now).toISOString(),importedAt:mode==='import'?catalog.lastSuccessfulFetch || null:null,movies:catalog.movies.length,...(catalog.refreshBatch?{batch:catalog.refreshBatch}:{}),failures:failures.slice(0,100),warnings:warnings.slice(0,30)};
}
