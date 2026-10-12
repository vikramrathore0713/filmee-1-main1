// @vitest-environment node
import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createSourceFallback} from '../server/box-office/source-fallback.js';
import {parseAdvanceReport,reportRecords,compactReport} from '../server/box-office/advance-report.js';
import {upcomingMovies} from '../server/box-office/upcoming-source.js';

const mocks=vi.hoisted(()=>({database:vi.fn(),fetchUpcoming:vi.fn()}));
vi.mock('../server/box-office/store.js',async original=>({...await original(),database:mocks.database}));
vi.mock('../server/box-office/upcoming-source.js',async original=>({...await original(),fetchUpcomingMovies:mocks.fetchUpcoming}));
const seed=upcomingMovies[0];
function latest(){
 const report=parseAdvanceReport(readFileSync(new URL('./fixtures/box-office/sacnilk-overall-advance-captured.html',import.meta.url),'utf8'),seed.advanceReport.sourceUrl,'2026-10-12T01:40:00Z',seed.source);
 const days=['First','Second','Third'].map(period=>parseAdvanceReport(readFileSync(new URL(`./fixtures/box-office/sacnilk-${period.toLowerCase()}-advance-captured.html`,import.meta.url),'utf8'),report.sourceUrl.replace('Overall',`${period}_Day`),report.importedAt,seed.source));
 return {...structuredClone(seed),source:{...seed.source,lastSuccessfulFetch:report.importedAt,lastDetailSuccessfulFetch:report.importedAt,sourceUpdatedAt:report.updatedAt},lastCheckedAt:report.importedAt,records:reportRecords(report,seed.source),advanceReport:report,advanceDayReports:days,advanceUnavailable:false,advanceReportUnavailable:false,advanceDayReportsUnavailable:false};
}
const response=()=>{const res:any={setHeader:vi.fn(),status:vi.fn(),json:vi.fn()};res.status.mockReturnValue(res);return res;};
beforeEach(()=>{vi.resetModules();mocks.database.mockReset();mocks.fetchUpcoming.mockReset();});
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});

describe('advance reports during a stored-read outage',()=>{
 it('shares one live fetch across catalogue/detail reads and expires it after five minutes',async()=>{
  let time=0;const fetcher=vi.fn(async()=>({movies:[latest()]}));const read=createSourceFallback(fetcher,()=>time);
  const [catalog,detail]=await Promise.all([read('Tamil'),read('Tamil',seed.source.id)]);
  expect(fetcher).toHaveBeenCalledOnce();
  const card=catalog.movies.find((movie:any)=>movie.source.id===seed.source.id);
  expect(card.advanceReport.summary.gross.value).toBe(16.38);
  expect(detail.advanceReport.languageTotals.find((row:any)=>row.language==='tamil').gross.value).toBe(15.86);
  expect(detail.advanceDayReports).toHaveLength(3);expect(detail.stale).toBe(false);expect(detail.storage).toBe('live-source');
  expect(catalog.movies.find((movie:any)=>!movie.source.advanceBookingUrl).stale).toBe(true);
  time=299_999;await read('Tamil');expect(fetcher).toHaveBeenCalledOnce();
  time=300_001;await read('Tamil');expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('retains the newer complete report and date records when a source response goes backwards',async()=>{
  let time=0;const fetcher=vi.fn().mockResolvedValueOnce({movies:[latest()]}).mockResolvedValue({movies:[structuredClone(seed)]});
  const read=createSourceFallback(fetcher,()=>time);const before=await read('Tamil',seed.source.id);time=300_001;
  const after=await read('Tamil',seed.source.id);
  expect(after.advanceReport).toEqual(before.advanceReport);expect(after.records).toEqual(before.records);expect(after.advanceDayReports).toHaveLength(3);
  expect(after.stale).toBe(true);expect(after.advanceReportUnavailable).toBe(true);
 });
 it('retains full tables during partial refreshes and retries delayed results after one minute',async()=>{
  let time=0;const partial=latest();partial.advanceReport.states=[];partial.advanceReport.missingSections=['states'];partial.advanceDayReports[0].cities=[];partial.advanceDayReports[0].missingSections=['cities'];
  const fetcher=vi.fn().mockResolvedValueOnce({movies:[latest()]}).mockResolvedValue({movies:[partial]});const read=createSourceFallback(fetcher,()=>time);
  const before=await read('Tamil',seed.source.id);time=300_001;const after=await read('Tamil',seed.source.id);
  expect(after.advanceReport).toEqual(before.advanceReport);expect(after.advanceDayReports[0]).toEqual(before.advanceDayReports[0]);
  expect(after.stale).toBe(true);expect(after.advanceReportUnavailable).toBe(true);expect(after.advanceDayReportsUnavailable).toBe(true);
  time+=60_001;await read('Tamil');expect(fetcher).toHaveBeenCalledTimes(3);
 });
 it('keeps the latest cached figures with a delayed flag when both storage and the source fail',async()=>{
  let time=0;const fetcher=vi.fn().mockResolvedValueOnce({movies:[latest()]}).mockRejectedValue(new Error('Source unavailable'));const read=createSourceFallback(fetcher,()=>time);
  await read('Tamil');time=300_001;const detail=await read('Tamil',seed.source.id);
  expect(detail.advanceReport.summary.gross.value).toBe(16.38);expect(detail.stale).toBe(true);expect(detail.advanceReportUnavailable).toBe(true);
  expect(await read('Tamil','unknown')).toBeNull();
 });
 it('serves fresh catalogue and full detail after a real document read rejects with quota exhaustion',async()=>{
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','configured');vi.spyOn(console,'warn').mockImplementation(()=>{});
  const get=vi.fn().mockRejectedValue(Object.assign(new Error('Quota exceeded'),{code:8}));mocks.database.mockReturnValue({doc:()=>({get})});mocks.fetchUpcoming.mockResolvedValue({movies:[latest()]});
  const {default:handler}=await import('../api/box-office.js');
  const cardResponse=response();await handler({method:'GET',query:{language:'Tamil'}},cardResponse);
  const card=cardResponse.json.mock.calls[0][0].movies.find((movie:any)=>movie.source.id===seed.source.id);
  expect(card).toMatchObject({storage:'live-source',stale:false,advanceReportUnavailable:false});expect(card.advanceReport).toEqual(compactReport(latest().advanceReport));
  const detailResponse=response();await handler({method:'GET',query:{language:'Tamil',movie:seed.source.id}},detailResponse);
  const detail=detailResponse.json.mock.calls[0][0].movies[0];
  expect(detail.advanceReport.summary.gross.value).toBe(16.38);expect(detail.advanceReport.dates).toHaveLength(3);expect(detail.advanceDayReports).toHaveLength(3);expect(detail.stale).toBe(false);
  expect(get).toHaveBeenCalledOnce();expect(mocks.fetchUpcoming).toHaveBeenCalledOnce();
  expect(detailResponse.setHeader).toHaveBeenCalledWith('Cache-Control',expect.stringContaining('s-maxage=300'));
 });
 it('keeps the stored path when reads are healthy and accepts only the exact catalogue preview workflow',async()=>{
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','configured');const catalog={language:'Tamil',movies:[latest()],lastCheckedAt:'2026-10-12T01:40:00Z',lastSuccessfulFetch:'2026-10-12T01:40:00Z',lastScheduledImportAt:'2026-10-12T01:40:00Z'};
  mocks.database.mockReturnValue({doc:()=>({get:async()=>({data:()=>catalog})})});const {default:handler}=await import('../api/box-office.js');
  const res=response();await handler({method:'GET',query:{language:'Tamil'}},res);
  expect(res.json.mock.calls[0][0].movies[0]).toMatchObject({storage:'firestore',stale:false,refreshStatus:'hourly'});expect(mocks.fetchUpcoming).not.toHaveBeenCalled();
  const {validClaims}=await import('../server/box-office/github-auth.js');const now=1000;const ref='refs/heads/preview/box-office-catalog-design';const claims={iss:'https://token.actions.githubusercontent.com',aud:'filmee-box-office',repository:'vikramrathore0713/filmee-1-main1',ref,workflow_ref:`vikramrathore0713/filmee-1-main1/.github/workflows/box-office-refresh.yml@${ref}`,event_name:'push',iat:now,nbf:now,exp:now+300};
  expect(validClaims(claims,now)).toBe(true);expect(validClaims({...claims,ref:'refs/heads/preview/unapproved'},now)).toBe(false);expect(validClaims({...claims,workflow_ref:'other'},now)).toBe(false);
 });
 it('refreshes delayed advances after storage recovers without replacing released collection rows',async()=>{
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','configured');
  const released={source:{...seed.source,id:'released',advanceBookingUrl:undefined,advanceOnly:false},records:[{id:'world',metric:'worldwide_gross',amount:500}],lastCheckedAt:'2026-10-12T01:40:00Z'};
  const catalog={language:'Tamil',movies:[structuredClone(seed),released],lastCheckedAt:'2026-10-12T01:40:00Z',lastFailure:{message:'Quota exceeded'}};
  mocks.database.mockReturnValue({doc:()=>({get:async()=>({data:()=>catalog})})});mocks.fetchUpcoming.mockResolvedValue({movies:[latest()]});const {default:handler}=await import('../api/box-office.js');
  const res=response();await handler({method:'GET',query:{language:'Tamil'}},res);
  const movies=res.json.mock.calls[0][0].movies;
  expect(movies[0]).toMatchObject({storage:'live-source',stale:false});expect(movies[0].advanceReport.summary.gross.value).toBe(16.38);
  expect(movies[1].records).toEqual(released.records);expect(movies[1]).toMatchObject({storage:'firestore',stale:true});
 });
});
