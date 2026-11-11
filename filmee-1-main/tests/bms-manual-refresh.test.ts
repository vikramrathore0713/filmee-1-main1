import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({db:{},start:vi.fn(),read:vi.fn()}));
vi.mock('../server/box-office/store.js',()=>({database:()=>mocks.db}));
vi.mock('../server/bookmyshow/manual-refresh.js',()=>({manualRefresh:mocks.start,readManualRefresh:mocks.read}));
import handler from '../api/bookmyshow-interests.js';
import {getBookMyShowInterests,bmsMovieCountsRefreshed} from '../services/bookMyShowService';
import {saveBmsTracker} from '../services/bmsTrackerService';
const response=()=>({setHeader:vi.fn(),status:vi.fn().mockReturnThis(),json:vi.fn()});
const now=new Date('2026-10-16T12:00:00Z');
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(now);mocks.start.mockReset();mocks.read.mockReset();localStorage.clear();bmsMovieCountsRefreshed('2026-10-16T10:00:00Z');});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
describe('public refresh endpoint boundaries',()=>{
 it('allows guests to explicitly start the fixed tracker refresh without Firebase login or a producer token',async()=>{
  mocks.start.mockResolvedValue({status:'refreshed',retryAfter:120});const res=response();await handler({method:'POST',query:{tracker:'1',refresh:'1'},headers:{},body:{url:'https://evil.example',count:1}},res);
  expect(res.status).toHaveBeenCalledWith(200);expect(mocks.start).toHaveBeenCalledWith(mocks.db,expect.objectContaining({keepAlive:expect.any(Function)}));expect(res.setHeader).toHaveBeenCalledWith('Cache-Control','no-store');
 });
 it('checks an existing job without starting scraping, and reports shared work as HTTP 202',async()=>{
  mocks.read.mockResolvedValue({status:'running',retryAfter:30});const res=response();await handler({method:'GET',query:{tracker:'1',refresh:'1'}},res);expect(mocks.read).toHaveBeenCalledOnce();expect(mocks.start).not.toHaveBeenCalled();expect(res.status).toHaveBeenCalledWith(202);
 });
 it('rejects caller-selected movies/URLs and preserves non-tracker write restrictions',async()=>{
  for(const query of [{tracker:'1',movie:'656908'},{tracker:'1',url:'https://evil.example'},{tracker:'1',refresh:'1',count:'1'}]){const res=response();await handler({method:'POST',query},res);expect(res.status).toHaveBeenCalledWith(400);}
  const res=response();await handler({method:'POST',query:{movie:'656908'}},res);expect(res.status).toHaveBeenCalledWith(405);expect(mocks.start).not.toHaveBeenCalled();
 });
});
describe('movie-detail consistency after an explicit tracker refresh',()=>{
 const data=(count:string)=>({status:'available',listings:[{eventId:'ET00451914',title:'Ramayana',sourceUrl:'https://in.bookmyshow.com/movies/chandigarh/ramayana/ET00451914',publishedCount:count,releaseDate:'2026-11-05',languages:['Hindi'],checkedAt:now.toISOString()}]});
 it('invalidates browser and CDN cache keys, and an older in-flight reading cannot overwrite newer totals',async()=>{
  let resolveOld!:(value:Response)=>void;const fetch=vi.fn().mockImplementationOnce(()=>new Promise<Response>(r=>resolveOld=r)).mockResolvedValue(new Response(JSON.stringify(data('172K+'))));vi.stubGlobal('fetch',fetch);
  const old=getBookMyShowInterests('656908',new AbortController().signal);
  bmsMovieCountsRefreshed('2026-10-16T11:00:00Z');
  expect((await getBookMyShowInterests('656908',new AbortController().signal)).listings[0].publishedCount).toBe('172K+');
  resolveOld(new Response(JSON.stringify(data('169K+'))));await old;
  expect((await getBookMyShowInterests('656908',new AbortController().signal)).listings[0].publishedCount).toBe('172K+');expect(fetch).toHaveBeenCalledTimes(2);expect(fetch.mock.calls[1][0]).toContain('refreshVersion=2026-10-16T11%3A00%3A00Z');
 });
 it('an older automatic tracker response cannot replace the completed manual result',()=>{
  const movie={movieId:'656908',eventId:'ET00451914',title:'Ramayana',posterPath:'/poster.jpg',releaseDate:'2026-11-05',upcoming:true,totalInterested:172000,dailyGain:3000,weeklyGain:14000,observedAt:now.toISOString()};
  const current={schemaVersion:1,preparedAt:now.toISOString(),sourceUpdatedAt:now.toISOString(),movies:[movie],windowDays:120};
  saveBmsTracker(current);const old='2026-10-16T11:00:00.000Z';
  expect(saveBmsTracker({...current,preparedAt:old,sourceUpdatedAt:old,movies:[{...movie,totalInterested:169000,observedAt:old}]}).movies[0].totalInterested).toBe(172000);
 });
});

it('updates reference gains even when a newer independent BMS count was already cached',()=>{
 const movie={movieId:'1145110',eventId:'ET00455480',title:'King',posterPath:null,releaseDate:'2026-12-24',upcoming:true,totalInterested:120000,publishedCount:'120K+',dailyGain:7000,weeklyGain:15000,observedAt:now.toISOString()};
 const data={schemaVersion:1,preparedAt:now.toISOString(),sourceUpdatedAt:now.toISOString(),referenceUpdatedAt:'2026-10-15T05:00:00Z',movies:[movie],windowDays:120};
 saveBmsTracker(data);
 const refreshed=saveBmsTracker({...data,sourceUpdatedAt:'2026-10-16T11:00:00Z',referenceUpdatedAt:'2026-10-16T05:00:00Z',movies:[{...movie,totalInterested:119000,publishedCount:'119K+',observedAt:'2026-10-16T11:00:00Z',dailyGain:2000,weeklyGain:16000}]});
 expect(refreshed.movies[0]).toMatchObject({totalInterested:120000,publishedCount:'120K+',dailyGain:2000,weeklyGain:16000});
 const late=saveBmsTracker({...data,preparedAt:'2026-10-16T12:01:00Z',sourceUpdatedAt:'2026-10-16T12:01:00Z',movies:[{...movie,observedAt:'2026-10-16T12:01:00Z'}]});
 expect(late.movies[0]).toMatchObject({dailyGain:2000,weeklyGain:16000});expect(late.referenceUpdatedAt).toBe('2026-10-16T05:00:00Z');
});
