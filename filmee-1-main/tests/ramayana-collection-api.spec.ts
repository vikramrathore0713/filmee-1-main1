import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {parseTrackRamayanaCollectionApi,ramayanaCollectionApiUrl} from '../server/box-office/tracktollywood-collection-api.js';
import {fetchRamayanaCollections} from '../server/box-office/ramayana-collections.js';
import {sourceTransport} from '../server/collection/provider.js';
import {fetchPublishedRamayanaReport,refreshRamayanaTarget} from '../scripts/refresh-box-office.mjs';
import {ramayanaIndia} from '../server/box-office/ramayana-seed.js';
import {RAMAYANA_INDIA_ADVANCE_URL} from '../utils/ramayanaAdvance.js';
const at='2026-11-05T14:00:00.000Z';
const seed=()=>structuredClone(ramayanaIndia);
const fixture=()=>JSON.parse(readFileSync(new URL('./fixtures/box-office/tracktollywood-ramayana-rest-2026-11-05.json',import.meta.url),'utf8'));
const store=(host:any)=>{
 const saved=new Map<string,any>([['collection_source_health/tracktollywood',host]]);
 const db={doc:(path:string)=>({get:async()=>({data:()=>saved.get(path)}),set:async(value:any)=>{saved.set(path,value);}})};
 return {saved,db};
};
describe('published Ramayana collection API',()=>{
 it('imports the published India report and daily table, excluding advance and chain subtotals',()=>{
  const movie=parseTrackRamayanaCollectionApi(fixture(),at,seed());
  expect(movie.source).toMatchObject({advanceOnly:false,collectionsUpdatedAt:'2026-11-05T13:35:47.000Z',collectionSourceUrl:RAMAYANA_INDIA_ADVANCE_URL});
  expect(movie.records.map((r:any)=>[r.metric,r.scope,r.collectionDate,r.amount])).toEqual([
   ['india_gross','cumulative',null,63.57],['india_gross','daily','2026-11-04',0.0397],['india_gross','daily','2026-11-05',63.53],
  ]);
 });
 it.each([
  ['wrong film',(p:any)=>{p[0].title.rendered='Jailer 2';}],
  ['wrong canonical',(p:any)=>{p[0].link='https://example.com/';}],
  ['unpublished',(p:any)=>{p[0].status='draft';}],
  ['wrong type',(p:any)=>{p[0].type='post';}],
  ['future revision',(p:any)=>{p[0].modified_gmt='2026-11-06T13:35:47';}],
  ['missing revision',(p:any)=>{delete p[0].modified_gmt;}],
  ['wrong scope',(p:any)=>{p[0].content.rendered=p[0].content.rendered.replaceAll('India tracked gross','Worldwide gross');}],
  ['wrong date',(p:any)=>{p[0].content.rendered=p[0].content.rendered.replaceAll('5 Nov 2026','6 Nov 2026');}],
  ['wrong metric',(p:any)=>{p[0].content.rendered=p[0].content.rendered.replace('India gross · Day 1','India net · Day 1');}],
  ['wrong currency',(p:any)=>{p[0].content.rendered=p[0].content.rendered.replaceAll('₹','$');}],
  ['conflicting day',(p:any)=>{p[0].content.rendered=p[0].content.rendered.replace('₹63.53 Cr','₹64.53 Cr');}],
  ['duplicate day',(p:any)=>{p[0].content.rendered=p[0].content.rendered.replace('<th scope="row">Premiere</th>','<th scope="row">Day 1</th>');}],
  ['missing current report',(p:any)=>{p.length=0;}],
 ])('rejects %s instead of stamping it fresh',(_,change)=>{
  const data=fixture();change(data);expect(()=>parseTrackRamayanaCollectionApi(data,at,seed())).toThrow();
 });
 it('rejects regressed reports and rolls the requested report over on the India date',()=>{
  const previous=seed();previous.source.collectionSourceUrl=RAMAYANA_INDIA_ADVANCE_URL;previous.source.collectionsUpdatedAt='2026-11-05T13:40:00Z';
  expect(()=>parseTrackRamayanaCollectionApi(fixture(),at,previous)).toThrow('regressed');
  expect(ramayanaCollectionApiUrl(seed(),'2026-11-05T18:31:00Z')).toContain('day-2-india');
 });
 it('collects live data through the public API when HTML is blocked and the extractor is cooling down',async()=>{
  const host={nextAllowedAt:'2026-11-06T00:00:00Z',failure:{code:'source_http_403',httpStatus:403}};
  const {db,saved}=store(host),extractor={nextAllowedAt:'2026-11-06T02:00:00Z',failure:{code:'extractor_http_429',httpStatus:429}};
  saved.set('collection_source_health/extractor',extractor);
  const fetcher=vi.fn(async(url:any)=>String(url).includes('/wp-json/')?new Response(JSON.stringify(fixture())):new Response('Not published'));
  const movie=await fetchRamayanaCollections(seed(),{clock:()=>new Date(at),fetcher:sourceTransport(db,fetcher,{clock:()=>Date.parse(at)})});
  expect(movie.source.advanceCheckStatus).toBe('validated');expect(movie.records[0].amount).toBe(63.57);
  expect(fetcher.mock.calls.map(c=>String(c[0]))).not.toContain('https://api.firecrawl.dev/v2/scrape');
  expect(saved.get('collection_source_health/tracktollywood')).toEqual(host);
  expect(saved.get('collection_source_health/extractor')).toEqual(extractor);
 });
 it.each([401,429])('honours existing publisher HTTP %s cooldowns on the public API too',async status=>{
  const {db}=store({nextAllowedAt:'2026-11-06T00:00:00Z',failure:{code:`source_http_${status}`,httpStatus:status}}),fetcher=vi.fn();
  await expect(sourceTransport(db,fetcher,{clock:()=>Date.parse(at)})(ramayanaCollectionApiUrl(seed(),at),{})).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('propagates an API rate limit to the HTML circuit without touching extractor quota',async()=>{
  const {db,saved}=store(null),fetcher=vi.fn(async()=>new Response('',{status:429,headers:{'retry-after':'300'}}));
  const guarded=sourceTransport(db,fetcher,{clock:()=>Date.parse(at)});
  expect((await guarded(ramayanaCollectionApiUrl(seed(),at),{})).status).toBe(429);
  await expect(guarded(RAMAYANA_INDIA_ADVANCE_URL,{})).rejects.toThrow();expect(fetcher).toHaveBeenCalledOnce();
  expect(saved.get('collection_source_health/tracktollywood-api').failure.httpStatus).toBe(429);
  expect(saved.get('collection_source_health/extractor')).toBeUndefined();
 });
 it('forwards the official report through the scheduled workflow and uses the existing validation result',async()=>{
  const fetcher=vi.fn(async(url:any,options:any)=>String(url).includes('tracktollywood.com')?new Response(JSON.stringify(fixture())):new Response(JSON.stringify({mode:'validate',status:'refreshed',data:{movies:[{source:{id:'sacnilk-9986'}}]}})));
  const sourceReport=await fetchPublishedRamayanaReport(fetcher,new Date(at));
  await refreshRamayanaTarget({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',mode:'validate',identity:async()=>'fixture',fetcher,sourceReport,log:()=>{}});
  const body=JSON.parse(fetcher.mock.calls[1][1].body);
  expect(body.sourceReport[0].slug).toBe(fixture()[0].slug);
  expect(fetcher.mock.calls[1][1].headers.Authorization).toBe('Bearer fixture');
 });
});
