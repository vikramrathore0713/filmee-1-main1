import {describe,it,expect,vi} from 'vitest';
import {readFileSync,readdirSync} from 'node:fs';
import {parse} from 'yaml';
import {browserScope} from '../scripts/ci-scope.mjs';
import {refreshBoundary,nextRefresh,refreshRotationStart} from '../utils/refreshSchedule.js';
import {changedRecords} from '../server/collection/records.js';
import {createReportCache} from '../server/box-office/report-cache.js';
import {createInterestService} from '../server/bookmyshow/service.js';
import {parseUpcomingMovie,fetchUpcomingMovies} from '../server/box-office/upcoming-source.js';
import {parseAdvanceReport} from '../server/box-office/advance-report.js';
const read=(name:string)=>readFileSync(new URL(`./fixtures/reliability/2026-10-20-${name}.html`,import.meta.url),'utf8');
const url='https://www.sacnilk.com/livetracker/Street_Fighter_2026_Advance-Booking-Live';
const at='2026-10-20T02:00:00Z';
const expected={id:'street',verifiedTitle:'Street Fighter (Tamil)',releaseDate:'2026-10-16',releaseYear:2026,advanceBookingUrl:url,availableLanguages:['Tamil']};
describe('twice-daily UTC workflow and CI contracts',()=>{
 it('validates every workflow and permits exactly two production cron slots, with no push imports',()=>{
  const dir=new URL('../../.github/workflows/',import.meta.url);
  const scheduled=[];
  for(const name of readdirSync(dir)){
   const raw=readFileSync(new URL(name,dir),'utf8');
   const workflow=parse(raw,{uniqueKeys:true});
   for(const link of raw.match(/https:\/\/[a-z0-9.-]+/g)||[]){
    expect(new URL(link).hostname.split('.').every(label=>label.length<=63)).toBe(true);
   }
   for(const job of Object.values(workflow.jobs) as any[]){
    const timeout=job['timeout-minutes'];
    if(typeof timeout==='number')expect(timeout).toBeGreaterThan(0);
    else expect(timeout).toBe("${{ github.event_name == 'workflow_dispatch' && inputs.full && 120 || 25 }}");
   }
   if(workflow.on.schedule){
    scheduled.push(name);
    const expected=[{cron:'0 10 * * *'},{cron:'0 22 * * *'}];
    if(name==='box-office-refresh.yml'){
     const cron='4-59/10 * 18-23 12 *';
     expected.push({cron});
     expect(workflow.jobs.import.if).toContain("github.event.schedule != '"+cron+"'");
     expect(workflow.jobs.king.if).toContain("github.event_name == 'schedule'");
    }
    expect(workflow.on.schedule).toEqual(expected);
    expect(workflow.on.push).toBeUndefined();expect(workflow.on.workflow_dispatch).not.toBeUndefined();
   }
  }
  expect(scheduled.sort()).toEqual(['bookmyshow-refresh.yml','box-office-refresh.yml','overseas-refresh.yml']);
  const workflow=parse(readFileSync(new URL('box-office-refresh.yml',dir),'utf8'));
  expect(workflow.jobs.import['timeout-minutes']).toBeGreaterThanOrEqual(30);
  expect(workflow.jobs.import.steps.some((s:any)=>s.env?.REFRESH_TARGET==='ramayana'&&s.if.includes('always()'))).toBe(true);
 });
 it('uses UTC boundaries across midnight, year end and daylight saving dates',()=>{
  for(const day of ['2026-01-01','2026-07-01','2026-11-01']){
   expect(refreshBoundary(new Date(day+'T09:59:59Z')).getUTCHours()).toBe(22);
   expect(refreshBoundary(new Date(day+'T10:00:00Z')).toISOString()).toBe(day+'T10:00:00.000Z');
   expect(nextRefresh(day+'T10:00:00Z').toISOString()).toBe(day+'T22:00:00.000Z');
  }
  expect(nextRefresh('2026-12-31T22:00:00Z').toISOString()).toBe('2027-01-01T10:00:00.000Z');
 });
 it('runs backend PR checks without browsers, scoped Safari for UI, full engines on explicit dispatch',()=>{
  expect(browserScope(['filmee-1-main/server/box-office/store.js']).browser).toBe(false);
  expect(browserScope(['filmee-1-main/pages/BoxOffice.tsx'],{draft:true}).browser).toBe(false);
  const scoped=browserScope(['filmee-1-main/components/predict/PredictionCard.tsx']);
  expect(scoped.matrix.include.map((p:any)=>p.project)).toEqual(['desktop-chromium','mobile-webkit']);
  expect(scoped.matrix.include[0].specs).toContain('prediction-share.spec.ts');
  expect(scoped.matrix.include[0].specs).not.toContain('scroll-memory');
  expect(browserScope([],{event:'workflow_dispatch',full:true}).matrix.include).toHaveLength(3);
  expect(browserScope([],{event:'push'}).matrix.include[0].specs).toContain('fluid-navigation');
 });
 it('counts changed values once without mistaking an observation timestamp for changed figures',()=>{
  const old=[{id:'same',amount:2,importedAt:'yesterday'}];
  expect(changedRecords([{...old[0],importedAt:'today'}],old)).toBe(0);
  expect(changedRecords([{...old[0],amount:3}],old)).toBe(1);
 });
 it('covers both halves of discovery and day-report pools at the two daily targets',()=>{
  for(const [size,chunk] of [[24,12],[14,7]]){
   const selected=new Set<number>();
   for(const time of ['2026-10-20T10:00:00Z','2026-10-20T22:00:00Z']){
    const start=refreshRotationStart(size,chunk,time);
    for(let i=0;i<chunk;i++)selected.add((start+i)%size);
   }
   expect(selected.size).toBe(size);
  }
 });
});
describe('live captured language scope regression',()=>{
 it('coalesces permanent parse failures within the refresh without extending their lifetime',()=>{
  let now=0;const cache=createReportCache({clock:()=>now,ttlMs:100});
  cache.reject(url,expected,{code:'source_language_scope_mismatch',stage:'validate'});
  expect(cache.failure(url,expected).code).toBe('source_language_scope_mismatch');
  now=100;expect(cache.failure(url,expected)).toBeNull();
 });
 it('never fetches from a prepared public BMS read when a scheduled observation is missing',async()=>{
  const fetcher=()=>{throw new Error('Public read must not fetch');};
  const service=createInterestService({fetcher});
  expect(await service('1003596',{readOnly:true})).toMatchObject({status:'unavailable',listings:[]});
 });
 it('verifies the tracker base title and date, while rejecting a scoped overall report',()=>{
  const movie=parseUpcomingMovie(read('street-live'),url,at,expected);
  expect(movie.source.verifiedTitle).toBe('Street Fighter');
  const minified=parseUpcomingMovie(read('street-live').replace(/\n/g,' '),url,at,expected);
  expect(minified.records).toEqual(movie.records);
  expect(()=>parseUpcomingMovie(read('street-live'),url,at,{...expected,releaseDate:'2026-10-17'})).toThrow('identity');
  expect(()=>parseAdvanceReport(read('street-overall'),url.replace('/livetracker/','/quicknews/').replace('_Advance-Booking-Live','_Overall_Advance_Booking_Report'),at,movie.source)).toThrow('language scope');
 });
 it('collects a verified day independently when the overall report is rejected, preserving its failure',async({onTestFinished})=>{
  // Stay inside the 30-day tracker window while letting the saved day expire.
  vi.useFakeTimers({toFake:['Date']});
  onTestFinished(()=>{vi.useRealTimers();});
  vi.setSystemTime(new Date(Date.parse(at)+25*60*60*1000));
  const movie=parseUpcomingMovie(read('street-live'),url,at,expected);
  const reportUrl=url.replace('/livetracker/','/quicknews/').replace('_Advance-Booking-Live','_Fourth_Day_Advance_Booking_Report');
  const previous={...movie,source:expected,advanceDayReports:[parseAdvanceReport(read('street-fourth'),reportUrl,at,movie.source)]};
  const fetcher=async(request:any)=>new Response(String(request)===url?read('street-live'):String(request).endsWith('_Overall_Advance_Booking_Report')?read('street-overall'):read('street-fourth'));
  const result=await fetchUpcomingMovies('Tamil',[previous],fetcher,{includeSeed:false,discover:false,matchArtwork:false,pageSpacingMs:0,useSharedReports:true});
  expect(result.movies[0].refreshDiagnostics.report.code).toBe('source_language_scope_mismatch');
  expect(result.movies[0].advanceDayReports.some((day:any)=>day.showDate==='2026-10-19')).toBe(true);
  expect(result.movies[0].source.verifiedTitle).toBe('Street Fighter');
  const next=await fetchUpcomingMovies('English',result.movies,fetcher,{includeSeed:false,discover:false,matchArtwork:false,pageSpacingMs:0,useSharedReports:true});
  expect(next.movies[0].refreshDiagnostics.report).toMatchObject({status:'failed',code:'source_language_scope_mismatch'});
  expect(next.movies[0].advanceDayReports.some((day:any)=>day.showDate==='2026-10-19')).toBe(true);
 });
});

it('waits for the exact deployed commit and refuses failed or still-building deployments',async()=>{
 const {waitForCollectionDeployment}=await import('../scripts/wait-for-collection-deployment.mjs');
 const options={repository:'owner/repo',commit:'a'.repeat(40),token:'fixture',wait:async()=>{}};
 let calls=0;
 await waitForCollectionDeployment({...options,fetcher:async url=>{expect(String(url)).toContain(options.commit);return new Response(JSON.stringify({statuses:[{context:'Vercel',state:++calls===1?'pending':'success'}]}));}});
 expect(calls).toBe(2);
 await expect(waitForCollectionDeployment({...options,fetcher:async()=>new Response(JSON.stringify({statuses:[{context:'Vercel',state:'failure'}]}))})).rejects.toThrow('no collection requested');
 await expect(waitForCollectionDeployment({...options,attempts:1,fetcher:async()=>new Response(JSON.stringify({statuses:[]}))})).rejects.toThrow('did not become ready');
});
