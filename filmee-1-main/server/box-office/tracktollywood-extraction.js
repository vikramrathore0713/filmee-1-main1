import {RAMAYANA_INDIA_ADVANCE_URL} from '../../utils/ramayanaAdvance.js';
import {requestSource,SourceError} from './source-request.js';
const ENDPOINT='https://api.firecrawl.dev/v2/scrape';
/** Explicitly selected basic renderer for the single user-authorized source.
 * No automatic route switching after a denial, stealth proxy or TLS bypass. */
export async function extractRamayanaAdvancePage(fetcher=fetch,deadline=AbortSignal.timeout(35000)){
 const key=(process.env.FIRECRAWL_API_KEY || '').trim();
 if(!key)throw new SourceError('source_extractor_credentials_missing','extractor');
 const raw=await requestSource(ENDPOINT,{fetcher,deadline,timeoutMs:30000,maxBytes:3_000_000,options:{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},body:JSON.stringify({url:RAMAYANA_INDIA_ADVANCE_URL,formats:['html','rawHtml'],onlyMainContent:false,maxAge:0,proxy:'basic',skipTlsVerification:false,timeout:25000})}});
 const body=JSON.parse(raw),data=body.data;
 if(body.success!==true || data?.metadata?.statusCode!==200)throw new SourceError('source_extractor_page_unavailable','extractor',data?.metadata?.statusCode || null);
 if(data.metadata.sourceURL!==RAMAYANA_INDIA_ADVANCE_URL || (data.metadata.url || data.metadata.sourceURL)!==RAMAYANA_INDIA_ADVANCE_URL)throw new SourceError('source_extractor_source_mismatch','extractor');
 if(data.metadata.proxyUsed!=='basic')throw new SourceError('source_extractor_route_unexpected','extractor');
 const html=data.rawHtml || data.html;
 if(typeof html!=='string' || !html.trim() || html.length>2_000_000)throw new SourceError('source_extractor_response_invalid','extractor');
 return html;
}
