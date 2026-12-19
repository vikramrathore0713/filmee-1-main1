import {describe,expect,it} from 'vitest';
import seed from '../server/box-office/upcoming-snapshot.json';
import {keepNewerAdvanceReports,keepNewerBoxOfficeFigures} from '../utils/advanceReportFreshness';
import type {BoxOfficeMovie} from '../services/boxOfficeService';
import {movieWithLiveHeadline} from './helpers/advanceHeadline';
const old=()=>({...structuredClone(seed.movies[0]),stale:false,storage:'verified-snapshot'}) as BoxOfficeMovie;
const latest=()=>{
 const movie=old();movie.advanceReport!.dataAsOf='2026-10-12T02:30:00Z';movie.advanceReport!.summary.gross.value=16.67;return movie;
};
describe('last verified browser advance observation',()=>{
 it('preserves the newest headline independently when the detailed report regresses',()=>{
  const before=movieWithLiveHeadline();before.advanceReport!.dataAsOf='2026-10-12T11:33:00Z';
  const incoming=movieWithLiveHeadline();incoming.advanceHeadline!.dataAsOf='2026-10-12T12:40:00Z';incoming.advanceHeadline!.summary.gross.value=22;
  const result=keepNewerAdvanceReports([before],[incoming])[0];
  expect(result.advanceHeadline!.summary.gross.value).toBe(22);expect(result.advanceReport!.dataAsOf).toBe('2026-10-12T11:33:00Z');expect(result.source.sourceUpdatedAt).toBe('2026-10-12T12:40:00Z');
 });
 it('retains a newer cached headline through a response that loses it',()=>{
  const before=movieWithLiveHeadline();const result=keepNewerAdvanceReports([before],[old()])[0];
  expect(result.advanceHeadline).toEqual(before.advanceHeadline);expect(result.stale).toBe(true);
 });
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
 it('keeps known breakdowns independently dated when a newer compact report updates its headline',()=>{
  const before=old();const incoming=latest();delete incoming.advanceReport!.dates;delete incoming.advanceReport!.cities;
  const result=keepNewerBoxOfficeFigures([before],[incoming])[0];
  expect(result.advanceReport?.summary.gross.value).toBe(16.67);expect(result.advanceReport?.dataAsOf).toBe(incoming.advanceReport?.dataAsOf);
  expect(result.advanceReport?.cities).toEqual(before.advanceReport?.cities);expect(result.advanceReport?.breakdownDataAsOf).toBe(before.advanceReport?.dataAsOf);
 });
 it('never overlays tables or booking records from a different tracker for the same film',()=>{
  const before=old();const incoming=latest();incoming.source.advanceBookingUrl='https://www.sacnilk.com/livetracker/Another_2026_Advance-Booking-Live';
  delete incoming.advanceReport!.dates;delete incoming.advanceReport!.cities;
  const result=keepNewerBoxOfficeFigures([before],[incoming])[0];
  expect(result.advanceReport?.dates).toBeUndefined();expect(result.advanceReport?.cities).toBeUndefined();expect(result.records).toEqual(incoming.records);
 });
});

it('keeps King opening-day and excluded-seat clocks independent regardless of response order',async()=>{
 const {default:primary}=await import('../server/box-office/king-india-snapshot.json');
 const {default:[all,seats,second]}=await import('../server/box-office/king-seats-snapshot.json');
 const primaryNew=structuredClone(primary) as unknown as BoxOfficeMovie;
 primaryNew.advanceReport!.excludingBlocked=seats;
 primaryNew.advanceReport!.seatPeriods=[all,second];
 const {default:pic}=await import('../server/box-office/king-pic-snapshot.json');
 primaryNew.advanceReport!.pic=pic;
 const seatsNew=structuredClone(primaryNew);
 seatsNew.advanceReport!.pic={...pic,dataAsOf:'2026-12-19T20:00:00Z',sold:{...pic.sold,tickets:110000}};
 const {default:gross}=await import("../server/box-office/king-gross-snapshot.json");
 seatsNew.advanceReport!.indiaWithoutBlocked=gross;
 primaryNew.advanceReport!.indiaWithoutBlocked={...gross,gross:4,dataAsOf:"2026-12-18T11:00:00Z"};
 primaryNew.advanceReport!.dataAsOf='2026-12-18T12:45:00Z';
 primaryNew.advanceReport!.summary.tickets.value=155000;
 seatsNew.advanceReport!.seatPeriods=[{...all,tickets:166000,dataAsOf:'2026-12-18T14:00:00Z'},{...second,tickets:45000,dataAsOf:'2026-12-18T12:00:00Z'}];
 seatsNew.advanceReport!.excludingBlocked={...seats,tickets:102000,dataAsOf:new Date(Date.parse(seats.dataAsOf)+60000).toISOString()};
 for(const [a,b] of [[primaryNew,seatsNew],[seatsNew,primaryNew]]){
  const report=keepNewerBoxOfficeFigures([a],[b])[0].advanceReport!;
  expect(report.summary.tickets.value).toBe(155000);
  expect(report.pic?.sold.tickets).toBe(110000);
  expect(report.excludingBlocked?.tickets).toBe(102000);
  expect(report.indiaWithoutBlocked).toEqual(gross);
  expect(report.seatPeriods?.map(p=>p.tickets)).toEqual([166000,second.tickets]);
 }
});
