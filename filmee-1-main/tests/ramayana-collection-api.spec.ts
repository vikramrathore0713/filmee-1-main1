import {applyImport} from '../server/box-office/store.js';
import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {load} from 'cheerio';
import {parseTrackRamayanaCollectionApi,parseTrackRamayanaCollectionRss,ramayanaCollectionApiUrl} from '../server/box-office/tracktollywood-collection-api.js';
import {fetchRamayanaCollections} from '../server/box-office/ramayana-collections.js';
import {sourceTransport} from '../server/collection/provider.js';
import {fetchPublishedRamayanaReport,refreshRamayanaTarget} from '../scripts/refresh-box-office.mjs';
import {ramayanaIndia} from '../server/box-office/ramayana-seed.js';
import {RAMAYANA_INDIA_ADVANCE_URL} from '../utils/ramayanaAdvance.js';
const at='2026-11-05T14:00:00.000Z';
const rssAt='2026-11-05T16:00:00.000Z';
const seed=()=>structuredClone(ramayanaIndia);
const fixture=()=>JSON.parse(readFileSync(new URL('./fixtures/box-office/tracktollywood-ramayana-rest-2026-11-05.json',import.meta.url),'utf8'));
const rss=(description='Ramayana: Part 1 box office collection Day 1: ₹74.05 Cr on Thursday, 5 Nov 2026 from 26,622 shows across 1,219 cities at 36.0% occupancy. Total ₹74.09 Cr. Day-wise: Premiere ₹3.97 L, Day 1 ₹74.05 Cr.')=>({format:'rss',body:`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>TrackTollywood</title><atom:link href="https://tracktollywood.com/feed/?post_type=tt_daily_update" rel="self" type="application/rss+xml"/><link>https://tracktollywood.com/</link><lastBuildDate>Thu, 05 Nov 2026 15:37:14 +0000</lastBuildDate><language>en-US</language><item><title>Ramayana: Part 1: Box Office Collections Day 1 (India)</title><link>https://tracktollywood.com/box-office-daily/ramayana-part-1-box-office-collections-day-1-india/</link><dc:creator><![CDATA[TrackTollywood]]></dc:creator><category><![CDATA[Box Office Daily]]></category><guid isPermaLink="false">https://tracktollywood.com/box-office-daily/ramayana-part-1-box-office-collections-day-1-india/</guid><description><![CDATA[<p>${description}</p>]]></description></item></channel></rss>`});
const store=(host:any)=>{
 const saved=new Map<string,any>([['collection_source_health/tracktollywood',host]]);
 const db={doc:(path:string)=>({get:async()=>({data:()=>saved.get(path)}),set:async(value:any)=>{saved.set(path,value);}})};
 return {saved,db};
};
describe('published Ramayana collection API',()=>{
 it('imports the current India gross and cumulative total from the official RSS feed',()=>{
  const movie=parseTrackRamayanaCollectionRss(rss(),rssAt,seed());
  expect(movie.source).toMatchObject({advanceOnly:false,collectionsUpdatedAt:'2026-11-05T15:37:14.000Z',collectionSourceUrl:RAMAYANA_INDIA_ADVANCE_URL});
  expect(movie.records.map((r:any)=>[r.scope,r.collectionDate,r.amount])).toEqual([
   ['cumulative',null,74.09],['daily','2026-11-04',0.0397],['daily','2026-11-05',74.05],
  ]);
 });
 it('replaces older provider rows with every published TrackTollywood day in the current feed summary',()=>{
  const value=rss('Ramayana: Part 1 box office collection Day 2: ₹6.29 Cr on Friday, 6 Nov 2026 from 5,713 shows across 998 cities at 14.5% occupancy. Total ₹82.32 Cr. Day-wise: Premiere ₹3.97 L, Day 1 ₹75.99 Cr, Day 2 ₹6.29 Cr.');
  value.body=value.body.replaceAll('Day 1 (India)','Day 2 (India)').replaceAll('collections-day-1-india','collections-day-2-india').replace('Thu, 05 Nov 2026 15:37:14 +0000','Fri, 06 Nov 2026 02:37:34 +0000');
  const previous=seed();previous.records=[{metric:'india_gross',scope:'daily',language:'all',collectionDate:'2026-11-05',releaseDay:1,amount:77.5,sourceUrl:'https://www.sacnilk.com/movie/ramayana_part_1_2026'}];
  const movie=parseTrackRamayanaCollectionRss(value,'2026-11-06T03:00:00Z',previous);
  expect(movie.records.map((row:any)=>[row.scope,row.collectionDate,row.amount])).toEqual([['cumulative',null,82.32],['daily','2026-11-04',0.0397],['daily','2026-11-05',75.99],['daily','2026-11-06',6.29]]);
 });
 it.each([
  ['wrong film',(value:any)=>value.body=value.body.replaceAll('Ramayana: Part 1','Jailer 2')],
  ['wrong scope',(value:any)=>value.body=value.body.replace('box office collection Day 1','worldwide collection Day 1')],
  ['wrong date',(value:any)=>value.body=value.body.replace('5 Nov 2026','6 Nov 2026')],
  ['wrong current gross',(value:any)=>value.body=value.body.replace('Day 1 ₹74.05 Cr.','Day 1 ₹75.05 Cr.')],
  ['wrong currency',(value:any)=>value.body=value.body.replaceAll('₹','$')],
  ['future clock',(value:any)=>value.body=value.body.replace('Thu, 05 Nov 2026 15:37:14 +0000','Fri, 06 Nov 2026 15:37:14 +0000')],
 ])('rejects RSS %s',(_,change)=>{const value=rss();change(value);expect(()=>parseTrackRamayanaCollectionRss(value,rssAt,seed())).toThrow();});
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
  const fetcher=vi.fn(async(url:any)=>String(url).includes('/feed/')?new Response('',{status:403}):String(url).includes('/wp-json/')?new Response(JSON.stringify(fixture())):new Response('Not published'));
  const movie=await fetchRamayanaCollections(seed(),{clock:()=>new Date(at),fetcher:sourceTransport(db,fetcher,{clock:()=>Date.parse(at)})});
  expect(movie.source.advanceCheckStatus).toBe('validated');expect(movie.records.find((r:any)=>r.scope==='cumulative').amount).toBeCloseTo(63.57,3);
  expect(fetcher.mock.calls.map(c=>String(c[0]))).not.toContain('https://api.firecrawl.dev/v2/scrape');
  expect(saved.get('collection_source_health/tracktollywood')).toEqual(host);
  expect(saved.get('collection_source_health/extractor')).toEqual(extractor);
 });
 it('uses the existing extractor when the next daily report has not been published yet',async()=>{
  const page=readFileSync(new URL('./fixtures/box-office/tracktollywood-ramayana-2026-11-05.html',import.meta.url),'utf8');
  const fetcher=vi.fn(async(url:any)=>String(url)===RAMAYANA_INDIA_ADVANCE_URL||String(url).includes('/feed/')?new Response('',{status:403}):String(url).includes('/wp-json/')?new Response('[]'):new Response(JSON.stringify({success:true,data:{rawHtml:page,metadata:{statusCode:200,sourceURL:RAMAYANA_INDIA_ADVANCE_URL,url:RAMAYANA_INDIA_ADVANCE_URL,proxyUsed:'basic'}}})));
  const movie=await fetchRamayanaCollections(seed(),{clock:()=>new Date(at),fetcher});
  expect(movie.source.advanceCheckStatus).toBe('validated');expect(movie.records.find((r:any)=>r.scope==='cumulative').amount).toBeCloseTo(45.89,3);
  expect(fetcher.mock.calls.map(call=>String(call[0]))).toContain('https://api.firecrawl.dev/v2/scrape');
 });
 it('falls back from a supplied RSS feed only when its current daily item is absent',async()=>{
  const page=readFileSync(new URL('./fixtures/box-office/tracktollywood-ramayana-2026-11-05.html',import.meta.url),'utf8'),missing=rss();
  missing.body=missing.body.replaceAll('Ramayana: Part 1: Box Office Collections Day 1 (India)','Jailer 2: Box Office Collections Day 1 (India)');
  const movie=await fetchRamayanaCollections(seed(),{clock:()=>new Date(rssAt),sourceReport:missing,fetcher:async(url:any)=>String(url)===RAMAYANA_INDIA_ADVANCE_URL?new Response(page):new Response('')});
  expect(movie.source.advanceCheckStatus).toBe('validated');expect(movie.records.find((r:any)=>r.scope==='cumulative').amount).toBeCloseTo(45.89,3);
  const malformed=rss().body.replace('India)</title>','India)</title><broken>');
  const failed=await fetchRamayanaCollections(seed(),{clock:()=>new Date(rssAt),sourceReport:{format:'rss',body:malformed},fetcher:vi.fn()});
  expect(failed.source.advanceCheckStatus).toBe('failed');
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
  const fetcher=vi.fn(async(url:any,options:any)=>String(url).includes('tracktollywood.com')?new Response(rss().body):new Response(JSON.stringify({mode:'validate',status:'refreshed',data:{movies:[{source:{id:'sacnilk-9986'}}]}})));
  const sourceReport=await fetchPublishedRamayanaReport(fetcher,new Date(rssAt));
  await refreshRamayanaTarget({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',mode:'validate',identity:async()=>'fixture',fetcher,sourceReport,log:()=>{}});
  const body=JSON.parse(fetcher.mock.calls[2][1].body);
  expect(body.sourceReport).toEqual(sourceReport);
  expect(fetcher.mock.calls[2][1].headers.Authorization).toBe('Bearer fixture');
 });
 it('carries verified audience details through the RSS bridge when every Vercel source fails',async()=>{
  // Use a Day 1 view of the captured detail fixture with a matching clock.
  const $=load(readFileSync(new URL('./fixtures/box-office/track-collections-detail.html',import.meta.url),'utf8'));
  $('.tt-ac-day-panel').each((_,el)=>{if(Number($(el).attr('data-day'))>1)$(el).remove();});
  const html=$.html().replaceAll(/2026-11-\d{2} \d{2}:\d{2} IST/g,'2026-11-05 21:00 IST');
  const result=await fetchRamayanaCollections(seed(),{clock:()=>new Date(rssAt),sourceReport:{...rss(),detailHtml:html},fetcher:async()=>new Response('',{status:403})});
  expect(result.source.advanceCheckStatus).toBe('validated');
  expect(result.collectionInsights.find((i:any)=>i.date==='2026-11-05').tickets).toBeGreaterThan(0);
  expect(result.collectionInsights.find((i:any)=>i.date==='2026-11-05').breakdowns.some((b:any)=>b.kind==='cities')).toBe(true);
  expect(result.refreshDiagnostics.ramayana.providers.tracktollywood.audienceStatus).toBe('validated');
 });
 it('rejects mismatched detail identity without losing the valid financial report',async()=>{
  const html=readFileSync(new URL('./fixtures/box-office/track-collections-detail.html',import.meta.url),'utf8').replaceAll('Nitesh Tiwari','Other Director');
  const result=await fetchRamayanaCollections(seed(),{clock:()=>new Date(rssAt),sourceReport:{...rss(),detailHtml:html},fetcher:async()=>new Response('',{status:403})});
  expect(result.source.advanceCheckStatus).toBe('validated');
  expect(result.collectionInsights).toBeUndefined();
  expect(result.refreshDiagnostics.ramayana.providers.tracktollywood.audienceStatus).toBe('failed');
 });

 it('recovers Nov 9 audience and city data from structured reports when full-page access is denied',async()=>{
  const data=JSON.parse(readFileSync(new URL('./fixtures/box-office/track-ramayana-day5-audience.json',import.meta.url),'utf8'));
  const result=await fetchRamayanaCollections(seed(),{clock:()=>new Date('2026-11-10T02:00:00Z'),sourceReport:{format:'rss',body:'missing current item',dailyReports:[{day:1,data:fixture()},{day:5,data}]},fetcher:async()=>new Response('',{status:403})});
  const insight=result.collectionInsights.find((i:any)=>i.date==='2026-11-09');
  expect(insight).toMatchObject({tickets:3525693,shows:25516,occupancyPercent:62.6,averageTicketPrice:360});
  expect(insight.breakdowns).toHaveLength(10);expect(insight.breakdowns[0].kind).toBe('cities');
  expect(result.source.advanceCheckStatus).toBe('validated');
  expect(()=>applyImport(seed(),result,'2026-11-10T02:00:00Z')).not.toThrow();
  const invalid=structuredClone(data);invalid[0].title.rendered='Other Film';
  expect(()=>parseTrackRamayanaCollectionApi(invalid,'2026-11-10T02:00:00Z',seed(),5)).toThrow();
 });

});
