import {trackerTotalLabel,validateTracker} from '../utils/bmsTracker.js';
import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import {parseBoxoffy} from '../server/box-office/boxoffy.js';
import {validOverseasAdvance} from '../utils/overseasAdvance.js';
import {parseAdvanceReport} from '../server/box-office/advance-report.js';
import {withStoredOverseas} from '../server/box-office/overseas-pipeline.js';
const read=(name:string)=>readFileSync(new URL(`./fixtures/reliability/${name}`,import.meta.url),'utf8');
const metadata={id:'656908',title:'Ramayana: Rise of a Legend',releaseDate:'2026-11-05'};
const at=new Date('2026-10-19T23:02:00Z');
describe('captured production source changes',()=>{
 it('preserves the source rounded count without inventing exact precision',()=>{expect(trackerTotalLabel({publishedCount:'206K+',totalInterested:206000})).toBe('206K+');});
 it('marks a failed first independent refresh without replacing an existing verified catalogue snapshot',async()=>{
  const movie={source:{id:'overseas'},overseasAdvance:{fetchedAt:at.toISOString()}};
  const db={doc:()=>({get:async()=>({data:()=>({status:'failed',lastAttemptAt:at.toISOString(),failure:{code:'source_access_restricted'}})})})};
  const result=await withStoredOverseas(db,{movies:[movie]});
  expect(result.movies[0].overseasAdvance).toBe(movie.overseasAdvance);expect(result.movies[0].overseasAdvanceUnavailable).toBe(true);expect(movie).not.toHaveProperty('overseasAdvanceUnavailable');
 });
 it('accepts US dates folded into the primary feed, with no extra dates and no duplicate totals',()=>{
  const data=parseBoxoffy(JSON.parse(read('boxoffy-folded-dates.json')),read('boxoffy-folded-dates.html'),metadata,at);
  expect(validOverseasAdvance(data)).toBe(true);expect(data.dates).toHaveLength(5);
  expect(data.regions.find((r:any)=>r.id==='us').tickets).toBe(33668);
  expect(data.regions[0].tickets).toBe(47293);expect(data.usScanAt).toBe('2026-10-19T21:21:42.978Z');
  const bad=read('boxoffy-folded-dates.html').replace('tickets:0, usd:0','tickets:1, usd:0');
  expect(()=>parseBoxoffy(JSON.parse(read('boxoffy-folded-dates.json')),bad,metadata,at)).toThrow();
 });
 it('rejects a Tamil-only overall article for an all-language tracker while accepting its separately verified day article',()=>{
  const source={verifiedTitle:'Street Fighter',releaseDate:'2026-10-16',releaseYear:2026,advanceBookingUrl:'https://www.sacnilk.com/livetracker/Street_Fighter_2026_Advance-Booking-Live'};
  const base='https://www.sacnilk.com/quicknews/Street_Fighter_2026_';
  expect(()=>parseAdvanceReport(read('Street_Fighter_2026-Overall.html'),base+'Overall_Advance_Booking_Report',at.toISOString(),source)).toThrow('language scope');
  const day=parseAdvanceReport(read('Street_Fighter_2026-Fourth_Day.html'),base+'Fourth_Day_Advance_Booking_Report',at.toISOString(),source);
  expect(day.showDate).toBe('2026-10-19');expect(day.missingSections).toEqual([]);expect(day.dates).toHaveLength(8);
 });
});
