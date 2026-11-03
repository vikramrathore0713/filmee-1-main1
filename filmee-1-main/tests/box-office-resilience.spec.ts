import {readFileSync} from 'node:fs';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {requestSource,diagnostic} from '../server/box-office/source-request.js';
import {refreshResult} from '../server/box-office/refresh-result.js';
import {combineTrackedCatalog,fetchTrackedCatalog,fetchUpcomingMovies,parseUpcomingMovie,upcomingMovies,requiredDayReport} from '../server/box-office/upcoming-source.js';
import {fetchLanguageCatalog} from '../server/box-office/catalog-source.js';
import {applyImport} from '../server/box-office/store.js';
import {ingestCatalog,readMovie} from '../server/box-office/catalog-store.js';
import {activeAdvance} from '../server/box-office/advance-observation.js';
import {refreshLanguages,validResult,workflowTiming} from '../scripts/refresh-box-office.mjs';
import {checkBookingFreshness} from '../scripts/check-booking-freshness.mjs';
import {createSourceQueue} from '../server/box-office/source-queue.js';
import {parseAdvanceReport,reportMetadata} from '../server/box-office/advance-report.js';
import {createReportCache} from '../server/box-office/report-cache.js';
import {ADVANCE_BATCH_COUNT,advanceBatchIndex} from '../server/box-office/advance-batch.js';
const read=(file:string)=>readFileSync(new URL(`./fixtures/box-office/${file}`,import.meta.url),'utf8');
const now='2026-10-14T13:00:00.000Z';
const seed=upcomingMovies[0];
const film=()=>parseUpcomingMovie(read('sacnilk-upcoming.html'),seed.source.advanceBookingUrl,now,seed.source);
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
describe('bounded source transport',()=>{
 it('distinguishes a deadline reached in the queue from an HTTP request timeout',async()=>{
  const queue=createSourceQueue(1),controller=new AbortController();let finish!:()=>void;
  const first=queue(()=>new Promise<void>(resolve=>finish=resolve));await Promise.resolve();
  const second=queue(vi.fn(),controller.signal),rejected=expect(second).rejects.toMatchObject({code:'source_queue_deadline',stage:'queue'});
  controller.abort(new DOMException('expired','TimeoutError'));await rejected;finish();await first;
 });
 it('shares only complete reports for the same verified film and keeps their actual import clock',()=>{
  let time=Date.parse(now);const cache=createReportCache({clock:()=>time,ttlMs:1000}),source=film().source;
  const url='https://www.sacnilk.com/report',report={sourceUrl:url,importedAt:now,missingSections:[],summary:{gross:{value:42}}};
  cache.put(url,source,report);const copy=cache.get(url,source);expect(copy.importedAt).toBe(now);copy.summary.gross.value=0;
  expect(cache.get(url,source).summary.gross.value).toBe(42);expect(cache.get(url,{...source,releaseDate:'2026-01-01'})).toBeNull();
  cache.put(url,source,{...report,missingSections:['cities']});expect(cache.get(url,source).summary.gross.value).toBe(42);
  time+=1000;expect(cache.get(url,source)).toBeNull();
 });
 it('bounds the report cache without accepting an oversized source record',()=>{
  const cache=createReportCache({clock:()=>Date.parse(now),maxBytes:100}),source=film().source,url='https://www.sacnilk.com/report';
  cache.put(url,source,{sourceUrl:url,importedAt:now,missingSections:[],large:'x'.repeat(1000)});expect(cache.get(url,source)).toBeNull();
 });
 it('paces source starts across completed requests rather than only limiting concurrent sockets',async()=>{
  vi.useFakeTimers();const started:number[]=[],queue=createSourceQueue(2,{spacingMs:400});
  const jobs=[0,1,2].map(()=>queue(async()=>{started.push(performance.now());}));
  await vi.advanceTimersByTimeAsync(800);await Promise.all(jobs);
  expect(started).toEqual([0,400,800]);
 });
 it('pauses queued source work after a rate limit instead of immediately launching another URL',async()=>{
  vi.useFakeTimers();const queue=createSourceQueue(1,{spacingMs:100}),started:number[]=[];
  const first=queue(async()=>{throw Object.assign(new Error('rate limited'),{httpStatus:429,retryAfterMs:1000});});
  const rejected=expect(first).rejects.toThrow('rate limited');
  const second=queue(async()=>{started.push(performance.now());});
  await vi.advanceTimersByTimeAsync(999);expect(started).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);await second;await rejected;expect(started).toEqual([1000]);
 });
 it('retries a transient HTTP failure with bounded jitter, then returns a validated body',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(new Response('busy',{status:503})).mockResolvedValueOnce(new Response('valid'));
  const sleep=vi.fn().mockResolvedValue(undefined);
  expect(await requestSource('https://www.sacnilk.com/test',{fetcher,sleep,random:()=>0.5})).toBe('valid');
  expect(fetcher).toHaveBeenCalledTimes(2);expect(sleep).toHaveBeenCalledWith(500);
 });
 it.each([403,404,429])('does not hammer HTTP %s or ignore a long Retry-After',async status=>{
  const fetcher=vi.fn(async()=>new Response('unavailable',{status,headers:{'Retry-After':'60'}}));
  await expect(requestSource('https://www.sacnilk.com/test',{fetcher})).rejects.toMatchObject({httpStatus:status});expect(fetcher).toHaveBeenCalledOnce();
 });
 it('bounds a stalled response body and can recover on the second read',async()=>{
  vi.useFakeTimers();
  const fetcher=vi.fn().mockResolvedValueOnce({ok:true,text:()=>new Promise(()=>{})}).mockResolvedValueOnce(new Response('recovered'));
  const result=requestSource('https://www.sacnilk.com/test',{fetcher,timeoutMs:10,deadline:new AbortController().signal,sleep:async()=>{}});
  const assertion=expect(result).resolves.toBe('recovered');await vi.advanceTimersByTimeAsync(11);await assertion;expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it.each(['','  '])('rejects an empty successful response without retrying it',async body=>{
  const fetcher=vi.fn(async()=>new Response(body));await expect(requestSource('https://www.sacnilk.com/test',{fetcher})).rejects.toMatchObject({code:'missing_expected_data'});expect(fetcher).toHaveBeenCalledOnce();
 });
 it('never returns credentials or raw errors in classified diagnostics',()=>{
  expect(JSON.stringify(diagnostic(new Error('secret-token database password'),'database'))).not.toContain('secret-token');
  expect(diagnostic(new DOMException('expired','TimeoutError'),'fetch')).toMatchObject({code:'http_timeout'});
  expect(diagnostic(new Error('Import locked or backing off'),'database')).toMatchObject({code:'import_overlap'});
 });
});
describe('independent source results and retained observations',()=>{
 it('does not turn an archived booking failure into a new scheduled batch failure',()=>{
  const saved=film();saved.source.releaseDate='2026-08-01';saved.advanceUnavailable=true;saved.advanceReportUnavailable=true;
  saved.refreshDiagnostics={report:{status:'failed',code:'source_not_found'}};
  expect(refreshResult({movies:[saved],refreshBatch:{index:advanceBatchIndex(saved.source.advanceBookingUrl),total:3}},{now:Date.parse(now)}).status).toBe('complete');
  saved.detailRefresh={attemptedAt:now,status:'failed',stage:'parse',code:'parser_changed'};
  expect(refreshResult({movies:[saved]},{now:Date.parse(now)})).toMatchObject({status:'partial',failures:[expect.objectContaining({source:'collection_detail'})]});
 });
 it('retires a verified unavailable language without changing old figures and reactivates it when republished',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const saved=film(),options={includeSeed:false,discover:false,matchArtwork:false,includeDayReports:false,pageSpacingMs:0};
  const otherLanguage=read('sacnilk-upcoming.html').replace('Tamil · Telugu · Hindi','English · Hindi');
  const retired=await fetchUpcomingMovies('Tamil',[saved],async(url:string)=>new Response(url.includes('/livetracker/')?otherLanguage:'',{status:url.includes('/livetracker/')?200:404}),options);
  const movie=retired.movies[0];expect(movie.records).toEqual(saved.records);expect(movie.source.advanceFetchedAt).toBe(saved.source.advanceFetchedAt);
  expect(movie.source).toMatchObject({advanceTrackingDisabled:true,advanceAvailableLanguages:['English','Hindi']});expect(activeAdvance(movie)).toBe(false);
  expect(refreshResult(retired,{now:Date.parse(now)})).toMatchObject({status:'complete',warnings:[expect.objectContaining({code:'language_not_available'})]});
  const restored=await fetchUpcomingMovies('Tamil',retired.movies,async(url:string)=>new Response(url.includes('/livetracker/')?read('sacnilk-upcoming.html'):'',{status:url.includes('/livetracker/')?200:404}),options);
  expect(activeAdvance(restored.movies[0])).toBe(true);expect(restored.movies[0].source.advanceTrackingDisabled).toBe(false);
  const listed={...movie,source:{...movie.source,advanceOnly:false}};
  expect(combineTrackedCatalog({movies:[listed]},{movies:restored.movies},retired.movies).movies[0].source.advanceTrackingDisabled).toBe(false);
 });
 it('does not disable language tracking when source requests fail',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const result=await fetchUpcomingMovies('Tamil',[film()],async()=>new Response('',{status:403}),{includeSeed:false,discover:false,matchArtwork:false,pageSpacingMs:0});
  expect(result.movies[0].source.advanceTrackingDisabled).toBe(false);expect(refreshResult(result).status).toBe('partial');
 });
 it('carries verified language availability into individual prepared reads without changing booking clocks',async()=>{
  const saved=film(),summary={...saved,source:{...saved.source,advanceTrackingDisabled:true,advanceAvailableLanguages:['English','Hindi'],advanceTrackingVerifiedAt:now}};
  const values=new Map([['box_office_catalog/tamil-2026',{movies:[summary]}],['box_office_movies/'+saved.source.id,saved]]);
  const db={doc:(path:string)=>({get:async()=>({data:()=>values.get(path)})})};
  const detail=await readMovie(db,saved.source.id,'Tamil',{readOnly:true});
  expect(detail.source).toMatchObject({advanceTrackingDisabled:true,advanceFetchedAt:saved.source.advanceFetchedAt});
 });
 it('partitions every registered tracker exactly once without changing source identity',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const saved=[0,1,2,3,4,5,6,7,8].map(n=>{const item=film();item.source={...item.source,id:`film-${n}`,advanceBookingUrl:`https://www.sacnilk.com/livetracker/Film_${n}_2026_Advance-Booking-Live`};return item;});
  const seen:string[]=[];
  for(let index=0;index<ADVANCE_BATCH_COUNT;index++){
   const fetcher=vi.fn(async(url:string)=>{if(url.includes('/livetracker/'))seen.push(url);return new Response('',{status:403});});
   const result=await fetchUpcomingMovies('Tamil',saved,fetcher,{batch:{index,total:ADVANCE_BATCH_COUNT},includeSeed:false,discover:false,matchArtwork:false,pageSpacingMs:0});
   expect(result.movies.every((item:any)=>advanceBatchIndex(item.source.advanceBookingUrl)===index)).toBe(true);
  }
  expect(seen.sort()).toEqual(saved.map(item=>item.source.advanceBookingUrl).sort());
 });
 it('keeps unrelated stale bookings outside a batch result and reports them in their own batch',()=>{
  const saved=film();saved.advanceUnavailable=true;
  const index=advanceBatchIndex(saved.source.advanceBookingUrl),other=(index+1)%ADVANCE_BATCH_COUNT;
  expect(refreshResult({movies:[saved],refreshBatch:{index:other,total:ADVANCE_BATCH_COUNT}},{now:Date.parse(now)})).toMatchObject({status:'complete',batch:{index:other,total:ADVANCE_BATCH_COUNT}});
  expect(refreshResult({movies:[saved],refreshBatch:{index,total:ADVANCE_BATCH_COUNT}},{now:Date.parse(now)}).status).toBe('partial');
 });
 it('commits one batch without dropping other movies or rotating extra collection details',async()=>{
  const first=film(),other=film();other.source={...other.source,id:'other',advanceFetchedAt:'2026-10-14T00:00:00Z'};
  other.records=other.records.map((row:any)=>({...row,id:`other|${row.id}`,movieId:'other',importedAt:'2026-10-14T00:00:00Z'}));
  let data:any={movies:[first,other],lastSuccessfulFetch:now};
  const ref={get:async()=>({data:()=>structuredClone(data)})},refresh=vi.fn();
  const db={doc:()=>ref,runTransaction:async(fn:any)=>fn({get:ref.get,set:(_ref:any,next:any)=>{data=structuredClone(next);}})};
  const updated={...first,records:first.records.map((row:any)=>({...row,amount:row.amount+1}))};
  await ingestCatalog(db,'Tamil',true,async()=>({movies:[updated],lastSuccessfulFetch:now,refreshBatch:{index:1,total:3}}),refresh,{batch:{index:1,total:3}});
  expect(data.movies).toHaveLength(2);expect(data.movies.find((item:any)=>item.source.id==='other')).toMatchObject({source:{advanceFetchedAt:'2026-10-14T00:00:00Z'},records:other.records});
  expect(data.movies.find((item:any)=>item.source.id===first.source.id).records).toEqual(updated.records);expect(refresh).not.toHaveBeenCalled();
 });
 it('keeps validated financial totals usable when the captured source omits geographic drilldowns',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const url='https://www.sacnilk.com/livetracker/Citylights_2026_Advance-Booking-Live',html=read('citylights-missing-geography.html');
  const source={id:'citylights',verifiedTitle:'Citylights',releaseDate:'2026-09-18',releaseYear:2026,advanceBookingUrl:url,availableLanguages:['Kannada']};
  const report=parseAdvanceReport(html,url.replace('/livetracker/','/quicknews/').replace('_Advance-Booking-Live','_Overall_Advance_Booking_Report'),now,source);
  expect(report.missingSections).toEqual(['states','cities']);expect(report.summary.gross.value).toBe(3.36);
  const previous={source,records:[],advanceReport:{...report,states:[{label:'retained state'}],cities:[{label:'retained city'}],missingSections:[]}};
  const result=await fetchUpcomingMovies('Kannada',[previous],async(url:string)=>new Response(url.includes('_Overall_')?html:'',{status:url.includes('_Overall_')?200:403}),{includeSeed:false,discover:false,matchArtwork:false,includeDayReports:false,pageSpacingMs:0});
  expect(result.movies[0].advanceReportUnavailable).toBe(true);
  expect(refreshResult({movies:result.movies},{now:Date.parse(now)})).toMatchObject({status:'complete',detailsStatus:'partial',warnings:[expect.objectContaining({source:'report_sections',sections:['states','cities']})]});
 });
 it('keeps current/future day failures required and distinguishes source-final historical details',()=>{
  const url='https://www.sacnilk.com/day';
  expect(requiredDayReport({dates:[{reportUrl:url,showDate:'2026-09-22',status:'Final (6:00 AM)'}]},url,'2026-10-14')).toBe(false);
  expect(requiredDayReport({dates:[{reportUrl:url,showDate:'2026-10-14',status:'Final'}]},url,'2026-10-14')).toBe(true);
  expect(requiredDayReport({dates:[{reportUrl:url,showDate:'2026-09-22',status:'Open'}]},url,'2026-10-14')).toBe(true);
  expect(requiredDayReport({dates:[]},url,'2026-10-14')).toBe(true);
 });
 it('reports an unavailable historical breakdown separately while required financial data remains validated',()=>{
  const saved={...film(),advanceDayReportsUnavailable:true,refreshDiagnostics:{days:{status:'failed',failures:[{code:'parser_changed',required:false}]}}};
  expect(refreshResult({movies:[saved]},{now:Date.parse(now)})).toMatchObject({status:'complete',detailsStatus:'partial',failures:[],warnings:[expect.objectContaining({source:'historical_reports'})]});
  saved.refreshDiagnostics.days.failures.push({code:'http_timeout',required:true});
  expect(refreshResult({movies:[saved]},{now:Date.parse(now)}).status).toBe('partial');
 });
 it('does not announce complete success when storage retained a report after section loss',()=>{
  const saved={...film(),advanceReport: {},advanceReportUnavailable:true,advanceDayReportsUnavailable:true,refreshDiagnostics:{report:{status:'validated'},days:{status:'validated'}}};
  expect(refreshResult({movies:[saved]},{now:Date.parse(now)})).toMatchObject({status:'partial',failures:expect.arrayContaining([expect.objectContaining({source:'report'}),expect.objectContaining({source:'days'})])});
 });
 it.each([['ranabaali-missing-atp.html','Ranabaali_2026_Fourth_Day_Advance_Booking_Report'],['digger-missing-atp.html','Digger_2026_Third_Day_Advance_Booking_Report']])('accepts an explicitly unavailable ATP in captured %s without rejecting other figures',(file,slug)=>{
  const html=read(file),meta=reportMetadata(html);const source={verifiedTitle:meta.name,releaseDate:meta.releaseDate,releaseYear:2026,advanceBookingUrl:'https://www.sacnilk.com/livetracker/'+slug.replace(/_(?:Fourth|Third)_Day_Advance_Booking_Report$/,'_Advance-Booking-Live')};
  const report=parseAdvanceReport(html,'https://www.sacnilk.com/quicknews/'+slug,now,source);
  expect(report.summary.gross.value).toBeGreaterThan(0);expect(report.formats.some((row:any)=>row.averageTicketPrice===null)).toBe(true);expect(report.missingSections).toEqual([]);
 });
 it('reuses complete recent date reports when the source overview has not changed',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const fetcher=async(url:string)=>{
   if(url===seed.source.advanceBookingUrl)return new Response(read('sacnilk-upcoming.html'));
   if(url.includes('_Overall_'))return new Response(read('sacnilk-overall-advance-captured.html'));
   const token=url.match(/_(First|Second|Third)_Day_/)?.[1].toLowerCase();
   return new Response(token?read(`sacnilk-${token}-advance-captured.html`):'',{status:token?200:404});
  };
  const options={discover:false,matchArtwork:false,includeSeed:false,pageSpacingMs:0};
  const first=await fetchUpcomingMovies('Tamil',[seed],fetcher,options);
  const next=vi.fn(fetcher);const second=await fetchUpcomingMovies('Tamil',first.movies,next,options);
  expect(second.movies[0].advanceDayReports).toEqual(first.movies[0].advanceDayReports);
  expect(next.mock.calls.every(([url])=>!url.includes('_Day_'))).toBe(true);
 });
 it('preserves an upstream Retry-After across independent backend requests',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  const saved={...film(),advanceUnavailable:true,refreshDiagnostics:{attemptedAt:now,tracker:{status:'failed',code:'source_rate_limited',retryAfterMs:90000}}};
  const fetcher=vi.fn();const result=await fetchUpcomingMovies('Tamil',[saved],fetcher,{includeSeed:false,discover:false,matchArtwork:false});
  expect(fetcher).not.toHaveBeenCalled();expect(result.movies[0]).toBe(saved);
 });
 it.each(['lease','cooldown'])('reports a distinct %s and its safe retry time',async kind=>{
  const data={movies:[film()],...(kind==='lease'?{lease:{token:'active',expiresAt:Date.now()+30000}}:{nextAttemptAt:new Date(Date.now()+30000).toISOString()})};
  const ref={get:async()=>({data:()=>data})};const db={doc:()=>ref,runTransaction:async(fn:any)=>fn({get:ref.get,set:vi.fn()})};
  await expect(ingestCatalog(db,'Tamil')).rejects.toMatchObject({code:kind==='lease'?'import_overlap':'import_cooldown',stage:'lease',retryAfterMs:expect.any(Number)});
 });
 it('accepts unchanged valid values while retaining the older source publication clock',()=>{
  const saved=film();saved.source.advanceUpdatedAt='2026-10-14T00:00:00Z';
  expect(refreshResult({movies:[saved]},{now:Date.parse(now)}).status).toBe('complete');
  expect(saved.source.advanceUpdatedAt).toBe('2026-10-14T00:00:00Z');
 });
 it('does not duplicate retained booking records when retrying a released-film catalogue',()=>{
  const booking=film();const listed={...booking,source:{...booking.source,advanceOnly:false},records:[{id:'collection',amount:42,metric:'india_net'},...booking.records]};
  const combined=combineTrackedCatalog({movies:[listed]},{movies:[booking],discoveryFailed:false},[listed]);
  expect(new Set(combined.movies[0].records.map((r:any)=>r.id)).size).toBe(combined.movies[0].records.length);
  expect(()=>applyImport(listed,combined.movies[0],now)).not.toThrow();
 });
 it('keeps validated bookings when collection pagination fails, with a partial result',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);const saved=film();
  const fetcher=async(url:string)=>{
   if(url.includes('Box_Office_Collection'))return new Response('{}',{status:403});
   if(url===seed.source.advanceBookingUrl)return new Response(read('sacnilk-upcoming.html'));
   return new Response('',{status:404});
  };
  const result=await fetchTrackedCatalog('Tamil',[saved],fetcher);
  const updated=result.movies.find((movie:any)=>movie.source.id===saved.source.id);
  expect(updated.advanceUnavailable).toBe(false);expect(updated.records).toEqual(saved.records);
  expect(result.lastSuccessfulFetch).toBeUndefined();
  expect(refreshResult(result,{mode:'validate'})).toMatchObject({status:'partial',failures:expect.arrayContaining([expect.objectContaining({source:'collections',httpStatus:403})])});
 });
 it('preserves every old value and timestamp when both booking representations fail',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);const saved=film();
  const result=await fetchUpcomingMovies('Tamil',[saved],async()=>new Response('restricted',{status:403}),{discover:false,matchArtwork:false,includeSeed:false});
  expect(result.movies[0]).toMatchObject({source:saved.source,records:saved.records,advanceUnavailable:true});
  expect(result.movies[0].refreshDiagnostics.tracker).toMatchObject({status:'failed',code:'source_access_restricted'});
  expect(refreshResult({movies:result.movies})).toMatchObject({status:'partial'});
 });
 it('does not repeat successful tracker requests during a bounded retry',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);const saved={...film(),refreshDiagnostics:{attemptedAt:now,tracker:{status:'validated'},report:{status:'not_published'}}};
  const fetcher=vi.fn();const result=await fetchUpcomingMovies('Tamil',[saved],fetcher,{retryOnly:true,includeSeed:false,discover:false,matchArtwork:false});
  expect(fetcher).not.toHaveBeenCalled();expect(result.movies[0]).toBe(saved);
 });
 it('does not require a separate article that has never been published',()=>{
  const saved={...film(),refreshDiagnostics:{report:{status:'not_published'},days:{status:'not_published'}}};
  expect(refreshResult({movies:[saved]},{now:Date.parse(now)}).status).toBe('complete');
  saved.refreshDiagnostics.report={status:'failed'};
  expect(refreshResult({movies:[saved]},{now:Date.parse(now)}).status).toBe('partial');
 });
 it('rejects an unexpectedly empty catalogue rather than accepting a blank import',async()=>{
  await expect(fetchLanguageCatalog('Hindi',async()=>new Response(JSON.stringify({success:true,html:'',count:0,total_count:0,has_more:false,current_offset:0})))).rejects.toThrow('Empty source');
 });
 it.each([null,NaN,-1])('rejects invalid collection amount %s before merging it over a valid value',amount=>{
  const previous={records:[{id:'same',amount:42}]};expect(()=>applyImport(previous,{records:[{id:'same',amount}]},now)).toThrow('Invalid');expect(previous.records[0].amount).toBe(42);
 });
 it('rejects conflicting duplicates while allowing real zero and newer downward corrections',()=>{
  expect(()=>applyImport(null,{records:[{id:'same',amount:1},{id:'same',amount:2}]},now)).toThrow('duplicate');
  expect(applyImport({records:[{id:'same',amount:42}]},{records:[{id:'same',amount:0}]},now).records[0].amount).toBe(0);
 });
 it('recovers an expired lease left by an interrupted worker without deleting old records',async()=>{
  let data:any={movies:[film()],lease:{token:'dead-worker',expiresAt:0},lastSuccessfulFetch:now};
  const ref={get:async()=>({data:()=>structuredClone(data)})};
  const db={doc:()=>ref,runTransaction:async(fn:any)=>fn({get:ref.get,set:(_ref:any,next:any)=>{data=structuredClone(next);}})};
  await ingestCatalog(db,'Tamil',true,async()=>({movies:[film()],lastSuccessfulFetch:now}),async()=>null);
  expect(data.lease).toBeNull();expect(data.movies[0].records).toEqual(film().records);
 });
});
describe('workflow contract and notification accuracy',()=>{
 it('excludes only explicitly verified unavailable-language entries from public freshness checks',async()=>{
  const saved=film();saved.source.advanceFetchedAt='2026-10-14T09:00:00Z';saved.source.advanceTrackingDisabled=true;
  const options={fetcher:async()=>new Response(JSON.stringify({movies:[saved]})),now:Date.parse(now),log:()=>{}};
  expect(await checkBookingFreshness('https://filmee-1-main1.vercel.app/api/box-office',options)).toEqual([]);
  saved.source.advanceFetchedAt='2026-10-13T00:00:00Z';saved.source.advanceTrackingDisabled=false;expect(await checkBookingFreshness('https://filmee-1-main1.vercel.app/api/box-office',options)).toHaveLength(6);
 });
 it('requires all batches and keeps checking later batches after one fails',async()=>{
  const calls:number[]=[];
  const results=await refreshLanguages({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',identity:async()=>'test',selected:['Hindi'],batches:3,log:()=>{},fetcher:async(url:URL)=>{
   const index=Number(url.searchParams.get('batch'));calls.push(index);
   return new Response(JSON.stringify({mode:'validate',status:index===1?'partial':'complete',detailsStatus:'complete',movies:1,importedAt:null,batch:{index,total:3},failures:index===1?[{code:'parser_changed'}]:[]}));
  }});
  expect(calls).toEqual([0,1,2]);expect(results[0]).toMatchObject({status:'partial',batches:3,failures:[{code:'parser_changed',batch:1}]});
 });
 it('rejects a complete response for the wrong batch instead of silently skipping source work',async()=>{
  const results=await refreshLanguages({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',identity:async()=>'test',selected:['Hindi'],batches:3,log:()=>{},fetcher:async()=>new Response(JSON.stringify({mode:'validate',status:'complete',movies:1,importedAt:null,batch:{index:0,total:3},failures:[]}))});
  expect(results[0]).toMatchObject({status:'partial',failures:[expect.objectContaining({batch:1,code:'invalid_endpoint_response'}),expect.objectContaining({batch:2,code:'invalid_endpoint_response'})]});
 });
 it('does not report a timer delay for push or manual-dispatch runs',()=>{
  expect(workflowTiming(now,Date.parse(now),Date.parse(now),false).schedulerDelayLowerBoundMs).toBeNull();
 });
 it('does not blame a scraper for a non-JSON serverless failure',async()=>{
  const results=await refreshLanguages({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',fetcher:async()=>new Response('FUNCTION_INVOCATION_TIMEOUT',{status:504}),identity:async()=>'test',selected:['Hindi'],wait:async()=>{},log:()=>{}});
  expect(results[0]).toMatchObject({stage:'endpoint',code:'endpoint_unavailable',httpStatus:504});
 });
 it('identifies OIDC failure separately without requesting a source endpoint',async()=>{
  const fetcher=vi.fn();const results=await refreshLanguages({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',fetcher,identity:async()=>{throw new Error('unavailable');},selected:['Hindi'],log:()=>{}});
  expect(fetcher).not.toHaveBeenCalled();expect(results[0]).toMatchObject({stage:'authentication',code:'import_configuration'});
 });
 it('does not retry a rate-limited source within the workflow',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({mode:'validate',status:'partial',movies:1,importedAt:null,failures:[{code:'source_rate_limited',retryAfterMs:15000}]}))).mockResolvedValueOnce(new Response(JSON.stringify({mode:'validate',status:'complete',movies:1,importedAt:null,failures:[]})));
  const wait=vi.fn().mockResolvedValue(undefined);
  const results=await refreshLanguages({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',fetcher,identity:async()=>'test',selected:['Hindi'],wait,log:()=>{},random:()=>0});
  expect(wait).not.toHaveBeenCalled();expect(results[0].status).toBe('partial');
 });
 it('reaches the authenticated second import attempt after a long internal catalogue cooldown',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({code:'import_cooldown',stage:'lease',retryAfterMs:1298440}),{status:503})).mockResolvedValueOnce(new Response(JSON.stringify({mode:'import',status:'complete',movies:1,importedAt:now,failures:[]})));
  const wait=vi.fn().mockResolvedValue(undefined);
  const results=await refreshLanguages({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',mode:'import',fetcher,identity:async()=>'test',selected:['Hindi'],wait,log:()=>{},random:()=>0});
  expect(fetcher.mock.calls.map(([url])=>url.searchParams.get('attempt'))).toEqual(['1','2']);expect(wait).toHaveBeenCalledWith(2000);expect(results[0].status).toBe('complete');
 });
 it.each(['source_rate_limited','import_overlap'])('does not shorten a long %s wait while recovering imports',async code=>{
  const fetcher=vi.fn(async()=>new Response(JSON.stringify({code,retryAfterMs:120000}),{status:503})),wait=vi.fn().mockResolvedValue(undefined);
  const results=await refreshLanguages({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',mode:'import',fetcher,identity:async()=>'test',selected:['Hindi'],wait,log:()=>{}});
  expect(fetcher).toHaveBeenCalledOnce();expect(wait).not.toHaveBeenCalled();expect(results[0].code).toBe(code);
 });
 it('does not apply import-only cooldown recovery to validation runs',async()=>{
  const fetcher=vi.fn(async()=>new Response(JSON.stringify({code:'import_cooldown',stage:'lease',retryAfterMs:120000}),{status:503})),wait=vi.fn().mockResolvedValue(undefined);
  await refreshLanguages({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',mode:'validate',fetcher,identity:async()=>'test',selected:['Hindi'],wait,log:()=>{}});
  expect(fetcher).toHaveBeenCalledOnce();expect(wait).not.toHaveBeenCalled();
 });
 it('bounds persistent internal-cooldown recovery to the existing three attempts',async()=>{
  const fetcher=vi.fn(async()=>new Response(JSON.stringify({code:'import_cooldown',stage:'lease',retryAfterMs:120000}),{status:503})),wait=vi.fn().mockResolvedValue(undefined);
  const results=await refreshLanguages({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',mode:'import',fetcher,identity:async()=>'test',selected:['Hindi'],wait,log:()=>{},random:()=>0});
  expect(fetcher).toHaveBeenCalledTimes(3);expect(wait.mock.calls.map(([ms])=>ms)).toEqual([2000,4000]);expect(results[0].status).toBe('failed');
 });
 it('rejects legacy, empty and internally inconsistent success payloads',()=>{
  for(const value of [{},{advanceBookings:{delayed:0}},{mode:'validate',status:'complete',movies:2,failures:[{}],importedAt:null}])expect(validResult(value,'validate')).toBe(false);
 });
 it('continues independent languages and fails a persistent partial result',async()=>{
  const active=new Set(),counts=new Map();let peak=0;
  const fetcher=async(url:URL)=>{
   const language=url.searchParams.get('language');active.add(language);peak=Math.max(peak,active.size);await Promise.resolve();active.delete(language);
   const count=(counts.get(language)||0)+1;counts.set(language,count);
   return new Response(JSON.stringify({mode:'validate',status:language==='Hindi'?'partial':'complete',movies:1,importedAt:null,failures:language==='Hindi'?[{code:'http_timeout'}]:[]}));
  };
  const results=await refreshLanguages({endpoint:'https://filmee-1-main1.vercel.app/api/box-office',fetcher,identity:async()=>'test',wait:async()=>{},log:()=>{}});
  expect(peak).toBeLessThanOrEqual(2);expect(results).toHaveLength(6);expect(counts.get('Hindi')).toBe(3);expect(counts.get('Tamil')).toBe(1);expect(results.find(r=>r.language==='Hindi').status).toBe('partial');
 });
 it('never treats an empty public catalogue as a vacuously fresh success',async()=>{
  expect(await checkBookingFreshness('https://filmee-1-main1.vercel.app/api/box-office',{fetcher:async()=>new Response('{"movies":[]}'),log:()=>{}})).toHaveLength(6);
 });
 it('reports UTC scheduling delay separately from runner queue time across DST dates',()=>{
  expect(workflowTiming('2026-11-01T06:25:00Z',Date.parse('2026-11-01T06:27:00Z'),Date.parse('2026-11-01T06:28:00Z'))).toEqual({schedulerDelayLowerBoundMs:30300000,runnerQueueMs:120000,setupAndDeploymentWaitMs:60000});
 });
 it('uses only the two UTC crons, validation-only previews, matching deployment gate and visible failures',()=>{
  const yaml=readFileSync(new URL('../../.github/workflows/box-office-refresh.yml',import.meta.url),'utf8');
  expect(yaml).toContain("cron: '0 10 * * *'");expect(yaml).toContain('default: validate');expect(yaml).toContain("github.ref != 'refs/heads/main' && 'validate'");expect(yaml).toContain('cancel-in-progress: false');expect(yaml).not.toContain('continue-on-error');
 });
});

it('keeps a verified final day historical when an overview calls it At release',()=>{
 const url='https://www.sacnilk.com/quicknews/Example_2026_Second_Day_Advance_Booking_Report';
 const report={dates:[{reportUrl:url,showDate:'2026-10-31',status:'At release'}]};
 const day={sourceUrl:url,showDate:'2026-10-31',summary:{status:'Final (6:00 AM)'}};
 expect(requiredDayReport(report,url,'2026-11-03',day)).toBe(false);
 expect(requiredDayReport(report,url,'2026-10-31',day)).toBe(true);
 expect(requiredDayReport(report,url,'2026-11-03',{...day,sourceUrl:url+'different'})).toBe(true);
});

it.each([
 ['prahaar','Prahaar_2026',30.81,3.03],['jailer','Jailer_2_2026',816.9,275.25]
])('reads captured %s stat cards without joining crore units to percentage text',async(file,slug,worldwide,overseas)=>{
 const {parseSourceMovie}=await import('../server/box-office/sacnilk.js');
 const html=readFileSync(new URL(`./fixtures/reliability/2026-11-03-${file}.html`,import.meta.url),'utf8');
 const report=parseSourceMovie(html,`https://www.sacnilk.com/movie/${slug}`,'2026-11-03T22:00:00Z');
 expect(report.records.find(row=>row.metric==='worldwide_gross').amount).toBe(worldwide);
 expect(report.records.find(row=>row.metric==='overseas_gross').amount).toBe(overseas);
});
