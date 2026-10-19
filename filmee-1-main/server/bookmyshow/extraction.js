import {LookupError,stageError} from './errors.js';
import {bookMyShowMovieUrl} from '../../utils/bookMyShow.js';

const ENDPOINT='https://api.firecrawl.dev/v2/scrape';
const MAX_HTML=3_000_000;
const samePage=(a,b)=>{
    try{
        const first=new URL(a),second=new URL(b);
        return first.protocol==='https:' && first.hostname==='in.bookmyshow.com' && !first.username && !first.password && !first.port
            && first.origin===second.origin && first.pathname.toLowerCase()===second.pathname.toLowerCase() && !first.search && !first.hash;
    }catch{return false;}
};
const sameEvent=(a,b)=>{
    if(!bookMyShowMovieUrl(a) || !bookMyShowMovieUrl(b))return false;
    const first=new URL(a).pathname.split('/'),second=new URL(b).pathname.split('/');
    // BMS can canonicalize a catalogue slug. Keep the city and event fixed;
    // the extracted title/date/credits still independently verify the film.
    return first[2]===second[2] && first[4]===second[4];
};

/** Fresh HTML from a basic extraction route; every count still needs verification. */
export async function extractPublicPage(url,signal,fetcher=fetch){
    try{
        if(!samePage(url,url))throw new LookupError('extractor_source_invalid');
        const headers={'Content-Type':'application/json'};
        const key=(process.env.FIRECRAWL_API_KEY || '').trim();
        if(!key)throw new LookupError('extractor_credentials_missing');
        if(process.env.BMS_SOURCE_AUTHORIZED!=='true')throw new LookupError('source_authorization_missing');
        headers.Authorization=`Bearer ${key}`;
        const catalogue=new URL(url).pathname.startsWith('/explore/');
        // Upcoming catalogues initially render only 16 cards. Ordinary scrolling
        // loads later releases; counts still come from verified detail pages.
        const actions=catalogue?Array.from({length:8},()=>[{type:'scroll',direction:'down'},{type:'wait',milliseconds:1000}]).flat():undefined;
        const response=await fetcher(ENDPOINT,{method:'POST',signal,headers,
            body:JSON.stringify({url,formats:['html'],onlyMainContent:false,maxAge:0,proxy:'basic',skipTlsVerification:false,timeout:catalogue?50000:25000,...(actions?{actions}:{})})});
        if(!response.ok){const error=new LookupError(`extractor_http_${response.status}`);const retry=response.headers.get('retry-after');error.retryAfterMs=/^\d+$/.test(retry||'')?Number(retry)*1000:Math.max(0,Date.parse(retry)-Date.now())||0;throw error;}
        const body=await response.json();const data=body.data;
        if(body.success!==true || data?.metadata?.statusCode!==200)throw new LookupError('extractor_page_unavailable');
        const finalUrl=data.metadata.url || data.metadata.sourceURL;
        if(!samePage(data.metadata.sourceURL,url) || !(samePage(finalUrl,url) || sameEvent(finalUrl,url)))throw new LookupError('extractor_source_mismatch');
        if(data.metadata.proxyUsed!=='basic')throw new LookupError('extractor_route_unexpected');
        if(typeof data.html!=='string' || !data.html.trim() || data.html.length>MAX_HTML)throw new LookupError('extractor_response_invalid');
        return data.html;
    }catch(error){throw stageError(error,'extractor');}
}
