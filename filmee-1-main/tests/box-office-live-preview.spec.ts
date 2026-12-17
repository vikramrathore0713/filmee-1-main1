import {readFileSync} from 'node:fs';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {fetchUpcomingMovies,upcomingMovies} from '../server/box-office/upcoming-source.js';
import {overallReportUrl,parseAdvanceReport} from '../server/box-office/advance-report.js';
import {createAdvanceDetailReader} from '../server/box-office/advance-detail-cache.js';
import {createSourceFallback} from '../server/box-office/source-fallback.js';

afterEach(()=>vi.useRealTimers());
const seed=upcomingMovies[0];
const read=(name:string)=>readFileSync(new URL(`./fixtures/box-office/${name}`,import.meta.url),'utf8');
const overall=read('sacnilk-overall-advance-captured.html');
const tracker=read('sacnilk-tracker-headline-captured.html');
const at='2026-10-13T13:00:00Z';
const base=()=>({...structuredClone(seed),advanceDayReports:[],advanceReport:parseAdvanceReport(overall,overallReportUrl(seed.source.advanceBookingUrl),at,seed.source)});
const dayPage=(url:string)=>{
 const token=url.match(/_(First|Second|Third)_Day_Advance/)?.[1];
 return token ? read(`sacnilk-${token.toLowerCase()}-advance-captured.html`) : '';
};
describe('lightweight catalogue observations and independent detail breakdowns',()=>{
 it('refreshes movies registered in healthy storage without first crawling the global discovery page',async()=>{
  const known={...base(),source:{...seed.source,id:'registered-new-film'}};
  const fetcher=vi.fn(async()=>({movies:[known]}));const reader=createSourceFallback(fetcher,()=>Date.parse(at));
  const data=await reader('Hindi',undefined,[known]);
  expect(data.movies.some(movie=>movie.source.id===known.source.id)).toBe(true);
  expect(fetcher.mock.calls[0][1].some(movie=>movie.source.id===known.source.id)).toBe(true);
  expect(fetcher.mock.calls[0][2]).toEqual({discoveryNeeded:false});
 });
 it('refreshes list figures without fetching date reports that only the detail page needs',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(at);
  const fetcher=vi.fn(async(url:string)=>new Response(url===seed.source.advanceBookingUrl ? tracker : url===overallReportUrl(seed.source.advanceBookingUrl) ? overall : ''));
  const data=await fetchUpcomingMovies('Hindi',[seed],fetcher,{includeSeed:false,includeDayReports:false,discover:false,matchArtwork:false});
  expect(data.movies[0].advanceReport.formats.length).toBeGreaterThan(0);
  expect(data.movies[0].advanceReport.dates.length).toBeGreaterThan(0);
  expect(data.movies[0].advanceDayReports).toBeUndefined();
  expect(fetcher.mock.calls.some(([url])=>url.includes('_Day_Advance_Booking_Report'))).toBe(false);
  expect(fetcher.mock.calls.some(([url])=>url.endsWith('advance-booking-live'))).toBe(false);
  expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('shares one bounded breakdown fetch between concurrent detail reads and keeps the overview intact',async()=>{
  const fetcher=vi.fn(async(url:string)=>new Response(dayPage(url)));
  const reader=createAdvanceDetailReader(fetcher,()=>Date.parse(at));const movie=base();
  const [first,second]=await Promise.all([reader(movie),reader(movie)]);
  expect(fetcher).toHaveBeenCalledTimes(3);expect(first.advanceDayReports).toHaveLength(3);
  expect(second.advanceDayReports).toEqual(first.advanceDayReports);
  expect(first.advanceReport).toBe(movie.advanceReport);expect(first.advanceDayReportsUnavailable).toBe(false);
  await reader(movie);expect(fetcher).toHaveBeenCalledTimes(3);
 });
 it('keeps last verified date tables through a source outage while preserving the current overview',async()=>{
  let time=Date.parse(at);const fetcher=vi.fn(async(url:string)=>new Response(dayPage(url)));
  const reader=createAdvanceDetailReader(fetcher,()=>time);const before=await reader(base());
  time+=300_001;fetcher.mockImplementation(async()=>{throw new Error('offline');});
  const current=base();current.advanceReport.summary.gross.value=30;
  const after=await reader(current);expect(after.advanceDayReports).toEqual(before.advanceDayReports);
  expect(after.advanceReport.summary.gross.value).toBe(30);expect(after.advanceDayReportsUnavailable).toBe(true);
 });
 it('refreshes existing date URLs when their stored observations predate the new overview fetch',async()=>{
  const fetcher=vi.fn(async(url:string)=>new Response(dayPage(url)));const reader=createAdvanceDetailReader(fetcher,()=>Date.parse(at));
  const before=await reader(base());const current={...before,advanceReport:{...before.advanceReport,importedAt:'2026-10-13T13:05:00Z'}};
  await reader(current);expect(fetcher).toHaveBeenCalledTimes(6);
 });
 it('retains existing verified date tables if a cold detail refresh cannot fetch replacements',async()=>{
  const old=await createAdvanceDetailReader(async(url:string)=>new Response(dayPage(url)),()=>Date.parse(at))(base());
  const current={...old,advanceReport:{...old.advanceReport,importedAt:'2026-10-13T13:05:00Z'}};
  const after=await createAdvanceDetailReader(async()=>{throw new Error('offline');},()=>Date.parse(at))(current);
  expect(after.advanceDayReports).toEqual(old.advanceDayReports);expect(after.advanceDayReportsUnavailable).toBe(true);
 });
 it('cannot fetch another movie, foreign host, or caller-selected URL from an untrusted report link',async()=>{
  const fetcher=vi.fn();const movie=base();movie.advanceReport.dates=[{...movie.advanceReport.dates[0],reportUrl:'https://example.com/private'}];
  await createAdvanceDetailReader(fetcher,()=>Date.parse(at))(movie);expect(fetcher).not.toHaveBeenCalled();
 });
});
