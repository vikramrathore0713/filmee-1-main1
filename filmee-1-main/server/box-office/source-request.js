/** Classified, bounded source transport; never log response bodies or credentials. */
import {sourceFailureContext} from '../collection/failure-context.js';
export class SourceError extends Error {
 constructor(code,stage='fetch',httpStatus=null){super(`Box office ${stage}: ${code}${httpStatus ? ` (HTTP ${httpStatus})` : ''}`);Object.assign(this,{code,stage,httpStatus});}
}
export function diagnostic(error,stage='parse') {
 const message=String(error?.message || '');
 const resolvedStage=error?.stage || (error instanceof SyntaxError || /layout|columns|schema|identity|pagination|listing cards|collection value|release year|Incomplete source/i.test(message)?'parse':stage);
 const httpStatus=error?.httpStatus || Number(message.match(/HTTP (\d{3})/)?.[1]) || null;
 const code=error?.code && /^source_|^http_|^parser_|^missing_|^database_|^import_/.test(error.code) ? error.code
  : /Timeout|Abort/.test(error?.name || '') || /deadline|timeout/i.test(message) ? 'http_timeout'
  : httpStatus===429 ? 'source_rate_limited' : [401,403].includes(httpStatus) ? 'source_access_restricted'
  : httpStatus===404 ? 'source_not_found' : httpStatus ? 'source_unavailable'
  : /locked|Lease lost/.test(message) ? 'import_overlap' : /backing off/.test(message) ? 'import_cooldown'
  : /FIREBASE|credential|configured/i.test(message) ? 'import_configuration'
  : error instanceof TypeError && stage==='fetch' ? 'source_unavailable'
  : resolvedStage==='database' ? 'database_import' : /unavailable|no labeled|missing|empty/i.test(message) ? 'missing_expected_data' : 'parser_changed';
 return {stage:resolvedStage,code,httpStatus,retryAfterMs:Number.isFinite(error?.retryAfterMs)?error.retryAfterMs:null,...sourceFailureContext(error)};
}
export async function requestSource(url,{fetcher=fetch,deadline=AbortSignal.timeout(30000),options={},maxBytes=2_000_000,validate=()=>{},timeoutMs=12000,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),random=Math.random}={}) {
 for(let attempt=0;attempt<2;attempt++){
  if(deadline.aborted)throw deadline.reason;
  const signal=AbortSignal.any([deadline,AbortSignal.timeout(timeoutMs)]);let retryAfter=0;
  try{
   const work=(async()=>{
    const response=await fetcher(url,{...options,signal});
    if(!response.ok){
     const value=response.headers?.get('retry-after');
     retryAfter=value ? Math.max(0,(/^\d+$/.test(value)?Number(value)*1000:Date.parse(value)-Date.now())) : 0;
     await response.body?.cancel().catch(()=>{});
     const error=new SourceError(response.status===429?'source_rate_limited':[401,403].includes(response.status)?'source_access_restricted':'source_unavailable','fetch',response.status);
     error.retryAfterMs=retryAfter;throw error;
    }
    const raw=await response.text();
    if(raw.length>maxBytes)throw new SourceError('source_response_too_large','validate');
    if(!raw.trim())throw new SourceError('missing_expected_data','validate');
    validate(raw);return raw;
   })();
   // Keep the body deadline even when a transport or test double ignores abort.
   let abort;const stopped=new Promise((_,reject)=>{abort=()=>reject(signal.reason);signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();});
   try{return await Promise.race([work,stopped]);}finally{signal.removeEventListener('abort',abort);}
  }catch(error){
   const info=diagnostic(error,'fetch');
   const transient=info.code==='http_timeout' || [408,500,502,503,504].includes(info.httpStatus) || error instanceof TypeError;
   if(attempt===1 || deadline.aborted || !transient || retryAfter>2000){
    if(error instanceof SourceError)throw error;
    throw Object.assign(new SourceError(info.code,info.stage,info.httpStatus),{retryAfterMs:info.retryAfterMs});
   }
   await sleep(Math.max(retryAfter,400*2**attempt+Math.floor(random()*200)));
   if(deadline.aborted)throw deadline.reason;
  }
 }
}
