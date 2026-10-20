import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {fetchRamayanaAdvance,refreshRamayanaAdvance,ramayanaWorldwideRecord} from '../server/box-office/ramayana-advance.js';
import {ramayanaIndia,withRamayanaSeed} from '../server/box-office/ramayana-seed.js';
import {RAMAYANA_START,RAMAYANA_INTERVAL,RAMAYANA_RELEASE_URL,RAMAYANA_MOVIE_URL,RAMAYANA_INR_ID,ramayanaNextCheck} from '../utils/ramayanaAdvance.js';
import {readAllReleases,readCatalog,readMovie} from '../server/box-office/catalog-store.js';
import {fetchBookingRecoveryCatalog,fetchUpcomingMovies} from '../server/box-office/upcoming-source.js';
import {attachOverseas} from '../server/box-office/boxoffy.js';
import {markOverdue,publicBoxOfficeData} from '../server/box-office/public-data.js';
import {freshAdvanceBookings} from '../server/box-office/advance-observation.js';
import {createRefreshRecovery} from '../server/box-office/refresh-recovery.js';
import {validationStore} from '../server/box-office/manual-refresh.js';
import {refreshRamayanaTarget} from '../scripts/refresh-box-office.mjs';
import {keepNewerBoxOfficeFigures} from '../utils/advanceReportFreshness';
import snapshot from '../server/box-office/catalog-snapshot.json' with {type:'json'};
import overseas from '../server/box-office/boxoffy-snapshot.json' with {type:'json'};
const read=(file:string)=>readFileSync(new URL(`./fixtures/box-office/${file}`,import.meta.url),'utf8');
const landing=read('sacnilk-ramayana-coming-soon.html');
// Synthetic substitutions exercise existing validation; no Ramayana sales seed.
const tracker=read('sacnilk-upcoming.html').replaceAll('Jailer 2','Ramayana Part 1').replaceAll('15 Oct','5 Nov').replaceAll('16 Oct','6 Nov');
const trackerUrl='https://www.sacnilk.com/livetracker/Ramayana_Part_1_2026_Advance-Booking-Live';
const openLanding=landing.replace('Advance bookings open soon.',`<a href="${trackerUrl}">Advance booking</a>`);
const clock=()=>new Date(RAMAYANA_START);
function store(){
 const saved=new Map<string,any>();let chain=Promise.resolve();
 for(const [language,catalog] of Object.entries(snapshot.catalogs))saved.set(`box_office_catalog/${language.toLowerCase()}-2026`,structuredClone(catalog));
 const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(saved.get(path))})}),runTransaction:(fn:any)=>{
  const work=chain.then(async()=>{const writes:any[]=[];const value=await fn({get:(ref:any)=>ref.get(),set:(ref:any,data:any)=>writes.push([ref.path,structuredClone(data)])});for(const [path,data]of writes)saved.set(path,data);return value;});chain=work.catch(()=>{});return work;
 }};return {db,saved};
}
const source=(opened=false)=>vi.fn(async(url:any)=>new Response(String(url)===trackerUrl?tracker:String(url).includes('/quicknews/')?'':opened?openLanding:landing,{status:String(url).includes('/quicknews/')?404:200}));
beforeEach(()=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(RAMAYANA_START);});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});

describe('separate prepared Ramayana advances',()=>{
 it('fills missing identity metadata on an early catalogue row while preserving its records and clocks',async()=>{
  const partial:any={source:{id:RAMAYANA_INR_ID,canonicalUrl:RAMAYANA_MOVIE_URL,verifiedTitle:'Ramayana Part 1',availableLanguages:['Hindi'],releaseDate:null,tmdbId:null,lastSuccessfulFetch:'2026-10-19T00:00:00Z'},records:[]};
  const prepared=withRamayanaSeed({movies:[partial]},'Hindi').movies[0];expect(prepared.source).toMatchObject({releaseDate:'2026-11-05',tmdbId:656908,advanceOnly:true,lastSuccessfulFetch:partial.source.lastSuccessfulFetch});expect(prepared.records).toEqual([]);
  const {db,saved}=store();saved.get('box_office_catalog/hindi-2026').movies.push(partial);
  expect((await refreshRamayanaAdvance(db,{clock,fetcher:source(true)})).status).toBe('refreshed');
 });
 it('exposes an INR coming-soon entry and a separate overseas entry without writes',async()=>{
  const {db}=store(),write=vi.spyOn(db,'runTransaction');
  const catalog=await readCatalog(db,'Hindi',{readOnly:true}),visible=publicBoxOfficeData(catalog,{language:'Advance'}).movies;
  const india=visible.find((m:any)=>m.source.id===RAMAYANA_INR_ID);
  expect(india.records).toEqual([]);expect(india.overseasAdvance).toBeUndefined();expect(india.stale).toBe(false);
  expect(visible.find((m:any)=>m.source.id===overseas.source.id).overseasAdvance).toBeTruthy();
  expect((await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true})).source.canonicalUrl).toBe(RAMAYANA_MOVIE_URL);
  expect((await readAllReleases(db,{movie:RAMAYANA_INR_ID})).overseasAdvance).toBeUndefined();expect(write).not.toHaveBeenCalled();
 });
 it('keeps the actual Sacnilk film separate on release without converting or merging currencies',()=>{
  const india={...structuredClone(ramayanaIndia),source:{...ramayanaIndia.source,advanceOnly:false},records:[{currency:'INR',metric:'worldwide_gross',amount:100}]};
  const result=attachOverseas({movies:[india,structuredClone(overseas)]},overseas);
  expect(result.movies).toHaveLength(2);expect(result.movies[0].records).toEqual(india.records);expect(result.movies[0].overseasAdvance).toBeUndefined();
 });
 it('uses the same twice-daily clock for all movies, independent of catalogue failures',()=>{
  const movie:any={...structuredClone(ramayanaIndia),source:{...ramayanaIndia.source,advanceBookingUrl:trackerUrl,advanceFetchedAt:clock().toISOString()},records:[{metric:'advance_booking_gross',territory:'India',importedAt:clock().toISOString(),amount:1}],stale:true};
  vi.setSystemTime(RAMAYANA_START+RAMAYANA_INTERVAL-1);expect(freshAdvanceBookings(movie)).toBe(true);expect(markOverdue(movie).stale).toBe(false);
  expect(freshAdvanceBookings({...movie,source:{...movie.source,id:'other',canonicalUrl:'https://example.com'}})).toBe(true);
  vi.setSystemTime(RAMAYANA_START+RAMAYANA_INTERVAL);expect(markOverdue(movie).stale).toBe(true);
  const run=vi.fn(),retain=vi.fn();expect(createRefreshRecovery(run,retain)('Hindi',{movies:[{...movie,storage:'firestore'}]})).toBe(false);expect(run).not.toHaveBeenCalled();
 });
});
describe('twice-daily Ramayana discovery and persistence',()=>{
 const liveUrl='https://www.sacnilk.com/livetracker/ramayana_part_1_2026_Advance-Booking-Live';
 const liveClock=()=>new Date('2026-10-20T14:00:00Z');
 const livePages=new Map([
  [RAMAYANA_RELEASE_URL,read('ramayana-live-2026-10-20-big-release.html')],
  [RAMAYANA_MOVIE_URL,''],
  [liveUrl,read('ramayana-live-2026-10-20-tracker.html')],
  ['https://www.sacnilk.com/quicknews/ramayana_part_1_2026_Overall_Advance_Booking_Report',read('ramayana-live-2026-10-20-overall.html')],
  ['https://www.sacnilk.com/quicknews/ramayana_part_1_2026_First_Day_Advance_Booking_Report',read('ramayana-live-2026-10-20-day1.html')],
 ]);
 const liveFetch=async(url:any)=>new Response(livePages.get(String(url)) || '',{status:livePages.has(String(url))?200:404});
 it('imports the published short-title identity with the current precise India figures and full reports',async()=>{
  vi.setSystemTime(liveClock());
  const {db}=store();
  expect((await refreshRamayanaAdvance(db,{clock:liveClock,fetcher:liveFetch,force:true})).status).toBe('refreshed');
  const movie=await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true});
  expect(movie.source).toMatchObject({verifiedTitle:'Ramayana',filmeeMovieId:'656908',releaseDate:'2026-11-05',advanceBookingUrl:liveUrl,advanceCheckStatus:'validated'});
  expect(movie.records).toHaveLength(1);expect(movie.records[0]).toMatchObject({amount:1.5255523,tickets:29937,shows:1414,currency:'INR',territory:'India',collectionDate:'2026-11-05'});
  expect(movie.advanceHeadline.summary.gross.value).toBe(1.5255523);expect(movie.advanceReport.summary.gross.value).toBe(1.53);
  expect(movie.advanceReport.formats.length).toBeGreaterThan(0);expect(movie.advanceDayReports).toHaveLength(1);
  expect(movie.records.some((row:any)=>row.territory==='worldwide')).toBe(false);expect(movie.overseasAdvance).toBeUndefined();
 });
 it.each(['landing-title','landing-canonical','landing-release','tracker-title','tracker-release'])('still rejects a mismatched %s with the short title',async changed=>{
  vi.setSystemTime(liveClock());
  const pages=new Map(livePages);
  if(changed==='landing-title')pages.set(RAMAYANA_RELEASE_URL,pages.get(RAMAYANA_RELEASE_URL)!.replace('>Ramayana</h1>','>Another Film</h1>'));
  if(changed==='landing-canonical')pages.set(RAMAYANA_RELEASE_URL,pages.get(RAMAYANA_RELEASE_URL)!.replace(RAMAYANA_RELEASE_URL,'https://www.sacnilk.com/big-release/another_2026'));
  if(changed==='landing-release')pages.set(RAMAYANA_RELEASE_URL,pages.get(RAMAYANA_RELEASE_URL)!.replace('5 Nov 2026','6 Nov 2026'));
  if(changed==='tracker-title')pages.set(liveUrl,pages.get(liveUrl)!.replaceAll('Ramayana','Another Film'));
  if(changed==='tracker-release')pages.set(liveUrl,pages.get(liveUrl)!.replaceAll('5 Nov 2026','6 Nov 2026'));
  const movie=await fetchRamayanaAdvance(structuredClone(ramayanaIndia),{clock:liveClock,fetcher:async(url:any)=>new Response(pages.get(String(url)) || '',{status:pages.has(String(url))?200:404})});
  expect(movie.source.advanceCheckStatus).toBe('failed');expect(movie.records).toEqual([]);
 });
 it('keeps the start date and targets 10:00 / 22:00 IST and follows the same slots across midnight',async()=>{
  const {db}=store(),fetcher=source();
  for(const time of [RAMAYANA_START-86400000,RAMAYANA_START-1])expect((await refreshRamayanaAdvance(db,{clock:()=>new Date(time),fetcher})).status).toBe('not_due');
  expect(fetcher).not.toHaveBeenCalled();expect(ramayanaNextCheck(RAMAYANA_START-1)).toBe('2026-10-20T04:30:00.000Z');
  expect(ramayanaNextCheck(RAMAYANA_START)).toBe('2026-10-20T04:30:00.000Z');
  expect(ramayanaNextCheck(Date.parse('2026-10-20T22:00:00+05:30'))).toBe('2026-10-21T04:30:00.000Z');
 });
 it('persists a healthy unpublished check without importing news predictions or touching other films',async()=>{
  const {db,saved}=store(),before=structuredClone(saved.get('box_office_catalog/hindi-2026')),fetcher=source();
  const result=await refreshRamayanaAdvance(db,{clock,fetcher});
  expect(result.status).toBe('coming_soon');expect(result.movie.records).toEqual([]);expect(result.movie.source.lastSuccessfulFetch).toBe('');
  expect(result.movie.source.advanceCheckAt).toBe(clock().toISOString());expect(fetcher).toHaveBeenCalledTimes(3);
  const savedCatalog=saved.get('box_office_catalog/hindi-2026');
  for(const movie of before.movies)expect(savedCatalog.movies.find((m:any)=>m.source.id===movie.source.id)).toEqual(movie);
  expect(savedCatalog.lastScheduledImportAt).toBe(before.lastScheduledImportAt);
  expect((await refreshRamayanaAdvance(db,{clock:()=>new Date(RAMAYANA_START+60000),fetcher})).status).toBe('already_checked');expect(fetcher).toHaveBeenCalledTimes(3);
  await refreshRamayanaAdvance(db,{clock:()=>new Date(RAMAYANA_START+RAMAYANA_INTERVAL),fetcher});expect(fetcher).toHaveBeenCalledTimes(6);
 });
 it('does not inherit or clear an unrelated catalogue import failure and backoff',async()=>{
  const {db,saved}=store(),catalog=saved.get('box_office_catalog/hindi-2026');
  Object.assign(catalog,{lastFailure:{at:'2026-10-20T00:00:00Z',message:'Unrelated film unavailable'},failureCount:3,nextAttemptAt:'2026-10-20T02:30:00Z'});
  const before=structuredClone(catalog);
  expect((await refreshRamayanaAdvance(db,{clock,fetcher:source()})).status).toBe('coming_soon');
  const after=saved.get('box_office_catalog/hindi-2026');
  for(const key of ['lastFailure','failureCount','nextAttemptAt','lastCheckedAt','lastSuccessfulFetch','lastScheduledImportAt'])expect(after[key]).toEqual(before[key]);
 });
 it('discovers a trusted tracker and reuses existing India/date validation',async()=>{
  const result=await fetchRamayanaAdvance(structuredClone(ramayanaIndia),{clock,fetcher:source(true)});
  expect(result.source.advanceCheckStatus).toBe('validated');expect(result.source.advanceBookingUrl).toBe(trackerUrl);expect(result.records).toHaveLength(2);
  expect(result.records.every((row:any)=>row.currency==='INR' && row.territory==='India' && row.movieId===RAMAYANA_INR_ID)).toBe(true);expect(result.overseasAdvance).toBeUndefined();
 });
 it('keeps preview writes in memory and persists real imports across independent prepared reads',async()=>{
  const {db,saved}=store(),before=JSON.stringify([...saved]);
  expect((await refreshRamayanaAdvance(validationStore(db),{clock,fetcher:source(true)})).status).toBe('refreshed');expect(JSON.stringify([...saved])).toBe(before);
  await refreshRamayanaAdvance(db,{clock,fetcher:source(true)});
  const first=await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true}),second=await readAllReleases(db,{movie:RAMAYANA_INR_ID});
  expect(first.records).toEqual(second.records);expect(second.source.advanceCheckStatus).toBe('validated');expect(second.overseasAdvance).toBeUndefined();
 });
 it('persists full validated articles in the existing advance-report document',async()=>{
  const {db,saved}=store();
  const rewrite=(html:string)=>html.replaceAll('Jailer 2','Ramayana Part 1').replaceAll('Jailer_2_2025','Ramayana_Part_1_2026').replaceAll('15 Oct','5 Nov').replaceAll('16 Oct','6 Nov').replaceAll('17 Oct','7 Nov');
  const fetcher=async(url:any)=>new Response(String(url)===trackerUrl?tracker:String(url).includes('_Overall_Advance_Booking_Report')?rewrite(read('sacnilk-overall-advance-captured.html')):String(url).includes('/quicknews/')?'':openLanding,{status:String(url).includes('/quicknews/')&&!String(url).includes('_Overall_')?404:200});
  await refreshRamayanaAdvance(db,{clock,fetcher});
  const report=saved.get(`box_office_advance_reports/${RAMAYANA_INR_ID}`);
  expect(report.advanceReport.formats.length).toBeGreaterThan(0);expect(report.advanceReport.dates).toHaveLength(3);
  const prepared=await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true});expect(prepared.advanceReportStorage).toBe('firestore');expect(prepared.advanceReport.formats).toEqual(report.advanceReport.formats);
 });
 it('rejects changed identities and preserves saved sales and their clock after failure',async()=>{
  const good=await fetchRamayanaAdvance(structuredClone(ramayanaIndia),{clock,fetcher:source(true)});
  const bad=await fetchRamayanaAdvance(good,{clock:()=>new Date(RAMAYANA_START+RAMAYANA_INTERVAL),fetcher:async()=>new Response('',{status:503})});
  expect(bad.records).toEqual(good.records);expect(bad.source.advanceFetchedAt).toBe(good.source.advanceFetchedAt);expect(bad.source.advanceCheckStatus).toBe('failed');
  const wrong=await fetchRamayanaAdvance(structuredClone(ramayanaIndia),{clock,fetcher:async(url:any)=>new Response(String(url)===trackerUrl?tracker.replaceAll('Ramayana Part 1','Another Film'):openLanding)});
  expect(wrong.records).toEqual([]);expect(wrong.source.advanceCheckStatus).toBe('failed');
  const late=keepNewerBoxOfficeFigures([good as any],[structuredClone(ramayanaIndia) as any])[0];
  expect(late.records).toEqual(good.records);expect(late.stale).toBe(false);
 });
 it('excludes Ramayana from hourly discovery and automatic booking recovery',async()=>{
  const movie=await fetchRamayanaAdvance(structuredClone(ramayanaIndia),{clock,fetcher:source(true)}),fetcher=vi.fn(async()=>new Response(openLanding));
  expect((await fetchUpcomingMovies('Hindi',[movie],fetcher,{includeSeed:false,pageSpacingMs:0})).movies).toEqual([]);expect(fetcher).toHaveBeenCalledTimes(1);fetcher.mockClear();
  expect((await fetchBookingRecoveryCatalog('Hindi',[movie],undefined,fetcher,{force:true})).movies).toEqual([]);expect(fetcher).not.toHaveBeenCalled();
 });
});
describe('independently published worldwide INR advances',()=>{
 const at=clock().toISOString();
 const table=`<section><h2>Worldwide advance booking</h2><time datetime="${at}"></time><table><tr><th>Territory</th><th>Advance gross (INR)</th></tr><tr><td>India</td><td>₹2 Cr</td></tr><tr><td>Worldwide</td><td>₹3 Cr</td></tr></table></section>`;
 it('reads only the explicit scoped INR total, without adding overlapping components',()=>{
  expect(ramayanaWorldwideRecord(table,RAMAYANA_RELEASE_URL,at,ramayanaIndia.source)).toMatchObject({amount:3,currency:'INR',territory:'worldwide',scope:'cumulative',metric:'advance_booking_gross'});
  expect(ramayanaWorldwideRecord(landing,RAMAYANA_RELEASE_URL,at,ramayanaIndia.source)).toBeNull();
 });
 it.each(['prediction','collections','missing-clock','future-clock'])('ignores %s as a worldwide advance total',kind=>{
  const modified=kind==='prediction'?table.replace('Worldwide advance booking','Worldwide prediction'):kind==='collections'?table.replace('Worldwide advance booking','Worldwide collection'):kind==='missing-clock'?table.replace(/<time.*?<\/time>/,''):table.replace(at,'2026-10-21T01:30:00Z');
  expect(ramayanaWorldwideRecord(modified,RAMAYANA_RELEASE_URL,at,ramayanaIndia.source)).toBeNull();
 });
 it('rejects dollars, duplicate totals and worldwide totals smaller than India',()=>{
  for(const changed of [table.replaceAll('₹','$'),table.replace('₹3 Cr','₹1 Cr'),table.replace('</table>','<tr><td>Worldwide</td><td>₹3 Cr</td></tr></table>')])expect(()=>ramayanaWorldwideRecord(changed,RAMAYANA_RELEASE_URL,at,ramayanaIndia.source)).toThrow();
 });
});
it('uses the existing authenticated workflow boundary for the Ramayana target',async()=>{
 const fetcher=vi.fn(async()=>new Response(JSON.stringify({mode:'import',status:'coming_soon',data:{movies:[ramayanaIndia]},nextCheckAt:ramayanaNextCheck()})));
 await refreshRamayanaTarget({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',mode:'import',identity:async()=>'fixture-token',fetcher,log:()=>{}});
 const [url,options]=fetcher.mock.calls[0] as any;expect(url.searchParams.get('target')).toBe('ramayana-inr');expect(options.headers.Authorization).toBe('Bearer fixture-token');
});
it('briefly retries an active catalogue lease without overriding it',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({code:'import_overlap',retryAfterMs:120000}),{status:503})).mockResolvedValueOnce(new Response(JSON.stringify({code:'import_overlap',retryAfterMs:60000}),{status:503})).mockResolvedValue(new Response(JSON.stringify({mode:'import',status:'coming_soon',data:{movies:[ramayanaIndia]}})));
 const wait=vi.fn(async()=>{});await refreshRamayanaTarget({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',mode:'import',identity:async()=>'fixture-token',fetcher,wait,log:()=>{}});
 expect(wait.mock.calls).toEqual([[60000],[60000]]);expect(fetcher).toHaveBeenCalledTimes(3);
});
