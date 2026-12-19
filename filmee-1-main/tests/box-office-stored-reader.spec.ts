import {afterEach,describe,expect,it,vi} from 'vitest';
import {createStoredReader} from '../server/box-office/stored-reader.js';
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
describe('prepared public box-office reads',()=>{
 it('serves stored reports without running a refresh and caches repeated reads',async()=>{
  let now=0;const data={movies:[{source:{id:'prepared'},advanceReport:{dates:[{showDate:'2026-10-15'}]},stale:false}]};
  const load=vi.fn(async()=>data),fallback=vi.fn();const read=createStoredReader(load,fallback,{clock:()=>now});
  expect(await read('Tamil')).toBe(data);expect(await read('Tamil')).toBe(data);expect(load).toHaveBeenCalledOnce();
  now=60_001;await read('Tamil');expect(load).toHaveBeenCalledTimes(2);expect(fallback).not.toHaveBeenCalled();
 });
 it('returns complete last-good tables when storage fails without inventing a newer clock',async()=>{
  vi.spyOn(console,'warn').mockImplementation(()=>{});const data={source:{id:'prepared',advanceFetchedAt:'2026-10-14T00:00:00Z'},advanceReport:{dates:[{showDate:'2026-10-15'}]},advanceDayReports:[{showDate:'2026-10-15'}],stale:false};
  const load=vi.fn().mockResolvedValueOnce(data).mockRejectedValue(new Error('Quota exceeded'));const fallback=vi.fn();const read=createStoredReader(load,fallback);
  await read('movie');const result=await read('movie',{fresh:true});
  expect(result).toEqual({...data,stale:true});expect(fallback).not.toHaveBeenCalled();expect(data.stale).toBe(false);
 });
 it('bounds a hung storage request and serves a clearly delayed prepared fallback',async()=>{
  vi.useFakeTimers();vi.spyOn(console,'warn').mockImplementation(()=>{});
  const fallback=vi.fn(async()=>({movies:[{stale:false,advanceReport:{dates:[]}}]}));
  const read=createStoredReader(()=>new Promise(()=>{}),fallback);const pending=read('Tamil');
  await vi.advanceTimersByTimeAsync(2500);expect(await pending).toEqual({movies:[{stale:true,advanceReport:{dates:[]}}]});
 });
 it('does not resurrect a missing film during a later storage failure',async()=>{
  vi.spyOn(console,'warn').mockImplementation(()=>{});const load=vi.fn().mockResolvedValueOnce(null).mockRejectedValue(new Error('Unavailable'));const fallback=vi.fn();
  const read=createStoredReader(load,fallback);expect(await read('removed')).toBeNull();expect(await read('removed',{fresh:true})).toBeNull();expect(fallback).not.toHaveBeenCalled();
 });
 it('invalidates cached public reads after a backend publication',async()=>{
  const load=vi.fn().mockResolvedValueOnce({version:1}).mockResolvedValueOnce({version:2});const read=createStoredReader(load,vi.fn());
  await read('Tamil');read.clear();expect(await read('Tamil')).toEqual({version:2});
 });
});

it('opens each King detail from its own stored reports without reading language catalogues',async()=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-12-18T04:00:00Z');
 vi.stubEnv('VERCEL_ENV','production');
 try{
  const {readMovie,readAllReleases}=await import('../server/box-office/catalog-store.js');
  const {default:india}=await import('../server/box-office/king-india-snapshot.json');
  const {default:overseas}=await import('../server/box-office/king-snapshot.json');
  const doc=vi.fn((path:string)=>({get:async()=>({data:()=>({snapshot:path.endsWith('-india-opening')?india:overseas})})}));
  for(const movie of [india,overseas]){
   expect((await readAllReleases({doc},{movie:movie.source.id})).source.id).toBe(movie.source.id);
   expect((await readMovie({doc},movie.source.id,'Hindi',{readOnly:true})).source.id).toBe(movie.source.id);
  }
  expect(doc.mock.calls.flat()).toEqual(['collection_pipeline/king-india-opening','collection_pipeline/king-india-seats-0','collection_pipeline/king-india-seats','collection_pipeline/king-india-seats-2','collection_pipeline/king-india-opening-gross','collection_pipeline/king-india-pic','collection_pipeline/king-india-opening','collection_pipeline/king-india-seats-0','collection_pipeline/king-india-seats','collection_pipeline/king-india-seats-2','collection_pipeline/king-india-opening-gross','collection_pipeline/king-india-pic','collection_pipeline/king-overseas','collection_pipeline/king-overseas']);
 }finally{vi.unstubAllEnvs();}
});
