import {KING_ADVANCE_URL} from './king-tracker.js';
import {RAMAYANA_INDIA_ADVANCE_URL} from '../../utils/ramayanaAdvance.js';
import {requestSource,SourceError} from './source-request.js';
const ENDPOINT='https://api.firecrawl.dev/v2/scrape';
/** Explicit free/no-key basic route verified for the fixed public source.
 * Never attach account credentials, upgrade proxy routes or fall back to paid usage. */
export async function extractRamayanaAdvancePage(fetcher=fetch,deadline=AbortSignal.timeout(35000)){
 return extractPage(RAMAYANA_INDIA_ADVANCE_URL,fetcher,deadline);
}
export function extractKingAdvancePage(fetcher,deadline){
 return extractPage(KING_ADVANCE_URL,fetcher,deadline);
}
async function extractPage(url,fetcher,deadline){
 const raw=await requestSource(ENDPOINT,{fetcher,deadline,timeoutMs:30000,maxBytes:3_000_000,options:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,formats:['html','rawHtml'],onlyMainContent:false,maxAge:0,proxy:'basic',skipTlsVerification:false,timeout:25000})}});
 const body=JSON.parse(raw),data=body.data;
 if(body.success!==true || data?.metadata?.statusCode!==200)throw new SourceError('source_extractor_page_unavailable','extractor',data?.metadata?.statusCode || null);
 if(data.metadata.sourceURL!==url || (data.metadata.url || data.metadata.sourceURL)!==url)throw new SourceError('source_extractor_source_mismatch','extractor');
 if(data.metadata.proxyUsed!=='basic')throw new SourceError('source_extractor_route_unexpected','extractor');
 const html=data.rawHtml || data.html;
 if(typeof html!=='string' || !html.trim() || html.length>2_000_000)throw new SourceError('source_extractor_response_invalid','extractor');
 return html;
}
