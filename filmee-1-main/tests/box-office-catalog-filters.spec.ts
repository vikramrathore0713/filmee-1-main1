import {readFileSync} from 'node:fs';
import {fetchBookingRecoveryCatalog,parseUpcomingMovie} from '../server/box-office/upcoming-source.js';
import {overallReportUrl} from '../server/box-office/advance-report.js';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {boxOfficeCatalogView,collectionHeadline,awaitingCollections} from '../utils/boxOfficeCatalogView.js';
import {pendingCollectionSlot,deferPendingCollections} from '../server/box-office/pending-collections.js';
import {publicBoxOfficeData,markOverdue} from '../server/box-office/public-data.js';
import {ingestCatalog} from '../server/box-office/catalog-store.js';
const now='2026-10-16T16:17:00.000Z';
function film(id='released',amount=5,date='2026-10-15'){
 return {source:{id,sourceMovieId:id,canonicalUrl:`https://www.sacnilk.com/movie/${id}`,verifiedTitle:id,releaseDate:date,releaseYear:2026,availableLanguages:['Hindi'],advanceOnly:false,lastSuccessfulFetch:now},records:[{id:`${id}-world`,movieId:id,metric:'worldwide_gross',scope:'cumulative',language:'all',amount,importedAt:now}]};
}
function future(){const movie=film('future',0,'2026-11-05');Object.assign(movie.source,{advanceOnly:true,advanceBookingUrl:'https://www.sacnilk.com/livetracker/Future_2026_Advance-Booking-Live'});movie.records.push({...movie.records[0],id:'bookings',metric:'advance_booking_gross',scope:'daily',amount:3});return movie;}
afterEach(()=>vi.useRealTimers());
describe('collection and advance filter membership',()=>{
 it('shows only released positive collections in All and languages, and unreleased active bookings in Advance',()=>{
  const movies=[film(),film('zero',0),future(),film('not-on-sale',0,'2026-11-04')];
  for(const filter of ['All','Hindi'])expect(boxOfficeCatalogView(movies,filter,'2026-10-16').map(movie=>movie.source.id)).toEqual(['released']);
  expect(boxOfficeCatalogView(movies,'Advance','2026-10-16').map(movie=>movie.source.id)).toEqual(['future']);
 });
 it('requires a real published cumulative collection and uses a positive metric instead of a zero worldwide placeholder',()=>{
  const movie=film('zero-world',0);movie.records.push({...movie.records[0],id:'india',metric:'india_net',amount:2});
  expect(collectionHeadline(movie)).toMatchObject({metric:'india_net',amount:2});expect(boxOfficeCatalogView([movie],'All','2026-10-16')).toHaveLength(1);
  movie.records[1].scope='daily';expect(awaitingCollections(movie,'2026-10-16')).toBe(true);
 });
 it('moves a tracked film from Advance into collections-pending at India release midnight',()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-11-04T18:29:59Z');const movie=future();
  expect(boxOfficeCatalogView([movie],'Advance')).toHaveLength(1);vi.setSystemTime('2026-11-04T18:30:00Z');
  expect(boxOfficeCatalogView([movie],'Advance')).toHaveLength(0);expect(boxOfficeCatalogView([movie],'All')).toHaveLength(1);expect(awaitingCollections(movie)).toBe(true);
  movie.source.advanceOnly=false;movie.records[0].amount=1;expect(boxOfficeCatalogView([movie],'All')).toHaveLength(1);
 });
 it('keeps later-day bookings inside the same released collection identity',()=>{
  const movie=film();Object.assign(movie.source,{advanceBookingUrl:future().source.advanceBookingUrl});movie.records.push({...movie.records[0],id:'later-day',metric:'advance_booking_gross',scope:'daily',amount:3});
  expect(boxOfficeCatalogView([movie],'All','2026-10-16')[0].records).toHaveLength(2);expect(boxOfficeCatalogView([movie],'Advance','2026-10-16')).toHaveLength(0);
 });
 it('preserves overdue booking flags in explicit refresh responses just as prepared GETs do',()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);const movie=future();
  Object.assign(movie.source,{advanceFetchedAt:'2026-10-16T00:00:00Z'});movie.records[1].importedAt='2026-10-16T00:00:00Z';
  const expected=markOverdue(movie),actual=publicBoxOfficeData({movies:[movie]},{language:'Advance'}).movies[0];
  expect(actual.stale).toBe(true);expect(actual.advanceReportUnavailable).toBe(expected.advanceReportUnavailable);expect(actual.advanceDayReportsUnavailable).toBe(true);
 });
});
describe('twice-daily pending collection checks',()=>{
 it('uses fixed 10 AM and 10 PM EST slots across midnight',()=>{
  expect(pendingCollectionSlot(Date.parse('2026-10-16T14:59:59Z'))).toBe('2026-10-16T03:00:00.000Z');
  expect(pendingCollectionSlot(Date.parse('2026-10-16T15:00:00Z'))).toBe('2026-10-16T15:00:00.000Z');
  expect(pendingCollectionSlot(Date.parse('2026-10-17T03:00:00Z'))).toBe('2026-10-17T03:00:00.000Z');
 });
 it('defers only unpublished collections and preserves current booking and published correction updates',()=>{
  const pending=film('pending',0),published=film();const arrival=film('pending',2);arrival.records.push({...arrival.records[0],id:'booking',metric:'advance_booking_gross',scope:'daily',amount:7});
  const result=deferPendingCollections({movies:[pending,published]},{movies:[arrival,film('released',4)]});
  expect(result.movies[0].records.find(row=>row.metric==='worldwide_gross').amount).toBe(0);expect(result.movies[0].records.find(row=>row.metric==='advance_booking_gross').amount).toBe(7);expect(result.movies[1].records[0].amount).toBe(4);
 });
 it('publishes pending first collections on the next slot, while explicit refresh can publish immediately',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);
  async function scenario(scheduled:boolean,time=now){
   let saved:any={movies:[film('pending',0)],pendingCollectionsCheckSlot:'2026-10-16T15:00:00.000Z'};
   const ref={get:async()=>({data:()=>structuredClone(saved)})};const db={doc:()=>ref,runTransaction:async(fn:any)=>fn({get:()=>ref.get(),set:(_ref:any,next:any)=>{saved=structuredClone(next);}})};
   vi.setSystemTime(time);await ingestCatalog(db,'Hindi',scheduled,async()=>({movies:[film('pending',2)],refreshSummary:{collections:{status:'validated'}}}),async()=>null);
   return saved;
  }
  expect((await scenario(true)).movies[0].records[0].amount).toBe(0);
  expect((await scenario(false)).movies[0].records[0].amount).toBe(2);
  const due=await scenario(true,'2026-10-17T03:17:00Z');expect(due.movies[0].records[0].amount).toBe(2);expect(due.pendingCollectionsCheckSlot).toBe('2026-10-17T03:00:00.000Z');
 });
});

it('an explicit Advance refresh checks even currently fresh upcoming trackers',async()=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-10-14T13:00:00Z');
 const fixture=(name:string)=>readFileSync(new URL(`./fixtures/box-office/sacnilk-nayyi-${name}-captured.html`,import.meta.url),'utf8');
 const url='https://www.sacnilk.com/livetracker/Nayyi_Navelli_2026_Advance-Booking-Live',report=overallReportUrl(url);
 const movie=parseUpcomingMovie(fixture('live'),url,'2026-10-14T13:00:00Z');
 const fetcher=vi.fn(async(request:any)=>new Response(String(request)===url?fixture('live'):String(request)===report?fixture('overall'):fixture('first')));
 expect((await fetchBookingRecoveryCatalog('Hindi',[movie],undefined,fetcher)).movies).toHaveLength(0);expect(fetcher).not.toHaveBeenCalled();
 const result=await fetchBookingRecoveryCatalog('Hindi',[movie],undefined,fetcher,{force:true});
 expect(fetcher.mock.calls.some(args=>String(args[0])===url)).toBe(true);expect(result.movies[0].source.advanceFetchedAt).toBe('2026-10-14T13:00:00.000Z');expect(result.movies[0].advanceUnavailable).toBe(false);
});
