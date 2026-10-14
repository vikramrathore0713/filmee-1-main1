import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {advanceMetadata,parseAdvance} from '../server/box-office/advance.js';
import {discoverTrackedAdvance,fetchUpcomingMovies,registerAdvanceMovie,combineTrackedCatalog} from '../server/box-office/upcoming-source.js';
import {parseAdvanceReport,overallReportUrl,reportUrl} from '../server/box-office/advance-report.js';
import {readCatalog,readMovie,ingestCatalog,mergeCatalog} from '../server/box-office/catalog-store.js';
import {sourceObservation,bookingRefreshStatus} from '../server/box-office/advance-observation.js';

const tracker=readFileSync(new URL('./fixtures/box-office/sacnilk-drishyam-advance-captured.html',import.meta.url),'utf8');
const article=readFileSync(new URL('./fixtures/box-office/sacnilk-drishyam-overall-captured.html',import.meta.url),'utf8');
const url='https://www.sacnilk.com/livetracker/drishyam_3_hindi_2026_Advance-Booking-Live';
const now='2026-10-13T18:00:00.000Z';
const source={id:'sacnilk-drishyam-conclusion-2026',verifiedTitle:'Drishyam 3: The Conclusion',releaseYear:2026,releaseDate:'2026-10-02',sourceMovieId:'14121',canonicalUrl:'https://www.sacnilk.com/movie/drishyam_3_hindi_2026',availableLanguages:['Hindi'],advanceBookingUrl:url,advanceOnly:false};
const rows=()=>parseAdvance(tracker,url,now,source);
const stored=()=>({source:{...source,advanceFetchedAt:'2026-10-12T13:31:45.142Z'},records:rows().map(row=>({...row,importedAt:'2026-10-12T13:31:45.142Z',...(row.collectionDate==='2026-10-13'?{amount:4.4010976,tickets:244481}: {})})),stale:false});
const fetcher=()=>vi.fn(async(request:string)=>new Response(request===url?tracker:request===overallReportUrl(url)?article:'',{status:request===url || request===overallReportUrl(url)?200:503}));
function memoryDb(){const data=new Map<string,any>();const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(data.get(path))})}),runTransaction:async(fn:any)=>{const writes:any[]=[];const result=await fn({get:(ref:any)=>ref.get(),set:(ref:any,value:any)=>writes.push([ref.path,structuredClone(value)])});for(const [key,value]of writes)data.set(key,value);return result;}};return {db,data};}
beforeEach(()=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(now));});
afterEach(()=>vi.useRealTimers());

describe('released-film advance bookings retain their independent refresh path',()=>{
 it('counts fresh tracker rows independently of unavailable detailed articles',()=>{
  const fresh={source:{...source,advanceFetchedAt:now},records:rows(),advanceReportUnavailable:true,advanceDayReportsUnavailable:true,stale:true};
  expect(bookingRefreshStatus([fresh],Date.parse(now))).toEqual({refreshed:1,delayed:0});
 });
 it('reports an actual tracker failure, old rows or a future clock as delayed',()=>{
  const fresh={source:{...source,advanceFetchedAt:now},records:rows()};
  for(const movie of [{...fresh,advanceUnavailable:true},stored(),{...fresh,records:stored().records},{...fresh,source:{...source,advanceFetchedAt:'2026-10-14T18:00:00Z'}}])
   expect(bookingRefreshStatus([movie],Date.parse(now))).toEqual({refreshed:0,delayed:1});
 });
 it('accepts recent rows even when the independent detail fetch completed a few seconds later',()=>{
  const fresh={source:{...source,advanceFetchedAt:now},records:rows().map(row=>({...row,importedAt:'2026-10-13T17:59:30Z'}))};
  expect(bookingRefreshStatus([fresh],Date.parse(now))).toEqual({refreshed:1,delayed:0});
 });
 it('excludes archived tracker links from the active hourly freshness requirement',()=>{
  const archived={...stored(),source:{...source,releaseDate:'2026-08-07'}};
  expect(bookingRefreshStatus([archived],Date.parse(now))).toEqual({refreshed:0,delayed:0});
 });
 it('matches all 18 captured show dates at full precision, including the confirmed October 13 mismatch',()=>{
  expect(rows()).toHaveLength(18);
  expect(rows().find(row=>row.collectionDate==='2026-10-13')).toMatchObject({amount:5.1388105,tickets:287658,shows:15192});
  expect(rows().find(row=>row.collectionDate==='2026-10-15')).toMatchObject({amount:2.3918541,tickets:106163});
  expect(advanceMetadata(tracker).sourceUpdatedAt).toBe('2026-10-13T17:30:00.000Z');
 });
 it('discovers released trackers and rejects links outside the trusted source',()=>{
  expect(discoverTrackedAdvance(`<li><a href="${url}">Drishyam</a>Day 13 in cinemas</li><a href="https://example.com/livetracker/Other_Advance-Booking-Live">Other</a>`)).toEqual([url]);
 });
 it('registers a legacy tracker from verified booking records without changing its collection identity',()=>{
  const movie=stored();delete movie.source.advanceBookingUrl;
  const registered=registerAdvanceMovie(movie);expect(registered.source).toMatchObject({id:source.id,canonicalUrl:source.canonicalUrl,advanceBookingUrl:url,advanceOnly:false});
  expect(registerAdvanceMovie({...movie,records:[]},{...stored(),source:{...source,id:'another-film'}}).source.advanceBookingUrl).toBeUndefined();
  expect(registerAdvanceMovie({...movie,records:[...movie.records,{...movie.records[0],sourceUrl:url.replace('drishyam_3','another_film') }]}).source.advanceBookingUrl).toBeUndefined();
 });
 it('registers existing catalogues from legacy detail records without writing new source data',async()=>{
  const catalog=await readCatalog(null,'Hindi');const film=catalog.movies.find((movie:any)=>movie.source.id===source.id);
  expect(film.source.advanceBookingUrl).toBe(url);
 });
 it('refreshes a released registered tracker without crawling discovery or waiting for day articles',async()=>{
  const fetch=fetcher();const result=await fetchUpcomingMovies('Hindi',[stored()],fetch,{discover:false,includeDayReports:false,matchArtwork:false});
  const movie=result.movies.find((movie:any)=>movie.source.id===source.id);
  expect(movie.records.find((row:any)=>row.collectionDate==='2026-10-13')).toMatchObject({amount:5.1388105,tickets:287658,importedAt:now});
  expect(movie.source.advanceFetchedAt).toBe(now);expect(fetch.mock.calls.some(([request])=>request===url)).toBe(true);
  expect(fetch.mock.calls.some(([request])=>request.includes('_Day_Advance_'))).toBe(false);
 });
 it('updates booking rows even if a detailed article fails, without changing collection totals or stored day tables',()=>{
  const before={...stored(),records:[...stored().records,{id:'worldwide',metric:'worldwide_gross',amount:501.8}],advanceDayReports:[{sourceUrl:'verified-day'}]};
  const live={source:{...source,advanceFetchedAt:now},records:rows(),advanceReportUnavailable:true,stale:true};
  const updated=sourceObservation(before,live);
  expect(updated.records.find((row:any)=>row.collectionDate==='2026-10-13').amount).toBe(5.1388105);
  expect(updated.records.find((row:any)=>row.id==='worldwide').amount).toBe(501.8);
  expect(updated.advanceDayReports).toEqual(before.advanceDayReports);
  expect(sourceObservation(updated,{...live,source:{...live.source,advanceFetchedAt:'2026-10-12T12:00:00Z'},records:stored().records})).toBe(updated);
 });
 it('accepts a newer downward correction and retains rows during a failed tracker fetch',()=>{
  const before=stored();const fresh={source:{...source,advanceFetchedAt:now},records:rows().map(row=>({...row,amount:row.collectionDate==='2026-10-13'?4.2:row.amount})),stale:false};
  expect(sourceObservation(before,fresh).records.find((row:any)=>row.collectionDate==='2026-10-13').amount).toBe(4.2);
  expect(sourceObservation(before,{...fresh,advanceUnavailable:true})).toBe(before);
 });
 it('cannot replace newer tracker rows with an older article when the tracker is unavailable',async()=>{
  const before=stored();const fetch=vi.fn(async(request:string)=>new Response(request===overallReportUrl(url)?article:'',{status:request===overallReportUrl(url)?200:503}));
  const result=await fetchUpcomingMovies('Hindi',[before],fetch,{discover:false,includeDayReports:false,matchArtwork:false});
  const movie=result.movies.find((movie:any)=>movie.source.id===source.id);
  expect(movie.records.find((row:any)=>row.collectionDate==='2026-10-13')).toMatchObject({amount:4.4010976,importedAt:'2026-10-12T13:31:45.142Z'});
  expect(movie.advanceUnavailable).toBe(true);
  expect(sourceObservation(before,{...movie,stale:true}).records).toEqual(before.records);
 });
 it('refreshes every registered tracker in one import even when there are more than twelve',async()=>{
  const known=Array.from({length:14},(_,index)=>({...stored(),source:{...source,id:`tracked-${index}`,advanceBookingUrl:url.replace('drishyam_3',`registered_${index}`)}}));
  const requested=new Set<string>();const fetch=vi.fn(async(request:string)=>{if(request.includes('/livetracker/'))requested.add(request);return new Response('');});
  await fetchUpcomingMovies('Hindi',known,fetch,{discover:false,includeDayReports:false,matchArtwork:false,pageSpacingMs:0});
  for(const film of known)expect(requested.has(film.source.advanceBookingUrl)).toBe(true);
 });
 it('parses the source Premiere row without adding it to Day 1 and accepts matching later day-report URLs',()=>{
  const report=parseAdvanceReport(article,overallReportUrl(url),now,source);
  expect(report.dates[0]).toMatchObject({label:'Premiere',showDate:'2026-10-01',releaseDay:null});
  expect(report.dates[1]).toMatchObject({label:'Day 1',showDate:'2026-10-02',releaseDay:1});
  expect(reportUrl(url.replace('/livetracker/','/quicknews/').replace('_Advance-Booking-Live','_Twelfth_Day_Advance_Booking_Report'),url)).toBeTruthy();
  expect(reportUrl('https://www.sacnilk.com/quicknews/Other_Twelfth_Day_Advance_Booking_Report',url)).toBeNull();
 });
 it('writes current released-film bookings in every hourly catalogue import independently of rotating detail refreshes',async()=>{
  const result=await fetchUpcomingMovies('Hindi',[stored()],fetcher(),{discover:false,includeDayReports:false,matchArtwork:false});
  const movie=result.movies.find((movie:any)=>movie.source.id===source.id);
  const released={source:{...source},records:[{id:'worldwide',metric:'worldwide_gross',amount:501.8}]};
  const catalog=combineTrackedCatalog({language:'Hindi',lastSuccessfulFetch:now,movies:[released]},{movies:[movie],discoveryFailed:false},[stored()]);
  const {db,data}=memoryDb();await ingestCatalog(db,'Hindi',true,async()=>catalog,async()=>null);
  const written=data.get('box_office_catalog/hindi-2026').movies[0];
  expect(written.source).toMatchObject({id:source.id,advanceOnly:false,advanceBookingUrl:url,advanceFetchedAt:now});
  expect(written.records.find((row:any)=>row.collectionDate==='2026-10-13')).toMatchObject({amount:5.1388105,tickets:287658});
  const detail=await readMovie(db,source.id,'Hindi');expect(detail.records.find((row:any)=>row.collectionDate==='2026-10-13').amount).toBe(5.1388105);
 });
 it('publishes newly discovered tracker rows in the same import and preserves fresher collection headlines',async()=>{
  const {db,data}=memoryDb();
  const listed={source:{...source,advanceBookingUrl:undefined,advanceFetchedAt:undefined},records:[{id:'worldwide',metric:'worldwide_gross',amount:501.8}]};
  delete listed.source.advanceBookingUrl;delete listed.source.advanceFetchedAt;
  const catalog={language:'Hindi',movies:[listed],lastSuccessfulFetch:now};
  const detail={source:{...source,advanceFetchedAt:now},records:[{id:'worldwide',metric:'worldwide_gross',amount:490},...rows()]};
  const result=await ingestCatalog(db,'Hindi',false,async()=>catalog,async()=>detail);
  const written=data.get('box_office_catalog/hindi-2026').movies[0];
  expect(written.records.find((row:any)=>row.collectionDate==='2026-10-13')).toMatchObject({amount:5.1388105,tickets:287658,importedAt:now});
  expect(written.records.find((row:any)=>row.id==='worldwide').amount).toBe(501.8);
  expect(bookingRefreshStatus(result.movies,Date.parse(now))).toEqual({refreshed:1,delayed:0});
 });
 it('does not let an older detail booking observation replace fresh catalogue rows',async()=>{
  const {db,data}=memoryDb();const fresh={source:{...source,advanceFetchedAt:now},records:rows(),advanceUnavailable:false};
  const catalog={language:'Hindi',movies:[fresh],lastSuccessfulFetch:now};
  await ingestCatalog(db,'Hindi',false,async()=>catalog,async()=>stored());
  const written=data.get('box_office_catalog/hindi-2026').movies[0];
  expect(written.source.advanceFetchedAt).toBe(now);
  expect(written.records.find((row:any)=>row.collectionDate==='2026-10-13').amount).toBe(5.1388105);
 });
 it('rejects an older source revision fetched later during detail refresh',async()=>{
  const {db,data}=memoryDb();
  const fresh={source:{...source,advanceFetchedAt:now,advanceUpdatedAt:'2026-10-13T17:30:00.000Z'},records:rows(),advanceUnavailable:false};
  const later='2026-10-13T18:02:00.000Z';
  const oldPage={source:{...source,advanceFetchedAt:later,advanceUpdatedAt:'2026-10-13T16:30:00.000Z'},records:rows().map(row=>({...row,amount:4.4,tickets:1,importedAt:later}))};
  await ingestCatalog(db,'Hindi',false,async()=>({language:'Hindi',movies:[fresh],lastSuccessfulFetch:now}),async()=>oldPage);
  const written=data.get('box_office_catalog/hindi-2026').movies[0];
  expect(written.source.advanceUpdatedAt).toBe('2026-10-13T17:30:00.000Z');
  expect(written.source.advanceFetchedAt).toBe(now);
  expect(written.records.find((row:any)=>row.collectionDate==='2026-10-13')).toMatchObject({amount:5.1388105,tickets:287658,importedAt:now});
 });
 it('keeps catalogue booking revisions through later reads of an older page while accepting newer downward corrections',()=>{
  const current={source:{...source,advanceFetchedAt:now,advanceUpdatedAt:'2026-10-13T17:30:00.000Z'},records:rows()};
  const later='2026-10-13T18:02:00.000Z';
  const observation=(revision:string)=>({source:{...source,advanceFetchedAt:later,advanceUpdatedAt:revision},records:rows().map(row=>({...row,amount:4.4,importedAt:later}))});
  const older=mergeCatalog({movies:[current]},{movies:[observation('2026-10-13T16:30:00.000Z')]},later).movies[0];
  expect(older.records).toEqual(current.records);expect(older.source.advanceFetchedAt).toBe(now);expect(older.source.advanceUpdatedAt).toBe(current.source.advanceUpdatedAt);
  expect(older.history).toEqual([]);
  const corrected=mergeCatalog({movies:[current]},{movies:[observation('2026-10-13T18:00:00.000Z')]},later).movies[0];
  expect(corrected.records.every((row:any)=>row.amount===4.4)).toBe(true);expect(corrected.source.advanceUpdatedAt).toBe('2026-10-13T18:00:00.000Z');
  expect(sourceObservation(current,observation('2026-10-13T16:30:00.000Z'))).toBe(current);
 });
});
