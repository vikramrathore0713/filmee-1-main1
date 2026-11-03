import {readFileSync} from 'node:fs';
import {describe,it,expect,vi,afterEach} from 'vitest';
import {parseAdvanceReport,reportMetadata,overallReportUrl,reportUrl,discoverReports,reportRecords,compactReport} from '../server/box-office/advance-report.js';
import {upcomingMovies,fetchUpcomingMovies,withUpcomingSeed,combineTrackedCatalog} from '../server/box-office/upcoming-source.js';
import {readMovie,ingestCatalog,compactCatalog,mergeCatalog} from '../server/box-office/catalog-store.js';
import {advanceBookingSummary} from '../services/boxOfficeService';
const html=readFileSync(new URL('./fixtures/box-office/sacnilk-overall-advance.html',import.meta.url),'utf8');
const first=readFileSync(new URL('./fixtures/box-office/sacnilk-first-day-advance.html',import.meta.url),'utf8');
const second=readFileSync(new URL('./fixtures/box-office/sacnilk-second-day-advance.html',import.meta.url),'utf8');
const captured=(period:string)=>readFileSync(new URL(`./fixtures/box-office/sacnilk-${period}-advance-captured.html`,import.meta.url),'utf8');
const live=readFileSync(new URL('./fixtures/box-office/sacnilk-upcoming.html',import.meta.url),'utf8');
const seed=upcomingMovies[0];const source=seed.source;const url=overallReportUrl(source.advanceBookingUrl);const now='2026-10-11T16:30:00Z';
const report=()=>parseAdvanceReport(html,url,now,source);
const film=()=>({...structuredClone(seed),advanceReport:report()});
const catalog=(movies:any[])=>({language:'Tamil',year:2026,movies,lastSuccessfulFetch:now,lastCheckedAt:now});
const memoryDb=(entries:any[]=[])=>{
 const data=new Map<string,any>(entries);const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(data.get(path))})}),runTransaction:async(fn:any)=>{
  const writes:any[]=[];let writing=false;
  const result=await fn({get:async(ref:any)=>{if(writing)throw Error('Read after write');return ref.get();},set:(ref:any,value:any)=>{writing=true;writes.push([ref.path,structuredClone(value)]);}});
  writes.forEach(([key,value])=>data.set(key,value));return result;
 }};return {db,data};
};
afterEach(()=>vi.useRealTimers());
describe('full advance report observations',()=>{
 it('imports all published sections and the explicit total without double counting rounded language or day rows',()=>{
  const r=report();expect(r.summary).toMatchObject({gross:{value:9.53,withoutBlocked:8.19},tickets:{value:517000,withoutBlocked:445000},shows:5758,occupancy:{value:25,withoutBlocked:21},cinemas:650,cities:219,soldOut:27});
  expect(r.states).toHaveLength(7);expect(r.cities).toHaveLength(27);expect(r.formats).toHaveLength(5);expect(r.showTimes).toHaveLength(4);expect(r.fillBands).toHaveLength(4);expect(r.dates).toHaveLength(2);
  expect(advanceBookingSummary(film() as any)).toEqual({amount:9.53,tickets:517000,shows:5758,dates:2});
  expect(r.dates.reduce((n:number,row:any)=>n+row.tickets.value,0)).toBe(516000);
 });
 it('keeps publication, observation and import timestamps separate',()=>{
  expect(report()).toMatchObject({updatedAt:'2026-10-11T14:50:00.000Z',dataAsOf:'2026-10-11T14:20:00.000Z',importedAt:now});
  expect(reportMetadata(html)).toEqual({name:'Jailer 2',releaseDate:'2026-10-15',availableLanguages:['Hindi','Tamil','Telugu']});
 });
 it('uses the IST publication day when the metadata timestamp falls on the previous UTC date',()=>{
  const page=captured('overall').replace('2026-10-12T00:50:08+00:00','2026-10-11T23:50:08+00:00').replace('Updated 6:20 AM IST','Updated 5:20 AM IST').replace('data as of 6:00 AM IST','data as of 5:00 AM IST');
  const r=parseAdvanceReport(page,url,now,source);
  expect(r.updatedAt).toBe('2026-10-11T23:50:00.000Z');expect(r.dataAsOf).toBe('2026-10-11T23:30:00.000Z');
 });
 it('preserves small currency units, explicit excluded zero and unpublished counts',()=>{
  const r=report();expect(r.formats.find((row:any)=>row.label==='Tamil ATMOS')).toMatchObject({gross:{value:.001689,withoutBlocked:0},tickets:{value:106,withoutBlocked:null},averageTicketPrice:159});
  expect(r.states.at(-1)).toMatchObject({label:'Others (9 states)',gross:{value:.0187,withoutBlocked:.0108},shows:124,occupancy:{value:null,withoutBlocked:null},soldOut:null});
 });
 it.each([['Hindi',.0162,635,115],['Tamil',9.25,498429,5494],['Telugu',.2634,17130,149]])('filters %s across every format', (language,amount,tickets,shows)=>{
  expect(advanceBookingSummary(film() as any,language as string)).toEqual({amount,tickets,shows,dates:2});
  expect(advanceBookingSummary({...film(),advanceReport:compactReport(report())} as any,language as string)).toEqual({amount,tickets,shows,dates:2});
 });
 it('does not substitute all-language totals when language data is absent',()=>{
  expect(advanceBookingSummary(film() as any,'Malayalam').amount).toBeUndefined();
  expect(advanceBookingSummary({...film(),advanceReport:undefined} as any,'Hindi').amount).toBeUndefined();
 });
 it('keeps Tamil and Telugu city groups separate and does not fabricate a Hindi group or the 209 other city names',()=>{
  const r=report();expect(r.cities.filter((row:any)=>row.language==='all')).toHaveLength(11);expect(r.cities.filter((row:any)=>row.language==='tamil')).toHaveLength(11);expect(r.cities.filter((row:any)=>row.language==='telugu')).toHaveLength(5);expect(r.cities.filter((row:any)=>row.language==='hindi')).toHaveLength(0);
  expect(r.cities.find((row:any)=>row.label==='Others (209 cities)').gross.value).toBe(3.35);
 });
 it.each([['First_Day',first,7.35,390000,'2026-10-15',646],['Second_Day',second,2.18,126000,'2026-10-16',333]])('keeps %s breakdowns separate from the overall total also present in day articles',(suffix,page,amount,tickets,day,cinemas)=>{
  const r=parseAdvanceReport(page,url.replace('Overall',suffix),now,source);expect(r.period).toBe('day');expect(r.showDate).toBe(day);expect(r.summary).toMatchObject({gross:{value:amount},tickets:{value:tickets},cinemas});expect(r.dates).toHaveLength(2);
 });
 it('accepts only reports for the exact tracker on the existing source host',()=>{
  expect(reportUrl(url,source.advanceBookingUrl)).toBe(url);expect(reportUrl(url.replace('Jailer_2','Another_Film'),source.advanceBookingUrl)).toBeNull();expect(reportUrl(url+'?redirect=1',source.advanceBookingUrl)).toBeNull();expect(reportUrl(url.replace('www.sacnilk.com','evil.example'),source.advanceBookingUrl)).toBeNull();
  expect(discoverReports(html,source.advanceBookingUrl)).toHaveLength(2);
 });
 it('rejects changed identity, dates, malformed units, duplicate tables and duplicate dates',()=>{
  expect(()=>parseAdvanceReport(html.replaceAll('Jailer 2','Jailer'),url,now,source)).toThrow('identity');
  expect(()=>parseAdvanceReport(html.replaceAll('15 Oct 2026','16 Oct 2026'),url,now,source)).toThrow('mismatch');
  expect(()=>parseAdvanceReport(html.replaceAll('₹9.53 Cr','₹9.53 dollars'),url,now,source)).toThrow('units');
  const table=html.match(/<h3>[^<]*top states[^<]*<\/h3><table>[\s\S]*?<\/table>/)![0];
  expect(()=>parseAdvanceReport(html.replace('</body>',table+'</body>'),url,now,source)).toThrow('Ambiguous');
  expect(()=>parseAdvanceReport(html.replaceAll('Day 2','Day 1'),url,now,source)).toThrow('Duplicate');
 });
 it('converts show-date rows to existing record keys without additional cumulative sales',()=>{
  const records=reportRecords(report(),source);expect(records.map((row:any)=>row.id)).toEqual(seed.records.map((row:any)=>row.id));expect(records.map((row:any)=>row.amount)).toEqual([7.35,2.18]);
 });
});
describe('upcoming discovery, bounded imports and cached full reports',()=>{
 it.each([['overall','Overall',16.38,null],['first','First_Day',10.75,'2026-10-15'],['second','Second_Day',2.86,'2026-10-16'],['third','Third_Day',2.77,'2026-10-17']])('reads the captured %s report with scripts, wrapped headings and plain-rupee observations',(fixture,suffix,gross,showDate)=>{
  const r=parseAdvanceReport(captured(fixture as string),url.replace('Overall',suffix as string),now,source);
  expect(r.summary.gross.value).toBe(gross);expect(r.showDate).toBe(showDate);expect(r.missingSections).toEqual([]);expect(r.dates).toHaveLength(3);
  expect(r.dataAsOf).toBe(['second','third'].includes(fixture as string)?'2026-10-11T23:10:00.000Z':'2026-10-12T00:30:00.000Z');
  expect(r.formats.every((row:any)=>row.language && row.gross.value!=null)).toBe(true);
 });
 it('reads published language totals and keeps housefull separate from fully sold',()=>{
  const r=parseAdvanceReport(captured('overall'),url,now,source);
  expect(r.languageTotals.find((row:any)=>row.language==='tamil').gross.value).toBe(15.86);
  expect(r.summary).toMatchObject({soldOut:67,housefull:223});
  expect(r.cities[0]).toMatchObject({label:'Chennai Tamil Nadu',soldOut:null,housefull:169});
  const day=parseAdvanceReport(captured('second'),url.replace('Overall','Second_Day'),now,source);
  expect(day.formats.find((row:any)=>row.language==='hindi').gross.withoutBlocked).toBe(.000065);
  expect(day.summary).toMatchObject({soldOut:0,housefull:2});
 });
 it('refreshes stored overall and day reports from captured source HTML rather than retaining the old seed',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date('2026-10-12T01:00:00Z'));
  const fetcher=vi.fn(async(request:string)=>new Response(request===url?captured('overall'):request.includes('First_Day')?captured('first'):request.includes('Second_Day')?captured('second'):request.includes('Third_Day')?captured('third'):'',{status:request===source.advanceBookingUrl || request.endsWith('advance-booking-live')?503:200}));
  const result=await fetchUpcomingMovies('Tamil',[compactCatalog(catalog([film()])).movies[0]],fetcher);
  const {db}=memoryDb([['box_office_catalog/tamil-2026',compactCatalog(catalog([film()]))],[`box_office_advance_reports/${source.id}`,{advanceReport:report(),advanceDayReports:seed.advanceDayReports}]]);
  await ingestCatalog(db,'Tamil',true,async()=>catalog(result.movies),vi.fn());
  const detail=await readMovie(db,source.id,'Tamil');
  expect(detail.advanceReport.summary.gross.value).toBe(16.38);expect(detail.advanceDayReports).toHaveLength(3);
  expect(detail.advanceReportUnavailable).toBe(false);expect(detail.advanceDayReportsUnavailable).toBe(false);
  expect(advanceBookingSummary(detail as any,'Tamil').amount).toBe(15.86);
 });
 it('does not let a newer compact catalogue timestamp erase incoming full tables',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(now));
  const previous=compactCatalog(catalog([film()])).movies[0];previous.advanceReport.dataAsOf='2026-10-12T01:00:00Z';
  const fetcher=async(request:string)=>new Response(request===url?html:request.includes('First_Day')?first:request.includes('Second_Day')?second:'',{status:request===source.advanceBookingUrl || request.endsWith('advance-booking-live')?503:200});
  const result=await fetchUpcomingMovies('Tamil',[previous],fetcher);
  expect(result.movies[0].advanceReport.dates).toHaveLength(2);expect(result.movies[0].advanceReport.states).toHaveLength(7);
 });
 it('loads detailed overall and linked day reports even when the live tracker has no server-rendered figures',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(now));
  const fetcher=vi.fn(async(request:string)=>new Response(request===source.advanceBookingUrl?live.replace(/<table>[\s\S]*?<\/table>/,''):request===url?html:request.includes('First_Day')?first:request.includes('Second_Day')?second:'',{status:request.endsWith('advance-booking-live')?503:200}));
  const result=await fetchUpcomingMovies('Hindi',[],fetcher);expect(result.movies[0].advanceReport.summary.gross.value).toBe(9.53);expect(result.movies[0].records[0].amount).toBe(7.35);expect(result.movies[0].advanceDayReports).toHaveLength(2);expect(result.movies[0].advanceReportUnavailable).toBe(false);
  expect(result.movies[0].source.advanceUpdatedAt).toBe(result.movies[0].advanceReport.dataAsOf);
  expect(result.movies[0].source.advanceFetchedAt).toBe(result.movies[0].records[0].importedAt);
 });
 it('uses the selected report revision to accept newer report rows despite an older cached tracker',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(now));
  const oldTracker=live; // The fixture's tracker clock is 5 PM; the report is 7:50 PM.
  const previous={...film(),source:{...source,advanceUpdatedAt:'2026-10-11T13:00:00.000Z',advanceFetchedAt:'2026-10-11T14:00:00.000Z'},records:reportRecords(report(),source).map(row=>({...row,amount:1}))};
  const fetcher=async(request:string)=>new Response(request===source.advanceBookingUrl?oldTracker:request===url?html:'',{status:request===source.advanceBookingUrl || request===url?200:503});
  const result=await fetchUpcomingMovies('Tamil',[previous],fetcher,{discover:false,includeDayReports:false,matchArtwork:false});
  const fresh=result.movies.find((m:any)=>m.source.id===source.id);
  expect(fresh.records[0].sourceUrl).toBe(url);expect(fresh.source.advanceUpdatedAt).toBe(report().dataAsOf);
  const merged=mergeCatalog(catalog([previous]),catalog([fresh]),now).movies[0];
  expect(merged.records.find((row:any)=>row.id===fresh.records[0].id).amount).toBe(7.35);
 });
 it('discovers another film and obtains metadata and figures from its report if its tracker cannot load',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(now));const otherLive=source.advanceBookingUrl.replace('Jailer_2','New_Movie');const otherReport=overallReportUrl(otherLive);
  const fetcher=async(request:string)=>request.endsWith('/advance-booking-live')?new Response(`<li><a href="${otherLive}">New Movie</a>4 days to release</li>`):request===otherReport?new Response(html.replaceAll('Jailer 2','New Movie').replaceAll('Jailer_2','New_Movie')):new Response('',{status:404});
  const result=await fetchUpcomingMovies('Hindi',[],fetcher);const added=result.movies.find((m:any)=>m.source.verifiedTitle==='New Movie');expect(added?.advanceReport.summary.gross.value).toBe(9.53);expect(added?.source.availableLanguages).toContain('Hindi');
 });
 it('keeps catalogue payloads compact and stores full reports in separate documents through the existing hourly job',async()=>{
  const {db,data}=memoryDb([['box_office_catalog/tamil-2026',catalog([])]]);const incoming=catalog([film()]);await ingestCatalog(db,'Tamil',true,async()=>incoming,vi.fn());
  const stored=data.get('box_office_catalog/tamil-2026');expect(stored.movies[0].advanceReport.states).toBeUndefined();expect(stored.movies[0].advanceReport.formats).toHaveLength(5);expect(stored.movies[0].advanceDayReports).toBeUndefined();
  expect(data.get(`box_office_advance_reports/${source.id}`).advanceReport.cities).toHaveLength(27);
  expect((await readMovie(db,source.id,'Tamil')).advanceReport.states).toHaveLength(7);
 });
 it('retains the last complete detail on source failure and marks it delayed',async()=>{
  const {db,data}=memoryDb([['box_office_catalog/tamil-2026',compactCatalog(catalog([film()]))],[`box_office_advance_reports/${source.id}`,{advanceReport:report(),advanceDayReports:seed.advanceDayReports}]]);
  const failed={...film(),advanceReportUnavailable:true};delete failed.advanceReport;delete failed.advanceDayReports;
  await ingestCatalog(db,'Tamil',false,async()=>catalog([failed]),vi.fn());const detail=await readMovie(db,source.id,'Tamil');expect(detail.advanceReport.summary.gross.value).toBe(9.53);expect(detail.advanceReportUnavailable).toBe(true);expect(detail.advanceDayReports).toHaveLength(2);
  expect(data.get(`box_office_advance_reports/${source.id}`).advanceReport.cities).toHaveLength(27);
 });
 it('rejects a partial table refresh that would erase an existing complete report',async()=>{
  const {db}=memoryDb([['box_office_catalog/tamil-2026',compactCatalog(catalog([film()]))],[`box_office_advance_reports/${source.id}`,{advanceReport:report(),advanceDayReports:[]}]]);
  const partial=film();partial.advanceReport.states=[];partial.advanceReport.missingSections=['states'];const result=await ingestCatalog(db,'Tamil',false,async()=>catalog([partial]),vi.fn());const detail=await readMovie(db,source.id,'Tamil');expect(detail.advanceReport.states).toHaveLength(7);expect(detail.advanceReportUnavailable).toBe(true);expect(result.movies[0].advanceReportUnavailable).toBe(true);
 });
 it('keeps catalogue and detail reports consistent when storage already contains newer observations',async()=>{
  const fresh=film();fresh.advanceReport=parseAdvanceReport(captured('overall'),url,'2026-10-12T01:00:00Z',source);
  const {db,data}=memoryDb([['box_office_catalog/tamil-2026',compactCatalog(catalog([fresh]))],[`box_office_advance_reports/${source.id}`,{advanceReport:fresh.advanceReport,advanceDayReports:[]}]]);
  await ingestCatalog(db,'Tamil',false,async()=>catalog([film()]),vi.fn());
  expect(data.get('box_office_catalog/tamil-2026').movies[0].advanceReport.summary.gross.value).toBe(16.38);
  expect((await readMovie(db,source.id,'Tamil')).advanceReport.summary.gross.value).toBe(16.38);
 });
 it('upgrades an old upcoming catalogue with the verified report without replacing its daily records',()=>{
  const old={...film()};delete old.advanceReport;old.records[0].amount=8;
  const upgraded=withUpcomingSeed(catalog([old]),'Hindi');expect(upgraded.movies[0].records[0].amount).toBe(8);expect(upgraded.movies[0].advanceReport.formats).toHaveLength(5);
 });
 it('rotates bounded discovery without skipping registered trackers',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(now));
  const listing=Array.from({length:14},(_,index)=>`<li><a href="https://www.sacnilk.com/livetracker/Future_${index}_2026_Advance-Booking-Live">Future</a>Releases in 3 days</li>`).join('');
  const requested=new Set<string>();const fetcher=async(request:string)=>{if(request.includes('/livetracker/Future_'))requested.add(request);return new Response(request.endsWith('advance-booking-live')?listing:'');};
  await fetchUpcomingMovies('Hindi',[],fetcher,{pageSpacingMs:0});expect(requested.size).toBe(12);
  vi.setSystemTime(new Date(Date.parse(now)+3600000));await fetchUpcomingMovies('Hindi',[],fetcher,{pageSpacingMs:0});expect(requested.size).toBe(12);
  vi.setSystemTime(new Date(Date.parse(now)+12*3600000));await fetchUpcomingMovies('Hindi',[],fetcher,{pageSpacingMs:0});expect(requested.size).toBe(14);
 });
 it('continues a released film identity without losing its detailed booking reports',()=>{
  const booking=film();const listed={...booking,source:{...source,id:'sacnilk-999',sourceMovieId:'999',advanceOnly:false},records:[]};const result=combineTrackedCatalog(catalog([listed]),{movies:[booking],discoveryFailed:false},[booking]);expect(result.movies[0].advanceReport.cities).toHaveLength(27);expect(result.movies[0].source.id).toBe(source.id);
 });
 it('adopts the regular collection source on release even while the stored detail still contains pre-release data',async()=>{
  const advance=film();const released={...advance,source:{...advance.source,advanceOnly:false,sourceMovieId:'999',canonicalUrl:'https://www.sacnilk.com/movie/Jailer_2_2025'},records:[...advance.records,{...advance.records[0],id:'world',metric:'worldwide_gross',scope:'cumulative',amount:20}]};
  const {db}=memoryDb([['box_office_catalog/tamil-2026',compactCatalog(catalog([released]))],[`box_office_movies/${source.id}`,advance]]);
  const detail=await readMovie(db,source.id,'Tamil');expect(detail.source.advanceOnly).toBe(false);expect(detail.source.canonicalUrl).toBe(released.source.canonicalUrl);expect(detail.records.find((row:any)=>row.id==='world').amount).toBe(20);
 });
 it('exposes compact language figures in the catalogue and full details only on a film read',async()=>{
  // Exercise snapshot serialization deterministically, without a live source refresh.
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(seed.advanceReport.importedAt));
  vi.resetModules();vi.doMock('../server/box-office/source-fallback.js',()=>({readSourceFallback:vi.fn(async(_language:string,id?:string)=>id ? null : {movies:[]})}));
  const {default:handler}=await import('../api/box-office.js');
  try{
  const call=async(query:any)=>{const res:any={setHeader:vi.fn(),status:vi.fn(),json:vi.fn()};res.status.mockReturnValue(res);await handler({method:'GET',query},res);return res.json.mock.calls[0][0];};
  const list=await call({language:'Hindi'});const entry=list.movies.find((m:any)=>m.source.id===source.id);expect(entry.advanceReport.states).toBeUndefined();expect(entry.advanceReport.formats).toHaveLength(5);expect(entry.advanceDayReports).toBeUndefined();
  const detail=(await call({language:'Hindi',movie:source.id})).movies[0];expect(detail.advanceReport.states).toHaveLength(7);expect(detail.advanceDayReports).toHaveLength(2);expect(detail.history).toBeUndefined();
  }finally{vi.doUnmock('../server/box-office/source-fallback.js');vi.resetModules();}
 });
});

describe('captured 3 November language/format matrix',()=>{
 const page=readFileSync(new URL('./fixtures/reliability/2026-11-03-nakhre-day2.html',import.meta.url),'utf8');
 const source={id:'sacnilk-14354',verifiedTitle:'Nakhrewaalii',releaseDate:'2026-10-30',releaseYear:2026,availableLanguages:['Hindi'],advanceBookingUrl:'https://www.sacnilk.com/livetracker/Nakhrewaalii_2026_Advance-Booking-Live'};
 const url='https://www.sacnilk.com/quicknews/Nakhrewaalii_2026_Second_Day_Advance_Booking_Report';
 it('reads published formats and language subtotals without counting All India or Total twice',()=>{
  const report=parseAdvanceReport(page,url,'2026-11-03T22:00:00Z',source);
  expect(report.missingSections).not.toContain('formats');expect(report.formats).toHaveLength(2);
  expect(report.formats[0]).toMatchObject({language:'hindi',format:'2D',gross:{value:.245,withoutBlocked:.0992},tickets:{value:7139,withoutBlocked:2890},shows:541});
  expect(report.formats[1]).toMatchObject({language:'hindi',format:'ATMOS',gross:{value:.00112,withoutBlocked:0},tickets:{value:20,withoutBlocked:0},shows:1});
  expect(report.languageTotals[0]).toMatchObject({language:'hindi',tickets:{value:7159},shows:542});
 });
 it.each([
  ['missing labelled observations','sn-count','unlabelled-count'],
  ['inconsistent national count','7,159','7,158'],
  ['changed columns','<th class="n">ATMOS</th>',''],
  ['duplicate columns','<th class="n">ATMOS</th>','<th class="n">2D</th>'],
 ])('rejects %s',(_name,from,to)=>{
  const changed=page.replaceAll(from,to);expect(changed).not.toBe(page);
  expect(()=>parseAdvanceReport(changed,url,'2026-11-03T22:00:00Z',source)).toThrow();
 });
});

 it('compares source-rounded matrix ticket intervals while retaining exact show checks',()=>{
 const page=readFileSync(new URL('./fixtures/reliability/2026-11-03-nakhre-day2.html',import.meta.url),'utf8');
 const rounded=page.replaceAll('>7,159 <span','>7.16 K <span');expect(rounded).not.toBe(page);
 const source={verifiedTitle:'Nakhrewaalii',releaseDate:'2026-10-30',releaseYear:2026,advanceBookingUrl:'https://www.sacnilk.com/livetracker/Nakhrewaalii_2026_Advance-Booking-Live'};
 const url='https://www.sacnilk.com/quicknews/Nakhrewaalii_2026_Second_Day_Advance_Booking_Report';
 expect(parseAdvanceReport(rounded,url,'2026-11-03T23:00:00Z',source).languageTotals[0].tickets.value).toBe(7160);
 expect(()=>parseAdvanceReport(rounded.replaceAll('>7.16 K <span','>8.16 K <span'),url,'2026-11-03T23:00:00Z',source)).toThrow();
 });
