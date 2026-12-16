import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../api/tmdb.js';
import {tmdbArtworkRequest,MAX_TMDB_ARTWORK_BYTES} from '../shared/tmdbArtwork.js';

const png=Buffer.from([137,80,78,71,13,10,26,10,0]);
const response=()=>({setHeader:vi.fn(),status:vi.fn().mockReturnThis(),send:vi.fn(),json:vi.fn(),end:vi.fn()});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('public artwork delivery through the existing TMDB API',()=>{
 it('serves verified public artwork bytes without account or TMDB API credentials',async()=>{
  vi.stubEnv('TMDB_KEY','');vi.stubEnv('TMDB_API_KEY','');
  const fetch=vi.fn().mockResolvedValue(new Response(png,{headers:{'content-type':'image/png'}}));vi.stubGlobal('fetch',fetch);
  const res=response();await handler({method:'GET',query:{image:'/poster.jpg',size:'w780'}},res);
  expect(res.status).toHaveBeenCalledWith(200);expect(res.send).toHaveBeenCalledWith(png);
  expect(fetch).toHaveBeenCalledWith('https://image.tmdb.org/t/p/w780/poster.jpg',expect.objectContaining({redirect:'error'}));
  expect(res.setHeader).toHaveBeenCalledWith('Content-Type','image/png');
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control',expect.stringContaining('s-maxage=604800'));
 });
 it.each(['https://internal.example/secret','//evil.example/file.jpg','/../secret.jpg','/poster.svg','/a%2fb.jpg','/foo.jpg?url=https://evil.example',['/a.jpg','/b.jpg']])('never fetches caller-controlled hosts or paths (%s)',async image=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);const res=response();await handler({method:'GET',query:{image}},res);
  expect(res.status).toHaveBeenCalledWith(400);expect(fetch).not.toHaveBeenCalled();
 });
 it.each([{size:'original'},{size:['w780','w1280']},{endpoint:'/movie/1'}])('rejects unbounded sizes and ambiguous JSON/image requests (%s)',async query=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);const res=response();await handler({method:'GET',query:{image:'/a.jpg',...query}},res);
  expect(res.status).toHaveBeenCalledWith(400);expect(fetch).not.toHaveBeenCalled();
 });
 it('preserves non-read method restrictions',async()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);const res=response();await handler({method:'POST',query:{image:'/a.jpg'}},res);
  expect(res.status).toHaveBeenCalledWith(405);expect(fetch).not.toHaveBeenCalled();
 });
 it.each([['text/html',Buffer.from('<script>bad</script>')],['image/svg+xml',Buffer.from('<svg/>')],['image/png',Buffer.from('not a png')]])('rejects active content and invalid signatures (%s)',async(type,bytes)=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(bytes,{headers:{'content-type':type}})));
  const res=response();await handler({method:'GET',query:{image:'/a.png'}},res);
  expect(res.status).toHaveBeenCalledWith(502);expect(res.send).not.toHaveBeenCalled();
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control','no-store');
 });
 it('bounds the actual response stream even without Content-Length',async()=>{
  const cancel=vi.fn();const stream=new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(MAX_TMDB_ARTWORK_BYTES+1));},cancel});
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(stream,{headers:{'content-type':'image/png'}})));
  const res=response();await handler({method:'GET',query:{image:'/a.png'}},res);
  expect(cancel).toHaveBeenCalled();expect(res.status).toHaveBeenCalledWith(502);expect(res.send).not.toHaveBeenCalled();
 });
 it.each([404,429,503])('returns uncached recoverable upstream failures (%s)',async status=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(null,{status})));
  const res=response();await handler({method:'GET',query:{image:'/a.jpg'}},res);
  expect(res.status).toHaveBeenCalledWith(status===404?404:502);expect(res.setHeader).toHaveBeenCalledWith('Cache-Control','no-store');
 });
 it('does not follow redirects away from the fixed public CDN',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new TypeError('Redirect not allowed')));
  const res=response();await handler({method:'GET',query:{image:'/a.jpg'}},res);expect(res.status).toHaveBeenCalledWith(502);
 });
});
describe('artwork source normalization',()=>{
 it('normalizes legacy relative paths and old HTTP TMDB URLs without trusting other hosts',()=>{
  expect(tmdbArtworkRequest('/a.jpg')).toEqual({path:'/a.jpg',size:'w780'});
  expect(tmdbArtworkRequest('http://image.tmdb.org/t/p/original/a.jpg')).toEqual({path:'/a.jpg',size:'w780'});
  expect(tmdbArtworkRequest('https://image.tmdb.org/t/p/w1280/a.jpg')).toEqual({path:'/a.jpg',size:'w1280'});
  for(const value of ['https://image.tmdb.org.evil.example/t/p/w780/a.jpg','https://user@image.tmdb.org/t/p/w780/a.jpg','https://image.tmdb.org:444/t/p/w780/a.jpg','/folder/a.jpg','data:image/jpeg;base64,YQ=='])expect(tmdbArtworkRequest(value)).toBeNull();
 });
});

it('bounds media cache age without changing search caching', async () => {
 vi.stubEnv('TMDB_KEY','test');
 vi.stubGlobal('fetch',vi.fn(async()=>new Response('{}')));
 for(const [endpoint, expected] of [['/movie/1145110','s-maxage=300, must-revalidate'],['/movie/1145110/videos','s-maxage=300, must-revalidate'],['/search/movie','s-maxage=3600']]){
  const res=response();
  await handler({method:'GET',query:{endpoint,append_to_response:'credits,videos,images,changes'}},res);
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control',expect.stringContaining(expected));
 }
});
