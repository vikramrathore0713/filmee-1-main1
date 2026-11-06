import {failureInfo,nextBackoff} from './runtime.js';
const providers={'www.sacnilk.com':'sacnilk','in.bookmyshow.com':'bms','api.firecrawl.dev':'extractor','www.boxoffy.com':'boxoffy','tracktollywood.com':'tracktollywood'};
/** Provider-wide access and rate-limit circuit shared across cold starts. */
export function sourceTransport(db,fetcher,{clock=Date.now}={}){
 if(!db)return fetcher;
 const cache=new Map();
 const metrics={requests:0,statusCounts:{},lastStatus:null};
 const transport=async(input,options)=>{
  const url=new URL(input),hostId=providers[url.hostname];if(!hostId)return fetcher(input,options);
  // The publisher explicitly exposes published reports over WordPress REST.
  // HTML bot-access failures do not describe API availability. Authentication
  // failures and rate limits remain shared across both transports.
  const publicApi=hostId==='tracktollywood'&&url.pathname==='/wp-json/wp/v2/tt_daily_update'&&(!options?.method||options.method==='GET');
  const publicFeed=hostId==='tracktollywood'&&url.pathname==='/feed/'&&url.searchParams.get('post_type')==='tt_daily_update'&&(!options?.method||options.method==='GET');
  const publicMachine=publicApi||publicFeed,id=publicApi?'tracktollywood-api':publicFeed?'tracktollywood-feed':hostId;
  const hostRef=db.doc(`collection_source_health/${hostId}`);
  if(publicMachine){
   const host=(await hostRef.get()).data();
   if(Date.parse(host?.nextAllowedAt)>clock()&&[401,429].includes(host.failure?.httpStatus))throw Object.assign(new Error(host.failure.code),host.failure,{reason:host.failure.code,stage:'fetch',retryAfterMs:Date.parse(host.nextAllowedAt)-clock()});
  }
  const ref=db.doc(`collection_source_health/${id}`),entry=cache.get(id);
  const old=entry?.until>clock()?entry.value:(await ref.get()).data();cache.set(id,{value:old,until:clock()+5000});
  if(Date.parse(old?.nextAllowedAt)>clock())throw Object.assign(new Error(old.failure.code),old.failure,{reason:old.failure.code,stage:'fetch',retryAfterMs:Date.parse(old.nextAllowedAt)-clock()});
  const response=await fetcher(input,options);
  metrics.requests++;metrics.lastStatus=response.status;metrics.statusCounts[response.status]=(metrics.statusCounts[response.status]||0)+1;
  if([401,403,429].includes(response.status)){
   const retry=response.headers.get('retry-after');
   const retryAfterMs=/^\d+$/.test(retry||'')?Number(retry)*1000:Math.max(0,Date.parse(retry)-clock())||0;
   const code=`${id==='extractor'?'extractor':'source'}_http_${response.status}`,failure=failureInfo({code,httpStatus:response.status,retryAfterMs});
   const value={status:'failed',lastAttemptAt:new Date(clock()).toISOString(),failure,nextAllowedAt:new Date(clock()+nextBackoff(failure,1)).toISOString()};
   cache.set(id,{value,until:clock()+5000});
   if(ref.set)await ref.set(value,{merge:true});else await db.runTransaction(async tx=>{await tx.get(ref);tx.set(ref,value);});
   if(publicMachine&&[401,429].includes(response.status)){
    cache.set(hostId,{value,until:clock()+5000});
    if(hostRef.set)await hostRef.set(value,{merge:true});else await db.runTransaction(async tx=>{await tx.get(hostRef);tx.set(hostRef,value);});
   }
  }
  return response;
 };transport.metrics=metrics;return transport;
}
