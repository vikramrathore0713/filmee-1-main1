import {parseKing} from '../server/box-office/king-overseas.js';
import king from '../server/box-office/king-snapshot.json' with {type:'json'};
import {boxOfficeCatalogView} from '../utils/boxOfficeCatalogView.js';

import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {manualCollections,readManualCollections} from '../server/box-office/manual-refresh.js';
import {OVERSEAS_ADAPTER_REVISION} from '../server/box-office/overseas-pipeline.js';
import snapshot from '../server/box-office/catalog-snapshot.json' with {type:'json'};
import overseas from '../server/box-office/boxoffy-snapshot.json' with {type:'json'};
const now=new Date('2026-10-16T19:00:00Z'),scope={language:'Hindi'};
function store(){
 const saved=new Map<string,any>();let chain=Promise.resolve();
 for(const [language,catalog]of Object.entries(snapshot.catalogs))saved.set(`box_office_catalog/${language.toLowerCase()}-2026`,structuredClone(catalog));
 const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(saved.get(path))})}),runTransaction:(fn:any)=>{
  const work=chain.then(async()=>{const pending:any[]=[];const value=await fn({get:(ref:any)=>ref.get(),set:(ref:any,data:any)=>pending.push([ref.path,structuredClone(data)])});for(const [path,data]of pending)saved.set(path,data);return value;});chain=work.catch(()=>{});return work;
 }};return {db,saved};
}
const raw=JSON.parse(readFileSync(new URL('./fixtures/box-office/sacnilk-catalog-response.json',import.meta.url),'utf8'));
const source=()=>vi.fn(async()=>new Response(JSON.stringify({...raw,has_more:false,total_count:20,count:20,current_offset:0})));
it.each([false,true])('publishes only safe parser diagnostics and preserves last-good data (preview=%s)',async preview=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-10-30T23:50:00Z');vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');vi.stubEnv('VERCEL_ENV',preview?'preview':'production');
 try{
  const {db,saved}=store(),pipeline=`collection_pipeline/${preview?'preview-backend-reliability-overseas':'overseas'}`;
  saved.set(pipeline,{status:'failed',adapterRevision:'boxoffy-declarative-estimates-2026-10-27',failure:{category:'parser',code:'parser_changed'},snapshot:structuredClone(overseas),sourceTimestamp:overseas.overseasAdvance.usScanAt,nextAllowedAt:'2026-10-31T06:00:00Z'});
  saved.set(`box_office_public_refresh/${preview?'preview':'current'}-overseas`,{status:'failed',scope:{language:'Advance',movie:overseas.source.id},adapterRevision:'boxoffy-declarative-estimates-2026-10-27',failure:{category:'parser',code:'parser_changed'},nextAllowedAt:'2026-10-31T06:00:00Z'});
  const before=structuredClone(saved.get(pipeline));
  const html=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-27.html',import.meta.url),'utf8').replace('showsTotal:','showsTotal:1,oldShowsTotal:');
  const json=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-27.json',import.meta.url),'utf8');
  const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('themoviedb')?JSON.stringify({id:656908,title:overseas.source.verifiedTitle,release_date:overseas.source.releaseDate}):String(url).endsWith('.json')?json:html));
  const scope={language:'Advance',movie:overseas.source.id},result=await manualCollections(db,scope,{preview,fetcher});
  expect(result).toMatchObject({status:'failed',failure:{code:'parser_boxoffy_uk_counts',contract:'uk_counts',category:'parser',retryable:false}});
  expect(result.data.movies[0].overseasAdvance).toEqual(overseas.overseasAdvance);
  const read=await readManualCollections(db,scope,{preview});expect(read.failure).toEqual(result.failure);expect(read.completedAt).toBe(result.completedAt);expect(fetcher).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(read.failure)).not.toMatch(/<script|themoviedb|test-key|stack|message/);
  if(preview)expect(saved.get(pipeline)).toEqual(before);
  else {
   expect(saved.get(pipeline).snapshot).toEqual(before.snapshot);
   vi.setSystemTime('2026-10-30T23:51:00Z');expect((await manualCollections(db,scope,{preview,fetcher})).status).toBe('cooldown');expect(fetcher).toHaveBeenCalledTimes(3);
  }
 }finally{vi.useRealTimers();vi.unstubAllEnvs();}
});
it.each(['active','access_denied','rate_limited','validation','current-parser'])('a parser diagnostic release respects an existing %s block',async kind=>{
 const {db,saved}=store(),at=new Date('2026-10-30T23:50:00Z'),fetcher=vi.fn();
 saved.set('box_office_public_refresh/current-overseas',{status:kind==='active'?'running':'failed',scope:{language:'Advance',movie:overseas.source.id},adapterRevision:kind==='current-parser'?OVERSEAS_ADAPTER_REVISION:'older',failure:{category:kind==='current-parser'?'parser':kind,code:'source_blocked'},leaseUntil:'2026-10-30T23:51:00Z',nextAllowedAt:'2026-10-31T06:00:00Z'});
 const result=await manualCollections(db,{language:'Advance',movie:overseas.source.id},{clock:()=>at,preview:false,fetcher});
 expect(result.status).toBe(kind==='active'?'running':'cooldown');expect(result.retryAfter).toBeGreaterThan(0);expect(fetcher).not.toHaveBeenCalled();
});
it.each([false,true])('recovers current overseas figures through manual refresh (preview=%s) despite the old parser backoff',async preview=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-10-23T19:00:00Z');vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');vi.stubEnv('VERCEL_ENV',preview?'preview':'production');
 try{
  const {db,saved}=store(),before=structuredClone([...saved.entries()]);
  const json=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-23.json',import.meta.url),'utf8');
  const html=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-23.html',import.meta.url),'utf8');
  const pipeline=`collection_pipeline/${preview?'preview-backend-reliability-overseas':'overseas'}`;
  saved.set(pipeline,{status:'failed',adapterRevision:'boxoffy-zero-market-2026-10-20',failure:{category:'parser',code:'parser_changed'},snapshot:overseas,sourceTimestamp:overseas.overseasAdvance.usScanAt,nextAllowedAt:'2026-10-24T01:00:00Z'});
  const previous=structuredClone(saved.get(pipeline));
  const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:overseas.source.verifiedTitle,release_date:overseas.source.releaseDate}):String(url).endsWith('.json')?json:html));
  const scope={language:'Advance',movie:overseas.source.id};
  const result=await manualCollections(db,scope,{preview,fetcher});
  expect(result).toMatchObject({status:'refreshed',preview});expect(fetcher).toHaveBeenCalledTimes(3);
  expect(result.data.movies[0]).toMatchObject({stale:false,overseasAdvanceUnavailable:false});
  expect(result.data.movies[0].overseasAdvance.regions[0]).toMatchObject({tickets:233586,estimatedGross:2592632});
  expect(result.data.movies[0].overseasAdvance.usScanAt).toBe('2026-10-23T14:49:01.677Z');
  if(preview){expect(saved.get(pipeline)).toEqual(previous);expect([...saved.entries()].filter(([path])=>!path.startsWith('box_office_public_refresh/')&&path!==pipeline)).toEqual(before);}
  else expect(saved.get(pipeline).snapshot.overseasAdvance).toEqual(result.data.movies[0].overseasAdvance);
  expect((await manualCollections(db,scope,{preview,fetcher})).status).toBe('cooldown');expect(fetcher).toHaveBeenCalledTimes(3);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();}
});
it('persists the current independently scoped UK report, clears failure state and honors source backoff',async()=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-10-19T13:10:00Z');vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');
 try{
  const {db,saved}=store(),catalog=saved.get('box_office_catalog/hindi-2026');
  catalog.movies.push({...structuredClone(overseas),overseasAdvanceUnavailable:true,stale:true});
  const json=readFileSync(new URL('./fixtures/boxoffy/ramayana-chain-scopes.json',import.meta.url),'utf8'),html=readFileSync(new URL('./fixtures/boxoffy/ramayana-chain-scopes.html',import.meta.url),'utf8');
  const fetcher=async(url:any)=>new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:overseas.source.verifiedTitle,release_date:overseas.source.releaseDate}):String(url).endsWith('.json')?json:html);
  const scope={language:'Advance',movie:overseas.source.id};
  const success=await manualCollections(db,scope,{preview:false,fetcher});
  expect(success.status).toBe('refreshed');expect(success.data.movies[0]).toMatchObject({stale:false,overseasAdvanceUnavailable:false});
  expect(success.data.movies[0].overseasAdvance.regions[0]).toMatchObject({tickets:44841,estimatedGross:841089});
  expect(success.data.movies[0].overseasAdvance.regions.find((r:any)=>r.id==='uk').datesScope).toContain('Cineworld only');
  expect(saved.get('box_office_catalog/hindi-2026').lastScheduledImportAt).toBe(catalog.lastScheduledImportAt);
  vi.setSystemTime('2026-10-19T13:13:00Z');const blocked=vi.fn(async()=>new Response('',{status:429,headers:{'Retry-After':'600'}}));
  const failure=await manualCollections(db,scope,{preview:false,fetcher:blocked});
  expect(failure).toMatchObject({status:'failed',retryAfter:3600,failure:{code:'source_rate_limited',httpStatus:429,retryAfterMs:3600000}});
  const other=await readManualCollections(db,{language:'Tamil'},{preview:false});expect(other.failure).toBeUndefined();
  vi.setSystemTime('2026-10-19T13:14:00Z');const later=vi.fn();
  expect((await manualCollections(db,scope,{preview:false,fetcher:later})).status).toBe('cooldown');expect(later).not.toHaveBeenCalled();
  expect(saved.get('collection_pipeline/overseas').snapshot.overseasAdvance.regions[0].estimatedGross).toBe(841089);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();}
});
describe('manual collection source refresh',()=>{
 it('scrapes listing totals through the real importer, preserving scheduled timestamps and saved films',async()=>{
  const {db,saved}=store(),fetcher=source(),before=saved.get('box_office_catalog/hindi-2026');
  const result=await manualCollections(db,scope,{clock:()=>now,preview:false,fetcher});
  expect(fetcher).toHaveBeenCalledOnce();expect(result.status).toBe('refreshed');expect(result.retryAfter).toBe(120);
  const after=saved.get('box_office_catalog/hindi-2026');expect(after.lastScheduledImportAt).toBe(before.lastScheduledImportAt);
  expect(after.movies.length).toBeGreaterThanOrEqual(before.movies.length);
  const title='Drishyam 3: The Conclusion';expect(result.data.movies.find((movie:any)=>movie.source.verifiedTitle===title).records.find((row:any)=>row.metric==='worldwide_gross').amount).toBe(366.5);
  expect(JSON.stringify(result)).not.toContain('"token"');expect(result.data.movies.every((movie:any)=>!movie.history && !movie.lease)).toBe(true);
 });
 it('validates the same real pipeline in preview without writing production financial documents',async()=>{
  const {db,saved}=store(),before=structuredClone([...saved.entries()]);
  const result=await manualCollections(db,scope,{clock:()=>now,preview:true,fetcher:source()});
  expect(result.status).toBe('refreshed');expect(result.preview).toBe(true);
  expect([...saved.entries()].filter(([path])=>!path.startsWith('box_office_public_refresh/'))).toEqual(before);
  expect(result.data.movies.some((movie:any)=>movie.records.some((row:any)=>row.amount===366.5))).toBe(true);
 });
 it('coalesces visitors, makes status reads read-only, and enforces a shared cooldown',async()=>{
  const {db}=store();let finish!:()=>void;const waiting=new Promise<void>(resolve=>finish=resolve);
  const run=vi.fn(async()=>{await waiting;return 'refreshed';});
  const pending=manualCollections(db,scope,{clock:()=>now,preview:false,run});await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce());
  expect((await manualCollections(db,scope,{clock:()=>now,preview:false,run})).status).toBe('running');
  expect((await readManualCollections(db,scope,{clock:()=>now,preview:false})).status).toBe('running');expect(run).toHaveBeenCalledOnce();
  finish();await pending;
  const cooldown=await manualCollections(db,{language:'Tamil'},{clock:()=>now,preview:false,run});
  expect(cooldown.status).toBe('cooldown');expect(cooldown.scopeMatched).toBe(false);expect(run).toHaveBeenCalledOnce();
 });
 it('preserves verified figures on source failure and respects scheduler leases',async()=>{
  const {db,saved}=store(),before=structuredClone(saved.get('box_office_catalog/hindi-2026').movies);
  const result=await manualCollections(db,scope,{clock:()=>now,preview:false,fetcher:async()=>new Response('blocked',{status:403})});
  expect(result.status).toBe('failed');expect(result.retryAfter).toBe(30);expect(saved.get('box_office_catalog/hindi-2026').movies).toEqual(before);
  const other=store();other.saved.get('box_office_catalog/hindi-2026').lease={token:'scheduler',expiresAt:Date.now()+120000};const fetcher=source();
  expect((await manualCollections(other.db,scope,{clock:()=>now,preview:false,fetcher})).status).toBe('failed');expect(fetcher).not.toHaveBeenCalled();
  expect(other.saved.get('box_office_catalog/hindi-2026').lease.token).toBe('scheduler');
 });
 it('reports a partial All releases refresh when one language source fails',async()=>{
  const {db}=store(),fetcher=vi.fn(async(_url:any,options:any)=>new URLSearchParams(options.body).get('language')==='Tamil'?new Response('blocked',{status:403}):source()());
  const result=await manualCollections(db,{language:'All'},{clock:()=>now,preview:false,fetcher});
  expect(result.status).toBe('partial');expect(fetcher.mock.calls.length).toBeLessThanOrEqual(6);expect(fetcher.mock.calls.filter(([,options]:any)=>new URLSearchParams(options.body).get('language')==='Tamil')).toHaveLength(1);expect(result.data.movies.length).toBeGreaterThan(0);
 });
 it('rejects unknown film identities before any source or job writes',async()=>{
  const {db,saved}=store(),before=structuredClone([...saved]),fetcher=source();
  await expect(manualCollections(db,{language:'All',movie:'not-a-film'},{preview:false,fetcher})).rejects.toMatchObject({statusCode:404});
  expect(fetcher).not.toHaveBeenCalled();expect([...saved]).toEqual(before);
 });
 it('an expired public lease can be retried and does not reveal private job state',async()=>{
  const {db,saved}=store();saved.set('box_office_public_refresh/current',{status:'running',token:'hidden',leaseUntil:new Date(+now-1).toISOString(),nextAllowedAt:new Date(+now-1).toISOString()});
  const result=await readManualCollections(db,scope,{clock:()=>now,preview:false});expect(result.status).toBe('failed');expect(JSON.stringify(result)).not.toContain('hidden');
  expect((await manualCollections(db,scope,{clock:()=>now,preview:false,fetcher:source()})).status).toBe('refreshed');
 });
});

it('refreshes the requested film daily table through the trusted canonical detail page',async()=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
 try{
 const {db,saved}=store();
 const html=readFileSync(new URL('./fixtures/box-office/sacnilk-pilot.html',import.meta.url),'utf8');
 const advance=readFileSync(new URL('./fixtures/box-office/sacnilk-advance.html',import.meta.url),'utf8');
 const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('/movie/')?html:advance));
 const result=await manualCollections(db,{language:'All',movie:'sacnilk-drishyam-conclusion-2026'},{clock:()=>now,preview:false,fetcher});
 expect(result.status).toBe('partial');expect(fetcher.mock.calls[0][0]).toBe('https://www.sacnilk.com/movie/drishyam_3_hindi_2026');
 expect(result.data.movies).toHaveLength(1);expect(result.data.movies[0].records.some((row:any)=>row.scope==='daily')).toBe(true);
 expect(saved.get('box_office_movies/sacnilk-drishyam-conclusion-2026').detailRefresh.status).toBe('validated');
 }finally{vi.useRealTimers();}
});

it('manually refreshes the overseas source through the existing public refresh job',async()=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(Date.parse(overseas.overseasAdvance.fetchedAt)+3600000));vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');
 try{
  const {db,saved}=store();const json=readFileSync(new URL('./fixtures/boxoffy/ramayana-refreshed.json',import.meta.url),'utf8'),html=readFileSync(new URL('./fixtures/boxoffy/ramayana-data-fields.html',import.meta.url),'utf8');
  saved.get('box_office_catalog/hindi-2026').movies.push({...structuredClone(overseas),overseasAdvanceUnavailable:true,stale:true});
  const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:overseas.source.verifiedTitle,release_date:overseas.source.releaseDate,poster_path:overseas.source.posterPath}):String(url).endsWith('.json')?json:html));
  const result=await manualCollections(db,{language:'Advance',movie:overseas.source.id},{preview:false,fetcher});
  expect(result.status).toBe('refreshed');expect(fetcher).toHaveBeenCalledTimes(3);expect(result.data.movies[0].overseasAdvance.fetchedAt).toBe(new Date(Date.parse(overseas.overseasAdvance.fetchedAt)+3600000).toISOString());
  expect(result.data.movies[0].overseasAdvanceUnavailable).toBe(false);
  expect(saved.get('collection_pipeline/overseas').snapshot.overseasAdvanceUnavailable).toBe(false);
  expect(result.data.movies[0].overseasAdvance.regions[0]).toMatchObject({id:'worldwide',tickets:39489,estimatedGross:738221});
  expect(saved.get('collection_pipeline/overseas').snapshot.overseasAdvance.regions.find((r:any)=>r.id==='uk')).toMatchObject({tickets:5678,shows:1436,listedShows:1437});
  expect(saved.get('collection_pipeline/overseas').snapshot.overseasAdvance.regions.find((r:any)=>r.id==='north-america').tickets).toBe(29911);
  const failed=await manualCollections(store().db,{language:'Advance',movie:overseas.source.id},{preview:false,fetcher:async()=>new Response('',{status:403})});
  expect(failed.status).toBe('failed');expect(failed.data.movies[0].overseasAdvance.regions.find((r:any)=>r.id==='north-america').tickets).toBe(29911);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();}
});

it.each([false,true])('released details refresh collection and overseas sources independently (overseas blocked: %s)',async blocked=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-11-06T03:00:00Z'));vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');
 try{
  const {db,saved}=store();const canonical={...structuredClone(overseas),source:{...overseas.source,id:'sacnilk-ramayana-fixture',sourceMovieId:'656908',canonicalUrl:'https://www.sacnilk.com/movie/ramayana_2026',advanceOnly:false},records:[{id:'worldwide',movieId:'sacnilk-ramayana-fixture',metric:'worldwide_gross',scope:'cumulative',language:'all',amount:100,importedAt:'2026-11-06T01:00:00Z'}]};
  saved.get('box_office_catalog/hindi-2026').movies=[canonical];
  const map=readFileSync(new URL('./fixtures/boxoffy/ramayana-refreshed.json',import.meta.url),'utf8'),page=readFileSync(new URL('./fixtures/boxoffy/ramayana-data-fields.html',import.meta.url),'utf8');
  const detail=`<link rel="canonical" href="${canonical.source.canonicalUrl}"><script type="application/ld+json">${JSON.stringify({'@type':'Movie',name:canonical.source.verifiedTitle,datePublished:canonical.source.releaseDate})}</script><script id="ratingWidgetConfig" type="application/json">{"targets":{"movie":{"fields":{"movie_id":656908}}}}</script><div><div>Worldwide</div><div>₹150 Cr</div></div>`;
  const fetcher=vi.fn(async(url:any)=>String(url).includes('boxoffy.com')&&blocked?new Response('',{status:403}):new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:overseas.source.verifiedTitle,release_date:overseas.source.releaseDate,poster_path:overseas.source.posterPath}):String(url).includes('sacnilk.com')?detail:String(url).endsWith('.json')?map:page));
  const result=await manualCollections(db,{language:'All',movie:canonical.source.id},{preview:false,fetcher});
  expect(result.status).toBe(blocked?'partial':'refreshed');const movie=result.data.movies[0];
  expect(movie.records.find((row:any)=>row.metric==='worldwide_gross'&&row.amount===150)).toBeTruthy();expect(movie.overseasAdvanceUnavailable).toBe(blocked);
  if(!blocked)expect(movie.overseasAdvance.fetchedAt).toBe('2026-11-06T03:00:00.000Z');
  expect(fetcher.mock.calls.some(([url])=>String(url).includes('boxoffy.com'))).toBe(true);expect(fetcher.mock.calls.some(([url])=>String(url).includes('sacnilk.com'))).toBe(true);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();}
});

it.each([false,true])('refreshes standalone overseas bookings independently of an India import lease/backoff (preview: %s)',async preview=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-10-18T19:00:00Z'));vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');
 try{
  const {db,saved}=store(),catalog=saved.get('box_office_catalog/hindi-2026');
  catalog.movies.push({...structuredClone(overseas),overseasAdvanceUnavailable:true});
  catalog.lease={token:'scheduler-owner',expiresAt:Date.now()+60000};catalog.nextAttemptAt='2026-10-18T20:00:00Z';catalog.lastFailure={message:'Unrelated India source delay'};
  const before=structuredClone(catalog),json=readFileSync(new URL('./fixtures/boxoffy/ramayana-refreshed.json',import.meta.url),'utf8'),html=readFileSync(new URL('./fixtures/boxoffy/ramayana-new-markets.html',import.meta.url),'utf8');
  const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:overseas.source.verifiedTitle,release_date:overseas.source.releaseDate,poster_path:overseas.source.posterPath}):String(url).endsWith('.json')?json:html));
  const result=await manualCollections(db,{language:'Advance',movie:overseas.source.id},{preview,fetcher});
  expect(result.status).toBe('refreshed');expect(fetcher).toHaveBeenCalledTimes(3);
  expect(result.data.movies[0].overseasAdvance.regions[0]).toMatchObject({estimatedGross:763248,tickets:40666});expect(result.data.movies[0].overseasAdvanceUnavailable).toBe(false);
  const after=saved.get('box_office_catalog/hindi-2026');
  if(preview)expect(after).toEqual(before);
  else{expect(after.lease).toEqual(before.lease);expect(after.nextAttemptAt).toBe(before.nextAttemptAt);expect(after.lastFailure).toEqual(before.lastFailure);expect(after.lastScheduledImportAt).toBe(before.lastScheduledImportAt);expect(after.movies.filter((m:any)=>m.source.id!==overseas.source.id)).toEqual(before.movies.filter((m:any)=>m.source.id!==overseas.source.id));}
 }finally{vi.useRealTimers();vi.unstubAllEnvs();}
});

it.each([false,true])('recovers the expanded UK source through real manual publication despite the previous parser cooldown (preview=%s)',async preview=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-10-25T02:00:00Z');vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');vi.stubEnv('VERCEL_ENV',preview?'preview':'production');
 try{
  const {db,saved}=store(),catalogs=structuredClone([...saved.entries()]);
  const json=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-25.json',import.meta.url),'utf8');
  const html=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-25.html',import.meta.url),'utf8');
  const pipeline=`collection_pipeline/${preview?'preview-backend-reliability-overseas':'overseas'}`;
  saved.set(pipeline,{status:'failed',adapterRevision:'boxoffy-published-rollups-2026-10-23',failure:{category:'parser',code:'parser_changed'},snapshot:overseas,sourceTimestamp:overseas.overseasAdvance.usScanAt,nextAllowedAt:'2026-10-25T08:00:00Z'});
  const previous=structuredClone(saved.get(pipeline));
  const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:overseas.source.verifiedTitle,release_date:overseas.source.releaseDate}):String(url).endsWith('.json')?json:html));
  const scope={language:'Advance',movie:overseas.source.id};
  const result=await manualCollections(db,scope,{preview,fetcher});
  expect(result).toMatchObject({status:'refreshed',preview});expect(fetcher).toHaveBeenCalledTimes(3);
  expect(result.data.movies[0]).toMatchObject({stale:false,overseasAdvanceUnavailable:false});
  expect(result.data.movies[0].overseasAdvance.regions[0]).toMatchObject({tickets:283538,estimatedGross:3057583});
  const uk=result.data.movies[0].overseasAdvance.regions.find((row:any)=>row.id==='uk');
  expect(uk).toMatchObject({tickets:10844,estimatedGross:146394,scope:'Multiple UK chains · Source estimate'});
  expect(uk.dates.reduce((n:number,row:any)=>n+row.tickets,0)).toBe(7704);
  if(preview)expect(saved.get(pipeline)).toEqual(previous);
  else expect(saved.get(pipeline)).toMatchObject({status:'refreshed',failure:null,adapterRevision:OVERSEAS_ADAPTER_REVISION,snapshot:{overseasAdvance:result.data.movies[0].overseasAdvance}});
  for(const [path,value]of catalogs)expect(saved.get(path)).toEqual(value);
  expect((await manualCollections(db,scope,{preview,fetcher})).status).toBe('cooldown');expect(fetcher).toHaveBeenCalledTimes(3);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();}
});

it.each([false,true])('recovers the real 26 October release-date change, preserving financial isolation (preview=%s)',async preview=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-10-26T11:30:00Z');vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');vi.stubEnv('VERCEL_ENV',preview?'preview':'production');
 try{
  const {db,saved}=store(),before=structuredClone([...saved.entries()]);
  const json=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-26.json',import.meta.url),'utf8');
  const html=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-26.html',import.meta.url),'utf8');
  const pipeline=`collection_pipeline/${preview?'preview-backend-reliability-overseas':'overseas'}`;
  saved.set(pipeline,{status:'failed',adapterRevision:'boxoffy-uk-multichain-2026-10-25',failure:{category:'parser',code:'parser_changed'},snapshot:overseas,sourceTimestamp:overseas.overseasAdvance.usScanAt,nextAllowedAt:'2026-10-26T17:00:00Z'});
  const previous=structuredClone(saved.get(pipeline));
  const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('themoviedb')?JSON.stringify({id:656908,title:overseas.source.verifiedTitle,release_date:'2026-11-04',release_dates:{results:[{iso_3166_1:'IN',release_dates:[{type:3,release_date:'2026-11-05T00:00:00.000Z'}]}]}}):String(url).endsWith('.json')?json:html));
  const scope={language:'Advance',movie:overseas.source.id};
  const result=await manualCollections(db,scope,{preview,fetcher});
  expect(result).toMatchObject({status:'refreshed',preview});expect(fetcher).toHaveBeenCalledTimes(3);
  expect(result.data.movies[0]).toMatchObject({stale:false,overseasAdvanceUnavailable:false,source:{releaseDate:'2026-11-05'}});
  expect(result.data.movies[0].overseasAdvance.regions[0]).toMatchObject({tickets:323144,estimatedGross:3423339});
  if(preview)expect(saved.get(pipeline)).toEqual(previous);
  else expect(saved.get(pipeline)).toMatchObject({status:'refreshed',failure:null,snapshot:{overseasAdvance:result.data.movies[0].overseasAdvance}});
  for(const [path,value]of before)expect(saved.get(path)).toEqual(value);
  expect((await manualCollections(db,scope,{preview,fetcher})).status).toBe('cooldown');expect(fetcher).toHaveBeenCalledTimes(3);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();}
});

it.each([{preview:false,partial:false},{preview:true,partial:false},{preview:false,partial:true},{preview:true,partial:true}])('publishes reconciled worldwide figures through storage (preview=$preview, partial dates and country accessors=$partial)',async({preview,partial})=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-10-27T23:00:00Z');vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');vi.stubEnv('VERCEL_ENV',preview?'preview':'production');
 try{
  const {db,saved}=store(),before=structuredClone([...saved]);
  const json=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-27.json',import.meta.url),'utf8'),original=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-27.html',import.meta.url),'utf8');
  const html=partial?original.replace("['Thu 5 Nov',4394]","['Thu 5 Nov',4393]")
   .replace("['Rest of world',0,0]","['Singapore',0,0],['Ireland',EXTRA.ie.tickets,EXTRA.ie.usd],['Rest of world',0,0]")
   .replace('function renderTotals()','const EXTRA={ie:{tickets:100,usd:1234}}; function renderTotals()')
   .replace('tix:naTix+','tix:100+naTix+').replace('usd:naUsd+','usd:1234+naUsd+'):original;
  const pipeline=`collection_pipeline/${preview?'preview-backend-reliability-overseas':'overseas'}`;
  saved.set(pipeline,{status:'failed',adapterRevision:'boxoffy-regional-release-2026-10-26',failure:{category:'parser',code:'parser_changed'},snapshot:overseas,sourceTimestamp:overseas.overseasAdvance.usScanAt,nextAllowedAt:'2026-10-28T05:00:00Z'});
  if(partial)saved.set(`box_office_public_refresh/${preview?'preview':'current'}-overseas`,{status:'failed',scope:{language:'Advance',movie:overseas.source.id},adapterRevision:'boxoffy-contract-diagnostics-2026-10-31',failure:{category:'parser',code:'parser_boxoffy_australia_counts'},nextAllowedAt:'2026-10-28T05:00:00Z'});
  const prior=structuredClone(saved.get(pipeline));
  const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:overseas.source.verifiedTitle,release_date:'2026-11-05'}):String(url).endsWith('.json')?json:html));
  const scope={language:'Advance',movie:overseas.source.id},result=await manualCollections(db,scope,{preview,fetcher});
  expect(result).toMatchObject({status:'refreshed',preview});expect(result.data.movies[0]).toMatchObject({stale:false,overseasAdvanceUnavailable:false});
  expect(result.data.movies[0].overseasAdvance.regions[0]).toMatchObject({tickets:397803+(partial?100:0),estimatedGross:4139292+(partial?1234:0)});
  if(partial){
   expect(result.data.movies[0].overseasAdvance.regions.find((r:any)=>r.id==='market-source-singapore')).toMatchObject({tickets:0,estimatedGross:0});
   expect(result.data.movies[0].overseasAdvance.regions.find((r:any)=>r.id==='market-source-ireland')).toMatchObject({tickets:100,estimatedGross:1234});
  }
  if(preview)expect(saved.get(pipeline)).toEqual(prior);else expect(saved.get(pipeline)).toMatchObject({status:'refreshed',failure:null,snapshot:{overseasAdvance:result.data.movies[0].overseasAdvance}});
  for(const [path,data]of before)expect(saved.get(path)).toEqual(data);
  expect((await manualCollections(db,scope,{preview,fetcher})).status).toBe('cooldown');expect(fetcher).toHaveBeenCalledTimes(3);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();}
});
it.each([false,true])('refreshes the current India report despite another public collection job (preview=%s)',async preview=>{
 const {RAMAYANA_INDIA_ADVANCE_URL}=await import('../utils/ramayanaAdvance.js');
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-10-27T23:00:00Z');
 try{
  const {db,saved}=store(),html=readFileSync(new URL('./fixtures/box-office/tracktollywood-ramayana-2026-10-27.html',import.meta.url),'utf8');
  const job=`box_office_public_refresh/${preview?'preview':'current'}`;
  saved.set(job,{status:'running',leaseUntil:'2026-10-27T23:01:00Z',scope:{language:'Tamil'}});const original=structuredClone([...saved]);
  const fetcher=vi.fn(async(url:any)=>String(url)==='https://api.firecrawl.dev/v2/scrape'?new Response(JSON.stringify({success:true,data:{rawHtml:html,metadata:{statusCode:200,sourceURL:RAMAYANA_INDIA_ADVANCE_URL,url:RAMAYANA_INDIA_ADVANCE_URL,proxyUsed:'basic'}}})):new Response('',{status:403}));
  const result=await manualCollections(db,{language:'Advance',movie:'sacnilk-9986'},{preview,fetcher});
  expect(result).toMatchObject({status:'refreshed',preview});expect(result.data.movies[0]).toMatchObject({stale:false,records:[{amount:12.9,tickets:239199,shows:6124}]});
  expect(saved.get(job)).toEqual(original.find(([path])=>path===job)?.[1]);
  if(preview)for(const [path,data]of original)expect(saved.get(path)).toEqual(data);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();}
});

it.each([false,true])('Advance-list Refresh includes the dedicated Ramayana India producer and retains partial-source results (preview=%s)',async preview=>{
 const {RAMAYANA_INDIA_ADVANCE_URL}=await import('../utils/ramayanaAdvance.js');
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-10-27T23:00:00Z');
 try{
  const {db,saved}=store(),before=structuredClone([...saved]);
  const html=readFileSync(new URL('./fixtures/box-office/tracktollywood-ramayana-2026-10-27.html',import.meta.url),'utf8');
  const fetcher=vi.fn(async(url:any)=>String(url)==='https://api.firecrawl.dev/v2/scrape'
   ?new Response(JSON.stringify({success:true,data:{rawHtml:html,metadata:{statusCode:200,sourceURL:RAMAYANA_INDIA_ADVANCE_URL,url:RAMAYANA_INDIA_ADVANCE_URL,proxyUsed:'basic'}}}))
   :new Response('',{status:403}));
  const request={language:'Advance'};
  const result=await manualCollections(db,request,{preview,fetcher});
  expect(fetcher.mock.calls.some(([url])=>String(url)==='https://api.firecrawl.dev/v2/scrape')).toBe(true);
  expect(['partial','refreshed']).toContain(result.status);
  expect(result.data.movies.find((movie:any)=>movie.source.id==='sacnilk-9986')).toMatchObject({source:{advanceCheckStatus:'validated'},records:[{amount:12.9,tickets:239199,shows:6124}]});
  if(preview)for(const [path,value]of before)expect(saved.get(path)).toEqual(value);
  const count=fetcher.mock.calls.length;
  expect((await manualCollections(db,request,{preview,fetcher})).status).toBe('cooldown');
  expect(fetcher).toHaveBeenCalledTimes(count);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();}
});

function kingFeed(){
 const countries=king.overseasAdvance.regions.slice(2).map(r=>({
  iso:r.id==='uk'?'GB':r.id.replace('market-','').toUpperCase(),name:r.label,
  tickets:10,blocked:2,usd:100,gross:80,shows:4,cinemas:2,src:'counted',cities:[]
 }));
 countries.push({...countries[0],iso:'IN',tickets:900});
 return {film:'King',release:'2026-12-24',asOf:'2026-12-17T01:00:00Z',demo:false,countries};
}
it('reconciles overseas sales without India, house seats or duplicate North America',()=>{
 const feed=kingFeed(),now=new Date('2026-12-17T02:00:00Z');
 const movie=parseKing(feed,now);
 expect(movie.overseasAdvance.regions[0]).toMatchObject({countryCount:18,tickets:144,estimatedGross:1440});
 expect(boxOfficeCatalogView([movie],'Advance','2026-12-17')).toEqual([movie]);
 expect(()=>parseKing({...feed,demo:true},now)).toThrow();
 expect(()=>parseKing({...feed,film:'King 2'},now)).toThrow();
 expect(()=>parseKing({...feed,countries:feed.countries.slice(1)},now)).toThrow();
});
it.each([true,false])('refreshes King independently and retains verified totals after a bad response (preview=%s)',async preview=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-12-17T02:00:00Z');
 vi.stubEnv('VERCEL_ENV',preview?'preview':'production');
 try{
  const {db,saved}=store(),scope={language:'Advance',movie:king.source.id};
  const fetcher=vi.fn(async()=>Response.json(kingFeed()));
  const result=await manualCollections(db,scope,{preview,fetcher});
  expect(result.status).toBe('refreshed');
  expect(fetcher).toHaveBeenCalledWith('https://www.boxoffy.com/king-live.json',expect.anything());
  expect(result.data.movies[0].overseasAdvance.regions[0].tickets).toBe(144);
  vi.setSystemTime('2026-12-17T03:00:00Z');
  const failed=await manualCollections(db,scope,{preview,fetcher:async()=>Response.json({...kingFeed(),demo:true})});
  expect(failed.status).toBe('failed');
  expect(failed.data.movies[0].overseasAdvance.regions[0].tickets).toBe(144);
  expect(saved.has('collection_pipeline/king-overseas')).toBe(!preview);
 }finally{vi.useRealTimers();vi.unstubAllEnvs();}
});

it('keeps King India and overseas independent on preview, including when an India refresh fails',async()=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-12-18T12:00:00Z');
 try {
  const {db,saved}=store();
  const options={preview:true},india={language:'Advance',movie:'india-king-1145110'},abroad={...india,movie:'overseas-king-1145110'};
  const list=await readManualCollections(db,{language:'Advance'},options);
  const cards=list.data!.movies.filter(movie=>movie.source.tmdbId===1145110 || movie.source.id===abroad.movie);
  expect(cards.map(movie=>movie.source.id).sort()).toEqual([india.movie,abroad.movie]);
  const overseas=await readManualCollections(db,abroad,options);
  const fetcher=vi.fn(async (url:string)=>new Response('unavailable',{status:503}));
  const result=await manualCollections(db,india,{...options,fetcher});
  expect(fetcher.mock.calls.length).toBeGreaterThan(0);
  expect(fetcher.mock.calls.every(([url])=>url==='https://tracktollywood.com/box-office-collection/king/' || url==='https://nexaboxoffice.com/movie/king/india/' || url==='https://www.sacnilk.com/livetracker/King_2026_Advance-Booking-Live' || url==='https://api.firecrawl.dev/v2/scrape')).toBe(true);
  expect(result.failure).toMatchObject({code:'source_unavailable',httpStatus:503});
  expect(saved.has('box_office_public_refresh/preview-king-india')).toBe(true);
  expect(await readManualCollections(db,abroad,options)).toEqual(overseas);
  const movie=result.data!.movies[0];
  expect(movie.overseasAdvance).toBeUndefined();
  expect(movie.advanceReport.summary).toMatchObject({cities:244,cinemas:818,tickets:{value:142123,withoutBlocked:null}});
  expect(movie.advanceReport.formats[0]).toMatchObject({averageTicketPrice:421,label:'2D'});
  expect(movie.advanceReport.cities.filter(row=>row.language==='all')).toHaveLength(20);
  expect(movie.advanceReport.states).toHaveLength(28);
  expect(movie.advanceReport.showDate).toBe('2026-12-24');
  expect(movie.advanceReport.pic.sold.tickets).toBe(105474);
  expect(JSON.stringify([cards,movie,overseas.data])).not.toMatch(/sacnilk|boxoffy|tracktollywood/i);
 }finally{vi.useRealTimers();}
});

describe('King opening day India report',()=>{
 const html=readFileSync(new URL('./fixtures/box-office/king-india-opening.html',import.meta.url),'utf8');
 const url='https://tracktollywood.com/box-office-collection/king/';
 const scope={movie:'india-king-1145110',language:'Advance'};
 const pic=readFileSync(new URL('./fixtures/box-office/king-pic.html',import.meta.url),'utf8');
 const gross=readFileSync(new URL('./fixtures/box-office/king-opening-gross.html',import.meta.url),'utf8');
 it.each(['both','opening','gross'])('updates independent King reports when %s succeeds',async success=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-12-19T19:00:00Z');
  vi.stubEnv('VERCEL_ENV','preview');
  try{
   const {db,saved}=store();
   const fetcher=vi.fn(async(input:string,options:RequestInit)=>{
    if(input==='https://nexaboxoffice.com/movie/king/india/')return new Response(pic);
    if(input==='https://www.sacnilk.com/livetracker/King_2026_Advance-Booking-Live')return new Response(success==='opening'?'bad data':gross);
    if(input===url)return new Response('no card');
    if(success==='gross')return new Response('denied',{status:403});
    expect(input).toBe('https://api.firecrawl.dev/v2/scrape');
    expect(JSON.parse(String(options.body))).toMatchObject({url,proxy:'basic',maxAge:0});
    return Response.json({success:true,data:{metadata:{statusCode:200,sourceURL:url,url,proxyUsed:'basic'},rawHtml:html}});
   });
   const result=await manualCollections(db,scope,{preview:true,fetcher});
   expect(result.status).toBe(success==='both'?'refreshed':'partial');
   expect(fetcher).toHaveBeenCalledTimes(4);
   expect(result.data!.movies[0].advanceReport.pic.sold.tickets).toBe(105474);
   expect(saved.get('collection_pipeline/preview-king-india-pic').status).toBe('refreshed');
   expect(saved.get('collection_pipeline/preview-king-india-opening-gross').status).toBe(success==='opening'?'failed':'refreshed');
   expect(result.data!.movies[0].advanceReport.indiaWithoutBlocked).toMatchObject({gross:5.0827877,showDate:'2026-12-24',tickets:123585});
   expect(result.retryAfter).toBe(0);
   const movie=result.data!.movies[0],report=movie.advanceReport;
   expect(movie.records).toHaveLength(1);
   expect(movie.advanceHeadline).toBeUndefined();
   expect(report).toMatchObject({period:'day',showDate:'2026-12-24',dataAsOf:'2026-12-18T11:07:00.000Z',blockedSeatAdjustments:false,
    summary:{gross:{value:5.99},tickets:{value:142123},averageTicketPrice:422,fastFilling:179,housefull:5},
    chains:{tickets:{value:89046},sharePercent:71.5},areaTotal:{shows:114,tickets:{value:9289}}});
   expect(report).not.toHaveProperty('excludingBlocked');
   expect(report).not.toHaveProperty('seatPeriods');
   expect(saved.get('collection_pipeline/preview-king-india-opening').status).toBe(success==='gross'?'failed':'refreshed');
   expect(report.languageTotals).toHaveLength(4);
   expect(report.formats).toHaveLength(2);
   expect(report.areas).toHaveLength(8);
   expect(report.cities[0]).toMatchObject({label:'Mumbai',averageTicketPrice:483});
   expect(JSON.stringify(result.data)).not.toMatch(/tracktollywood|sacnilk|boxoffy|firecrawl|nexaboxoffice/i);
   expect(saved.has('collection_pipeline/king-india-opening')).toBe(false);
   expect(saved.has('collection_pipeline/preview-king-india-opening')).toBe(true);
  }finally{vi.useRealTimers();vi.unstubAllEnvs();}
 });
 it('keeps the direct 403 hold while retrying the independent opening reader',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-12-20T14:00:00Z');
  vi.stubEnv('VERCEL_ENV','preview');
  try{
   const {db,saved}=store();
   const failed={status:'failed',adapterRevision:'king-opening-refresh-v5',transportRevision:'king-opening-refresh-v5',
    failure:{category:'access_denied',code:'source_http_403',httpStatus:403},nextAllowedAt:'2026-12-20T19:00:00Z'};
   saved.set('collection_source_health/tracktollywood',failed);
   saved.set('box_office_public_refresh/preview-king-india',{...failed,scope});
   saved.set('collection_pipeline/preview-king-india-opening',failed);
   const fetcher=vi.fn(async(input:string)=>{
    if(input.includes('firecrawl'))return Response.json({success:true,data:{metadata:{statusCode:200,sourceURL:url,url,proxyUsed:'basic'},rawHtml:html}});
    return new Response(input.includes('nexaboxoffice')?pic:gross);
   });
   for(let n=0;n<2;n++){
    const result=await manualCollections(db,scope,{preview:true,fetcher});
    expect(result.status).toBe('refreshed');
    expect(result.retryAfter).toBe(0);
   }
   expect(fetcher.mock.calls.filter(([input])=>input.includes('firecrawl'))).toHaveLength(2);
   expect(fetcher.mock.calls.some(([input])=>input===url)).toBe(false);
   expect(saved.get('collection_source_health/tracktollywood')).toEqual(failed);
  }finally{vi.useRealTimers();vi.unstubAllEnvs();}
 });
 it('repairs both parser cooldowns and reads again immediately, including unclassified shows',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-12-20T14:00:00Z');
  vi.stubEnv('VERCEL_ENV','preview');
  try{
   const {db,saved}=store();
   const failed={status:'failed',adapterRevision:'old',failure:{category:'parser',code:'parser_king_language_changed'},nextAllowedAt:'2026-12-20T19:00:00Z'};
   saved.set('box_office_public_refresh/preview-king-india',{...failed,scope});
   saved.set('collection_pipeline/preview-king-india-opening',failed);
   const page=html.replace('>Bengali<','>Unknown<');
   expect(page).not.toBe(html);
   let reads=0;
   const fetcher=async(input:string,options:RequestInit)=>{
    if(input===url){
     expect(options.cache).toBe('no-store');
     reads++;
     return new Response(reads===1?page:html);
    }
    return new Response(input.includes('nexaboxoffice')?pic:gross);
   };
   const first=await manualCollections(db,scope,{preview:true,fetcher});
   expect(first.data!.movies[0].advanceReport.languageTotals.at(-1).label).toBe('Unknown');
   expect(first.retryAfter).toBe(0);
   const second=await manualCollections(db,scope,{preview:true,fetcher});
   expect(second.status).toBe('refreshed');
   expect(second.data!.movies[0].advanceReport.languageTotals.at(-1).label).toBe('Bengali');
   expect(reads).toBe(2);
   const {publishKingPage}=await import('../server/box-office/king-india.js');
   expect(await publishKingPage(db,'opening',page)).toBe('refreshed');
   expect(saved.get('collection_pipeline/king-india-opening').snapshot.advanceReport.summary.gross.value).toBe(5.99);
  }finally{vi.useRealTimers();vi.unstubAllEnvs();}
 });
 it('rejects the wrong film, day, scope, revision and contradictory totals',async()=>{
  const {parseTrackKing}=await import('../server/box-office/tracktollywood-ramayana.js');
  const {default:seed}=await import('../server/box-office/king-india-snapshot.json');
  for(const [from,to] of [['Siddharth Anand','Another director'],['2026-12-24','2026-12-25'],['India Advance','Worldwide'],['16:37','15:37'],['142,052','142,053'],['71.5%','12.0%'],['tt-ac-pic-name','unknown']]){
   const invalid=html.replaceAll(from,to);expect(invalid).not.toBe(html);
   expect(()=>parseTrackKing(invalid,'2026-12-18T12:00:00Z',seed)).toThrow();
  }
 });
});

it('uses only the verified KING opening-day gross without blocks, even after later days open',async()=>{
 const {parseKingOpeningGross}=await import('../server/box-office/advance.js');
 const html=readFileSync(new URL('./fixtures/box-office/king-opening-gross.html',import.meta.url),'utf8');
 const at='2026-12-18T16:30:00Z';
 expect(parseKingOpeningGross(html.replace('DATES = [','DATES = [{"label":"Day 2","sd":"2026-12-25","wob":3},'),at).gross).toBe(5.0827877);
 for(const [from,to] of [['"King"','"Other"'],['2026-12-24','2026-12-25'],['"wob"','"other"'],['5.0827877','10'],['123585','999999']]){
  expect(()=>parseKingOpeningGross(html.replace(from,to),at)).toThrow();
 }
});

it('publishes only KING Day 1 national chains, keeps both modes together and rejects regressions',async()=>{
 const {parseKingPic}=await import('../server/box-office/king-pic.js');
 const {publishKingPage,readKingIndia}=await import('../server/box-office/king-india.js');
 const {db}=store();
 const page=readFileSync(new URL('./fixtures/box-office/king-pic.html',import.meta.url),'utf8');
 const now='2026-12-19T21:00:00Z';
 const data=parseKingPic(page,now);
 expect(data).toMatchObject({sold:{tickets:105474,gross:5.2139785},inclusive:{tickets:142099,gross:6.8897858},shows:2802,theatres:387});
 for(const [from,to] of [['/king/','/wrong/'],['2026-12-24','2026-12-25'],['"day1"','"day2"'],['"advance"','"collections"'],['"INOX"','"PVR"'],['105474','215406'],['"b":[68897858','"bad":[68897858'],['18:23:51','22:23:51']]){
  expect(()=>parseKingPic(page.replace(from,to),now)).toThrow();
 }
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
 try{
  await expect(publishKingPage(db,1,page)).rejects.toThrow('Invalid KING report');
  expect(await publishKingPage(db,'pic',page.replace('18:23:51','20:23:51'))).toBe('refreshed');
  expect(await publishKingPage(db,'pic',page)).toBe('older');
  expect((await readKingIndia(db,false)).advanceReport.pic.dataAsOf).toBe('2026-12-19T20:23:51.607Z');
 }finally{vi.useRealTimers();}
});

it('refreshes KING show dates and date-specific PIC together after release',async()=>{
 vi.useFakeTimers();
 try{
  vi.setSystemTime(new Date('2026-12-24T00:05:00+05:30'));
  const {db,saved}=store();
  const {collectKingIndia,readKingIndia}=await import('../server/box-office/king-india.js');
  const {parseKingDays}=await import('../server/box-office/advance.js');
  const {publicBoxOfficeData}=await import('../server/box-office/public-data.js');
  const {boxOfficeCatalogView}=await import('../utils/boxOfficeCatalogView.js');
  const {kingNextDay}=await import('../utils/kingAdvance.js');
  const link='/quicknews/King_2026_Second_Day_Advance_Booking_Report';
  const rows=[{label:'Day 2',url:link,sd:'2026-12-25',gross:18,wob:15,tickets:550000,ticketsWob:400000,shows:15000,occ:16,occWob:12}];
  const html='<h1>King</h1><span id="metaDate">Thu 24 Dec 2026</span><span id="metaUpdated">12:03 AM IST</span><script>const FILM = {"name":"King","release":"Thu 24 Dec 2026","langs":"Hindi, Tamil, Telugu"}; const DAYS = [{"headKind":"day"}]; const DATES = '+JSON.stringify(rows)+';</script>';
  const midnight=html.replace('12:03 AM IST','11:00 PM IST').replace('[{"headKind":"day"}]',
   '[{"headKind":"overall","isLive":false},{"headKind":"day","isLive":true,"date":"Thu 24 Dec","year":"2026","figDate":"23 Dec","figAt":"11:00 PM IST","updated":"11:00 PM IST"}]');
  expect(parseKingDays(midnight,new Date().toISOString()).dataAsOf).toBe('2026-12-23T17:30:00.000Z');
  expect(()=>parseKingDays(midnight.replace('23 Dec','22 Dec'),new Date().toISOString())).toThrow();
  const page=readFileSync(new URL('./fixtures/box-office/king-pic.html',import.meta.url),'utf8');
  const day=JSON.parse(page.match(/<script[^>]+>(.+)<\/script>/)![1]).days[0];
  const second={...day,s:'day2',slug:'2',l:'Day 2',dt:'Fri 25 Dec'};
  const expanded=page.replace('"days":[','"days":['+JSON.stringify(second)+',');
  const detail=readFileSync(new URL('./fixtures/box-office/sacnilk-second-day-advance.html',import.meta.url),'utf8')
   .replaceAll('Jailer 2','King').replaceAll('Jailer_2_2025','King_2026').replaceAll('15 Oct','24 Dec').replaceAll('16 Oct','25 Dec')
   .replace('October 11','December 23').replaceAll('8:20 PM','11:28 PM').replaceAll('7:20 PM','11:25 PM');
  const fetcher=vi.fn(async(input:string)=>new Response(input.includes('nexaboxoffice')?expanded:input.endsWith(link)?detail:html));
  const result=await collectKingIndia(db,{preview:false,fetcher});
  expect(result.status).toBe('refreshed');
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(fetcher.mock.calls.map(call=>call[0])).toEqual(expect.arrayContaining([expect.stringContaining('/livetracker/King_2026'),expect.stringContaining('nexaboxoffice')]));
  const {parseKingPicDays}=await import('../server/box-office/king-pic.js');
  expect(parseKingPicDays(page.replace('"n":{','"absent":{'),new Date().toISOString()).reports).toEqual([]);
  for(const invalid of [expanded.replace('Fri 25 Dec','Thu 24 Dec'),expanded.replace('105474','999999'),expanded.replace('day2','day3')]){
   expect(parseKingPicDays(invalid,new Date().toISOString()).reports.map(row=>row.showDate)).toEqual(['2026-12-24']);
  }
  expect(saved.has('collection_pipeline/king-india-days')).toBe(true);
  const movie=await readKingIndia(db,false);
  const response=publicBoxOfficeData({movies:[movie]},{language:'Advance',movie:movie.source.id}).movies[0];
  expect(response.advanceDayReports[0]).toMatchObject({showDate:'2026-12-25',summary:{shows:1804}});
  expect(JSON.stringify(response)).not.toMatch(/sacnilk|tracktollywood|nexaboxoffice/i);
  expect(movie.advanceReport.pic.showDate).toBe('2026-12-24');
  expect(movie.advanceReport.picDays.reports.find(row=>row.showDate==='2026-12-25').sold.tickets).toBe(105474);
  const visible=publicBoxOfficeData({movies:[movie]},{language:'Advance'}).movies;
  expect(visible).toHaveLength(1);
  expect(JSON.stringify(visible)).not.toMatch(/sacnilk|tracktollywood|nexaboxoffice/i);
  expect(kingNextDay(visible[0],'2026-12-24')).toMatchObject({gross:18,soldGross:15,tickets:550000});
  expect(boxOfficeCatalogView([movie],'All')).toHaveLength(0);
  expect(boxOfficeCatalogView([movie],'Advance','2026-12-25')).toHaveLength(0);
  for(const invalid of [html.replace('Day 2','Day 3'),html.replace('400000','600000'),html.replaceAll('King','Other'),html.replace('2026-12-25','2026-12-24')]){
   expect(()=>parseKingDays(invalid,new Date().toISOString())).toThrow();
  }
 }finally{vi.useRealTimers();}
});
