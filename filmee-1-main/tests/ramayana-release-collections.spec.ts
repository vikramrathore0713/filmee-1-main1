import snapshot from '../server/box-office/ramayana-collections-snapshot.json' with {type:'json'};
import {withVerifiedRamayanaCollections} from '../server/box-office/ramayana-collection-fallback.js';
import {sourceTransport} from '../server/collection/provider.js';
import {markOverdue} from '../server/box-office/public-data.js';
import {manualCollections} from '../server/box-office/manual-refresh.js';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {parseTrackRamayanaCollections,parseSacnilkRamayanaCollections,fetchRamayanaCollections,reconcileRamayanaCollections,attachRamayanaBookings} from '../server/box-office/ramayana-collections.js';
import {fetchRamayanaAdvance,refreshRamayanaAdvance} from '../server/box-office/ramayana-advance.js';
import {ramayanaIndia} from '../server/box-office/ramayana-seed.js';
import {RAMAYANA_INDIA_ADVANCE_URL,RAMAYANA_INDIA_LIVE_URL,RAMAYANA_MOVIE_URL,RAMAYANA_INR_ID} from '../utils/ramayanaAdvance.js';
import {boxOfficeCatalogView} from '../utils/boxOfficeCatalogView.js';
import {keepNewerBoxOfficeFigures} from '../utils/advanceReportFreshness';
import {mergeCatalog,readMovie} from '../server/box-office/catalog-store.js';
import {refreshRamayanaCollections} from '../server/box-office/ramayana-collection-store.js';
const html=readFileSync(new URL('./fixtures/box-office/tracktollywood-ramayana-2026-11-05.html',import.meta.url),'utf8');
const clock=()=>new Date('2026-11-05T11:10:00Z');
const seed=()=>structuredClone(ramayanaIndia);
const source=(body=html)=>vi.fn(async(url:any)=>{
 const value=String(url);
 if(value===RAMAYANA_MOVIE_URL)return new Response('Not published',{status:200});
 if(value===RAMAYANA_INDIA_LIVE_URL)return new Response('',{status:503});
 if(value===RAMAYANA_INDIA_ADVANCE_URL)return new Response(body);
 if(value.includes('/feed/'))return new Response('',{status:403});
 if(value.includes('/wp-json/'))return new Response('',{status:503});
 return new Response(JSON.stringify({success:true,data:{rawHtml:body,metadata:{statusCode:200,sourceURL:RAMAYANA_INDIA_ADVANCE_URL,url:RAMAYANA_INDIA_ADVANCE_URL,proxyUsed:'basic'}}}));
});
afterEach(()=>vi.useRealTimers());
const store=()=>{
 const saved=new Map<string,any>([['box_office_catalog/hindi-2026',{movies:[seed()]}]]);
 const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(saved.get(path))})}),runTransaction:async(fn:any)=>{
  const writes:any[]=[];const result=await fn({get:(ref:any)=>ref.get(),set:(ref:any,data:any)=>writes.push([ref.path,structuredClone(data)])});for(const [path,data]of writes)saved.set(path,data);return result;
 }};return {db,saved};
};
describe('Ramayana release-day collections',()=>{
 it('reads the live theatrical gross without relabelling advance sales as net or worldwide collections',()=>{
  const movie=parseTrackRamayanaCollections(html,clock().toISOString(),seed());
  expect(movie.source).toMatchObject({id:RAMAYANA_INR_ID,tmdbId:656908,advanceOnly:false,collectionSourceUrl:RAMAYANA_INDIA_ADVANCE_URL,collectionsUpdatedAt:'2026-11-05T10:34:00.000Z'});
  expect(movie.records.map((r:any)=>[r.metric,r.scope,r.collectionDate,r.amount])).toEqual([
   ['india_gross','cumulative',null,45.89],['india_gross','daily','2026-11-04',0.0397],['india_gross','daily','2026-11-05',45.85],
  ]);
  expect(movie.records.every((r:any)=>r.status==='live_estimate'&&r.sourceUrl===RAMAYANA_INDIA_ADVANCE_URL)).toBe(true);
  expect(boxOfficeCatalogView([movie],'All','2026-11-05')).toHaveLength(1);
  expect(boxOfficeCatalogView([movie],'Advance','2026-11-05')).toHaveLength(0);
 });
 it.each([
  ['advance scope',(s:string)=>s.replace('"state":"live"','"state":"advance"')],
  ['wrong currency',(s:string)=>s.replaceAll('₹','$')],
  ['wrong metric',(s:string)=>s.replace('"headlineLabel":"India Gross"','"headlineLabel":"India Net"')],
  ['wrong film',(s:string)=>s.replace('"name":"Ramayana: Part 1"','"name":"Different film"')],
  ['wrong release',(s:string)=>s.replace('"dateCreated":"2026-11-05"','"dateCreated":"2026-11-06"')],
  ['wrong day',(s:string)=>s.replace('data-day="1"','data-day="2"')],
  ['future clock',(s:string)=>s.replaceAll('2026-11-05 16:04 IST','2026-11-06 16:04 IST')],
  ['ambiguous gross',(s:string)=>s.replace('>Tickets</span>','>Gross</span>')],
 ])('rejects %s instead of publishing incorrect money',(_label,change)=>{
  expect(()=>parseTrackRamayanaCollections(change(html),clock().toISOString(),seed())).toThrow();
 });
 it('keeps the verified Ramayana identity visible after release even if booking discovery never succeeded',()=>{
  expect(boxOfficeCatalogView([seed()],'All','2026-11-05')).toHaveLength(1);
  expect(boxOfficeCatalogView([seed()],'Advance','2026-11-05')).toHaveLength(0);
 });
 it('switches the existing automatic/manual collector to live collections on release day',async()=>{
  const movie=await fetchRamayanaAdvance(seed(),{clock,fetcher:source()});
  expect(movie.source.advanceOnly).toBe(false);expect(movie.source.advanceCheckStatus).toBe('validated');
  expect(movie.records.find((r:any)=>r.scope==='cumulative')?.amount).toBeCloseTo(45.89,3);
 });
 it('uses collection-check freshness after release instead of the historical advance clock',()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(clock());
  const previous=seed();previous.source.advanceFetchedAt='2026-11-04T08:00:00Z';previous.records=[{metric:'advance_booking_gross',amount:40,importedAt:previous.source.advanceFetchedAt}];
  const movie=parseTrackRamayanaCollections(html,clock().toISOString(),previous);movie.source.advanceCheckAt=clock().toISOString();
  expect(markOverdue(movie).stale).toBe(false);
  expect(markOverdue({...movie,source:{...movie.source,advanceCheckStatus:'failed'}}).stale).toBe(true);
 });
 it('reads the released publisher page directly without using the extractor quota',async()=>{
  const fetcher=source();const movie=await fetchRamayanaCollections(seed(),{clock,fetcher});
  expect(movie.source.advanceCheckStatus).toBe('validated');
  expect(fetcher.mock.calls.map((call:any)=>String(call[0]))).toContain(RAMAYANA_INDIA_ADVANCE_URL);
  expect(fetcher.mock.calls.map((call:any)=>String(call[0]))).not.toContain('https://api.firecrawl.dev/v2/scrape');
 });
 it.each([403,429])('uses only permitted fallback behavior for publisher HTTP %s',async status=>{
  const fallback=source();const fetcher=vi.fn(async(url:any)=>String(url)===RAMAYANA_INDIA_ADVANCE_URL?new Response('',{status}):fallback(url));
  const movie=await fetchRamayanaCollections(seed(),{clock,fetcher});
  const extraction=fetcher.mock.calls.some((call:any)=>String(call[0])==='https://api.firecrawl.dev/v2/scrape');
  expect(extraction).toBe(status===403);expect(movie.source.advanceCheckStatus).toBe(status===403?'validated':'failed');
 });
 it('preserves the extractor cooldown and shares a separate circuit for publisher rate limits',async()=>{
  const {db,saved}=store();const extractor={nextAllowedAt:'2026-11-06T00:00:00Z',failure:{code:'extractor_http_429'}};
  saved.set('collection_source_health/extractor',extractor);
  const fetcher=vi.fn(async()=>new Response('',{status:429,headers:{'retry-after':'60'}}));
  const guarded=sourceTransport(db,fetcher,{clock:()=>+clock()});
  expect((await guarded(RAMAYANA_INDIA_ADVANCE_URL,{})).status).toBe(429);
  await expect(guarded(RAMAYANA_INDIA_ADVANCE_URL,{})).rejects.toThrow();expect(fetcher).toHaveBeenCalledOnce();
  expect(saved.get('collection_source_health/extractor')).toEqual(extractor);
  expect(saved.get('collection_source_health/tracktollywood').failure.category).toBe('rate_limited');
 });
 it('compares matching observations by revision and preserves complementary metrics',()=>{
  const track=parseTrackRamayanaCollections(html,clock().toISOString(),seed());
  const gross=track.records.filter((row:any)=>row.metric==='india_gross').map((row:any)=>({...row,id:'sacnilk-'+row.id,amount:row.scope==='cumulative'?50:row.releaseDay===1?49.9603:row.amount,sourceUrl:RAMAYANA_MOVIE_URL}));
  const sac={...track,source:{...track.source,sourceName:'Sacnilk',collectionSourceUrl:RAMAYANA_MOVIE_URL,collectionsUpdatedAt:'2026-11-05T10:00:00Z'},records:[...gross,{...gross[0],id:'sacnilk-worldwide',metric:'worldwide_gross',territory:'worldwide',amount:100}]};
  const higher=reconcileRamayanaCollections(seed(),[track,sac],clock().toISOString());
  expect(higher.records.find((row:any)=>row.metric==='india_gross'&&row.scope==='daily'&&row.releaseDay===1).sourceUrl).toBe(RAMAYANA_MOVIE_URL);
  const day2={...track,source:{...track.source,collectionsUpdatedAt:'2026-11-06T02:00:00Z'},records:[...track.records,{...track.records.at(-1),id:'track-day-2',collectionDate:'2026-11-06',reportingPeriod:'2026-11-06',releaseDay:2,amount:5}]};
  const current=reconcileRamayanaCollections(seed(),[sac,day2],'2026-11-06T02:01:00Z');
  expect(current.records.some((row:any)=>row.metric==='india_gross'&&row.releaseDay===2&&row.sourceUrl===RAMAYANA_INDIA_ADVANCE_URL)).toBe(true);expect(current.records.find((row:any)=>row.metric==='worldwide_gross').amount).toBe(100);
  expect(keepNewerBoxOfficeFigures([sac],[current])[0]).toBe(current);
  expect(keepNewerBoxOfficeFigures([current],[sac])[0]).toBe(current);
 });
 it('derives coherent cumulative cards from a newer complete daily provider bundle',()=>{
  const base=parseTrackRamayanaCollections(html,clock().toISOString(),seed()),row=base.records.find((item:any)=>item.scope==='daily'&&item.releaseDay===1);
  const make=(metric:string,day:number,amount:number)=>({...row,id:`sac-${metric}-${day}`,metric,scope:'daily',collectionDate:`2026-11-0${4+day}`,reportingPeriod:`2026-11-0${4+day}`,releaseDay:day,amount,sourceUrl:RAMAYANA_MOVIE_URL});
  const primary={...base,source:{...base.source,sourceName:'Sacnilk',collectionSourceUrl:RAMAYANA_MOVIE_URL,collectionsUpdatedAt:'2026-11-06T11:00:00Z'},records:[
   make('india_net',1,64.85),make('india_net',2,48.05),make('india_gross',1,77.5),make('india_gross',2,57.3),
   {...row,id:'sac-overseas',metric:'overseas_gross',scope:'cumulative',collectionDate:null,reportingPeriod:'to-date',releaseDay:null,territory:'overseas',amount:50,sourceUrl:RAMAYANA_MOVIE_URL},
   {...row,id:'sac-worldwide',metric:'worldwide_gross',scope:'cumulative',collectionDate:null,reportingPeriod:'to-date',releaseDay:null,territory:'worldwide',amount:127.5,sourceUrl:RAMAYANA_MOVIE_URL},
  ]};
  const result=reconcileRamayanaCollections(base,[primary],'2026-11-06T11:01:00Z');
  expect(Object.fromEntries(result.records.filter((item:any)=>item.scope==='cumulative').map((item:any)=>[item.metric,item.amount]))).toEqual({
   india_net:112.9,india_gross:134.8,overseas_gross:50,worldwide_gross:127.5,
  });
 });
 it('uses the higher advance value per show date and keeps future booking dates',()=>{
  const movie=parseTrackRamayanaCollections(html,clock().toISOString(),seed()),base={...movie,records:[...movie.records,{id:'track-day-2',metric:'advance_booking_gross',collectionDate:'2026-11-06',amount:31.22,importedAt:'2026-11-06T02:00:00Z'}]};
  const bookings={source:{availableLanguages:['Hindi'],advanceUpdatedAt:'2026-11-06T02:30:00Z'},records:[{id:'sac-day-2',metric:'advance_booking_gross',collectionDate:'2026-11-06',amount:30.63,importedAt:'2026-11-06T02:30:00Z'},{id:'sac-day-3',metric:'advance_booking_gross',collectionDate:'2026-11-07',amount:31.04,importedAt:'2026-11-06T02:30:00Z'}]};
  const result=attachRamayanaBookings(base,bookings,'2026-11-06T02:31:00Z');
  expect(result.records.filter((row:any)=>row.metric==='advance_booking_gross').map((row:any)=>[row.collectionDate,row.amount])).toEqual([['2026-11-06',31.22],['2026-11-07',31.04]]);
 });
 it('rejects regressed or future Sacnilk publication clocks instead of stamping stale money as fresh',()=>{
  const primary=(updated:string,amount:number)=>`<link rel="canonical" href="${RAMAYANA_MOVIE_URL}"><meta property="article:modified_time" content="${updated}"><script type="application/ld+json">${JSON.stringify({'@type':'Movie',name:'Ramayana',datePublished:'2026-11-05',director:{name:'Nitesh Tiwari'}})}</script><script id="ratingWidgetConfig">{"targets":{"movie":{"fields":{"movie_id":9986}}}}</script><section><div>India Gross</div><span>₹${amount} Cr</span></section>`;
  const current=parseSacnilkRamayanaCollections(primary('2026-11-05T11:00:00Z',50),clock().toISOString(),seed());
  expect(()=>parseSacnilkRamayanaCollections(primary('2026-11-05T10:00:00Z',40),clock().toISOString(),current)).toThrow('regressed');
  expect(()=>parseSacnilkRamayanaCollections(primary('2026-11-05T12:00:00Z',40),clock().toISOString(),current)).toThrow('clock invalid');
 });
 it('keeps one authoritative provider bundle when an older cached provider response arrives late',()=>{
  const track=parseTrackRamayanaCollections(html,clock().toISOString(),seed());
  const primary={...track,source:{...track.source,sourceName:'Sacnilk',collectionSourceUrl:RAMAYANA_MOVIE_URL,collectionsUpdatedAt:'2026-11-05T11:00:00Z'},records:track.records.map((row:any)=>({...row,id:'sacnilk-'+row.id,amount:row.scope==='cumulative'?50:row.amount,importedAt:'2026-11-05T11:01:00Z',sourceUrl:RAMAYANA_MOVIE_URL}))};
  const late={...track,records:track.records.map((row:any)=>({...row,importedAt:'2026-11-05T11:05:00Z'}))};
  const result=keepNewerBoxOfficeFigures([primary],[late])[0];
  expect(result.source.sourceName).toBe('Sacnilk');expect(result.records.filter((row:any)=>row.metric==='india_gross'&&row.scope==='cumulative').map((row:any)=>row.amount)).toEqual([50]);
  const switched=keepNewerBoxOfficeFigures([late],[primary])[0];
  expect(switched.records.filter((row:any)=>row.metric==='india_gross'&&row.scope==='cumulative')).toHaveLength(1);
  expect(switched.records[0].amount).toBe(50);
 });
 it('serves an explicitly saved verified report when the release identity has no live figures',()=>{
  const at=Date.parse(snapshot.source.lastSuccessfulFetch)+1000,current=seed();
  const result=withVerifiedRamayanaCollections(current,at);
  expect(result.source.advanceOnly).toBe(false);expect(result.storage).toBe('verified-snapshot');expect(result.stale).toBe(true);
  expect(result.records.filter((row:any)=>row.scope==='cumulative').map((row:any)=>[row.metric,row.amount])).toEqual([['india_gross',50.33]]);
  expect(withVerifiedRamayanaCollections(current,Date.parse(snapshot.source.lastSuccessfulFetch)-1)).toBe(current);
 });
 it('does not replace a newer live report or verified Sacnilk collections with a saved snapshot',()=>{
  const at=Date.parse(snapshot.source.lastSuccessfulFetch)+1000,track=parseTrackRamayanaCollections(html,clock().toISOString(),seed());
  const newer={...track,source:{...track.source,collectionsUpdatedAt:new Date(Date.parse(snapshot.source.collectionsUpdatedAt)+60000).toISOString()}};
  expect(withVerifiedRamayanaCollections(newer,at)).toBe(newer);
  const primary={...track,source:{...track.source,sourceName:'Sacnilk',collectionSourceUrl:RAMAYANA_MOVIE_URL}};
  expect(withVerifiedRamayanaCollections(primary,at)).toBe(primary);
 });
 it('retains the last confirmed collection and its source clock after provider failure or an older revision',async()=>{
  const previous=parseTrackRamayanaCollections(html,clock().toISOString(),seed());
  const movie=await fetchRamayanaCollections(previous,{clock,fetcher:async()=>new Response('',{status:503})});
  expect(movie.records).toEqual(previous.records);expect(movie.source.collectionsUpdatedAt).toBe(previous.source.collectionsUpdatedAt);expect(movie.source.advanceCheckStatus).toBe('failed');
  expect(()=>parseTrackRamayanaCollections(html,clock().toISOString(),{...previous,source:{...previous.source,collectionsUpdatedAt:'2026-11-05T11:00:00Z'}})).toThrow('regressed');
 });
 it('publishes regular and daily reads through an independent detail lease without rewriting the catalogue',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(clock());const {db,saved}=store();
  expect((await refreshRamayanaAdvance(db,{clock,fetcher:source(),force:true})).status).toBe('refreshed');
  const raw=saved.get('box_office_catalog/hindi-2026').movies.find((m:any)=>m.source.id===RAMAYANA_INR_ID);
  expect(raw.source.advanceOnly).toBe(true);
  expect(saved.get(`box_office_movies/${RAMAYANA_INR_ID}`).records.filter((r:any)=>r.scope==='daily')).toHaveLength(2);
  const movie=await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true});
  expect(movie.records.filter((r:any)=>r.metric==='india_gross'&&r.scope==='daily')).toHaveLength(2);
  expect(movie.source.collectionsUpdatedAt).toBe('2026-11-05T10:34:00.000Z');
 });
 it('refreshes independently even when the language catalogue is locked and above its write budget',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(clock());const {db,saved}=store();
  const catalog=saved.get('box_office_catalog/hindi-2026');catalog.padding='x'.repeat(910000);catalog.lease={token:'other-import',expiresAt:+clock()+60000};catalog.lastFailure={message:'Other catalogue import failed'};
  expect((await refreshRamayanaAdvance(db,{clock,fetcher:source(),force:true})).status).toBe('refreshed');
  expect(saved.get('box_office_catalog/hindi-2026').lease.token).toBe('other-import');
  expect(saved.get(`box_office_movies/${RAMAYANA_INR_ID}`).lease).toBeNull();
  expect((await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true})).stale).toBe(false);
 });
 it('previews real refresh results without publishing financial changes to production storage',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(clock());const {db,saved}=store();
  const result=await manualCollections(db,{language:'Hindi',movie:RAMAYANA_INR_ID},{clock,preview:true,fetcher:source()});
  expect(result.preview).toBe(true);expect(result.status).toBe('refreshed');
  expect(result.data.movies[0].source.advanceOnly).toBe(false);
  expect(result.data.movies[0].records.some((row:any)=>row.metric==='india_gross'&&row.scope==='daily'&&row.amount===45.85)).toBe(true);
  expect(saved.get(`box_office_movies/${RAMAYANA_INR_ID}`)).toBeUndefined();
  expect(saved.get('box_office_catalog/hindi-2026').movies[0].source.advanceOnly).toBe(true);
 });
 it('checks released collections once per 10 AM/10 PM UTC slot, with manual refresh still allowed',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(clock());const {db}=store();const fetcher=source();
  expect((await refreshRamayanaAdvance(db,{clock:()=>new Date(),fetcher})).status).toBe('refreshed');
  const count=fetcher.mock.calls.length;vi.setSystemTime('2026-11-05T11:30:00Z');
  expect((await refreshRamayanaAdvance(db,{clock:()=>new Date(),fetcher})).status).toBe('already_checked');
  expect(fetcher).toHaveBeenCalledTimes(count);vi.setSystemTime('2026-11-05T22:00:00Z');
  const next=await refreshRamayanaAdvance(db,{clock:()=>new Date(),fetcher});
  expect(next.status).toBe('refreshed');expect(next.nextCheckAt).toBe('2026-11-06T10:00:00.000Z');
 });
 it('keeps one financial observation per metric when a provider changes',()=>{
  const current=parseTrackRamayanaCollections(html,clock().toISOString(),seed());
  const old={...current,records:[{...current.records[0],id:'sacnilk-old-gross',amount:40,importedAt:'2026-11-05T08:00:00Z'}]};
  const merged=mergeCatalog({movies:[old]},{movies:[current]},clock().toISOString());
  expect(merged.movies.find((m:any)=>m.source.id===RAMAYANA_INR_ID).records.filter((r:any)=>r.scope==='cumulative'&&r.metric==='india_gross')).toHaveLength(1);
 });
 it('removes financial rows omitted by the newly reconciled provider bundle',async()=>{
  const {db,saved}=store(),current=parseTrackRamayanaCollections(html,clock().toISOString(),seed());
  current.records.push({...current.records[0],id:'stale-worldwide',metric:'worldwide_gross',territory:'worldwide',amount:127.5});
  saved.set(`box_office_movies/${RAMAYANA_INR_ID}`,current);
  const result=await refreshRamayanaCollections(db,current,{clock,fetcher:source(),force:true});
  expect(result.status).toBe('refreshed');
  expect(saved.get(`box_office_movies/${RAMAYANA_INR_ID}`).records.some((item:any)=>item.id==='stale-worldwide')).toBe(false);
 });
 it('does not let a zero-filled archive response erase verified released figures',()=>{
  const current=parseTrackRamayanaCollections(html,clock().toISOString(),seed());
  const placeholder={...seed(),source:{...seed().source,advanceOnly:false,sourceName:'Sacnilk'},records:[{...current.records[0],id:'zero-placeholder',amount:0,importedAt:'2026-11-05T12:00:00Z'}]};
  const movie=mergeCatalog({movies:[current]},{movies:[placeholder]},clock().toISOString()).movies[0];
  expect(movie.records.find((r:any)=>r.scope==='cumulative').amount).toBe(45.89);
  expect(movie.source.collectionSourceUrl).toBe(RAMAYANA_INDIA_ADVANCE_URL);expect(movie.source.sourceName).toBe('TrackTollywood');expect(movie.source.advanceOnly).toBe(false);
 });
 it('does not let a late advance response or cached advance timestamp undo release promotion',()=>{
  const current=parseTrackRamayanaCollections(html,clock().toISOString(),seed());
  expect(keepNewerBoxOfficeFigures([current],[seed()])[0].source.advanceOnly).toBe(false);
  expect(keepNewerBoxOfficeFigures([seed()],[current])[0].source.collectionsUpdatedAt).toBe('2026-11-05T10:34:00.000Z');
 });
});
