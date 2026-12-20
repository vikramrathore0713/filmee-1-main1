import {collectKingIndia,readKingIndia,trackingKingIndia,KING_READER_REVISION} from './king-india.js';
import {KING_INDIA_ID} from '../../utils/kingAdvance.js';
import {KING_ID} from '../../utils/overseasAdvance.js';
import {collectKing} from './king-overseas.js';
import {sourceTransport} from '../collection/provider.js';
import {isRamayanaIndia,RAMAYANA_INR_ID} from '../../utils/ramayanaAdvance.js';
import {refreshRamayanaAdvance,fetchRamayanaAdvance} from './ramayana-advance.js';
import {upcomingWithBookings} from '../../utils/boxOfficeCatalogView.js';
import {boxOfficeToday} from '../../utils/boxOfficeRelease.js';
import {randomUUID} from 'node:crypto';
import {LANGUAGES,fetchLanguageCatalog} from './catalog-source.js';
import {readCatalog,readMovie,readAllReleases,ingestCatalog} from './catalog-store.js';
import {refreshDetail} from './detail-refresh.js';
import {fetchBookingRecoveryCatalog} from './upcoming-source.js';
import {fetchOverseas,attachOverseas,BOXOFFY_URL,OVERSEAS_ID} from './boxoffy.js';
import {diagnostic} from './source-request.js';
import {refreshResult} from './refresh-result.js';
import {publicBoxOfficeData} from './public-data.js';
import {collectOverseas,OVERSEAS_ADAPTER_REVISION} from './overseas-pipeline.js';

const COOLDOWN=120000,LEASE=90000;
const jobPath=(preview,scope)=>`box_office_public_refresh/${preview?'preview':'current'}${scope?.movie===KING_INDIA_ID?'-king-india':scope?.movie===KING_ID?'-king':scope?.movie?.startsWith('overseas-')?'-overseas':scope?.movie===RAMAYANA_INR_ID?'-ramayana':''}`;
const sameScope=(a,b)=>a?.language===b.language && (a?.movie || null)===(b.movie || null);
function state(record,now,scope){
 const active=record?.status==='running' && Date.parse(record.leaseUntil)>+now;
 return {status:active?'running':record?.status==='running'?'failed':record?.status || 'idle',retryAfter:Math.max(0,Math.ceil((Date.parse(active?record.leaseUntil:record?.nextAllowedAt)-+now)/1000)) || 0,completedAt:record?.completedAt || null,scopeMatched:sameScope(record?.scope,scope),...(sameScope(record?.scope,scope)&&record?.failure?{failure:record.failure}:{})};
}
async function prepared(db,{language,movie}){
 if(movie===KING_INDIA_ID && trackingKingIndia())return readKingIndia(db);
 return ['All','Advance'].includes(language) ? readAllReleases(db,{movie}) : movie ? readMovie(db,movie,language,{readOnly:true}) : readCatalog(db,language,{readOnly:true});
}
/** Preview imports exercise the real producer against an in-memory, read-through
 * store. Only job metadata is shared; financial observations are never published. */
export function validationStore(db){
 const writes=new Map();let chain=Promise.resolve();
 const store={doc:path=>({path,get:async()=>writes.has(path)?{data:()=>structuredClone(writes.get(path))}:db.doc(path).get(),set:async(data,options={})=>{const old=options.merge?(writes.get(path)||(await db.doc(path).get()).data()||{}):{};writes.set(path,structuredClone({...old,...data}));}})};
 store.collection=path=>({get:async()=>{const original=await db.collection(path).get();const docs=new Map(original.docs.map(doc=>[doc.id,doc.data()]));for(const [key,value]of writes)if(key.startsWith(path+'/'))docs.set(key.slice(path.length+1),value);return {docs:[...docs].map(([id,data])=>({id,data:()=>structuredClone(data)}))};}});
 store.runTransaction=fn=>{const work=chain.then(async()=>{const pending=[];const result=await fn({get:ref=>ref.get(),set:(ref,data)=>pending.push([ref.path,structuredClone(data)])});for(const [path,data]of pending)writes.set(path,data);return result;});chain=work.catch(()=>{});return work;};
 return store;
}
export async function readManualCollections(db,scope,{clock=()=>new Date(),preview=process.env.VERCEL_ENV==='preview'}={}){
 const result=state((await db.doc(jobPath(preview,scope)).get()).data(),clock(),scope);
 return {...result,preview,...(result.status==='running'?{}:{data:publicBoxOfficeData(await prepared(db,scope),scope)})};
}
async function refreshScope(db,scope,{fetcher,kingStore=db,ingest=ingestCatalog,detail=refreshDetail}={}){
 if(scope.movie===KING_INDIA_ID && trackingKingIndia()){
  const result=await collectKingIndia(kingStore,{fetcher});
  if(result.status==='refreshed' || result.status==='partial')return result.status;
  return {status:result.status==='running'?'partial':'failed',failure:{...(result.failure || {code:'source_cooldown'}),retryAfterMs:Math.max(result.failure?.retryAfterMs || 0,(result.retryAfter || 0)*1000)}};
 }
 if(scope.movie){
  const target=await prepared(db,scope);
  if(isRamayanaIndia(target)){
   const result=await refreshRamayanaAdvance(db,{fetcher,force:true});
   return result.status==='failed'?{status:'failed',failure:result.failure}:'refreshed';
  }
  if((target?.source.id===KING_ID||target?.source.overseasBookingUrl===BOXOFFY_URL) && target.source.advanceOnly && !target.source.advanceBookingUrl){
   const result=target.source.id===KING_ID?await collectKing(kingStore,{fetcher}):await collectOverseas(db,{fetcher});
   if(result.status!=='refreshed')return {status:result.status==='running'?'partial':'failed',failure:{...(result.failure || {code:'source_cooldown'}),retryAfterMs:Math.max(result.failure?.retryAfterMs || 0,(result.retryAfter || 0)*1000)}};
   return 'refreshed';
  }
 }
 let languages=['All','Advance'].includes(scope.language)?LANGUAGES:[scope.language];
 if(scope.movie && ['All','Advance'].includes(scope.language)){
  const target=await prepared(db,scope);
  const catalogs=await Promise.all(LANGUAGES.map(async language=>({language,...await readCatalog(db,language,{readOnly:true})})));
  const owner=catalogs.find(catalog=>catalog.movies.some(item=>item.source.id===target?.source.id));
  if(!owner)return 'failed';
  languages=[owner.language];
 }
 const jobs=[];
 if(!scope.movie&&scope.language==='Advance'&&trackingKingIndia()){
  jobs.push(collectKingIndia(kingStore,{fetcher}).then(result=>result.status==='refreshed'?true:'partial'));
  jobs.push(collectKing(kingStore,{fetcher}).then(result=>result.status==='refreshed'?true:'partial'));
 }
 const results=await Promise.allSettled([...jobs,...languages.map(async language=>{
  let target;
  if(scope.movie){target=await readMovie(db,scope.movie,language,{readOnly:true});
   const catalog=await readCatalog(db,language,{readOnly:true});
   if(!target || !catalog.movies.some(item=>item.source.id===target.source.id))return false;
  }
  const producer=async(_language,known)=>{
   if(!target && scope.language==='Advance'){
    const visible=await readCatalog(db,language,{readOnly:true});
    const upcoming=visible.movies.filter(movie=>movie.source.id!==KING_ID&&movie.source.id!==KING_INDIA_ID&&upcomingWithBookings(movie));
    if(!upcoming.length)return {language,year:2026,movies:[]};
    // The general collector deliberately excludes Ramayana India. Include its
    // dedicated producer in this explicit catalogue refresh under the existing
    // Hindi import lease, rather than attempting a nested catalogue import.
    const india=upcoming.find(isRamayanaIndia);
    const [bookings,ramayana]=await Promise.allSettled([
     fetchBookingRecoveryCatalog(language,upcoming,undefined,fetcher,{force:true}),
     india?fetchRamayanaAdvance(india,{fetcher}):Promise.resolve(null)
    ]);
    if(bookings.status==='rejected'&&!india)throw bookings.reason;
    const result=bookings.status==='fulfilled'?bookings.value:{language,year:2026,movies:upcoming.filter(movie=>!isRamayanaIndia(movie)).map(movie=>({...movie,...(movie.overseasAdvance?{overseasAdvanceUnavailable:true}:{advanceUnavailable:true})}))};
    const checked=ramayana.status==='fulfilled'?ramayana.value:india?{...india,advanceUnavailable:true}:null;
    // A failed source retains its saved figures without discarding a healthy
    // source's independently verified update. Existing flags report partials.
    return {...result,movies:[...result.movies.filter(movie=>!isRamayanaIndia(movie)),...(checked?[checked]:[])]};
   }
   if(!target)return fetchLanguageCatalog(language,fetcher);
   // Prepared reads may have resolved a retired tracker through another
   // language's verified collection. Its canonical source is still server-owned.
   const trusted=known.find(item=>item.source.id===target.source.id) || target;
   if(trusted.source.advanceOnly || trusted.source.releaseDate>boxOfficeToday()){
    const result=await fetchBookingRecoveryCatalog(language,[trusted],trusted.source.id,fetcher,{force:true});
    if(!result.movies.length || result.movies.some(item=>item.advanceUnavailable || item.overseasAdvanceUnavailable))throw new Error('Booking refresh delayed');
    return result;
   }
   const [checked,overseas]=await Promise.all([detail(db,{...target,source:{...target.source,...trusted.source}},{fetcher}),trusted.source.overseasBookingUrl?fetchOverseas([target],fetcher):null]);
   if(checked.detailRefresh?.status!=='validated' && (!overseas || overseas.overseasAdvanceUnavailable))throw new Error('Collection refresh delayed');
   const movie=checked.detailRefresh?.status==='validated'?checked:{...target,detailRefresh:checked.detailRefresh};
   const catalog={language,year:2026,movies:[movie],lastSuccessfulFetch:movie.source.lastSuccessfulFetch};
   return overseas?attachOverseas(catalog,overseas):catalog;
  };
  const imported=await ingest(db,language,false,producer,async()=>null);
  return !imported?.movies.length?false:refreshResult(imported).status==='partial' || imported.movies.some(movie=>movie.advanceUnavailable || movie.overseasAdvanceUnavailable || movie.detailRefresh?.status==='failed')?'partial':true;
 })]);
 const checked=results.filter(result=>result.status==='fulfilled' && result.value).length;
 return checked===0?'failed':results.some(result=>result.status==='rejected' || result.status==='fulfilled' && result.value==='partial')?'partial':'refreshed';
}
/** Explicit button only. One transaction-backed public job, bounded cooldown,
 * verified catalogue identities; overseas-only writes merge atomically. */
export async function manualCollections(db,scope,{clock=()=>new Date(),fetcher=fetch,preview=process.env.VERCEL_ENV==='preview',run=refreshScope,keepAlive=()=>{}}={}){
 // Resolve unknown IDs before claiming a job or contacting any source.
 if(scope.movie && !(await prepared(db,scope))?.source)throw Object.assign(new Error('Unknown film'),{statusCode:404});
 const ref=db.doc(jobPath(preview,scope)),now=clock(),token=randomUUID();
 const adapterRevision=scope.movie===OVERSEAS_ID?OVERSEAS_ADAPTER_REVISION:scope.movie===KING_INDIA_ID?KING_READER_REVISION:null;
 const claim=await db.runTransaction(async tx=>{
  const old=(await tx.get(ref)).data();
  if(old?.status==='running' && Date.parse(old.leaseUntil)>+now)return {...state(old,now,scope)};
  const parserRepair=adapterRevision && old?.adapterRevision!==adapterRevision && old?.status==='failed' && old?.failure?.category==='parser';
  const readerChanged=scope.movie===KING_INDIA_ID && old?.adapterRevision!==adapterRevision && old?.status==='failed'
   && ['source_access_restricted','source_http_403'].includes(old.failure?.code);
  if(Date.parse(old?.nextAllowedAt)>+now && !parserRepair && !readerChanged)return {...state(old,now,scope),status:'cooldown'};
  tx.set(ref,{status:'running',scope:{language:scope.language,movie:scope.movie || null},...(adapterRevision?{adapterRevision}:{}),token,startedAt:now.toISOString(),leaseUntil:new Date(+now+LEASE).toISOString(),nextAllowedAt:new Date(+now+(scope.movie===KING_INDIA_ID?0:COOLDOWN)).toISOString()});return null;
 });
 if(claim)return {...claim,preview,...(claim.status==='running'?{}:{data:publicBoxOfficeData(await prepared(db,scope),scope)})};
 const work=(async()=>{
  const store=preview?validationStore(db):db;
  let status='failed',failure=null;
  try{
   const deadline=AbortSignal.timeout(42000);
   const guarded=sourceTransport(store,fetcher);
   const boundedFetch=(url,options={})=>guarded(url,{...options,signal:options.signal?AbortSignal.any([deadline,options.signal]):deadline});
   // Both King collectors write only their preview jobs on preview deployments.
   // Keep provider health and all other import writes in the validation store.
   const kingStore=preview&&process.env.VERCEL_ENV==='preview'?db:store;
   const result=await run(store,scope,{fetcher:boundedFetch,kingStore});
   status=typeof result==='string'?result:result.status;failure=result?.failure || null;
  }catch(error){failure=diagnostic(error,'database');console.error(JSON.stringify({event:'box_office_manual_refresh',...diagnostic(error,'database')}));}
  const completed=clock();
  await db.runTransaction(async tx=>{const current=(await tx.get(ref)).data();if(current?.token!==token)return;
   tx.set(ref,{...current,status,completedAt:completed.toISOString(),leaseUntil:null,...(failure?{failure}:{}),...(status==='failed'?{nextAllowedAt:new Date(+completed+Math.max(30000,failure?.retryAfterMs || 0)).toISOString()}:{})});
  });
  return {...state((await ref.get()).data(),completed,scope),preview,data:publicBoxOfficeData(await prepared(store,scope),scope)};
 })();
 keepAlive(work);return work;
}
