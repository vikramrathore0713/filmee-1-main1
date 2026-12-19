import {readFileSync} from 'node:fs';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {createRefreshRecovery} from '../server/box-office/refresh-recovery.js';
import {compactCatalog,ingestCatalog,readMovie} from '../server/box-office/catalog-store.js';
import {fetchBookingRecoveryCatalog,fetchUpcomingMovies,parseUpcomingMovie,upcomingMovies} from '../server/box-office/upcoming-source.js';
import {overallReportUrl,parseAdvanceReport} from '../server/box-office/advance-report.js';
import {advanceBookingSummary} from '../services/boxOfficeService';
import {createSourceQueue} from '../server/box-office/source-queue.js';
import kingIndia from '../server/box-office/king-india-snapshot.json';
import {createKingIndiaRecovery,createOverseasRecovery} from '../server/box-office/overseas-recovery.js';
import {markOverdue} from '../server/box-office/public-data.js';
import {checkBookingFreshness} from '../scripts/check-booking-freshness.mjs';
import overseasCapture from '../server/box-office/boxoffy-snapshot.json';

const now='2026-10-14T13:00:00Z';
const read=(name:string)=>readFileSync(new URL(`./fixtures/box-office/${name}`,import.meta.url),'utf8');
const seed=upcomingMovies[0];
const film=(fresh=false)=>({...structuredClone(seed),storage:'firestore',source:{...seed.source,advanceFetchedAt:fresh?now:'2026-10-14T00:00:00Z'},records:seed.records.map(row=>({...row,importedAt:fresh?now:'2026-10-14T00:00:00Z'}))});
const catalog=(movies:any[])=>({language:'Tamil',movies,lastSuccessfulFetch:now});
const memoryDb=(initial:any)=>{
 const data=new Map<string,any>([['box_office_catalog/tamil-2026',initial]]);
 const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(data.get(path))})}),runTransaction:async(fn:any)=>{
  const writes:any[]=[];const result=await fn({get:async(ref:any)=>ref.get(),set:(ref:any,value:any)=>writes.push([ref.path,structuredClone(value)])});
  writes.forEach(([key,value])=>data.set(key,value));return result;
 }};return {db,data};
};
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});

describe('overseas source freshness and automatic recovery',()=>{
 const checked=Date.parse('2026-10-19T13:00:00Z');
 const overseas=(fresh=false)=>{const movie=structuredClone(overseasCapture);movie.storage='firestore';movie.overseasAdvance.fetchedAt=new Date(checked-(fresh?1000:46800000)).toISOString();return movie;};
 it('uses the overseas successful check instead of an unrelated catalogue clock or failure',()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(checked);
  const old={...overseas(),lastCheckedAt:new Date(checked).toISOString(),stale:false};
  expect(markOverdue(old)).toMatchObject({stale:true,lastCheckedAt:old.overseasAdvance.fetchedAt});
  expect(markOverdue({...overseas(true),stale:true})).toMatchObject({stale:false});
  expect(markOverdue({...overseas(true),overseasAdvanceUnavailable:true})).toMatchObject({stale:true});
  const released={...overseas(true),source:{...overseas(true).source,advanceOnly:false},stale:true};
  expect(markOverdue(released)).toBe(released);
 });
 it('becomes eligible for recovery after thirty minutes without changing the actual source scan time',()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(checked);
  const saved=overseas(true),scan=saved.overseasAdvance.usScanAt;
  saved.overseasAdvance.fetchedAt=new Date(checked-30*60000+1).toISOString();
  expect(markOverdue(saved).stale).toBe(false);
  vi.setSystemTime(checked+1);expect(markOverdue(saved).stale).toBe(true);
  expect(saved.overseasAdvance.usScanAt).toBe(scan);
 });
 it('returns immediately, coalesces catalogue/detail readers and respects the shared job retry delay',async()=>{
  let time=checked,finish!:(value:any)=>void;const retain=vi.fn(),refresh=vi.fn(()=>new Promise(resolve=>finish=resolve));
  const recover=createOverseasRecovery(refresh,retain,{clock:()=>time}),saved=overseas(),before=structuredClone(saved);
  expect(recover('Advance',{storage:'firestore',movies:[saved]})).toBe(true);
  expect(recover('Hindi',saved)).toBe(true);expect(retain).toHaveBeenCalledOnce();
  await Promise.resolve();expect(refresh).toHaveBeenCalledWith({language:'Advance',movie:saved.source.id});
  finish({status:'cooldown',retryAfter:300});await retain.mock.calls[0][0];
  time+=299999;expect(recover('Hindi',saved)).toBe(false);
  time+=2;expect(recover('Hindi',saved)).toBe(true);await Promise.resolve();finish({retryAfter:0});await retain.mock.calls[1][0];
  expect(refresh).toHaveBeenCalledTimes(2);expect(saved).toEqual(before);
 });
 it('ignores fresh reports, snapshot fallbacks, released mixed-source films and missing data',()=>{
  const retain=vi.fn(),recover=createOverseasRecovery(vi.fn(),retain,{clock:()=>checked});
  for(const movie of [overseas(true),{...overseas(),storage:'verified-snapshot'},{...overseas(),source:{...overseas().source,advanceOnly:false}},null])expect(recover('Hindi',movie)).toBe(false);
  expect(retain).not.toHaveBeenCalled();
 });
 it('bounds retries after failures without changing saved observations',async()=>{
  let time=checked;const retain=vi.fn(),onError=vi.fn(),refresh=vi.fn().mockRejectedValue(new Error('offline'));
  const recover=createOverseasRecovery(refresh,retain,{clock:()=>time,onError});
  recover('Advance',overseas());await retain.mock.calls[0][0];expect(onError).toHaveBeenCalledOnce();
  time+=119999;expect(recover('Advance',overseas())).toBe(false);
  time+=2;expect(recover('Advance',overseas())).toBe(true);await retain.mock.calls[1][0];
 });
 it('includes overdue or failed overseas reports in the existing hourly freshness audit',async()=>{
  const saved=overseas(true),options={now:checked,fetcher:async()=>new Response(JSON.stringify({movies:[saved]})),log:()=>{}};
  expect(await checkBookingFreshness('https://www.filmeeweb.com/api/box-office',options)).toEqual([]);
  saved.overseasAdvanceUnavailable=true;
  expect(await checkBookingFreshness('https://www.filmeeweb.com/api/box-office',options)).toHaveLength(6);
  saved.overseasAdvanceUnavailable=false;saved.overseasAdvance.fetchedAt=new Date(checked-46800000).toISOString();
  expect(await checkBookingFreshness('https://www.filmeeweb.com/api/box-office',options)).toHaveLength(6);
 });
});

describe('missed-schedule backend recovery',()=>{
 it('returns immediately, coalesces concurrent readers and retains background work after the response',async()=>{
  let finish!:()=>void;const refresh=vi.fn(()=>new Promise<void>(resolve=>finish=resolve));const retain=vi.fn();
  const recover=createRefreshRecovery(refresh,retain,{clock:()=>Date.parse(now)});
  expect(recover('Tamil',film())).toBe(true);expect(recover('Tamil',film())).toBe(true);
  expect(retain).toHaveBeenCalledOnce();await Promise.resolve();expect(refresh).toHaveBeenCalledOnce();
  finish();await retain.mock.calls[0][0];
  recover('Tamil',film());expect(retain).toHaveBeenCalledOnce();
 });
 it('coalesces detail readers into an already running catalogue recovery',async()=>{
  let finish!:()=>void;const refresh=vi.fn(()=>new Promise<void>(resolve=>finish=resolve)),retain=vi.fn();
  const recover=createRefreshRecovery(refresh,retain,{clock:()=>Date.parse(now)});
  recover('Tamil',{...catalog([film()]),storage:'firestore'});await Promise.resolve();
  recover('Tamil',film());expect(retain).toHaveBeenCalledOnce();
  finish();await retain.mock.calls[0][0];expect(refresh).toHaveBeenCalledOnce();
 });
 it('leaves fresh reports, missing movies, archived trackers and snapshot fallbacks alone',()=>{
  const retain=vi.fn(),recover=createRefreshRecovery(vi.fn(),retain,{clock:()=>Date.parse(now)});
  expect(recover('Tamil',film(true))).toBe(false);expect(recover('Tamil',null)).toBe(false);
  expect(recover('Tamil',{...film(),storage:'verified-snapshot'})).toBe(false);
  const old=film();old.source.releaseDate='2026-01-01';expect(recover('Tamil',old)).toBe(false);
  expect(retain).not.toHaveBeenCalled();
 });
 it('bounds failure retries and preserves the original prepared figures and observation timestamps',async()=>{
  let time=Date.parse(now);const refresh=vi.fn().mockRejectedValue(new Error('Source unavailable')),retain=vi.fn(),onError=vi.fn();
  const saved=film(),before=structuredClone(saved),recover=createRefreshRecovery(refresh,retain,{clock:()=>time,onError});
  recover('Tamil',saved);await retain.mock.calls[0][0];expect(onError).toHaveBeenCalledOnce();expect(saved).toEqual(before);
  time+=59_999;recover('Tamil',saved);expect(retain).toHaveBeenCalledOnce();
  time+=2;recover('Tamil',saved);await retain.mock.calls[1][0];expect(refresh).toHaveBeenCalledTimes(2);
 });
 it('rechecks authoritative storage so stale edge responses do not reimport already refreshed bookings',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const initial=catalog([film(true)]),{db,data}=memoryDb(initial),fetcher=vi.fn();
  expect(await ingestCatalog(db,'Tamil',true,fetcher,vi.fn(),{onlyIfOverdue:true})).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();expect(data.get('box_office_catalog/tamil-2026')).toEqual(initial);
 });
 it('does not let an old collection-detail failure mark freshly prepared upcoming bookings stale',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const fresh=film(true),{db,data}=memoryDb(catalog([fresh]));
  data.set(`box_office_movies/${seed.source.id}`,{...fresh,lastFailure:{message:'Old collection page unavailable'}});
  data.set(`box_office_advance_reports/${seed.source.id}`,{advanceReport:fresh.advanceReport,advanceDayReports:fresh.advanceDayReports});
  expect((await readMovie(db,seed.source.id,'Tamil')).stale).toBe(false);
  fresh.source.advanceOnly=false;fresh.source.releaseDate='2026-10-10';
  data.set('box_office_catalog/tamil-2026',catalog([fresh]));
  data.set(`box_office_movies/${seed.source.id}`,{...fresh,lastFailure:{message:'Collection refresh failed'}});
  expect((await readMovie(db,seed.source.id,'Tamil')).stale).toBe(true);
 });
 it.each(['lease','cooldown'])('respects an existing %s during public recovery',async kind=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const initial={...catalog([film()]),...(kind==='lease'?{lease:{token:'scheduled',expiresAt:Date.now()+30_000}}:{nextAttemptAt:'2026-10-14T13:15:00Z'})};
  const {db,data}=memoryDb(initial),fetcher=vi.fn();
  expect(await ingestCatalog(db,'Tamil',true,fetcher,vi.fn(),{onlyIfOverdue:true})).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();expect(data.get('box_office_catalog/tamil-2026')).toEqual(initial);
 });
 it('retries a published partial detail after five minutes without treating missing articles as fresh-report failures',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const partial={...film(true),advanceDayReportsUnavailable:true};partial.source.advanceFetchedAt='2026-10-14T12:57:00Z';partial.records=partial.records.map(row=>({...row,importedAt:'2026-10-14T12:57:00Z'}));
  const {db}=memoryDb({...catalog([partial]),lastScheduledImportAt:'2026-10-14T12:57:00Z'});
  const fetcher=vi.fn(async()=>catalog([film(true)]));
  expect(await ingestCatalog(db,'Tamil',true,fetcher,async()=>null,{onlyIfOverdue:true,detailMovieId:seed.source.id})).toBeNull();
  vi.setSystemTime('2026-10-14T13:03:00Z');
  await ingestCatalog(db,'Tamil',true,fetcher,async()=>null,{onlyIfOverdue:true,detailMovieId:seed.source.id});
  expect(fetcher).toHaveBeenCalledOnce();
 });
 it('queues distinct films in one language while coalescing readers of the same film',async()=>{
  let finish!:()=>void;const first=film(),second=film();second.source.id='second-trusted-film';
  const refresh=vi.fn().mockImplementationOnce(()=>new Promise<void>(resolve=>finish=resolve)).mockResolvedValue(undefined);
  const retain=vi.fn(),recover=createRefreshRecovery(refresh,retain,{clock:()=>Date.parse(now)});
  recover('Tamil',first);await Promise.resolve();recover('Tamil',second);recover('Tamil',second);
  expect(refresh).toHaveBeenCalledOnce();expect(retain).toHaveBeenCalledOnce();
  finish();await retain.mock.calls[0][0];
  expect(refresh.mock.calls.map(call=>call[1].detailMovieId)).toEqual([first.source.id,second.source.id]);
 });
 it('retries a films partial report using its own observation clock after another film was just imported',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const partial={...film(true),advanceDayReportsUnavailable:true};partial.source.advanceFetchedAt='2026-10-14T12:50:00Z';partial.records=partial.records.map(row=>({...row,importedAt:'2026-10-14T12:50:00Z'}));
  const {db}=memoryDb({...catalog([partial]),lastScheduledImportAt:now}),fetcher=vi.fn(async()=>catalog([film(true)]));
  await ingestCatalog(db,'Tamil',true,fetcher,async()=>null,{onlyIfOverdue:true,detailMovieId:seed.source.id});
  expect(fetcher).toHaveBeenCalledOnce();
 });
 it('does not trigger early retries for a tracker with no published detailed report',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const unpublished:any={...film(true),advanceReportUnavailable:true};delete unpublished.advanceReport;
  const {db}=memoryDb({...catalog([unpublished]),lastScheduledImportAt:'2026-10-14T12:40:00Z'}),fetcher=vi.fn();
  expect(await ingestCatalog(db,'Tamil',true,fetcher,vi.fn(),{onlyIfOverdue:true,detailMovieId:seed.source.id})).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('shares the importer lease between separate server instances and publishes full reports once',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const {db,data}=memoryDb(catalog([film()]));let finish!:(value:any)=>void;
  const fetcher=vi.fn(()=>new Promise(resolve=>finish=resolve));
  const first=ingestCatalog(db,'Tamil',true,fetcher,async()=>null,{onlyIfOverdue:true});
  await vi.waitFor(()=>expect(fetcher).toHaveBeenCalledOnce());
  expect(await ingestCatalog(db,'Tamil',true,fetcher,vi.fn(),{onlyIfOverdue:true})).toBeNull();
  finish(catalog([film(true)]));await first;
  expect(data.get(`box_office_advance_reports/${seed.source.id}`).advanceReport.dates).toHaveLength(seed.advanceReport.dates.length);
  expect(data.get('box_office_catalog/tamil-2026').lease).toBeNull();
 });
});

describe('independent detailed-report budgets and Nayyi Navelli observations',()=>{
 it('keeps registered films refreshable after the discovery deadline is exhausted',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);const clocks:AbortController[]=[];
  vi.spyOn(AbortSignal,'timeout').mockImplementation(()=>{const c=new AbortController();clocks.push(c);return c.signal;});
  const overall=overallReportUrl(seed.source.advanceBookingUrl);
  const fetcher=async(url:string,options:any)=>{
   if(url.endsWith('advance-booking-live')){clocks[0].abort();throw new Error('Discovery timed out');}
   expect(options.signal.aborted).toBe(false);
   if(url===overall)return new Response(read('sacnilk-overall-advance-captured.html'));
   const token=url.match(/_(First|Second|Third)_Day_/)?.[1].toLowerCase();
   return new Response(token?read(`sacnilk-${token}-advance-captured.html`):'',{status:token?200:503});
  };
  const result=await fetchUpcomingMovies('Tamil',[seed],fetcher,{matchArtwork:false});
  expect(result.discoveryFailed).toBe(true);expect(result.movies[0].advanceReportUnavailable).toBe(false);expect(result.movies[0].advanceDayReportsUnavailable).toBe(false);
 });
 it('bounds concurrent whole-page reads and drains later work without dropping films',async()=>{
  const queue=createSourceQueue(2),finish:(()=>void)[]=[],started:number[]=[];
  const jobs=[0,1,2,3].map(id=>queue(()=>new Promise<void>(resolve=>{started.push(id);finish.push(resolve);} )));
  await Promise.resolve();expect(started).toEqual([0,1]);
  finish[0]();finish[1]();await jobs[0];await jobs[1];await Promise.resolve();await Promise.resolve();
  expect(started).toEqual([0,1,2,3]);finish[2]();finish[3]();await Promise.all(jobs);
 });
 it('removes cancelled queued source reads without starting them or blocking other reports',async()=>{
  const queue=createSourceQueue(1);let finish!:()=>void;const first=queue(()=>new Promise<void>(resolve=>finish=resolve));
  const controller=new AbortController(),unwanted=vi.fn(),second=queue(unwanted,controller.signal);const rejected=expect(second).rejects.toThrow('Expired');
  controller.abort(new Error('Expired'));await rejected;await Promise.resolve();finish();await first;
  expect(unwanted).not.toHaveBeenCalled();expect(await queue(async()=>42)).toBe(42);
 });
 it('starts linked report work before unrelated queued overview reads can exhaust its deadline',async()=>{
  const queue=createSourceQueue(1),started:string[]=[];let finish!:()=>void;
  const first=queue(()=>new Promise<void>(resolve=>finish=resolve));await Promise.resolve();
  const other=queue(async()=>{started.push('unrelated');});
  const day=queue(async()=>{started.push('linked-day');},undefined,true);
  finish();await Promise.all([first,other,day]);expect(started).toEqual(['linked-day','unrelated']);
 });
 it('recovers a selected trusted tracker without archive listing, discovery, artwork or other movies and preserves the rest of the catalogue',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const url='https://www.sacnilk.com/livetracker/Nayyi_Navelli_2026_Advance-Booking-Live';
  const selected=parseUpcomingMovie(read('sacnilk-nayyi-live-captured.html'),url,'2026-10-14T00:00:00Z');
  const other=film(),overall=overallReportUrl(url),requests:string[]=[];
  const fetcher=async(request:string)=>{
   requests.push(request);
   if(request===url)return new Response(read('sacnilk-nayyi-live-captured.html'));
   if(request===overall)return new Response(read('sacnilk-nayyi-overall-captured.html'));
   if(request.includes('Nayyi_Navelli_2026_First_Day'))return new Response(read('sacnilk-nayyi-first-captured.html'));
   throw new Error('Unrelated request must not block recovery');
  };
  const {db,data}=memoryDb(catalog([other]));data.set('box_office_catalog/hindi-2026',{language:'Hindi',movies:[other,selected],lastSuccessfulFetch:'2026-10-14T00:00:00Z'});
  await ingestCatalog(db,'Hindi',true,(language:string,known:any[])=>fetchBookingRecoveryCatalog(language,known,selected.source.id,fetcher),async()=>null,{onlyIfOverdue:true,detailMovieId:selected.source.id});
  expect(requests).toHaveLength(3);expect(requests.every(request=>request.includes('Nayyi_Navelli'))).toBe(true);
  const stored=data.get('box_office_catalog/hindi-2026');
  expect(stored.movies.find((movie:any)=>movie.source.id===other.source.id)).toEqual(compactCatalog(catalog([other])).movies[0]);
  expect(stored.movies.find((movie:any)=>movie.source.id===selected.source.id).source.advanceFetchedAt).toBe('2026-10-14T13:00:00.000Z');
  expect(data.get(`box_office_advance_reports/${selected.source.id}`).advanceDayReports).toHaveLength(1);
  expect((await fetchBookingRecoveryCatalog('Hindi',[selected],'unregistered',fetcher)).movies).toEqual([]);
 });
 it('fetches linked day tables with a live signal after the overview budget expires',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const overviewDeadline=new AbortController();
  vi.spyOn(AbortSignal,'timeout').mockImplementation(ms=>ms===25000?overviewDeadline.signal:new AbortController().signal);
  const overall=overallReportUrl(seed.source.advanceBookingUrl);
  const fetcher=vi.fn(async(url:string,options:any)=>{
   if(url===overall)return new Response(read('sacnilk-overall-advance-captured.html'));
   if(url.includes('_Day_')){
    overviewDeadline.abort();
    expect(options.signal.aborted).toBe(false);
    const token=url.match(/_(First|Second|Third)_Day_/)![1].toLowerCase();
    return new Response(read(`sacnilk-${token}-advance-captured.html`));
   }
   return new Response('',{status:503});
  });
  const result=await fetchUpcomingMovies('Tamil',[seed],fetcher,{discover:false,matchArtwork:false});
  expect(result.movies[0].advanceDayReports).toHaveLength(3);expect(result.movies[0].advanceDayReportsUnavailable).toBe(false);
 });
 it('imports the supplied Nayyi tracker and all published detailed sections without substituting the older article total',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const url='https://www.sacnilk.com/livetracker/Nayyi_Navelli_2026_Advance-Booking-Live';
  const movie=parseUpcomingMovie(read('sacnilk-nayyi-live-captured.html'),url,now);
  const overall=overallReportUrl(url),report=parseAdvanceReport(read('sacnilk-nayyi-overall-captured.html'),overall,now,movie.source);
  expect(movie.advanceHeadline.summary.gross.value).toBe(1.0331183);expect(movie.records).toHaveLength(4);
  expect(advanceBookingSummary({...movie,advanceReport:report},'Hindi')).toMatchObject({amount:1.0331183,tickets:40452,shows:1937});
  expect(advanceBookingSummary({...movie,advanceReport:report},'Tamil').amount).toBeUndefined();
  expect(report.summary.gross.value).toBe(.396);expect(report.missingSections).toEqual([]);
  const fetcher=async(request:string)=>new Response(request===url?read('sacnilk-nayyi-live-captured.html'):request===overall?read('sacnilk-nayyi-overall-captured.html'):request.includes('Nayyi_Navelli_2026_First_Day')?read('sacnilk-nayyi-first-captured.html'):'',{status:request.includes('Jailer')?503:200});
  const result=await fetchUpcomingMovies('Hindi',[movie],fetcher,{discover:false,matchArtwork:false});
  const nayyi=result.movies.find((item:any)=>item.source.id===movie.source.id)!;
  expect(nayyi.advanceDayReports).toHaveLength(1);expect(nayyi.advanceReportUnavailable).toBe(false);expect(nayyi.advanceDayReportsUnavailable).toBe(false);
  const {db,data}=memoryDb(catalog([]));await ingestCatalog(db,'Hindi',true,async()=>({language:'Hindi',movies:[nayyi],lastSuccessfulFetch:now}),async()=>null);
  const detail=await readMovie(db,movie.source.id,'Hindi');
  expect(detail.advanceReportStorage).toBe('firestore');expect(detail.advanceHeadline.summary.gross.value).toBe(1.0331183);
  expect(detail.advanceReport.states.length).toBeGreaterThan(0);expect(detail.advanceReport.cities.length).toBeGreaterThan(0);expect(detail.advanceReport.formats.length).toBeGreaterThan(0);
  expect(data.get(`box_office_advance_reports/${movie.source.id}`).advanceDayReports).toHaveLength(1);
 });
});

describe('Ramayana India missed-schedule recovery',()=>{
 it('coalesces India catalogue/detail readers, honors cooldown and keeps overseas independent',async()=>{
  const {createRamayanaRecovery}=await import('../server/box-office/overseas-recovery.js');
  const {ramayanaIndia}=await import('../server/box-office/ramayana-seed.js');
  let time=Date.parse('2026-10-27T23:00:00Z');const refresh=vi.fn(async()=>({status:'cooldown',retryAfter:300})),retain=vi.fn();
  const recover=createRamayanaRecovery(refresh,retain,{clock:()=>time});
  const saved={...structuredClone(ramayanaIndia),storage:'firestore',source:{...ramayanaIndia.source,advanceCheckAt:'2026-10-27T18:00:00Z',advanceCheckStatus:'validated'}};
  expect(recover('Advance',{movies:[saved]})).toBe(true);expect(recover('Hindi',saved)).toBe(true);expect(retain).toHaveBeenCalledOnce();
  await retain.mock.calls[0][0];expect(refresh).toHaveBeenCalledWith({language:'Advance',movie:saved.source.id});
  time+=299999;expect(recover('Hindi',saved)).toBe(false);time+=2;expect(recover('Hindi',saved)).toBe(true);await retain.mock.calls[1][0];
 });
 it('ignores fresh, fallback, pre-start and released reports, but can retry a failed India check',async()=>{
  const {createRamayanaRecovery}=await import('../server/box-office/overseas-recovery.js');
  const {ramayanaIndia}=await import('../server/box-office/ramayana-seed.js');
  let time=Date.parse('2026-10-27T23:00:00Z');const refresh=vi.fn(),retain=vi.fn(),recover=createRamayanaRecovery(refresh,retain,{clock:()=>time});
  const saved={...structuredClone(ramayanaIndia),storage:'firestore',source:{...ramayanaIndia.source,advanceCheckAt:new Date(time-1000).toISOString(),advanceCheckStatus:'validated'}};
  expect(recover('Hindi',saved)).toBe(false);
  expect(recover('Hindi',{...saved,storage:'snapshot'})).toBe(false);
  time=Date.parse('2026-10-19');expect(recover('Hindi',saved)).toBe(false);
  time=Date.parse('2026-11-06');expect(recover('Hindi',saved)).toBe(false);
  time=Date.parse('2026-10-27T23:00:00Z');expect(recover('Hindi',{...saved,source:{...saved.source,advanceCheckStatus:'failed'}})).toBe(true);
  await retain.mock.calls[0][0];expect(refresh).toHaveBeenCalledOnce();
 });
});

it('refreshes only King India after 30 minutes and stops on release day in India',async()=>{
 let time=Date.parse(kingIndia.source.advanceFetchedAt)+30*60_000-1;
 const saved={...kingIndia,storage:'firestore'},retain=vi.fn(),refresh=vi.fn();
 const recover=createKingIndiaRecovery(refresh,retain,{clock:()=>time});
 expect(recover('Advance',saved)).toBe(false);
 time++;
 expect(recover('Advance',{movies:[saved,overseasCapture],storage:'firestore'})).toBe(true);
 await retain.mock.calls[0][0];
 expect(refresh).toHaveBeenCalledExactlyOnceWith({language:'Advance',movie:saved.source.id});
 time=Date.parse('2026-12-24T00:00:00+05:30');
 expect(recover('Advance',saved)).toBe(false);
});

it('recovers a stale KING date even with a fresh headline and combined total',async()=>{
 const time=Date.parse(kingIndia.source.advanceFetchedAt)+10*60_000;
 const fresh={importedAt:new Date(time).toISOString()};
 const older={importedAt:new Date(time-600_000).toISOString()};
 for(const day of [0,1,2,3]){
  const refresh=vi.fn(),retain=vi.fn();
  const recover=createKingIndiaRecovery(refresh,retain,{clock:()=>time});
  const dates=[fresh,fresh,fresh,fresh];
  const movie=()=>({...kingIndia,storage:'firestore',advanceReport:{...kingIndia.advanceReport,
   pic:dates[3],excludingBlocked:dates[1],seatPeriods:[dates[0],dates[2]]}});
  expect(recover('Advance',movie())).toBe(false);
  dates[day]=older;
  expect(recover('Advance',movie())).toBe(true);
  await retain.mock.calls[0][0];
  expect(refresh).toHaveBeenCalledOnce();
 }
});
