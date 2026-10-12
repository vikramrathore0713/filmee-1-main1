import {describe,expect,it} from 'vitest';
import seed from '../server/box-office/upcoming-snapshot.json';
import {keepNewerAdvanceReports} from '../utils/advanceReportFreshness';
import type {BoxOfficeMovie} from '../services/boxOfficeService';
const old=()=>({...structuredClone(seed.movies[0]),stale:false,storage:'verified-snapshot'}) as BoxOfficeMovie;
const latest=()=>{
 const movie=old();movie.advanceReport!.dataAsOf='2026-10-12T02:30:00Z';movie.advanceReport!.summary.gross.value=16.67;return movie;
};
describe('last verified browser advance observation',()=>{
 it('keeps the newer report through an HTTP 200 snapshot fallback without inventing freshness',()=>{
  const result=keepNewerAdvanceReports([latest()],[{...old(),stale:true}])[0];
  expect(result.advanceReport!.summary.gross.value).toBe(16.67);expect(result.stale).toBe(true);expect(result.advanceReportUnavailable).toBe(true);expect(result.advanceDayReports).toEqual(latest().advanceDayReports);
 });
 it('accepts a lower corrected figure when its source observation is newer',()=>{
  const corrected=latest();corrected.advanceReport!.dataAsOf='2026-10-12T02:35:00Z';corrected.advanceReport!.summary.gross.value=16.6;
  expect(keepNewerAdvanceReports([latest()],[corrected])[0]).toBe(corrected);
 });
 it('does not restore removed movies or reuse a report for a different release identity',()=>{
  expect(keepNewerAdvanceReports([latest()],[])).toEqual([]);const other=old();other.source.releaseDate='2027-10-15';
  expect(keepNewerAdvanceReports([latest()],[other])[0]).toBe(other);
 });
});
