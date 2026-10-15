import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const metadata=vi.hoisted(()=>({fetch:vi.fn()}));
vi.mock('../services/tmdbService',()=>({fetchTMDB:metadata.fetch}));
import {loadImage,getReviewShareArtworkSources} from '../utils/reviewShareCard';
import {readArtworkDiagnostics} from '../utils/artworkDiagnostics';
import type {Review} from '../types';
const png=()=>new Response(new Uint8Array([137,80,78,71,13,10,26,10]),{headers:{'content-type':'image/png'}});
beforeEach(()=>{
 metadata.fetch.mockReset();
 vi.stubGlobal('Image',class{naturalWidth=600;naturalHeight=900;decoding='';src='';decode=vi.fn().mockResolvedValue(undefined);});
 Object.assign(URL,{createObjectURL:vi.fn(()=> 'blob:artwork'),revokeObjectURL:vi.fn()});
 (window as any).__filmeeArtworkDiagnostics.clear();
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
describe('review image network recovery',()=>{
 it('prefers a bounded same-origin source before contacting an external image domain',async()=>{
  const fetch=vi.fn().mockResolvedValue(png());vi.stubGlobal('fetch',fetch);
  const image=await loadImage('https://image.tmdb.org/t/p/original/poster.jpg',{tmdbArtwork:true});
  expect(image?.image.naturalWidth).toBe(600);expect(fetch).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0][0]).toBe('/api/tmdb?image=%2Fposter.jpg&size=w780');
  image?.release();expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:artwork');
 });
 it('recovers directly from the public CDN if Filmee artwork delivery is temporarily unavailable',async()=>{
  const fetch=vi.fn().mockRejectedValueOnce(new TypeError('Network unavailable')).mockResolvedValueOnce(png());vi.stubGlobal('fetch',fetch);
  expect(await loadImage('/poster.jpg',{tmdbArtwork:true})).not.toBeNull();
  expect(fetch.mock.calls[1][0]).toBe('https://image.tmdb.org/t/p/w780/poster.jpg');
  expect(readArtworkDiagnostics().events.map(e=>[e.route,e.result])).toEqual([['filmee','network'],['tmdb','loaded']]);
 });
 it('bounds decode failures as well as the network timeout',async()=>{
  vi.useFakeTimers();vi.stubGlobal('fetch',vi.fn().mockResolvedValue(png()));
  vi.stubGlobal('Image',class{decoding='';src='';decode=()=>new Promise(()=>{});});
  const result=loadImage('/local-poster.png');await vi.advanceTimersByTimeAsync(7001);
  expect(await result).toBeNull();expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:artwork');
  expect(readArtworkDiagnostics().events.at(-1)?.result).toBe('timeout');
 });
 it('never routes private uploads or arbitrary external hosts through the artwork endpoint',async()=>{
  const fetch=vi.fn().mockResolvedValue(png());vi.stubGlobal('fetch',fetch);
  await loadImage('https://photos.example.test/avatar.jpg',{tmdbArtwork:true});
  expect(fetch.mock.calls[0][0]).toBe('https://photos.example.test/avatar.jpg');
 });
 it('does not persist a failed metadata lookup as a successful cached result',async()=>{
  metadata.fetch.mockRejectedValueOnce(new Error('temporary failure')).mockResolvedValueOnce({posters:[{file_path:'/recovered.jpg',width:600,height:900}]});
  const review={movieId:'90000001',movieTitle:'Recovery'} as Review;
  expect((await getReviewShareArtworkSources(review)).portrait.metadataUnavailable).toBe(true);
  expect((await getReviewShareArtworkSources(review)).portrait.poster).toContain('/recovered.jpg');expect(metadata.fetch).toHaveBeenCalledTimes(2);
 });
 it('keeps diagnostics bounded and excludes URLs, accounts and request payloads',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('https://private.example/secret?token=private')));
  for(let i=0;i<110;i++)await loadImage('/local.jpg');
  const snapshot=readArtworkDiagnostics();expect(snapshot.events).toHaveLength(100);
  expect(JSON.stringify(snapshot)).not.toContain('private');expect(JSON.stringify(snapshot)).not.toContain('local.jpg');
 });
});
