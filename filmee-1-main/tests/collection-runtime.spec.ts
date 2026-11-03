import {describe,it,expect,vi} from 'vitest';
import {collectJob,failureInfo,jobState} from '../server/collection/runtime.js';
import {writeInterestRecord} from '../server/bookmyshow/cache-store.js';
import {providerFetcher} from '../server/bookmyshow/provider.js';
import {applyImport} from '../server/box-office/store.js';
import {incidentKey,reportIncident} from '../scripts/collection-workflow.mjs';

function store(){
 const data=new Map<string,any>();let queue=Promise.resolve();
 const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(data.get(path))}),set:async(value:any)=>{data.set(path,structuredClone(value));}}),runTransaction:(fn:any)=>{
  const work=queue.then(async()=>{const writes:any[]=[];const result=await fn({get:(ref:any)=>ref.get(),set:(ref:any,value:any)=>writes.push([ref.path,structuredClone(value)])});for(const [path,value]of writes)data.set(path,value);return result;});queue=work.catch(()=>{});return work;
 }};return {db,data};
}
const timestamp='2026-10-19T20:00:00.000Z';
describe('durable isolated collection jobs',()=>{
 it('coalesces independent workers, commits verified data atomically, and preserves the snapshot on failure',async()=>{
  const {db,data}=store();let now=Date.parse(timestamp),finish!:()=>void;const blocked=new Promise<void>(r=>finish=r);
  const collect=vi.fn(async()=>{await blocked;return {sourceTimestamp:timestamp,records:[1]};});
  const options={clock:()=>now,log:()=>{}};
  const pending=collectJob(db,'bms',collect,options);await vi.waitFor(()=>expect(collect).toHaveBeenCalledOnce());
  expect((await collectJob(db,'bms',collect,options)).status).toBe('running');expect(collect).toHaveBeenCalledOnce();
  expect((await collectJob(db,'overseas',async()=>({sourceTimestamp:timestamp}),options)).status).toBe('refreshed');
  finish();expect((await pending).status).toBe('refreshed');const old=data.get('collection_pipeline/bms');
  now+=130000;
  const failed=await collectJob(db,'bms',async()=>{throw {reason:'source_http_403'};},options);
  expect(failed).toMatchObject({status:'failed',lastSuccessAt:old.lastSuccessAt,sourceTimestamp:timestamp,failure:{category:'access_denied',retryable:false},snapshot:old.snapshot});
  const later=vi.fn();expect((await collectJob(db,'bms',later,options)).status).toBe('cooldown');expect(later).not.toHaveBeenCalled();
  expect(JSON.stringify(jobState(data.get('collection_pipeline/bms'),now))).not.toContain('token');
 });
 it('does not publish an expired worker or any writes from a failed transaction',async()=>{
  const {db,data}=store();let now=Date.parse(timestamp);
  const expired=await collectJob(db,'expired',async()=>{now+=60000;return {sourceTimestamp:timestamp};},{clock:()=>now,publish:async(tx:any)=>tx.set(db.doc('figures/current'),{count:1}),log:()=>{}});
  expect(expired.status).toBe('failed');expect(data.has('figures/current')).toBe(false);
  const failed=await collectJob(db,'atomic',async()=>({sourceTimestamp:timestamp}),{clock:()=>now,publish:async(tx:any)=>{tx.set(db.doc('figures/current'),{count:2});throw {code:'database_write_failed'};},log:()=>{}});
  expect(failed.status).toBe('failed');expect(data.has('figures/current')).toBe(false);
 });
 it('rejects older source revisions, distinguishes check time, and deduplicates incidents',async()=>{
  const {db}=store();let now=Date.parse(timestamp);const options={clock:()=>now,log:()=>{}};
  await collectJob(db,'source',async()=>({sourceTimestamp:timestamp}),options);now+=130000;
  const failed=await collectJob(db,'source',async()=>({sourceTimestamp:'2026-10-18T20:00:00Z'}),options);
  expect(failed.failure.code).toBe('source_timestamp_regression');const fingerprint=failed.incident.fingerprint;now+=failed.retryAfter*1000+1;
  const again=await collectJob(db,'source',async()=>({sourceTimestamp:'2026-10-18T20:00:00Z'}),options);
  expect(again.incident.fingerprint).toBe(fingerprint);expect(again.lastSuccessAt).toBe(timestamp);
 });
 it('does not log credential-bearing exception strings',()=>{
  expect(JSON.stringify(failureInfo(new Error('https://secret?api_key=private')))).not.toContain('private');
  expect(failureInfo({reason:'extractor_http_429'})).toMatchObject({category:'rate_limited',retryable:false});
  expect(failureInfo({reason:'source_count_decrease'})).toMatchObject({category:'validation',retryable:false});
  expect(failureInfo({code:'missing_expected_data'})).toMatchObject({category:'parser',retryable:false});
  expect(failureInfo({code:'extractor_credentials_missing'})).toMatchObject({category:'configuration',retryable:false});
 });
});
describe('deduplicated actionable incidents',()=>{
 it('creates one issue, leaves an identical incident untouched, and closes it after recovery',async()=>{
  const issues:any[]=[];const mutations:any[]=[];
  const fetcher=vi.fn(async(_url:any,options:any)=>{
   if(!options.method)return new Response(JSON.stringify(issues));
   const body=JSON.parse(options.body);mutations.push(body);
   if(options.method==='POST')issues.push({...body,number:1});else Object.assign(issues[0],body);
   return new Response(JSON.stringify(issues[0]));
  });
  const options={fetcher,token:'fixture-token',repository:'owner/repo'},failure={status:'degraded',codes:['source_http_403'],runUrl:'https://github.com/owner/repo/actions/runs/1'};
  await reportIncident('bms',failure,options);await reportIncident('bms',failure,options);expect(mutations).toHaveLength(1);
  expect(issues[0].body).toContain('not a successful source refresh');
  await reportIncident('bms',{status:'healthy'},options);expect(mutations).toHaveLength(2);expect(issues[0].state).toBe('closed');
  expect(incidentKey('bms',['b','a','a'])).toBe(incidentKey('bms',['a','b']));
  expect(incidentKey('box-office-ramayana',[])).not.toBe(incidentKey('box-office-catalogues',[]));
 });
});
describe('financial and interest publication guards',()=>{
 it('commits counts with history once and quarantines decreases and abnormal spikes',async()=>{
  const {db,data}=store(),listing={eventId:'ET00451914',publishedCount:'100K+',checkedAt:timestamp};
  const value={checkedAt:timestamp,listings:[listing],failed:false};
  await writeInterestRecord(db,'movie-1',value,()=>new Date(timestamp));await writeInterestRecord(db,'movie-1',value,()=>new Date(timestamp));
  const snapshots=[...data.entries()].filter(([key])=>key.startsWith('bookmyshow_daily_snapshots/'));
  expect(snapshots).toHaveLength(1);expect(snapshots[0][1].observations).toHaveLength(1);
  for(const publishedCount of ['90K+','500K+'])await expect(writeInterestRecord(db,'movie-1',{...value,listings:[{...listing,publishedCount}]},()=>new Date(timestamp))).rejects.toThrow(/source_count_/);
  expect(data.get('bookmyshow_interest_cache/movie-1').listings[0].publishedCount).toBe('100K+');
 });
 it('opens a provider-wide circuit after denial without trying a second route or movie',async()=>{
  const {db}=store(),fetcher=vi.fn(async()=>new Response('',{status:429,headers:{'Retry-After':'7200'}}));
  const guarded=providerFetcher(db,fetcher,()=>new Date(timestamp));
  expect((await guarded('https://api.firecrawl.dev/v2/scrape',{})).status).toBe(429);
  await expect(guarded('https://api.firecrawl.dev/v2/scrape',{})).rejects.toThrow('extractor_http_429');expect(fetcher).toHaveBeenCalledOnce();
 });
 it.each([{currency:'USD'},{unit:'lakh'},{movieId:'other'},{collectionDate:'2026-02-30'},{tickets:1.5}])('rejects incorrect mapping, units, dates or counts: %j',change=>{
  expect(()=>applyImport(null,{source:{id:'film'},records:[{id:'row',amount:1,movieId:'film',currency:'INR',unit:'crore',...change}]},timestamp)).toThrow();
 });
});

describe('one recovery attempt for a deployed parser repair',()=>{
 it('retries a parser incident once per adapter revision and retains backoff after a failed repair',async()=>{
  const {db,data}=store(),now=Date.parse(timestamp),path='collection_pipeline/overseas';
  const snapshot={sourceTimestamp:timestamp,records:[1]};
  data.set(path,{status:'failed',failure:{category:'parser',code:'parser_changed'},snapshot,lastSuccessAt:timestamp,sourceTimestamp:timestamp,nextAllowedAt:new Date(now+21600000).toISOString()});
  const failed=vi.fn(async()=>{throw {code:'parser_changed'};});const options={clock:()=>now,log:()=>{},adapterRevision:'fixed-parser-v2'};
  expect((await collectJob(db,'overseas',failed,options)).status).toBe('failed');
  expect((await collectJob(db,'overseas',failed,options)).status).toBe('cooldown');expect(failed).toHaveBeenCalledOnce();
  expect(data.get(path).snapshot).toEqual(snapshot);expect(data.get(path).lastSuccessAt).toBe(timestamp);
  const success=await collectJob(db,'overseas',async()=>snapshot,{...options,adapterRevision:'fixed-parser-v3'});
  expect(success.status).toBe('refreshed');expect(success.failure).toBeNull();
 });
 it.each(['access_denied','rate_limited','configuration','validation'])('does not bypass %s cooldowns on a revision change',async category=>{
  const {db,data}=store(),now=Date.parse(timestamp);data.set('collection_pipeline/overseas',{status:'failed',failure:{category},nextAllowedAt:new Date(now+21600000).toISOString()});
  const collect=vi.fn();expect((await collectJob(db,'overseas',collect,{clock:()=>now,adapterRevision:'new',log:()=>{}})).status).toBe('cooldown');expect(collect).not.toHaveBeenCalled();
 });
 it('never bypasses an active lease even when the stored parser revision differs',async()=>{
  const {db,data}=store(),now=Date.parse(timestamp);data.set('collection_pipeline/overseas',{status:'running',failure:{category:'parser'},leaseUntil:new Date(now+30000).toISOString()});
  const collect=vi.fn();expect((await collectJob(db,'overseas',collect,{clock:()=>now,adapterRevision:'new',log:()=>{}})).status).toBe('running');expect(collect).not.toHaveBeenCalled();
 });
});

it('publishes the current Boxoffy report through the real isolated producer and prepared reader after the parser repair',async()=>{
 const {readFileSync}=await import('node:fs');
 const {collectOverseas,withStoredOverseas}=await import('../server/box-office/overseas-pipeline.js');
 const {default:seed}=await import('../server/box-office/boxoffy-snapshot.json');
 const feed=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-20.json',import.meta.url),'utf8');
 const html=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-20.html',import.meta.url),'utf8');
 const {db,data}=store(),now=Date.parse('2026-10-20T08:44:00Z');
 data.set('collection_pipeline/overseas',{status:'failed',failure:{category:'parser',code:'parser_changed'},snapshot:seed,sourceTimestamp:seed.overseasAdvance.usScanAt,nextAllowedAt:new Date(now+21600000).toISOString()});
 const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:seed.source.verifiedTitle,release_date:seed.source.releaseDate,poster_path:seed.source.posterPath}):String(url).endsWith('.json')?feed:html));
 vi.stubEnv('TMDB_KEY','fixture-only');
 try{
  const result=await collectOverseas(db,{fetcher,clock:()=>now,preview:false});
  expect(result.status).toBe('refreshed');expect(result.lastSuccessAt).toBe(new Date(now).toISOString());expect(fetcher).toHaveBeenCalledTimes(3);
  const published=await withStoredOverseas(db,{movies:[seed]});
  expect(published.movies[0].overseasAdvanceUnavailable).toBe(false);
  expect(published.movies[0].overseasAdvance.regions[0]).toMatchObject({tickets:58597,estimatedGross:1081248});
  expect(published.movies[0].overseasAdvance.regions.filter(r=>r.id==='market-nz')).toHaveLength(1);
  expect((await collectOverseas(db,{fetcher,clock:()=>now,preview:false})).status).toBe('cooldown');expect(fetcher).toHaveBeenCalledTimes(3);
 }finally{vi.unstubAllEnvs();}
});

it('recovers the 23 October roll-ups once and retains the new complete report after a later invalid response',async()=>{
 const {readFileSync}=await import('node:fs');
 const {collectOverseas,withStoredOverseas}=await import('../server/box-office/overseas-pipeline.js');
 const {default:seed}=await import('../server/box-office/boxoffy-snapshot.json');
 const feed=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-23.json',import.meta.url),'utf8');
 const html=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-23.html',import.meta.url),'utf8');
 const {db,data}=store();let now=Date.parse('2026-10-23T19:00:00Z'),invalid=false;
 const path='collection_pipeline/overseas';
 data.set(path,{status:'failed',adapterRevision:'boxoffy-zero-market-2026-10-20',failure:{category:'parser',code:'parser_changed'},snapshot:seed,sourceTimestamp:seed.overseasAdvance.usScanAt,nextAllowedAt:new Date(now+21600000).toISOString()});
 const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:seed.source.verifiedTitle,release_date:seed.source.releaseDate,poster_path:seed.source.posterPath}):String(url).endsWith('.json')?feed:invalid?html.replace('allTix:142810','allTix:"142810"'):html));
 vi.stubEnv('TMDB_KEY','fixture-only');
 try{
  const result=await collectOverseas(db,{fetcher,clock:()=>now,preview:false});
  expect(result).toMatchObject({status:'refreshed',attempted:true,failure:null,sourceTimestamp:'2026-10-23T14:49:01.677Z'});
  const read=await withStoredOverseas(db,{movies:[seed]});
  expect(read.movies[0].overseasAdvanceUnavailable).toBe(false);
  expect(read.movies[0].overseasAdvance.regions[0]).toMatchObject({tickets:233586,estimatedGross:2592632});
  const good=structuredClone(data.get(path).snapshot);
  expect((await collectOverseas(db,{fetcher,clock:()=>now,preview:false})).status).toBe('cooldown');
  expect(fetcher).toHaveBeenCalledTimes(3);
  now+=130000;invalid=true;
  expect((await collectOverseas(db,{fetcher,clock:()=>now,preview:false})).status).toBe('failed');
  expect(data.get(path).snapshot).toEqual(good);
  const retained=await withStoredOverseas(db,{movies:[seed]});
  expect(retained.movies[0].overseasAdvance).toEqual(good.overseasAdvance);
  expect(retained.movies[0].overseasAdvanceUnavailable).toBe(true);
 }finally{vi.unstubAllEnvs();}
});

describe('one bounded recovery after an explicitly changed BMS transport',()=>{
 const repair={clock:()=>Date.parse(timestamp),log:()=>{},transportRevision:'bms-free-basic-v1',repairedTransportFailures:['source_http_403','extractor_credentials_missing','source_authorization_missing']};
 it('tries the new method once and keeps new provider denial backoff and last-good snapshots',async()=>{
  const {db,data}=store(),snapshot={sourceTimestamp:timestamp,records:[1]};data.set('collection_pipeline/bms',{status:'failed',failure:{code:'source_http_403',category:'access_denied'},snapshot,nextAllowedAt:new Date(Date.parse(timestamp)+86400000).toISOString()});
  const collect=vi.fn(async()=>{throw {reason:'extractor_http_403'};});expect((await collectJob(db,'bms',collect,repair)).status).toBe('failed');expect(data.get('collection_pipeline/bms').snapshot).toEqual(snapshot);
  expect((await collectJob(db,'bms',collect,repair)).status).toBe('cooldown');expect(collect).toHaveBeenCalledOnce();
 });
 it.each(['extractor_http_403','extractor_http_429','source_count_decrease'])('does not bypass %s after switching method',async code=>{
  const {db,data}=store();data.set('collection_pipeline/bms',{status:'failed',failure:failureInfo({reason:code}),nextAllowedAt:new Date(Date.parse(timestamp)+86400000).toISOString()});const collect=vi.fn();expect((await collectJob(db,'bms',collect,repair)).status).toBe('cooldown');expect(collect).not.toHaveBeenCalled();
 });
 it('does not interrupt a worker already holding the lease',async()=>{
  const {db,data}=store();data.set('collection_pipeline/bms',{status:'running',failure:{code:'source_http_403'},leaseUntil:new Date(Date.parse(timestamp)+30000).toISOString()});const collect=vi.fn();expect((await collectJob(db,'bms',collect,repair)).status).toBe('running');expect(collect).not.toHaveBeenCalled();
 });
});

it('recovers the overseas zero-market parser incident once and persists the new markets through the prepared reader',async()=>{
 const {readFileSync}=await import('node:fs');const {collectOverseas,withStoredOverseas}=await import('../server/box-office/overseas-pipeline.js');const {default:seed}=await import('../server/box-office/boxoffy-snapshot.json');
 const feed=readFileSync(new URL('./fixtures/boxoffy/ramayana-zero-market.json',import.meta.url),'utf8'),html=readFileSync(new URL('./fixtures/boxoffy/ramayana-zero-market.html',import.meta.url),'utf8');
 const {db,data}=store(),now=Date.parse('2026-10-20T22:10:00Z');
 data.set('collection_pipeline/overseas',{status:'failed',adapterRevision:'boxoffy-anz-undated-2026-10-20',failure:{category:'parser',code:'parser_changed'},snapshot:seed,sourceTimestamp:seed.overseasAdvance.usScanAt,nextAllowedAt:new Date(now+21600000).toISOString()});
 const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:seed.source.verifiedTitle,release_date:seed.source.releaseDate,poster_path:seed.source.posterPath}):String(url).endsWith('.json')?feed:html));vi.stubEnv('TMDB_KEY','fixture-only');
 try{
  expect((await collectOverseas(db,{fetcher,clock:()=>now,preview:false})).status).toBe('refreshed');
  const published=await withStoredOverseas(db,{movies:[seed]});expect(published.movies[0].overseasAdvanceUnavailable).toBe(false);expect(published.movies[0].overseasAdvance.regions[0]).toMatchObject({tickets:85891,estimatedGross:1270957});expect(published.movies[0].overseasAdvance.regions.find(row=>row.id==='market-se')).toMatchObject({tickets:0,estimatedGross:0});
  expect(data.get('collection_pipeline/overseas').failure).toBeNull();expect((await collectOverseas(db,{fetcher,clock:()=>now,preview:false})).status).toBe('cooldown');expect(fetcher).toHaveBeenCalledTimes(3);
 }finally{vi.unstubAllEnvs();}
});

describe('independent regional confirmation of a large interest increase',()=>{
 const url='https://in.bookmyshow.com/movies/chandigarh/scene/ET00516631';
 const listing={eventId:'ET00516631',sourceUrl:url,publishedCount:'265K+',releaseDate:'2026-11-06',checkedAt:timestamp};
 it('requires a second verified city page with the same event, release and current count',async()=>{
  const {confirmInterestIncrease}=await import('../server/bookmyshow/count-verification.js');
  const read=vi.fn(async(sourceUrl:string)=>({...listing,sourceUrl}));
  const confirmed=await confirmInterestIncrease(listing,{publishedCount:'11.9K+'},read);
  expect(read).toHaveBeenCalledWith(url.replace('chandigarh','mumbai'));
  const {db,data}=store();data.set('bookmyshow_interest_cache/movie-1',{checkedAt:timestamp,listings:[{...listing,publishedCount:'11.9K+'}]});
  await writeInterestRecord(db,'movie-1',{checkedAt:timestamp,listings:[confirmed],failed:false},()=>new Date(timestamp));
  expect(data.get('bookmyshow_interest_cache/movie-1').listings[0].publishedCount).toBe('265K+');
 });
 it.each([
  {publishedCount:'266K+'},{eventId:'ET00000000'},{releaseDate:'2026-11-07'},{sourceUrl:url},{checkedAt:'2020-01-01T00:00:00Z'},
 ])('keeps mismatching confirmation quarantined: %j',async change=>{
  const {confirmInterestIncrease}=await import('../server/bookmyshow/count-verification.js');
  await expect(confirmInterestIncrease(listing,{publishedCount:'11.9K+'},async sourceUrl=>({...listing,sourceUrl,...change}))).rejects.toThrow('source_count_abnormal_increase');
 });
 it('never uses a second page to approve a decrease',async()=>{
  const {confirmInterestIncrease,interestCountFailure}=await import('../server/bookmyshow/count-verification.js');
  const read=vi.fn();expect(interestCountFailure(300000,listing)).toBe('source_count_decrease');
  await confirmInterestIncrease(listing,{publishedCount:'300K+'},read);expect(read).not.toHaveBeenCalled();
 });
});

it.each(['source_count_abnormal_increase','source_count_decrease','extractor_http_403'])('permits only the repaired interest validation incident once: %s',async code=>{
 const {db,data}=store(),now=Date.parse(timestamp),collect=vi.fn(async()=>{throw {code};});
 data.set('collection_pipeline/interest',{status:'failed',failure:failureInfo({code}),nextAllowedAt:new Date(now+86400000).toISOString()});
 const options={clock:()=>now,validationRevision:'confirmed-increase-v1',repairedValidationFailures:['source_count_abnormal_increase'],log:()=>{}};
 await collectJob(db,'interest',collect,options);await collectJob(db,'interest',collect,options);
 expect(collect).toHaveBeenCalledTimes(code==='source_count_abnormal_increase'?1:0);
});
