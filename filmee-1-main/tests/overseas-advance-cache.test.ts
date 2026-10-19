import {it,expect,vi} from 'vitest';
import capture from '../server/box-office/boxoffy-snapshot.json';
import {keepNewerBoxOfficeFigures} from '../utils/advanceReportFreshness';
import type {BoxOfficeMovie} from '../services/boxOfficeService';
import {freshOverseasAdvance} from '../utils/overseasAdvance.js';
const movie=()=>structuredClone(capture) as unknown as BoxOfficeMovie;
it('keeps a newer successful manual refresh fresh when an older cached failure arrives',()=>{
 const newer=movie(),old=movie(),checked=Date.parse(newer.overseasAdvance!.fetchedAt)+60000;
 newer.overseasAdvance!.fetchedAt=new Date(checked).toISOString();newer.overseasAdvanceUnavailable=false;
 old.overseasAdvanceUnavailable=true;old.stale=true;
 vi.useFakeTimers();vi.setSystemTime(checked+1000);
 try{
  const selected=keepNewerBoxOfficeFigures([newer],[old])[0];
  expect(selected.overseasAdvance).toBe(newer.overseasAdvance);expect(selected.overseasAdvanceUnavailable).toBe(false);
  expect(selected.stale).toBe(false);expect(freshOverseasAdvance(selected)).toBe(true);
  const failure=keepNewerBoxOfficeFigures([newer],[{...newer,overseasAdvanceUnavailable:true}])[0];
  expect(failure.overseasAdvanceUnavailable).toBe(true);expect(failure.stale).toBe(true);
 }finally{vi.useRealTimers();}
});
it('persists an overseas report for instant reopening and rejects older fallback responses',async()=>{
 vi.resetModules();localStorage.clear();const cache=await import('../utils/boxOfficeCache');const newer=movie();newer.overseasAdvance!.usScanAt=new Date(Date.parse(capture.overseasAdvance.usScanAt)+60000).toISOString();newer.overseasAdvance!.fetchedAt=new Date(Date.parse(capture.overseasAdvance.fetchedAt)+60000).toISOString();
 cache.cacheBoxOffice([newer],'Advance');cache.cacheBoxOffice([movie()],'Advance');vi.resetModules();
 expect((await import('../utils/boxOfficeCache')).getCachedBoxOffice('Advance')![0].overseasAdvance).toEqual(newer.overseasAdvance);
});
it('never carries overseas data onto a different release identity',()=>{
 const old=movie(),changed=movie();changed.source.releaseDate='2027-11-05';delete changed.overseasAdvance;
 expect(keepNewerBoxOfficeFigures([old],[changed])[0].overseasAdvance).toBeUndefined();
});
it('upgrades a persisted country-only report to the matching complete snapshot without changing its clock',()=>{
 const complete=movie(),legacy=movie();legacy.overseasAdvance!.regions=legacy.overseasAdvance!.regions.filter(r=>r.id!=='worldwide');legacy.overseasAdvance!.fetchedAt=new Date(Date.parse(complete.overseasAdvance!.fetchedAt)+60000).toISOString();
 const result=keepNewerBoxOfficeFigures([legacy],[complete])[0];
 expect(result.overseasAdvance!.regions[0].id).toBe('worldwide');expect(result.overseasAdvance!.fetchedAt).toBe(complete.overseasAdvance!.fetchedAt);expect(result.overseasAdvanceUnavailable).not.toBe(true);
});
