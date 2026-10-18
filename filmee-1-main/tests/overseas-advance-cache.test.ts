import {it,expect,vi} from 'vitest';
import capture from '../server/box-office/boxoffy-snapshot.json';
import {keepNewerBoxOfficeFigures} from '../utils/advanceReportFreshness';
import type {BoxOfficeMovie} from '../services/boxOfficeService';
const movie=()=>structuredClone(capture) as unknown as BoxOfficeMovie;
it('persists an overseas report for instant reopening and rejects older fallback responses',async()=>{
 vi.resetModules();localStorage.clear();const cache=await import('../utils/boxOfficeCache');const newer=movie();newer.overseasAdvance!.usScanAt='2026-10-18T00:00:00Z';newer.overseasAdvance!.fetchedAt='2026-10-18T01:00:00Z';
 cache.cacheBoxOffice([newer],'Advance');cache.cacheBoxOffice([movie()],'Advance');vi.resetModules();
 expect((await import('../utils/boxOfficeCache')).getCachedBoxOffice('Advance')![0].overseasAdvance).toEqual(newer.overseasAdvance);
});
it('never carries overseas data onto a different release identity',()=>{
 const old=movie(),changed=movie();changed.source.releaseDate='2027-11-05';delete changed.overseasAdvance;
 expect(keepNewerBoxOfficeFigures([old],[changed])[0].overseasAdvance).toBeUndefined();
});
