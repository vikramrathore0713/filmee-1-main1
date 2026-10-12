import {LookupError,stageError} from './errors.js';

const ENDPOINT='https://api.firecrawl.dev/v2/scrape';
const MAX_HTML=3_000_000;
const samePage=(a,b)=>{
    try{
        const first=new URL(a),second=new URL(b);
        return first.protocol==='https:' && first.hostname==='in.bookmyshow.com' && !first.username && !first.password && !first.port
            && first.origin===second.origin && first.pathname.toLowerCase()===second.pathname.toLowerCase() && !first.search && !first.hash;
    }catch{return false;}
};

/** Fresh HTML from a basic extraction route; every count still needs verification. */
export async function extractPublicPage(url,signal,fetcher=fetch){
    try{
        if(!samePage(url,url))throw new LookupError('extractor_source_invalid');
        const headers={'Content-Type':'application/json'};
        const key=(process.env.FIRECRAWL_API_KEY || '').trim();
        if(key)headers.Authorization=`Bearer ${key}`;
        const response=await fetcher(ENDPOINT,{method:'POST',signal,headers,
            body:JSON.stringify({url,formats:['html'],onlyMainContent:false,maxAge:0,proxy:'basic',timeout:25000})});
        if(!response.ok)throw new LookupError(`extractor_http_${response.status}`);
        const body=await response.json();const data=body.data;
        if(body.success!==true || data?.metadata?.statusCode!==200)throw new LookupError('extractor_page_unavailable');
        if(!samePage(data.metadata.sourceURL,url) || !samePage(data.metadata.url || data.metadata.sourceURL,url))throw new LookupError('extractor_source_mismatch');
        if(data.metadata.proxyUsed!=='basic')throw new LookupError('extractor_route_unexpected');
        if(typeof data.html!=='string' || !data.html.trim() || data.html.length>MAX_HTML)throw new LookupError('extractor_response_invalid');
        return data.html;
    }catch(error){throw stageError(error,'extractor');}
}
