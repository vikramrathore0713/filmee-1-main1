import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {fetchRamayanaAdvance,refreshRamayanaAdvance} from '../server/box-office/ramayana-advance.js';
import {extractRamayanaAdvancePage} from '../server/box-office/tracktollywood-extraction.js';
import {fetchSacnilkRamayana} from '../server/box-office/sacnilk-ramayana.js';
import {selectRamayanaAdvance} from '../utils/ramayanaAdvance.js';
import {parseTrackRamayana,trackAdvanceGross} from '../server/box-office/tracktollywood-ramayana.js';
import {ramayanaIndia,withRamayanaSeed} from '../server/box-office/ramayana-seed.js';
import {RAMAYANA_START,RAMAYANA_INTERVAL,RAMAYANA_INDIA_ADVANCE_URL,RAMAYANA_INDIA_LIVE_URL,RAMAYANA_INR_ID,ramayanaNextCheck} from '../utils/ramayanaAdvance.js';
import {readAllReleases,readCatalog,readMovie,mergeCatalog} from '../server/box-office/catalog-store.js';
import {fetchBookingRecoveryCatalog,fetchUpcomingMovies} from '../server/box-office/upcoming-source.js';
import {validationStore,manualCollections} from '../server/box-office/manual-refresh.js';
import {refreshRamayanaTarget} from '../scripts/refresh-box-office.mjs';
import {keepNewerBoxOfficeFigures} from '../utils/advanceReportFreshness';
import {advanceBookingSummary} from '../services/boxOfficeService';
import snapshot from '../server/box-office/catalog-snapshot.json' with {type:'json'};
import overseas from '../server/box-office/boxoffy-snapshot.json' with {type:'json'};
const html=readFileSync(new URL('./fixtures/box-office/tracktollywood-ramayana-2026-10-20.html',import.meta.url),'utf8');
const clock=()=>new Date('2026-10-20T16:00:00Z');
const source=(body=html)=>vi.fn(async()=>new Response(JSON.stringify({success:true,data:{rawHtml:body,metadata:{statusCode:200,sourceURL:RAMAYANA_INDIA_ADVANCE_URL,url:RAMAYANA_INDIA_ADVANCE_URL,proxyUsed:'basic'}}})));
function store(){
 const saved=new Map<string,any>();let chain=Promise.resolve();
 for(const [language,catalog] of Object.entries(snapshot.catalogs))saved.set(`box_office_catalog/${language.toLowerCase()}-2026`,structuredClone(catalog));
 const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(saved.get(path))})}),runTransaction:(fn:any)=>{
  const work=chain.then(async()=>{const writes:any[]=[];const value=await fn({get:(ref:any)=>ref.get(),set:(ref:any,data:any)=>writes.push([ref.path,structuredClone(data)])});for(const [path,data]of writes)saved.set(path,data);return value;});chain=work.catch(()=>{});return work;
 }};return {db,saved};
}

beforeEach(()=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(clock());});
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
  const fetcher=source();const good=await fetchRamayanaAdvance(structuredClone(ramayanaIndia),{clock,fetcher});expect(String(fetcher.mock.calls[0][0])).toBe('https://api.firecrawl.dev/v2/scrape');expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({url:RAMAYANA_INDIA_ADVANCE_URL,proxy:'basic',skipTlsVerification:false,maxAge:0});expect(fetcher.mock.calls[0][1].headers.Authorization).toBeUndefined();expect(fetcher).toHaveBeenCalledTimes(2);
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
 it('preserves unrelated catalogue failures and backoff with a bounded thirty-minute recheck',async()=>{
  const {db,saved}=store(),catalog=saved.get('box_office_catalog/hindi-2026');Object.assign(catalog,{lastFailure:{message:'other film'},failureCount:3,nextAttemptAt:'2026-10-21T00:00:00Z'});const before=structuredClone(catalog);const fetcher=source();
  await refreshRamayanaAdvance(db,{clock,fetcher,force:true});for(const key of ['lastFailure','failureCount','nextAttemptAt','lastCheckedAt','lastSuccessfulFetch'])expect(saved.get('box_office_catalog/hindi-2026')[key]).toEqual(before[key]);
  expect((await refreshRamayanaAdvance(db,{clock,fetcher})).status).toBe('already_checked');expect(fetcher).toHaveBeenCalledTimes(2);
  expect((await refreshRamayanaAdvance(db,{clock:()=>new Date(RAMAYANA_START-1),fetcher})).status).toBe('not_due');expect(ramayanaNextCheck(RAMAYANA_START-1)).toBe(new Date(RAMAYANA_START+RAMAYANA_INTERVAL-1).toISOString());expect(RAMAYANA_INTERVAL).toBe(30*60000);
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

it('never sends a paid account key even when an unrelated feature has one configured',async()=>{
 vi.stubEnv('FIRECRAWL_API_KEY','unrelated-account-key');const fetcher=source();await extractRamayanaAdvancePage(fetcher);expect(fetcher.mock.calls[0][1].headers.Authorization).toBeUndefined();
});
it.each([
 ['source URL',{sourceURL:'https://example.com/'}],['final URL',{url:'https://example.com/'}],['route',{proxyUsed:'stealth'}],['page denial',{statusCode:403}],
])('rejects unexpected free extractor %s',async(_kind,changed)=>{
 const fetcher=vi.fn(async()=>new Response(JSON.stringify({success:true,data:{rawHtml:html,metadata:{statusCode:200,sourceURL:RAMAYANA_INDIA_ADVANCE_URL,url:RAMAYANA_INDIA_ADVANCE_URL,proxyUsed:'basic',...changed}}})));
 await expect(extractRamayanaAdvancePage(fetcher)).rejects.toThrow();expect(fetcher).toHaveBeenCalledTimes(1);
});
it.each([401,402,403,429])('does not upgrade or retry free-route denial HTTP %s',async status=>{
 const fetcher=vi.fn(async()=>new Response('{}',{status}));const previous=parseTrackRamayana(html,clock().toISOString(),ramayanaIndia);const failed=await fetchRamayanaAdvance(previous,{clock,fetcher});expect(failed.source.advanceCheckStatus).toBe('failed');expect(failed.records).toEqual(previous.records);expect(fetcher).toHaveBeenCalledTimes(2);
});

const liveHtml=readFileSync(new URL('./fixtures/box-office/ramayana-dual-2026-10-20-tracker.html',import.meta.url),'utf8');
const dayHtml=readFileSync(new URL('./fixtures/box-office/ramayana-dual-2026-10-20-day1.html',import.meta.url),'utf8');
const dualClock=()=>new Date('2026-10-20T22:00:00Z');
const dayUrl=RAMAYANA_INDIA_LIVE_URL.replace('/livetracker/','/quicknews/').replace('_Advance-Booking-Live','_First_Day_Advance_Booking_Report');
function dualSource({live=liveHtml,day=dayHtml,tt=html,failTT=false,failSac=false}={}){
 return vi.fn(async(url:any,options:any)=>String(url)==='https://api.firecrawl.dev/v2/scrape' ? failTT?new Response('',{status:403}):source(tt)(url,options) : failSac?new Response('',{status:403}):new Response(String(url)===RAMAYANA_INDIA_LIVE_URL?live:String(url)===dayUrl?day:'not a trusted page'));
}
async function bundles(){
 const tt=parseTrackRamayana(html,dualClock().toISOString(),structuredClone(ramayanaIndia));
 const sac=await fetchSacnilkRamayana(ramayanaIndia,{fetcher:dualSource(),at:dualClock().toISOString(),deadline:AbortSignal.timeout(1000)});
 return {tt,sac};
}
describe('Ramayana dual India sources',()=>{
 it('checks both providers and publishes the newer, higher opening-day bundle with its own reports',async()=>{
  const fetcher=dualSource(),movie=await fetchRamayanaAdvance(ramayanaIndia,{clock:dualClock,fetcher});
  expect(fetcher.mock.calls.map(([url])=>String(url)).sort()).toEqual(['https://api.firecrawl.dev/v2/scrape',RAMAYANA_INDIA_LIVE_URL,dayUrl].sort());
  expect(movie.source).toMatchObject({id:RAMAYANA_INR_ID,advanceBookingUrl:RAMAYANA_INDIA_LIVE_URL,advanceUpdatedAt:'2026-10-20T21:30:00.000Z',advanceCheckStatus:'validated'});
  expect(movie.records).toHaveLength(1);expect(movie.records[0]).toMatchObject({amount:4.7679531,tickets:83303,shows:3500,sourceUrl:RAMAYANA_INDIA_LIVE_URL});
  expect(movie.advanceReport).toMatchObject({sourceUrl:dayUrl,period:'day',showDate:'2026-11-05',dataAsOf:'2026-10-20T21:12:00.000Z'});
  expect(movie.advanceReport.dates).toHaveLength(1);expect(movie.advanceReport.formats).toHaveLength(11);expect(movie.advanceDayReports).toEqual([]);
  expect(movie.refreshDiagnostics.ramayana.providers).toMatchObject({tracktollywood:{status:'validated'},sacnilk:{status:'validated'}});
 });
 it.each(['tracktollywood','sacnilk'])('still publishes verified figures when %s fails',async provider=>{
  const movie=await fetchRamayanaAdvance(ramayanaIndia,{clock:dualClock,fetcher:dualSource({failTT:provider==='tracktollywood',failSac:provider==='sacnilk'})});
  expect(movie.source.advanceCheckStatus).toBe('validated');expect(movie.records[0].amount).toBe(provider==='tracktollywood'?4.7679531:3.75);
  expect(movie.refreshDiagnostics.ramayana.providers[provider].status).toBe('failed');
 });
 it.each(['title','date','clock','foreign link','missing section'])('rejects a Sacnilk %s mismatch without disturbing the other provider',async kind=>{
  const live=kind==='title'?liveHtml.replace('"name":"Ramayana"','"name":"Other movie"'):kind==='date'?liveHtml.replace('Thu 5 Nov 2026','Fri 6 Nov 2026'):kind==='foreign link'?liveHtml.replace('/quicknews/ramayana_part_1_2026_First_Day_Advance_Booking_Report','https://example.com/quicknews/ramayana_part_1_2026_First_Day_Advance_Booking_Report'):liveHtml;
  const day=kind==='clock'?dayHtml.replaceAll('2026-10-20T','2026-10-22T'):kind==='missing section'?dayHtml.replaceAll('Part of day','Changed column'):dayHtml;
  const movie=await fetchRamayanaAdvance(ramayanaIndia,{clock:dualClock,fetcher:dualSource({live,day})});
  expect(movie.records[0].amount).toBe(3.75);expect(movie.refreshDiagnostics.ramayana.providers.sacnilk.status).toBe('failed');
 });
 it('keeps the last bundle when observations become older or gross decreases; equal figures can advance their clock',async()=>{
  const {tt,sac}=await bundles();
  expect(selectRamayanaAdvance(tt,[sac])).toBe(sac);
  const older={...sac,source:{...sac.source,advanceUpdatedAt:'2026-10-20T15:00:00Z'}};
  const lower={...sac,records:sac.records.map(row=>({...row,amount:3}))};
  expect(selectRamayanaAdvance(tt,[older])).toBe(tt);expect(selectRamayanaAdvance(tt,[lower])).toBe(tt);
  expect(selectRamayanaAdvance(sac,[tt])).toBe(sac);
  expect(keepNewerBoxOfficeFigures([sac as any],[tt as any])[0]).toEqual(sac);expect(keepNewerBoxOfficeFigures([tt as any],[sac as any])[0]).toEqual(sac);
  const equal={...sac,source:{...sac.source,advanceUpdatedAt:'2026-10-20T21:40:00Z'}};
  expect(selectRamayanaAdvance(sac,[equal])).toBe(equal);
  const updated=await fetchRamayanaAdvance(sac,{clock:dualClock,fetcher:dualSource({failSac:true})});
  expect(updated.records).toEqual(sac.records);expect(updated.source.advanceFetchedAt).toBe(sac.source.advanceFetchedAt);expect(updated.refreshDiagnostics.ramayana.selection).toBe('retained');
 });
 it.each(['worldwide','currency','language','date','all dates'])('does not compare a different %s scope',async kind=>{
  const {tt,sac}=await bundles(),bad=structuredClone(sac);
  if(kind==='all dates')bad.advanceReport.period='all';else Object.assign(bad.records[0],kind==='worldwide'?{territory:'worldwide'}:kind==='currency'?{currency:'USD'}:kind==='language'?{language:'hindi'}:{collectionDate:'2026-11-06'});
  expect(selectRamayanaAdvance(tt,[bad])).toBe(tt);
 });
 it('uses only the dated report when the valid live headline includes additional show dates',async()=>{
  const dates=JSON.parse(liveHtml.match(/const DATES = (\[.*\]);/)![1]),days=JSON.parse(liveHtml.match(/const DAYS = (\[.*\]);/)![1]);
  dates.push({...dates[0],label:'Day 2',sd:'2026-11-06',gross:1,tickets:1000,shows:100,url:dayUrl.replace('_First_Day_','_Second_Day_')});
  Object.assign(days[0],{showDates:2,gross:days[0].gross+1,tickets:days[0].tickets+1000,shows:days[0].shows+100});days[0].langs[0][1]+=1;
  const live=liveHtml.replace(/const DATES = \[.*\];/,'const DATES = '+JSON.stringify(dates)+';').replace(/const DAYS = \[.*\];/,'const DAYS = '+JSON.stringify(days)+';');
  const movie=await fetchRamayanaAdvance(ramayanaIndia,{clock:dualClock,fetcher:dualSource({live})});
  expect(movie.source.advanceBookingUrl).toBe(RAMAYANA_INDIA_LIVE_URL);expect(movie.advanceHeadline).toBeUndefined();expect(movie.records).toHaveLength(1);expect(movie.records[0].amount).toBe(4.77);expect(movie.advanceReport.showDate).toBe('2026-11-05');
 });
 it('persists a winning provider in both directions without duplicate rows or resurrecting detail documents',async()=>{
  const {db,saved}=store();
  await refreshRamayanaAdvance(db,{clock:dualClock,fetcher:dualSource({failSac:true}),force:true});
  const tt=await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true});saved.set(`box_office_movies/${RAMAYANA_INR_ID}`,tt);
  await refreshRamayanaAdvance(db,{clock:dualClock,fetcher:dualSource(),force:true});
  const sac=await readAllReleases(db,{movie:RAMAYANA_INR_ID});expect(sac.source.advanceBookingUrl).toBe(RAMAYANA_INDIA_LIVE_URL);expect(sac.records).toHaveLength(1);expect(sac.records[0].amount).toBe(4.7679531);expect(sac.advanceReport.formats).toHaveLength(11);expect(sac.advanceReportStorage).toBe('firestore');
  saved.set(`box_office_movies/${RAMAYANA_INR_ID}`,sac);
  const oldLive=readFileSync(new URL('./fixtures/box-office/ramayana-live-2026-10-20-tracker.html',import.meta.url),'utf8'),oldDay=readFileSync(new URL('./fixtures/box-office/ramayana-live-2026-10-20-day1.html',import.meta.url),'utf8');
  await refreshRamayanaAdvance(db,{clock:dualClock,fetcher:dualSource({day:oldDay,failTT:true}),force:true});const retained=await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true});expect(retained.advanceReport.dataAsOf).toBe(sac.advanceReport.dataAsOf);expect(retained.advanceReport.formats).toEqual(sac.advanceReport.formats);expect(retained.records).toEqual(sac.records);
  const other=store();await refreshRamayanaAdvance(other.db,{clock:dualClock,fetcher:dualSource({live:oldLive,day:oldDay,failTT:true}),force:true});
  const olderSac=await readMovie(other.db,RAMAYANA_INR_ID,'Hindi',{readOnly:true});expect(olderSac.records[0].amount).toBe(1.5255523);other.saved.set(`box_office_movies/${RAMAYANA_INR_ID}`,olderSac);
  await refreshRamayanaAdvance(other.db,{clock:dualClock,fetcher:dualSource({failSac:true}),force:true});
  const switched=await readMovie(other.db,RAMAYANA_INR_ID,'Hindi',{readOnly:true});expect(switched.source.advanceBookingUrl).toBe(RAMAYANA_INDIA_ADVANCE_URL);expect(switched.records).toHaveLength(1);expect(switched.records[0].amount).toBe(3.75);expect(switched.advanceHeadline).toBeUndefined();expect(switched.advanceReport.formats).toHaveLength(10);expect(switched.advanceReport.blockedSeatAdjustments).toBe(false);
 });
 it('rechecks selection against the latest catalogue before merging a late source response',async()=>{
  const {tt,sac}=await bundles();const merged=mergeCatalog({movies:[sac]},{movies:[tt]},dualClock().toISOString());
  expect(merged.movies[0].source.advanceBookingUrl).toBe(RAMAYANA_INDIA_LIVE_URL);expect(merged.movies[0].records).toEqual(sac.records);expect(merged.movies[0].advanceHeadline).toEqual(sac.advanceHeadline);
 });
});

 it.each([false,true])('preserves released collection updates when an older advance bundle is also present: %s',async includeOldReport=>{
  vi.setSystemTime(new Date('2026-11-06T10:00:00Z'));const {sac,tt}=await bundles();
  const {advanceReport:_report,advanceHeadline:_headline,...base}=tt;
  const collection={...base,source:{...tt.source,advanceOnly:false,lastSuccessfulFetch:'2026-11-06T10:00:00Z'},records:[{id:'released-india-net',movieId:RAMAYANA_INR_ID,metric:'india_net',territory:'India',scope:'daily',collectionDate:'2026-11-05',currency:'INR',unit:'crore',language:'all',amount:50,sourceUrl:ramayanaIndia.source.canonicalUrl,importedAt:'2026-11-06T10:00:00Z'}],...(includeOldReport?{advanceReport:tt.advanceReport}:{})};
  const merged=mergeCatalog({movies:[sac]},{movies:[collection]},'2026-11-06T10:00:00Z').movies[0];
  expect(merged.source.advanceOnly).toBe(false);expect(merged.records.find(row=>row.id==='released-india-net')?.amount).toBe(50);
  const cached=keepNewerBoxOfficeFigures([sac as any],[collection as any])[0];expect(cached.source.advanceOnly).toBe(false);expect(cached.records.find(row=>row.id==='released-india-net')?.amount).toBe(50);
 });

const ttCurrent=readFileSync(new URL('./fixtures/box-office/tracktollywood-ramayana-2026-10-27.html',import.meta.url),'utf8');
it('reads the current ATP columns and renamed Tickets tile, retaining each independently validated breakdown',()=>{
 const movie=parseTrackRamayana(ttCurrent,'2026-10-27T23:00:00Z',ramayanaIndia);
 expect(movie.records[0]).toMatchObject({amount:12.9,tickets:239199,shows:6124});
 expect(movie.source.advanceUpdatedAt).toBe('2026-10-27T18:28:00.000Z');
 expect(movie.advanceReport.formats).toHaveLength(12);expect(movie.advanceReport.languageTotals).toHaveLength(4);
 expect(()=>parseTrackRamayana(ttCurrent.replaceAll('>Tickets<','>Missing<'),'2026-10-27T23:00:00Z',ramayanaIndia)).toThrow();
 expect(()=>parseTrackRamayana(ttCurrent.replaceAll('>ATP<','>Tickets<'),'2026-10-27T23:00:00Z',ramayanaIndia)).toThrow();
});
it('becomes due after thirty minutes instead of waiting for the next scheduled catalogue slot',async()=>{
 const {db}=store(),fetcher=source();
 await refreshRamayanaAdvance(db,{clock,fetcher});expect(fetcher).toHaveBeenCalledTimes(2);
 expect((await refreshRamayanaAdvance(db,{clock:()=>new Date(+clock()+29*60000),fetcher})).status).toBe('already_checked');
 expect(fetcher).toHaveBeenCalledTimes(2);
 expect((await refreshRamayanaAdvance(db,{clock:()=>new Date(+clock()+30*60000),fetcher})).status).toBe('refreshed');
 expect(fetcher).toHaveBeenCalledTimes(4);
});

const live29=readFileSync(new URL('./fixtures/box-office/ramayana-2026-10-29-live.html',import.meta.url),'utf8');
const day29=readFileSync(new URL('./fixtures/box-office/ramayana-2026-10-29-day.html',import.meta.url),'utf8');
const clock29=()=>new Date('2026-10-29T11:40:00Z');
const source29=(day=day29)=>vi.fn(async(url:any)=>String(url).includes('firecrawl')?new Response('',{status:403}):new Response(String(url)===RAMAYANA_INDIA_LIVE_URL?live29:day));
describe('captured 29 October Tickets booked report contract',()=>{
 it('accepts the renamed count column in every section without rounding the separate live headline',async()=>{
  vi.setSystemTime(clock29());
  const movie=await fetchRamayanaAdvance(ramayanaIndia,{clock:clock29,fetcher:source29()});
  expect(movie.source).toMatchObject({advanceUpdatedAt:'2026-10-29T10:30:00.000Z',advanceCheckStatus:'validated'});
  expect(movie.records[0]).toMatchObject({amount:15.9495823,tickets:307070,shows:6476,collectionDate:'2026-11-05',currency:'INR'});
  expect(movie.advanceHeadline.summary.gross).toEqual({value:15.9495823,withoutBlocked:13.1297637});
  expect(movie.advanceReport.summary).toMatchObject({gross:{value:15.95},tickets:{value:307000},shows:6476});
  expect(movie.advanceReport.formats).toHaveLength(23);expect(movie.advanceReport.missingSections).toEqual([]);
  expect(movie.advanceReport.states.every((row:any)=>row.tickets.value!==null)).toBe(true);
  expect(movie.refreshDiagnostics.ramayana.providers.sacnilk.status).toBe('validated');
 });
 it.each([false,true])('manual movie refresh persists/readbacks the verified new observation and isolates preview writes (preview=%s)',async preview=>{
  vi.setSystemTime(clock29());const {db,saved}=store(),before=structuredClone([...saved]);
  const result=await manualCollections(db,{language:'Advance',movie:RAMAYANA_INR_ID},{clock:clock29,preview,fetcher:source29()});
  expect(result.status).toBe('refreshed');
  expect(result.data.movies[0].records[0]).toMatchObject({amount:15.9495823,tickets:307070});
  expect(result.data.movies[0].source.advanceUpdatedAt).toBe('2026-10-29T10:30:00.000Z');
  if(preview)for(const [path,value]of before)expect(saved.get(path)).toEqual(value);
  else{
   const stored=await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true});
   expect(stored.records[0]).toMatchObject({amount:15.9495823,tickets:307070});
   expect(stored.advanceReport.summary.tickets.value).toBe(307000);
   expect(stored.source.advanceCheckStatus).toBe('validated');
  }
 });
 it.each(['unknown column','duplicate semantic count'])('rejects %s without publishing unverifiable values',async kind=>{
  vi.setSystemTime(clock29());
  const page=kind==='unknown column'?day29.replaceAll('Tickets booked','Paid seats'):day29.replace(/(<th[^>]*>Tickets booked<\/th>)/,'$1<th>Tickets</th>');
  expect(page).not.toBe(day29);
  await expect(fetchSacnilkRamayana(ramayanaIndia,{fetcher:source29(page),at:clock29().toISOString(),deadline:AbortSignal.timeout(2000)})).rejects.toThrow();
 });
 it('retains verified figures and source timestamps if a later refresh loses its required report',async()=>{
  vi.setSystemTime(clock29());const {db}=store();await refreshRamayanaAdvance(db,{clock:clock29,force:true,fetcher:source29()});
  const before=await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true});
  const later=()=>new Date(+clock29()+180000);vi.setSystemTime(later());
  const result=await refreshRamayanaAdvance(db,{clock:later,force:true,fetcher:source29(day29.replaceAll('Tickets booked','Paid seats'))});
  expect(result.status).toBe('failed');const after=await readMovie(db,RAMAYANA_INR_ID,'Hindi',{readOnly:true});
  expect(after.records).toEqual(before.records);expect(after.source.advanceUpdatedAt).toBe(before.source.advanceUpdatedAt);
 });
});

it('reads the captured opening-day panel separately after the provider adds a second day',async()=>{
 const {parseTrackRamayana}=await import('../server/box-office/tracktollywood-ramayana.js');
 const {ramayanaIndia}=await import('../server/box-office/ramayana-seed.js');
 const page=readFileSync(new URL('./fixtures/reliability/2026-11-03-track-ramayana.html',import.meta.url),'utf8');
 const report=parseTrackRamayana(page,'2026-11-03T23:00:00Z',ramayanaIndia);
 expect(report.records).toHaveLength(1);
 expect(report.records[0]).toMatchObject({collectionDate:'2026-11-05',amount:37.11,tickets:949193,shows:23558});
 expect(report.advanceReport.showDate).toBe('2026-11-05');
 expect(report.advanceDayReports).toEqual([]);
 expect(()=>parseTrackRamayana(page.replace('"headline":"₹37.11 Cr"','"headline":"₹50.73 Cr"'),'2026-11-03T23:00:00Z',ramayanaIndia)).toThrow();
});
