import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {fetchRamayanaAdvance,refreshRamayanaAdvance} from '../server/box-office/ramayana-advance.js';
import {extractRamayanaAdvancePage} from '../server/box-office/tracktollywood-extraction.js';
import {parseTrackRamayana,trackAdvanceGross} from '../server/box-office/tracktollywood-ramayana.js';
import {ramayanaIndia,withRamayanaSeed} from '../server/box-office/ramayana-seed.js';
import {RAMAYANA_START,RAMAYANA_INTERVAL,RAMAYANA_INDIA_ADVANCE_URL,RAMAYANA_INR_ID,ramayanaNextCheck} from '../utils/ramayanaAdvance.js';
import {readAllReleases,readCatalog,readMovie} from '../server/box-office/catalog-store.js';
import {fetchBookingRecoveryCatalog,fetchUpcomingMovies} from '../server/box-office/upcoming-source.js';
import {validationStore} from '../server/box-office/manual-refresh.js';
import {refreshRamayanaTarget} from '../scripts/refresh-box-office.mjs';
import {keepNewerBoxOfficeFigures} from '../utils/advanceReportFreshness';
import {advanceBookingSummary} from '../services/boxOfficeService';
import snapshot from '../server/box-office/catalog-snapshot.json' with {type:'json'};
import overseas from '../server/box-office/boxoffy-snapshot.json' with {type:'json'};
const html=readFileSync(new URL('./fixtures/box-office/tracktollywood-ramayana-2026-10-20.html',import.meta.url),'utf8');
const clock=()=>new Date('2026-10-20T16:00:00Z');
const source=(body=html)=>vi.fn(async()=>new Response(JSON.stringify({success:true,data:{html:body,metadata:{statusCode:200,sourceURL:RAMAYANA_INDIA_ADVANCE_URL,url:RAMAYANA_INDIA_ADVANCE_URL,proxyUsed:'basic'}}})));
function store(){
 const saved=new Map<string,any>();let chain=Promise.resolve();
 for(const [language,catalog] of Object.entries(snapshot.catalogs))saved.set(`box_office_catalog/${language.toLowerCase()}-2026`,structuredClone(catalog));
 const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(saved.get(path))})}),runTransaction:(fn:any)=>{
  const work=chain.then(async()=>{const writes:any[]=[];const value=await fn({get:(ref:any)=>ref.get(),set:(ref:any,data:any)=>writes.push([ref.path,structuredClone(data)])});for(const [path,data]of writes)saved.set(path,data);return value;});chain=work.catch(()=>{});return work;
 }};return {db,saved};
}

beforeEach(()=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(clock());vi.stubEnv('FIRECRAWL_API_KEY','fixture-renderer-key');});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
describe('Ramayana India advance source replacement',()=>{
 it('reads real opening-day INR totals and independent breakdowns without adding overlapping views',()=>{
  const movie=parseTrackRamayana(html,clock().toISOString(),structuredClone(ramayanaIndia));
  expect(movie.source.id).toBe(RAMAYANA_INR_ID);expect(movie.source.tmdbId).toBe(656908);
  expect(movie.advanceReport).toMatchObject({showDate:'2026-11-05',period:'day',periodLabel:'Day 1',dataAsOf:'2026-10-20T15:44:00.000Z',blockedSeatAdjustments:false});
  expect(movie.advanceReport.summary).toMatchObject({gross:{value:3.75,withoutBlocked:null},tickets:{value:68577},shows:3273,cinemas:422,cities:110});
  expect(movie.advanceReport.cities).toHaveLength(20);expect(movie.advanceReport.states).toHaveLength(22);expect(movie.advanceReport.formats).toHaveLength(10);expect(movie.advanceReport.languageTotals).toHaveLength(3);
  expect(movie.records).toHaveLength(1);expect(movie.records[0]).toMatchObject({amount:3.75,territory:'India',currency:'INR',collectionDate:'2026-11-05'});
  expect(advanceBookingSummary(movie as any)).toMatchObject({amount:3.75,tickets:68577,shows:3273,dates:1});expect(movie.overseasAdvance).toBeUndefined();
 });
 it.each([['₹3.75 Cr',3.75],['₹71.21 L',.7121],['₹48,100',.00481],['₹0',0]])('normalizes %s to crore without fabricating precision',(raw,value)=>expect(trackAdvanceGross(raw)).toBe(value));
 it.each(['$3.75 Cr','₹3.75 million','-1','₹-5','3.75 Cr'])('rejects unrecognized money %s',raw=>expect(()=>trackAdvanceGross(raw)).toThrow());
 it.each([
  ['title',(s:string)=>s.replace('<h1','<h2').replace('</h1>','</h2>')],
  ['canonical',(s:string)=>s.replace('rel="canonical" href="'+RAMAYANA_INDIA_ADVANCE_URL,'rel="canonical" href="https://example.com/')],
  ['release',(s:string)=>s.replace('"dateCreated":"2026-11-05"','"dateCreated":"2026-11-06"')],
  ['collection scope',(s:string)=>s.replace('"state":"advance"','"state":"released"')],
  ['foreign currency',(s:string)=>s.replaceAll('₹','$')],
  ['future observation',(s:string)=>s.replaceAll('2026-10-20 21:14 IST','2026-10-21 21:14 IST')],
  ['missing table',(s:string)=>s.replaceAll('— Language-wise','— Changed')],
  ['broken columns',(s:string)=>s.replaceAll('Gross (₹)','Net (₹)')],
  ['conflicting counts',(s:string)=>s.replace('>10,090<','>99,999<').replace('>19,100<','>99,999<')],
 ])('rejects changed %s and preserves previous figures',async(_name,change)=>{
  const good=parseTrackRamayana(html,clock().toISOString(),structuredClone(ramayanaIndia));
  const failed=await fetchRamayanaAdvance(good,{clock,fetcher:source(change(html))});expect(failed.source.advanceCheckStatus).toBe('failed');expect(failed.records).toEqual(good.records);expect(failed.advanceReport).toEqual(good.advanceReport);expect(failed.source.advanceFetchedAt).toBe(good.source.advanceFetchedAt);
 });
 it('uses only the fixed new URL, retaining stored data on HTTP failure or older observations',async()=>{
  const fetcher=source();const good=await fetchRamayanaAdvance(structuredClone(ramayanaIndia),{clock,fetcher});expect(String(fetcher.mock.calls[0][0])).toBe('https://api.firecrawl.dev/v2/scrape');expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({url:RAMAYANA_INDIA_ADVANCE_URL,proxy:'basic',skipTlsVerification:false,maxAge:0});expect(fetcher).toHaveBeenCalledTimes(1);
  const future={...good,source:{...good.source,advanceUpdatedAt:'2026-10-20T15:50:00Z'}};
  expect((await fetchRamayanaAdvance(future,{clock,fetcher:source()})).source.advanceCheckStatus).toBe('failed');
  const bad=await fetchRamayanaAdvance(good,{clock,fetcher:async()=>new Response('',{status:403})});expect(bad.records).toEqual(good.records);expect(bad.source.advanceCheckStatus).toBe('failed');
 });
 it('migrates the same record and report documents without mixing old source sales, headlines or days',async()=>{
  const {db,saved}=store();const old:any={...structuredClone(ramayanaIndia),source:{...ramayanaIndia.source,advanceBookingUrl:'https://www.sacnilk.com/livetracker/Ramayana_Part_1_2026_Advance-Booking-Live',advanceFetchedAt:clock().toISOString()},records:[{id:'old-day',movieId:RAMAYANA_INR_ID,metric:'advance_booking_gross',territory:'India',currency:'INR',scope:'daily',collectionDate:'2026-11-06',amount:99,importedAt:clock().toISOString(),sourceUrl:'https://www.sacnilk.com/old'}],advanceHeadline:{sourceUrl:'https://www.sacnilk.com/old',dataAsOf:'2026-10-20T16:00:00Z',summary:{gross:{value:99}}}};
  saved.get('box_office_catalog/hindi-2026').movies.push(old);saved.set(`box_office_movies/${RAMAYANA_INR_ID}`,old);saved.set(`box_office_advance_reports/${RAMAYANA_INR_ID}`,{advanceHeadline:old.advanceHeadline,advanceReport:{sourceUrl:'https://www.sacnilk.com/old',dataAsOf:'2026-10-20T16:00:00Z',showTimes:[{label:'Old'}],dates:[]},advanceDayReports:[{sourceUrl:'https://www.sacnilk.com/old',dates:[]}]});
  const otherBefore=saved.get('box_office_catalog/hindi-2026').movies.filter((m:any)=>m.source.id!==RAMAYANA_INR_ID);
  expect((await refreshRamayanaAdvance(db,{clock,fetcher:source(),force:true})).status).toBe('refreshed');
  const movie=await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true}),second=await readAllReleases(db,{movie:RAMAYANA_INR_ID});
  expect(movie.records).toHaveLength(1);expect(movie.records[0].amount).toBe(3.75);expect(second.records).toEqual(movie.records);expect(movie.advanceHeadline).toBeUndefined();expect(movie.advanceDayReports).toEqual([]);expect(movie.advanceReport.showTimes).toEqual([]);expect(movie.advanceReportUnavailable).toBe(false);expect(movie.advanceReportStorage).toBe('firestore');expect(movie.advanceReport.cities).toHaveLength(20);expect(movie.source.sourceName).toBe('TrackTollywood');
  expect(saved.get(`box_office_advance_reports/${RAMAYANA_INR_ID}`).advanceReport.blockedSeatAdjustments).toBe(false);
  for(const other of otherBefore)expect(saved.get('box_office_catalog/hindi-2026').movies.find((m:any)=>m.source.id===other.source.id)).toEqual(other);
  expect((await readCatalog(db,'Hindi',{readOnly:true})).movies.find((m:any)=>m.source.id===overseas.source.id).overseasAdvance).toBeTruthy();
 });
 it('keeps preview imports isolated, production imports persistent and failures reversible',async()=>{
  const {db,saved}=store(),before=JSON.stringify([...saved]);await refreshRamayanaAdvance(validationStore(db),{clock,fetcher:source(),force:true});expect(JSON.stringify([...saved])).toBe(before);
  await refreshRamayanaAdvance(db,{clock,fetcher:source(),force:true});const good=await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true});
  expect((await refreshRamayanaAdvance(db,{clock,fetcher:async()=>new Response('',{status:403}),force:true})).status).toBe('failed');const failed=await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true});expect(failed.records).toEqual(good.records);expect(failed.advanceReport).toEqual(good.advanceReport);
  expect(keepNewerBoxOfficeFigures([good as any],[structuredClone(ramayanaIndia) as any])[0].records).toEqual(good.records);
 });
 it('preserves unrelated catalogue failures, backoff and the existing twice-daily schedule',async()=>{
  const {db,saved}=store(),catalog=saved.get('box_office_catalog/hindi-2026');Object.assign(catalog,{lastFailure:{message:'other film'},failureCount:3,nextAttemptAt:'2026-10-21T00:00:00Z'});const before=structuredClone(catalog);const fetcher=source();
  await refreshRamayanaAdvance(db,{clock,fetcher,force:true});for(const key of ['lastFailure','failureCount','nextAttemptAt','lastCheckedAt','lastSuccessfulFetch'])expect(saved.get('box_office_catalog/hindi-2026')[key]).toEqual(before[key]);
  expect((await refreshRamayanaAdvance(db,{clock,fetcher})).status).toBe('already_checked');expect(fetcher).toHaveBeenCalledTimes(1);
  expect((await refreshRamayanaAdvance(db,{clock:()=>new Date(RAMAYANA_START-1),fetcher})).status).toBe('not_due');expect(ramayanaNextCheck(RAMAYANA_START-1)).toBe('2026-10-20T04:30:00.000Z');expect(RAMAYANA_INTERVAL).toBe(12*3600000);
 });
 it('keeps identity metadata and excludes Ramayana from other-source discovery and recovery',async()=>{
  expect(withRamayanaSeed({movies:[]},'Hindi').movies[0].source.id).toBe(RAMAYANA_INR_ID);
  const movie=await fetchRamayanaAdvance(structuredClone(ramayanaIndia),{clock,fetcher:source()}),fetcher=vi.fn(async()=>new Response('<html></html>'));
  expect((await fetchUpcomingMovies('Hindi',[movie],fetcher,{includeSeed:false,pageSpacingMs:0})).movies).toEqual([]);expect(fetcher).toHaveBeenCalledTimes(1);fetcher.mockClear();
  expect((await fetchBookingRecoveryCatalog('Hindi',[movie],undefined,fetcher,{force:true})).movies).toEqual([]);expect(fetcher).not.toHaveBeenCalled();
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

it('requires configured renderer credentials without making an external request',async()=>{
 vi.stubEnv('FIRECRAWL_API_KEY','');const fetcher=vi.fn();await expect(extractRamayanaAdvancePage(fetcher)).rejects.toMatchObject({code:'source_extractor_credentials_missing'});expect(fetcher).not.toHaveBeenCalled();
});
it.each([
 ['source URL',{sourceURL:'https://example.com/'}],['final URL',{url:'https://example.com/'}],['route',{proxyUsed:'stealth'}],['page denial',{statusCode:403}],
])('rejects unexpected renderer %s before accepting any figures',async(_kind,changed)=>{
 const fetcher=vi.fn(async()=>new Response(JSON.stringify({success:true,data:{html,metadata:{statusCode:200,sourceURL:RAMAYANA_INDIA_ADVANCE_URL,url:RAMAYANA_INDIA_ADVANCE_URL,proxyUsed:'basic',...changed}}})));
 await expect(extractRamayanaAdvancePage(fetcher)).rejects.toThrow();expect(fetcher).toHaveBeenCalledTimes(1);
});

it('uses full raw HTML when rendered HTML omits the structured identity data',async()=>{
 const fetcher=vi.fn(async()=>new Response(JSON.stringify({success:true,data:{html:'<h1>Ramayana: Part 1</h1>',rawHtml:html,metadata:{statusCode:200,sourceURL:RAMAYANA_INDIA_ADVANCE_URL,url:RAMAYANA_INDIA_ADVANCE_URL,proxyUsed:'basic'}}})));
 const raw=await extractRamayanaAdvancePage(fetcher);expect(parseTrackRamayana(raw,clock().toISOString(),ramayanaIndia).records[0].amount).toBe(3.75);
});
