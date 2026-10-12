// @vitest-environment node
import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {advanceMetadata,parseAdvanceHeadline} from '../server/box-office/advance.js';
import {fetchUpcomingMovies,parseUpcomingMovie,upcomingMovies} from '../server/box-office/upcoming-source.js';
import {parseAdvanceReport,overallReportUrl} from '../server/box-office/advance-report.js';
import {compactCatalog,ingestCatalog,mergeCatalog,readMovie} from '../server/box-office/catalog-store.js';
import {createSourceFallback} from '../server/box-office/source-fallback.js';

const tracker=readFileSync(new URL('./fixtures/box-office/sacnilk-tracker-headline-captured.html',import.meta.url),'utf8');
const overall=readFileSync(new URL('./fixtures/box-office/sacnilk-overall-advance-captured.html',import.meta.url),'utf8');
const seed=upcomingMovies[0];const url=seed.source.advanceBookingUrl;const now='2026-10-12T12:48:00Z';
const headline=()=>parseAdvanceHeadline(tracker,url,now,seed.source);
const film=()=>({...parseUpcomingMovie(tracker,url,now,seed.source),advanceReport:parseAdvanceReport(overall,overallReportUrl(url),now,seed.source),advanceDayReports:[],advanceReportUnavailable:false,advanceDayReportsUnavailable:false});
function changeDay(change:(day:any)=>void){const match=tracker.match(/const DAYS = ([^\n]+);/)!;const days=JSON.parse(match[1]);change(days[0]);return tracker.replace(match[0],`const DAYS = ${JSON.stringify(days)};`);}
function memoryDb(){const data=new Map<string,any>();const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(data.get(path))})}),runTransaction:async(fn:any)=>{const writes:any[]=[];const result=await fn({get:(ref:any)=>ref.get(),set:(ref:any,value:any)=>writes.push([ref.path,structuredClone(value)])});for(const [key,value]of writes)data.set(key,value);return result;}};return {db,data};}
beforeEach(()=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(now));});
afterEach(()=>vi.useRealTimers());

describe('verified tracker headlines alongside older detailed reports',()=>{
 it('reads the real 6 PM IST tracker clock and full-precision overall/language observations',()=>{
  expect(advanceMetadata(tracker).sourceUpdatedAt).toBe('2026-10-12T12:30:00.000Z');
  expect(headline()).toMatchObject({sourceUrl:url,dataAsOf:'2026-10-12T12:30:00.000Z',importedAt:now,dateCount:3,summary:{label:'All languages',gross:{value:22.0532969,withoutBlocked:19.6211689},tickets:{value:1174917,withoutBlocked:null},shows:10922,cinemas:null}});
  expect(headline().languageTotals).toEqual(expect.arrayContaining([expect.objectContaining({language:'tamil',gross:{value:20.9140088,withoutBlocked:null}}),expect.objectContaining({language:'kannada',gross:{value:.0006,withoutBlocked:null}})]));
 });
 it.each([
  ['clock', (day:any)=>{day.figAt='18:00 IST';}],
  ['different date',(day:any)=>{day.figDate='11 Oct';}],
  ['invalid date',(day:any)=>{day.date='Mon 31 Feb';day.figDate='31 Feb';}],
  ['future date',(day:any)=>{day.date='Tue 13 Oct';day.figDate='13 Oct';}],
  ['wrong language',(day:any)=>{day.langs[0][0]='English';}],
  ['inconsistent total',(day:any)=>{day.gross=100;}],
  ['inconsistent tickets',(day:any)=>{day.tickets=1;}],
 ])('rejects a %s without claiming a verified headline',(_label,change)=>{
  const html=changeDay(change);expect(()=>parseAdvanceHeadline(html,url,now,seed.source)).toThrow();expect(parseUpcomingMovie(html,url,now,seed.source).advanceHeadline).toBeUndefined();
 });
 it('rejects ambiguous live entries and mismatched published clocks',()=>{
  const duplicate=tracker.replace(/const DAYS = ([^\n]+);/,(_match,value)=>{const day=JSON.parse(value)[0];return `const DAYS = ${JSON.stringify([day,day])};`;});
  expect(()=>parseAdvanceHeadline(duplicate,url,now,seed.source)).toThrow('ambiguous');
  expect(advanceMetadata(duplicate).sourceUpdatedAt).toBeNull();
  expect(()=>parseAdvanceHeadline(tracker.replace('id="metaUpdated">6:00 PM IST','id="metaUpdated">5:00 PM IST'),url,now,seed.source)).toThrow('clock');
 });
 it('keeps newer tracker rows while refreshing older article tables independently',async()=>{
  const fetcher=vi.fn(async(request:string)=>new Response(request===url ? tracker : request===overallReportUrl(url) ? overall : request.endsWith('advance-booking-live') ? '' : '',{status:request.includes('First_Day') || request.includes('Second_Day') || request.includes('Third_Day') ? 503 : 200}));
  const result=await fetchUpcomingMovies('Tamil',[seed],fetcher);const movie=result.movies[0];
  expect(movie.advanceHeadline.summary.gross.value).toBe(22.0532969);expect(movie.source.sourceUpdatedAt).toBe('2026-10-12T12:30:00.000Z');
  expect(movie.records.reduce((sum:number,row:any)=>sum+row.amount,0)).toBeCloseTo(22.0532969,7);
  expect(movie.advanceReport.summary.gross.value).toBe(16.38);expect(movie.advanceReport.dataAsOf).not.toBe(movie.advanceHeadline.dataAsOf);expect(movie.advanceReport.states.length).toBeGreaterThan(0);
 });
 it('retains the current headline and its date rows if the next tracker observation goes backwards',async()=>{
  let time=0;const current=film();const older=film();older.advanceHeadline.dataAsOf='2026-10-12T11:30:00Z';older.advanceHeadline.summary.gross.value=20;older.source.sourceUpdatedAt=older.advanceHeadline.dataAsOf;older.records[0].amount=12;
  const read=createSourceFallback(vi.fn().mockResolvedValueOnce({movies:[current]}).mockResolvedValue({movies:[older]}),()=>time);
  const first=await read('Tamil',seed.source.id);time=300_001;const after=await read('Tamil',seed.source.id);
  expect(first.source.sourceUpdatedAt).toBe(current.advanceHeadline.dataAsOf);expect(after.advanceHeadline).toEqual(first.advanceHeadline);expect(after.records).toEqual(first.records);expect(after.advanceReport).toEqual(first.advanceReport);expect(after.source.sourceUpdatedAt).toBe(current.advanceHeadline.dataAsOf);
 });
 it('preserves the headline through catalogue compaction, stored ingestion and full detail reads',async()=>{
  const movie=film();const {db,data}=memoryDb();await ingestCatalog(db,'Tamil',true,async()=>({language:'Tamil',movies:[movie],lastSuccessfulFetch:now}),async()=>null);
  expect(data.get(`box_office_advance_reports/${seed.source.id}`).advanceHeadline).toEqual(movie.advanceHeadline);
  const catalog=data.get('box_office_catalog/tamil-2026');expect(compactCatalog(catalog).movies[0].advanceHeadline).toEqual(movie.advanceHeadline);
  const detail=await readMovie(db,seed.source.id,'Tamil');expect(detail.advanceHeadline).toEqual(movie.advanceHeadline);expect(detail.advanceReport.states.length).toBeGreaterThan(0);expect(detail.source.sourceUpdatedAt).toBe(movie.advanceHeadline.dataAsOf);
 });
 it('does not overwrite a newer stored headline when a later import returns older figures',()=>{
  const current=film();const older=film();older.advanceHeadline.dataAsOf='2026-10-12T11:30:00Z';older.source.sourceUpdatedAt=older.advanceHeadline.dataAsOf;older.records[0].amount=12;
  const merged=mergeCatalog({movies:[current]},{movies:[older]},now).movies[0];expect(merged.advanceHeadline).toEqual(current.advanceHeadline);expect(merged.records).toEqual(current.records);expect(merged.source.sourceUpdatedAt).toBe(current.advanceHeadline.dataAsOf);
 });
});
