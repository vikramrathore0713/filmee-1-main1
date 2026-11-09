import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {boxOfficeToday,coalesceReleasedMovies,mergeBoxOfficeRecords} from '../utils/boxOfficeRelease.js';
import {mergeCatalog,readCatalog,readMovie,readAllReleases} from '../server/box-office/catalog-store.js';
import {combineTrackedCatalog,withUpcomingSeed,fetchUpcomingMovies} from '../server/box-office/upcoming-source.js';
import {showsAdvanceSummary,sortBoxOfficeMovies,total} from '../services/boxOfficeService';
const at='2026-10-16T12:00:00Z';
const canonicalUrl='https://www.sacnilk.com/movie/Jailer_2_2026';
const tracker='https://www.sacnilk.com/livetracker/Jailer_2_2026_Advance-Booking-Live';
function record(metric='worldwide_gross',amount=127.25,extra={}){return {id:`sacnilk|9463|${metric}`,movieId:'sacnilk-9463',metric,amount,scope:'cumulative',language:'all',collectionDate:null,reportingPeriod:'to-date',territory:metric==='worldwide_gross'?'worldwide':metric==='overseas_gross'?'overseas':'India',currency:'INR',sourceUrl:canonicalUrl,importedAt:at,...extra};}
function collection(){return {source:{id:'sacnilk-9463',sourceMovieId:'9463',canonicalUrl,verifiedTitle:'Jailer 2',releaseDate:'2026-10-15',releaseYear:2026,tmdbId:1234139,availableLanguages:['Tamil','Hindi'],advanceOnly:false,advanceBookingUrl:tracker,lastSuccessfulFetch:at},records:[record(),record('india_net',59.7),record('advance_booking_gross',10.2,{scope:'daily',collectionDate:'2026-10-16',reportingPeriod:'2026-10-16',releaseDay:2,sourceUrl:tracker})]};}
function legacy(){return {source:{...collection().source,id:'sacnilk-advance-Jailer_2_2025',sourceMovieId:null,canonicalUrl:tracker.replace('_2026_','_2025_'),advanceBookingUrl:tracker.replace('_2026_','_2025_')},records:[record('advance_booking_gross',10.2,{id:'legacy-booking',movieId:'sacnilk-advance-Jailer_2_2025',scope:'daily',collectionDate:'2026-10-16'})]};}
function store(entries:any[]){const docs=new Map(entries);return {db:{doc:(path:string)=>({get:async()=>({data:()=>structuredClone(docs.get(path))})}),runTransaction:vi.fn()},docs};}
beforeEach(()=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(at);});afterEach(()=>vi.useRealTimers());
describe('released-film advance lifecycle',()=>{
 it.each([true,false])('absorbs the old advance route even when its advance-only flag is %s',advanceOnly=>{
  const old=legacy();old.source.advanceOnly=advanceOnly;
  const movies=coalesceReleasedMovies([collection(),old]);expect(movies).toHaveLength(1);
  expect(movies[0].source).toMatchObject({id:'sacnilk-9463',aliasIds:[old.source.id],advanceOnly:false,advanceBookingUrl:tracker});
  expect(total(movies[0] as any,'worldwide_gross')).toBe(127.25);expect(movies[0].records.filter((r:any)=>r.metric==='advance_booking_gross')).toHaveLength(1);
  expect(sortBoxOfficeMovies([collection(),old] as any)).toHaveLength(1);
 });
 it('does not merge conflicting identities, different release runs or ambiguous same-title films',()=>{
  for(const patch of [{tmdbId:999},{releaseDate:'2026-10-14'},{releaseYear:2025},{sourceMovieId:'999'}]){
   const old=legacy();Object.assign(old.source,patch);expect(coalesceReleasedMovies([collection(),old])).toHaveLength(2);
  }
  const other=collection();other.source={...other.source,id:'other',sourceMovieId:'999',canonicalUrl:canonicalUrl+'_another'};
  expect(coalesceReleasedMovies([collection(),other,legacy()])).toHaveLength(3);
 });
 it('switches at India midnight on release day while keeping future films in advance mode',()=>{
  vi.setSystemTime('2026-10-14T18:29:59Z');const movie=legacy();movie.source.advanceOnly=true;
  expect(boxOfficeToday()).toBe('2026-10-14');expect(showsAdvanceSummary(movie as any)).toBe(true);
  expect(coalesceReleasedMovies([collection(),movie])).toHaveLength(2);
  vi.setSystemTime('2026-10-14T18:30:00Z');expect(boxOfficeToday()).toBe('2026-10-15');expect(showsAdvanceSummary(movie as any)).toBe(false);
  expect(coalesceReleasedMovies([collection(),movie])).toHaveLength(1);
 });
 it('keeps corrected observations by metric, scope and date without adding advance to collections',()=>{
  const corrected=record('worldwide_gross',120,{id:'different-row-id',importedAt:'2026-10-16T13:00:00Z'});
  const rows=mergeBoxOfficeRecords([...collection().records,corrected],'sacnilk-9463');
  expect(rows.filter((r:any)=>r.metric==='worldwide_gross')).toHaveLength(1);expect(rows.find((r:any)=>r.metric==='worldwide_gross').amount).toBe(120);
  expect(rows.find((r:any)=>r.metric==='advance_booking_gross').amount).toBe(10.2);
 });
 it('prevents retained old entries from returning during subsequent hourly catalogue imports',()=>{
  const before={movies:[collection(),legacy()]},incoming={movies:[collection()]};
  const saved=mergeCatalog(before,incoming,at);expect(saved.movies).toHaveLength(1);expect(saved.movies[0].source.aliasIds).toContain(legacy().source.id);
  expect(mergeCatalog(saved,{movies:[collection(),legacy()]},at).movies).toHaveLength(1);
 });
 it('preserves collection IDs and daily rows when a promoted tracker rejoins a regular listing',()=>{
  const promoted=collection();promoted.source.id=legacy().source.id;
  promoted.records.push(record('india_net',59.7,{id:'verified-day-1',scope:'daily',collectionDate:'2026-10-15',releaseDay:1}));
  const result=combineTrackedCatalog({movies:[collection()]},{movies:[promoted]},[legacy()]);
  expect(result.movies).toHaveLength(1);const movie=result.movies[0];expect(movie.source.id).toBe('sacnilk-9463');
  expect(movie.records.find((r:any)=>r.id==='verified-day-1')).toMatchObject({metric:'india_net',scope:'daily',releaseDay:1});
  expect(movie.records.filter((r:any)=>r.metric==='worldwide_gross')).toHaveLength(1);expect(total(movie,'worldwide_gross')).toBe(127.25);
 });
 it('does not re-seed or separately refresh a retired advance identity after consolidation',async()=>{
  const movies=coalesceReleasedMovies([collection(),legacy()]);
  expect(withUpcomingSeed({movies},'Tamil').movies.some((m:any)=>m.source.id===legacy().source.id)).toBe(false);
  const fetcher=vi.fn(async()=>new Response('',{status:503}));
  await fetchUpcomingMovies('Tamil',movies,fetcher,{discover:false,matchArtwork:false,includeDayReports:false,pageSpacingMs:0});
  expect(fetcher.mock.calls.some((args:any)=>String(args[0]).includes('Jailer_2_2025'))).toBe(false);
 });
 it('serves an old advance link from canonical detail storage without writes',async()=>{
  const detail=collection();detail.records.push(record('india_net',59.7,{id:'actual-day-1',scope:'daily',collectionDate:'2026-10-15',releaseDay:1}));
  const {db}=store([['box_office_catalog/tamil-2026',{movies:[collection(),legacy()]}],['box_office_movies/sacnilk-9463',detail]]);
  const catalog=await readCatalog(db,'Tamil',{readOnly:true});expect(catalog.movies.filter((m:any)=>m.source.verifiedTitle==='Jailer 2')).toHaveLength(1);
  const movie=await readMovie(db,legacy().source.id,'Tamil',{readOnly:true});expect(movie.source.id).toBe('sacnilk-9463');expect(total(movie,'worldwide_gross')).toBe(127.25);
  expect(movie.records.some((r:any)=>r.id==='actual-day-1')).toBe(true);expect(db.runTransaction).not.toHaveBeenCalled();
 });
 it('resolves a stale year-slug tracker through a unique verified release in another language',async()=>{
  const {db}=store([['box_office_catalog/hindi-2026',{movies:[legacy()]}],['box_office_catalog/tamil-2026',{movies:[collection()]}],['box_office_catalog/telugu-2026',{movies:[legacy()]}]]);
  const movie=await readMovie(db,legacy().source.id,'Hindi',{readOnly:true});expect(movie.source.id).toBe('sacnilk-9463');expect(total(movie,'worldwide_gross')).toBe(127.25);
  expect(movie.source.aliasIds).toContain(legacy().source.id);expect(db.runTransaction).not.toHaveBeenCalled();
 });
});


describe('All releases prepared catalogue',()=>{
 it('mixes languages once per film and preserves published all-language totals instead of summing versions',async()=>{
  const first=collection(),second=collection();
  first.records.push(record('india_net',43.35,{id:'tamil-day',scope:'daily',language:'tamil',collectionDate:'2026-10-15'}));
  second.records.push(record('india_net',12.5,{id:'telugu-day',scope:'daily',language:'telugu',collectionDate:'2026-10-15'}));
  const regional=collection();regional.source={...regional.source,id:'sacnilk-77777',sourceMovieId:'77777',verifiedTitle:'Unique Telugu release',canonicalUrl:'https://www.sacnilk.com/movie/Unique_Telugu_2026',availableLanguages:['Telugu']};
  const {db}=store([['box_office_catalog/hindi-2026',{movies:[first]}],['box_office_catalog/tamil-2026',{movies:[second,legacy()]}],['box_office_catalog/telugu-2026',{movies:[regional]}]]);
  const data=await readAllReleases(db);const movies=data.movies.filter((m:any)=>m.source.id==='sacnilk-9463');expect(movies).toHaveLength(1);
  expect(total(movies[0],'worldwide_gross')).toBe(127.25);expect(total(movies[0],'india_net')).toBe(59.7);
  expect(movies[0].records.filter((r:any)=>r.metric==='india_net'&&r.scope==='daily')).toHaveLength(2);
  expect(data.movies.some((m:any)=>m.source.id==='sacnilk-77777')).toBe(true);expect(db.runTransaction).not.toHaveBeenCalled();
 });
 it('opens the canonical daily details through an old advance link in All releases',async()=>{
  const detail=collection();detail.records.push(record('india_net',43.35,{id:'tamil-day',scope:'daily',language:'tamil',collectionDate:'2026-10-15'}));
  const {db}=store([['box_office_catalog/hindi-2026',{movies:[legacy()]}],['box_office_catalog/tamil-2026',{movies:[collection()]}],['box_office_movies/sacnilk-9463',detail]]);
  const movie=await readAllReleases(db,{movie:legacy().source.id});expect(movie.source.id).toBe('sacnilk-9463');expect(movie.source.aliasIds).toContain(legacy().source.id);
  expect(total(movie,'worldwide_gross')).toBe(127.25);expect(movie.records.some((r:any)=>r.id==='tamil-day')).toBe(true);expect(db.runTransaction).not.toHaveBeenCalled();
 });
});
