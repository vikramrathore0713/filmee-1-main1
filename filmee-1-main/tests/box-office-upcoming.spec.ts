// @vitest-environment node
import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {advanceMetadata,parseAdvance} from '../server/box-office/advance.js';
import {advanceUrl,combineTrackedCatalog,discoverUpcoming,fetchUpcomingMovies,parseUpcomingMovie,upcomingMovies,withUpcomingSeed} from '../server/box-office/upcoming-source.js';
import {ingestCatalog,mergeCatalog,readCatalog,readMovie,matchedSource} from '../server/box-office/catalog-store.js';
import {advanceBookingSummary,showsAdvanceSummary} from '../services/boxOfficeService';
import handler from '../api/box-office.js';

const html=readFileSync(new URL('./fixtures/box-office/sacnilk-upcoming.html',import.meta.url),'utf8');
const seed=upcomingMovies[0];const url=seed.source.advanceBookingUrl;const now='2026-10-11T14:00:00Z';
const movie=()=>parseUpcomingMovie(html,url,now,seed.source);
const listing=`<ol><li><a href="${url}">Jailer 2</a>Releases in 4 days · Thu 15 Oct</li><li><a href="/livetracker/Released_2026_Advance-Booking-Live">Released</a>Day 9 in cinemas · Thu 24 Sep</li></ol>`;
const catalog=(movies:any[])=>({movies,language:'Tamil',year:2026,lastCheckedAt:now});
beforeEach(()=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(now));});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

describe('upcoming source discovery and identities',()=>{
 it('uses the verified release date rather than the legacy year in the URL',()=>{
  expect(advanceMetadata(html)).toMatchObject({name:'Jailer 2',releaseDate:'2026-10-15',availableLanguages:['Tamil','Telugu','Hindi'],language:'all'});
  expect(movie().source).toMatchObject({id:seed.source.id,releaseYear:2026,tmdbId:1234139,advanceOnly:true});
 });
 it('reads live tracker metadata through the shared text helper with scripts before its labels',()=>{
  const scripted=html.replace('<body>','<body><script>window.adQueue = [];</script><style>.ad{display:none}</style>');
  expect(advanceMetadata(scripted)).toMatchObject({name:'Jailer 2',releaseDate:'2026-10-15',language:'all'});
  expect(parseUpcomingMovie(scripted,url,now,seed.source).records).toHaveLength(2);
 });
 it('discovers upcoming films while excluding released rows and untrusted links',()=>{
  expect(discoverUpcoming(listing)).toEqual([url]);
  expect(advanceUrl('https://other.example/livetracker/Test_2026_Advance-Booking-Live')).toBeNull();
  expect(advanceUrl(url+'?redirect=1')).toBeNull();
  expect(advanceUrl('/pages/login.php')).toBeNull();
 });
 it('fails closed on a changed film, release date, year or missing observations',()=>{
  expect(()=>parseUpcomingMovie(html.replaceAll('Jailer 2','Jailer'),url,now,seed.source)).toThrow('identity');
  expect(()=>parseUpcomingMovie(html.replaceAll('15 Oct 2026','16 Oct 2026'),url,now,seed.source)).toThrow('identity');
  expect(()=>parseUpcomingMovie(html.replaceAll('2026','2025'),url,now,seed.source)).toThrow('year');
  expect(()=>parseUpcomingMovie(html.replace(/<table>[\s\S]*?<\/table>/,''),url,now,seed.source)).toThrow('table');
 });
 it('seeds only available language catalogues, once, without replacing their records',async()=>{
  for(const language of ['Hindi','Tamil','Telugu'])expect((await readCatalog(null,language)).movies.filter((m:any)=>m.source.id===seed.source.id)).toHaveLength(1);
  for(const language of ['Kannada','Malayalam','English'])expect((await readCatalog(null,language)).movies.some((m:any)=>m.source.id===seed.source.id)).toBe(false);
  const existing=catalog([movie()]);expect(withUpcomingSeed(existing,'Tamil').movies[0].records).toBe(existing.movies[0].records);
  const detail=await readMovie(null,seed.source.id,'Tamil');expect(detail.records).toHaveLength(2);
  expect(await matchedSource('1234139',null)).toBe(seed.source.id);
 });
 it('does not write new upcoming seed documents during public reads',async()=>{
  const current=catalog([]);const tx=vi.fn();const db={doc:(path:string)=>({get:async()=>({data:()=>path.startsWith('box_office_catalog/')?current:null})}),runTransaction:tx};
  expect((await readMovie(db,seed.source.id,'Tamil')).records).toHaveLength(2);expect(tx).not.toHaveBeenCalled();
 });
});

describe('explicit upcoming advance observations',()=>{
 it('imports show-date gross and observations without counting totals or block-excluded figures twice',()=>{
  const records=movie().records;expect(records).toHaveLength(2);
  expect(records[0]).toMatchObject({collectionDate:'2026-10-15',amount:6.6,tickets:346000,shows:3485,occupancyPercent:28,status:null,language:'all'});
  expect(records[1]).toMatchObject({collectionDate:'2026-10-16',amount:2.1,tickets:122000,shows:1670,releaseDay:2});
  expect(advanceBookingSummary(movie() as any)).toEqual({amount:8.7,tickets:468000,shows:5155,dates:2});
  expect(showsAdvanceSummary(movie() as any)).toBe(true);
 });
 it('ignores countdown history when the show-date table is available',()=>{
  const countdown='<script>const DATES = [{"label":"D-4","sd":"2026-10-11","gross":8.7}];</script>';
  expect(parseAdvance(html+countdown,url,now,seed.source)).toHaveLength(2);
  expect(()=>parseAdvance(html.replace(/<table>[\s\S]*?<\/table>/,'')+countdown,url,now,seed.source)).toThrow('show-date');
 });
 it('does not double-count language splits or turn missing ticket counts into zero',()=>{
  const m=movie();m.records.push({...m.records[0],id:'tamil-row',language:'tamil',amount:6});
  expect(advanceBookingSummary(m as any).amount).toBe(8.7);
  m.records[1].tickets=null;expect(advanceBookingSummary(m as any).tickets).toBeUndefined();
  expect(advanceBookingSummary({...m,records:[]} as any)).toEqual({amount:undefined,tickets:undefined,shows:undefined,dates:0});
 });
 it('retains the last valid live values on failure and clears the delayed flag after recovery',()=>{
  const latest=movie();latest.records[0].amount=7;const old=catalog([latest]);
  const failed={...structuredClone(seed),advanceUnavailable:true};
  const retained=mergeCatalog(old,catalog([failed]),now);expect(retained.movies[0].records[0].amount).toBe(7);expect(retained.movies[0].advanceUnavailable).toBe(true);
  const recovered=mergeCatalog(retained,catalog([movie()]),now);expect(recovered.movies[0].advanceUnavailable).toBe(false);expect(recovered.movies[0].records[0].amount).toBe(6.6);
  expect(mergeCatalog(recovered,catalog([movie()]),now).movies[0].history).toEqual(recovered.movies[0].history);
 });
 it('keeps the upcoming route and record keys when a released catalogue row becomes available',()=>{
  const upcoming=movie();const listed={source:{...upcoming.source,id:'sacnilk-999',sourceMovieId:'999',canonicalUrl:'https://www.sacnilk.com/movie/Jailer_2_2025',advanceOnly:false},records:[{...upcoming.records[0],id:'net',movieId:'sacnilk-999',metric:'india_net',scope:'cumulative',amount:10}]};
  const combined=combineTrackedCatalog(catalog([listed]),{movies:[upcoming],discoveryFailed:false},[upcoming]);
  expect(combined.movies).toHaveLength(1);expect(combined.movies[0].source.id).toBe(seed.source.id);expect(combined.movies[0].source.advanceOnly).toBe(false);
  expect(combined.movies[0].records.slice(1).map((r:any)=>r.id)).toEqual(upcoming.records.map((r:any)=>r.id));
  expect(mergeCatalog(catalog([upcoming]),combined,now).movies).toHaveLength(1);
 });
 it('loads a registered tracker even if the discovery index fails',async()=>{
  const fetcher=vi.fn(async(request:string)=>request===url ? new Response(html) : new Response('',{status:503}));
  const result=await fetchUpcomingMovies('Tamil',[],fetcher);expect(result.discoveryFailed).toBe(true);expect(result.movies[0].records).toHaveLength(2);
  const failure=await fetchUpcomingMovies('Tamil',[movie()],async()=>new Response('',{status:503}));expect(failure.movies[0].advanceUnavailable).toBe(true);expect(failure.movies[0].records).toEqual(movie().records);
 });
 it('exposes upcoming advance data through the same read API',async()=>{
  // Public reads refresh tracked films; unit coverage must not call the live source.
  const fetcher=vi.fn(async(request:string)=>request===url ? new Response(html) : new Response('',{status:503}));
  vi.stubGlobal('fetch',fetcher);
  const response:any={setHeader:vi.fn(),status:vi.fn(),json:vi.fn()};response.status.mockReturnValue(response);
  await handler({method:'GET',query:{language:'Tamil',movie:seed.source.id}},response);
  const film=response.json.mock.calls[0][0].movies[0];expect(film.source.advanceBookingUrl).toBe(url);expect(film.records.map((r:any)=>r.metric)).toEqual(['advance_booking_gross','advance_booking_gross']);expect(film.history).toBeUndefined();
  expect(fetcher.mock.calls.some(([request])=>request===url)).toBe(true);
  expect(fetcher.mock.calls.some(([request])=>request.endsWith('advance-booking-live'))).toBe(false);
 });
 it('uses the existing scheduled import and movie mapping without requesting pre-release collections',async()=>{
  const data=new Map<string,any>([['box_office_catalog/tamil-2026',catalog([])]]);
  const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(data.get(path))})}),runTransaction:async(fn:any)=>fn({get:async(ref:any)=>ref.get(),set:(ref:any,value:any)=>data.set(ref.path,structuredClone(value))})};
  const incoming={...catalog([movie()]),lastSuccessfulFetch:now};const refresh=vi.fn();
  await ingestCatalog(db,'Tamil',true,async()=>incoming,refresh);
  expect(refresh).not.toHaveBeenCalled();expect(data.get('box_office_movie_matches/1234139')).toEqual({sourceId:seed.source.id});
  expect(data.get('box_office_catalog/tamil-2026').lastScheduledImportAt).toBe(now);
 });
});
