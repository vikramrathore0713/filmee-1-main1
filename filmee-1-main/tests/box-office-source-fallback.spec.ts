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
beforeEach(()=>{vi.resetModules();mocks.database.mockReset();mocks.fetchUpcoming.mockReset();vi.spyOn(Date,'now').mockReturnValue(Date.parse('2026-10-12T01:45:00Z'));});
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});

describe('advance reports during a stored-read outage',()=>{
 it('serves the prepared catalogue without checking a newer external headline',async()=>{
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','configured');const stored=latest();
  const catalog={language:'Tamil',movies:[stored],lastCheckedAt:stored.lastCheckedAt,lastScheduledImportAt:stored.lastCheckedAt};
  mocks.database.mockReturnValue({doc:()=>({get:async()=>({data:()=>catalog})})});
  mocks.fetchUpcoming.mockRejectedValue(new Error('A customer read must never fetch the external source'));
  const {default:handler}=await import('../api/box-office.js');const res=response();await handler({method:'GET',query:{language:'Tamil'}},res);
  expect(res.json.mock.calls[0][0].movies[0].advanceReport).toEqual(compactReport(stored.advanceReport));
  expect(mocks.fetchUpcoming).not.toHaveBeenCalled();
 });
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
 it('keeps a complete prepared report during a quota outage without starting an external fetch',async()=>{
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','configured');vi.spyOn(console,'warn').mockImplementation(()=>{});
  const stored=latest();let fail=false;
  const catalog={language:'Tamil',movies:[stored],lastCheckedAt:stored.lastCheckedAt,lastScheduledImportAt:stored.lastCheckedAt};
  mocks.database.mockReturnValue({doc:(path:string)=>({get:async()=>{
   if(fail)throw Object.assign(new Error('Quota exceeded'),{code:8});
   return {data:()=>path.startsWith('box_office_catalog/')?catalog:path.startsWith('box_office_advance_reports/')?{advanceReport:stored.advanceReport,advanceDayReports:stored.advanceDayReports}:stored};
  }})});
  const {default:handler}=await import('../api/box-office.js');const first=response();await handler({method:'GET',query:{language:'Tamil',movie:seed.source.id}},first);
  fail=true;const next=response();await handler({method:'GET',query:{language:'Tamil',movie:seed.source.id,verify:'fresh-read'}},next);
  const detail=next.json.mock.calls[0][0].movies[0];expect(detail.advanceReport).toEqual(stored.advanceReport);
  expect(detail.advanceDayReports).toHaveLength(3);expect(detail.stale).toBe(true);expect(mocks.fetchUpcoming).not.toHaveBeenCalled();
 });
 it('identifies a bundled report fallback even when its catalogue is stored in Firestore',async()=>{
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','configured');const catalog={language:'Tamil',movies:[{...structuredClone(seed),advanceReport:compactReport(seed.advanceReport)}],lastCheckedAt:seed.lastCheckedAt,lastScheduledImportAt:'2026-10-12T01:40:00Z'};
  mocks.database.mockReturnValue({doc:(path:string)=>({get:async()=>({data:()=>path.startsWith('box_office_catalog/')?catalog:undefined})})});
  const {default:handler}=await import('../api/box-office.js');const res=response();await handler({method:'GET',query:{language:'Tamil',movie:seed.source.id}},res);
  const result=res.json.mock.calls[0][0];expect(result.refreshConfigured).toBe(true);expect(result.movies[0].storage).toBe('firestore');
  expect(result.movies[0].advanceReportStorage).toBe('verified-snapshot');expect(result.movies[0].advanceDayReportsStorage).toBe('verified-snapshot');expect(mocks.fetchUpcoming).not.toHaveBeenCalled();
 });
 it('reads healthy storage without external requests and preserves workflow authentication',async()=>{
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','configured');const catalog={language:'Tamil',movies:[latest()],lastCheckedAt:'2026-10-12T01:40:00Z',lastSuccessfulFetch:'2026-10-12T01:40:00Z',lastScheduledImportAt:'2026-10-12T01:40:00Z'};
  mocks.database.mockReturnValue({doc:()=>({get:async()=>({data:()=>catalog})})});const {default:handler}=await import('../api/box-office.js');
  const res=response();await handler({method:'GET',query:{language:'Tamil'}},res);
  expect(res.json.mock.calls[0][0].movies[0]).toMatchObject({storage:'firestore',stale:false,refreshStatus:'hourly'});expect(mocks.fetchUpcoming).not.toHaveBeenCalled();
  const {validClaims}=await import('../server/box-office/github-auth.js');const now=1000;const ref='refs/heads/preview/box-office-catalog-design';const claims={iss:'https://token.actions.githubusercontent.com',aud:'filmee-box-office',repository:'vikramrathore0713/filmee-1-main1',ref,workflow_ref:`vikramrathore0713/filmee-1-main1/.github/workflows/box-office-refresh.yml@${ref}`,event_name:'push',iat:now,nbf:now,exp:now+300};
  expect(validClaims(claims,now)).toBe(true);const preview='refs/heads/preview/jailer-advance-refresh';expect(validClaims({...claims,ref:preview,workflow_ref:`vikramrathore0713/filmee-1-main1/.github/workflows/box-office-refresh.yml@${preview}`},now)).toBe(true);expect(validClaims({...claims,ref:'refs/heads/preview/unapproved'},now)).toBe(false);expect(validClaims({...claims,workflow_ref:'other'},now)).toBe(false);
  const main='refs/heads/main';expect(validClaims({...claims,ref:main,workflow_ref:`vikramrathore0713/filmee-1-main1/.github/workflows/box-office-refresh.yml@${main}`},now)).toBe(true);
 });
 it('serves saved backend figures and preserves collection rows during an import delay',async()=>{
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','configured');
  const released={source:{...seed.source,id:'released',advanceBookingUrl:undefined,advanceOnly:false},records:[{id:'world',metric:'worldwide_gross',amount:500}],lastCheckedAt:'2026-10-12T01:40:00Z'};
  const catalog={language:'Tamil',movies:[structuredClone(seed),released],lastCheckedAt:'2026-10-12T01:40:00Z',lastFailure:{message:'Quota exceeded'}};
  mocks.database.mockReturnValue({doc:()=>({get:async()=>({data:()=>catalog})})});mocks.fetchUpcoming.mockResolvedValue({movies:[latest()]});const {default:handler}=await import('../api/box-office.js');
  const res=response();await handler({method:'GET',query:{language:'Tamil'}},res);
  const movies=res.json.mock.calls[0][0].movies;
  expect(movies[0].advanceReport.summary.gross.value).toBe(seed.advanceReport.summary.gross.value);expect(mocks.fetchUpcoming).not.toHaveBeenCalled();
  expect(movies[1].records).toEqual(released.records);expect(movies[1]).toMatchObject({storage:'firestore',stale:true});
 });
 it('keeps overdue prepared figures clearly dated without making viewers refresh the source',async()=>{
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','configured');
  vi.spyOn(Date,'now').mockReturnValue(Date.parse('2026-10-12T02:40:00Z'));
  const old=latest();const fresh=latest();fresh.advanceReport.importedAt='2026-10-12T02:40:00Z';fresh.source.lastSuccessfulFetch=fresh.advanceReport.importedAt;fresh.source.lastDetailSuccessfulFetch=fresh.advanceReport.importedAt;fresh.lastCheckedAt=fresh.advanceReport.importedAt;
  const released={source:{...seed.source,id:'released',releaseDate:'2026-01-01',advanceOnly:false},records:[{id:'world',metric:'worldwide_gross',amount:500}]};
  const catalog={language:'Tamil',movies:[old,released],lastCheckedAt:'2026-10-12T01:40:00Z',lastSuccessfulFetch:'2026-10-12T01:40:00Z',lastScheduledImportAt:'2026-10-12T01:40:00Z'};
  mocks.database.mockReturnValue({doc:()=>({get:async()=>({data:()=>catalog})})});mocks.fetchUpcoming.mockResolvedValue({movies:[fresh]});const {default:handler}=await import('../api/box-office.js');
  const res=response();await handler({method:'GET',query:{language:'Tamil'}},res);
  const movies=res.json.mock.calls[0][0].movies;
  expect(mocks.fetchUpcoming).not.toHaveBeenCalled();expect(movies[0]).toMatchObject({storage:'firestore',stale:true,advanceReportUnavailable:true});
  expect(movies[0].advanceReport.importedAt).toBe(old.advanceReport.importedAt);expect(movies[0].advanceReport.dataAsOf).toBe(old.advanceReport.dataAsOf);
  expect(movies[1]).toMatchObject({storage:'firestore',stale:false,records:released.records});
 });
 it('retains complete overdue detail filters and tables without a source fetch',async()=>{
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','configured');vi.spyOn(Date,'now').mockReturnValue(Date.parse('2026-10-12T02:40:00Z'));
  const old=latest();const fresh=latest();fresh.advanceReport.importedAt='2026-10-12T02:40:00Z';fresh.lastCheckedAt=fresh.advanceReport.importedAt;
  fresh.advanceDayReports.forEach(day=>{day.importedAt=fresh.advanceReport.importedAt;});
  const catalog={language:'Tamil',movies:[old],lastCheckedAt:old.lastCheckedAt,lastScheduledImportAt:old.lastCheckedAt};
  mocks.database.mockReturnValue({doc:(path:string)=>({get:async()=>({data:()=>path.startsWith('box_office_catalog/') ? catalog : path.startsWith('box_office_advance_reports/') ? {advanceReport:old.advanceReport,advanceDayReports:old.advanceDayReports} : old})})});mocks.fetchUpcoming.mockResolvedValue({movies:[fresh]});const {default:handler}=await import('../api/box-office.js');
  const res=response();await handler({method:'GET',query:{language:'Tamil',movie:seed.source.id}},res);
  expect(res.json.mock.calls[0][0].movies[0]).toMatchObject({storage:'firestore',stale:true,advanceReportUnavailable:true});expect(res.json.mock.calls[0][0].movies[0].advanceDayReports).toHaveLength(3);expect(mocks.fetchUpcoming).not.toHaveBeenCalled();
 });
 it('marks overdue stored figures delayed when a source failure cannot refresh them',async()=>{
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','configured');vi.spyOn(Date,'now').mockReturnValue(Date.parse('2026-10-12T02:40:00Z'));
  const old=latest();const catalog={language:'Tamil',movies:[old],lastCheckedAt:old.lastCheckedAt,lastScheduledImportAt:old.lastCheckedAt};
  mocks.database.mockReturnValue({doc:()=>({get:async()=>({data:()=>catalog})})});mocks.fetchUpcoming.mockRejectedValue(new Error('Source unavailable'));const {default:handler}=await import('../api/box-office.js');
  const res=response();await handler({method:'GET',query:{language:'Tamil'}},res);const movie=res.json.mock.calls[0][0].movies[0];
  expect(movie).toMatchObject({storage:'firestore',stale:true,advanceReportUnavailable:true,advanceDayReportsUnavailable:true});expect(movie.advanceReport).toEqual(compactReport(old.advanceReport));
 });
});
