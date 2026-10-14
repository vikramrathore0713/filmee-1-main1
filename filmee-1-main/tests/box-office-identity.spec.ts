import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {mergeReleasedCollections,parseTrackerCollections,trackerCollectionUrl} from '../server/box-office/released-collections.js';
import {fetchUpcomingMovies,combineTrackedCatalog} from '../server/box-office/upcoming-source.js';
import {refreshResult} from '../server/box-office/refresh-result.js';
import {readCatalog,readMovie} from '../server/box-office/catalog-store.js';
import {createArtworkReader} from '../server/box-office/artwork.js';
import {showsAdvanceSummary,total} from '../services/boxOfficeService';
const html=readFileSync(new URL('./fixtures/box-office/sacnilk-encore-collections.html',import.meta.url),'utf8');
const tracker='https://www.sacnilk.com/livetracker/Avengers_Endgame_Encore_2026_Advance-Booking-Live';
const at='2026-10-14T22:12:00Z';
const booking=()=>({source:{id:'sacnilk-advance-Avengers_Endgame_Encore_2026',verifiedTitle:'Avengers Endgame: Encore',releaseDate:'2026-09-25',releaseYear:2026,advanceBookingUrl:tracker,canonicalUrl:tracker,advanceOnly:true,availableLanguages:['English','Hindi'],advanceFetchedAt:at,advanceUpdatedAt:at},records:[{id:'booking-row',movieId:'sacnilk-advance-Avengers_Endgame_Encore_2026',metric:'advance_booking_gross',amount:.045219,importedAt:at}]});
const url='https://www.sacnilk.com/movie/Avengers_Endgame_Encore_2026';
const collection=()=>parseTrackerCollections(html,url,at,booking());
describe('released collection identity across language catalogues',()=>{
 it('verifies the live captured 2026 rerelease and displays its actual totals',()=>{
  const movie=collection();expect(movie.source).toMatchObject({id:booking().source.id,sourceMovieId:'14127',advanceOnly:false,collectionFromTracker:true,releaseDate:'2026-09-25',canonicalUrl:url});
  expect(total(movie as any,'worldwide_gross')).toBe(44.04);expect(total(movie as any,'india_net')).toBe(37.12);
  expect(showsAdvanceSummary(movie as any)).toBe(false);expect(movie.records).toContainEqual(booking().records[0]);
  expect(movie.source.advanceFetchedAt).toBe(at);expect(movie.source.identityEvidence.cast.length).toBeGreaterThanOrEqual(3);
 });
 it('rejects wrong dates, titles, canonical pages and changed source IDs',()=>{
  expect(trackerCollectionUrl(booking().source)).toBe(url);
  expect(trackerCollectionUrl({...booking().source,advanceBookingUrl:tracker.replace('www.sacnilk.com','evil.example')})).toBeNull();
  expect(()=>parseTrackerCollections(html,url,at,{...booking(),source:{...booking().source,releaseDate:'2019-04-24'}})).toThrow('identity');
  expect(()=>parseTrackerCollections(html,url,at,{...booking(),source:{...booking().source,verifiedTitle:'Avengers Secret Wars'}})).toThrow('identity');
  expect(()=>parseTrackerCollections(html,url+'/wrong',at,booking())).toThrow('Canonical');
  expect(()=>parseTrackerCollections(html,url,at,{...booking(),source:{...booking().source,collectionFromTracker:true,sourceMovieId:'wrong'}})).toThrow('ID');
 });
 it('reads the current verified counterpart without writes and preserves the old route and booking records',async()=>{
  const released={...collection(),source:{...collection().source,id:'sacnilk-14127'}};
  const headlines={...released,records:released.records.filter((row:any)=>row.scope==='cumulative' && row.metric!=='overseas_gross')};
  const write=vi.fn();const db={doc:(path:string)=>({get:async()=>({data:()=>path==='box_office_catalog/hindi-2026'?{movies:[booking()]}:path==='box_office_catalog/english-2026'?{movies:[headlines]}:path==='box_office_movies/sacnilk-14127'?released:undefined})}),runTransaction:write};
  const catalog=await readCatalog(db,'Hindi',{readOnly:true});const movie=catalog.movies.find((m:any)=>m.source.id===booking().source.id);
  expect(movie.source.advanceOnly).toBe(false);expect(total(movie,'worldwide_gross')).toBe(44.04);
  const detail=await readMovie(db,booking().source.id,'Hindi',{readOnly:true});expect(total(detail,'india_net')).toBe(37.12);expect(detail.source.id).toBe(booking().source.id);expect(total(detail,'overseas_gross')).toBe(0);expect(detail.records.some((row:any)=>row.scope==='daily' && row.metric==='india_net')).toBe(true);
  expect(write).not.toHaveBeenCalled();
 });
 it('joins a runtime discovery absent from seeds and deduplicates the same collection across languages',async()=>{
  const rename=(movie:any)=>({...movie,source:{...movie.source,verifiedTitle:'New Runtime Film',id:movie.source.advanceOnly?'new-runtime-advance':'new-runtime-collection',advanceBookingUrl:'https://www.sacnilk.com/livetracker/New_Runtime_Film_2026_Advance-Booking-Live',canonicalUrl:movie.source.advanceOnly?'https://www.sacnilk.com/livetracker/New_Runtime_Film_2026_Advance-Booking-Live':'https://www.sacnilk.com/movie/New_Runtime_Film_2026',sourceMovieId:movie.source.advanceOnly?null:'88888'}});
  const advance=rename(booking()),released=rename(collection());
  const db={doc:(path:string)=>({get:async()=>({data:()=>path==='box_office_catalog/hindi-2026'?{movies:[advance]}:['box_office_catalog/english-2026','box_office_catalog/tamil-2026'].includes(path)?{movies:[released]}:undefined})})};
  const catalog=await readCatalog(db,'Hindi',{readOnly:true});const movie=catalog.movies.find((m:any)=>m.source.id==='new-runtime-advance');
  expect(movie.source.advanceOnly).toBe(false);expect(total(movie,'worldwide_gross')).toBe(44.04);
 });
 it('does not join a same-title film from a different release run',()=>{
  const other={...collection(),source:{...collection().source,releaseDate:'2019-04-24'}};
  const original=booking();expect(mergeReleasedCollections(original,other)).toBe(original);
 });
 it('uses collection mode for a past release even if an old advance-only flag survives',()=>{
  expect(showsAdvanceSummary(booking() as any)).toBe(false);
 });
});
describe('independent artwork recovery',()=>{
 it('coalesces missing artwork reads and never changes the financial source or clocks',async()=>{
  const source=booking().source,initial=structuredClone(source);const matcher=vi.fn(async()=>({tmdbId:299534,filmeeMovieId:'299534',posterPath:'/endgame.jpg'}));const read=createArtworkReader(matcher);
  const result=await Promise.all([read(source),read(source)]);expect(result[0].posterPath).toBe('/endgame.jpg');expect(matcher).toHaveBeenCalledOnce();expect(source).toEqual(initial);
 });
 it('keeps failure optional and caches an unavailable match briefly',async()=>{
  const matcher=vi.fn(async()=>{throw new Error('TMDB temporarily unavailable');});const read=createArtworkReader(matcher);
  expect(await read(booking().source)).toEqual({posterPath:null});await read(booking().source);expect(matcher).toHaveBeenCalledOnce();
 });
});


it('promotes a released tracker during the hourly import and retains collections on a later source failure',async()=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(at);
 try{
  const trackerHtml=readFileSync(new URL('./fixtures/box-office/sacnilk-encore-tracker.html',import.meta.url),'utf8');
  const fetcher=vi.fn(async(request:any)=>new Response(String(request)===tracker?trackerHtml:String(request)===url?html:'',{status:[tracker,url].includes(String(request))?200:404}));
  const options={discover:false,matchArtwork:false,includeSeed:false,includeDayReports:false,pageSpacingMs:0};
  const result=await fetchUpcomingMovies('Hindi',[booking()],fetcher,options);
  const movie=result.movies[0];expect(movie.source.advanceOnly).toBe(false);expect(total(movie,'worldwide_gross')).toBe(44.04);
  const failing=async(request:any)=>new Response(String(request)===tracker?trackerHtml:'',{status:String(request)===tracker?200:404});
  const retried=await fetchUpcomingMovies('Hindi',[movie],failing,options);
  expect(total(retried.movies[0],'worldwide_gross')).toBe(44.04);expect(retried.movies[0].source.advanceOnly).toBe(false);
  expect(retried.movies[0].refreshDiagnostics.collections.status).toBe('failed');
  expect(refreshResult({movies:retried.movies}).failures).toEqual(expect.arrayContaining([expect.objectContaining({source:'collections'})]));
 }finally{vi.useRealTimers();}
});


it('keeps collection record identities when a promoted tracker also appears in the listing',()=>{
 const promoted=collection(),listed={source:{...promoted.source,id:'sacnilk-14127'},records:promoted.records.filter((row:any)=>row.scope==='cumulative').map((row:any)=>row.metric==='worldwide_gross'?{...row,amount:45}:row)};
 const result=combineTrackedCatalog({movies:[listed]},{movies:[promoted]},[booking()]).movies[0];
 expect(new Set(result.records.map((row:any)=>row.id)).size).toBe(result.records.length);expect(total(result,'worldwide_gross')).toBe(45);
 expect(result.records.filter((row:any)=>row.metric==='india_net' && row.scope==='daily').length).toBe(promoted.records.filter((row:any)=>row.metric==='india_net' && row.scope==='daily').length);
 expect(result.records.filter((row:any)=>row.metric!=='advance_booking_gross').every((row:any)=>!row.id.includes('|advance_booking_gross|'))).toBe(true);
 expect(result.source.id).toBe(booking().source.id);
});
