import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createInterestService} from '../server/bookmyshow/service.js';
import {sourceUrl,movie,html,renderedCatalogueFetch,now} from './helpers/bookmyshow';

const catalogue=`<a href="${sourceUrl}"><img alt="Jailer 2"></a>`;
const page=(value:string,status=200)=>new Response(value,{status,headers:{'Content-Type':'text/html'}});
const store=()=>{
 const saved=new Map<string,any>();
 return {saved,db:{doc:(path:string)=>({get:async()=>({data:()=>saved.get(path)}),set:async(value:any)=>{saved.set(path,value);}})}};
};
beforeEach(()=>vi.stubEnv('TMDB_API_KEY','test-key'));
afterEach(()=>vi.unstubAllEnvs());

describe('independent rendered source warming',()=>{
 it('persists only the requested source, reuses it across a cold start and refreshes after 7am',async()=>{
  const {db,saved}=store();let clock=now;
  const fetcher=vi.fn(renderedCatalogueFetch(async()=>page(catalogue)));
  const first=createInterestService({db,fetcher,clock:()=>clock});
  expect(await first.refreshSource(0)).toMatchObject({status:'available',source:0,count:1});
  expect([...saved.keys()]).toEqual(['bookmyshow_interest_cache/catalogue-source-0']);
  await createInterestService({db,fetcher,clock:()=>clock}).refreshSource(0);expect(fetcher).toHaveBeenCalledOnce();
  clock=new Date('2026-10-12T01:30:00Z');await first.refreshSource(0);expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('lets the authenticated warm retry a transient source failure while public reads back off',async()=>{
  const {db}=store();let denied=true;
  const fetcher=vi.fn(renderedCatalogueFetch(async()=>denied?page('Denied',503):page(catalogue)));
  const service=createInterestService({db,fetcher,clock:()=>now});
  await expect(service.refreshSource(0)).rejects.toThrow('extractor_http_503');
  await expect(service.catalogue()).rejects.toThrow('extractor_http_503');expect(fetcher).toHaveBeenCalledTimes(14);
  await expect(service.catalogue()).rejects.toThrow('extractor_http_503');expect(fetcher).toHaveBeenCalledTimes(14);
  denied=false;expect(await service.refreshSource(0)).toMatchObject({count:1});expect(fetcher).toHaveBeenCalledTimes(15);
  expect(await service.catalogue()).toHaveLength(1);
 });
 it('sees another server instance warm a source instead of retaining failed process memory',async()=>{
  const {db}=store();const denied=vi.fn(renderedCatalogueFetch(async()=>page('Denied',503)));
  const viewer=createInterestService({db,fetcher:denied,clock:()=>now});
  await expect(viewer.catalogue()).rejects.toThrow('extractor_http_503');
  const importer=createInterestService({db,fetcher:vi.fn(renderedCatalogueFetch(async()=>page(catalogue))),clock:()=>now});
  await importer.refreshSource(0);
  expect(await viewer.catalogue()).toHaveLength(1);expect(denied).toHaveBeenCalledTimes(14);
 });
 it('does not revive an old clipped aggregate after all rendered sources fail',async()=>{
  const {db,saved}=store();saved.set('bookmyshow_interest_cache/catalogue',{lookupVersion:6,checkedAt:now.toISOString(),listings:[{title:'Jailer 2',sourceUrl,eventId:'ET00518674'}]});
  const fetcher=vi.fn(renderedCatalogueFetch(async()=>page('Timeout',408)));
  await expect(createInterestService({db,fetcher,clock:()=>now}).catalogue()).rejects.toThrow('extractor_http_408');
 });
 it('recovers a failed movie during authenticated refresh and exposes it to an existing viewer',async()=>{
  const {db,saved}=store();let failMovie=true;
  const fetcher=vi.fn(renderedCatalogueFetch(async(url:URL|string)=>String(url).includes('themoviedb.org')?new Response(JSON.stringify(movie)):String(url).includes('/explore/')?page(catalogue):failMovie?page('Denied',503):page(html)));
  const viewer=createInterestService({db,fetcher,clock:()=>now});
  expect((await viewer('1234139')).status).toBe('unavailable');
  failMovie=false;const before=fetcher.mock.calls.length;expect((await viewer('1234139')).status).toBe('unavailable');expect(fetcher).toHaveBeenCalledTimes(before);
  const importer=createInterestService({db,fetcher,clock:()=>now});
  expect((await importer('1234139',{retryFailure:true})).status).toBe('available');
  expect((await viewer('1234139')).status).toBe('available');
  expect(saved.get('bookmyshow_interest_cache/movie-1234139').failed).toBe(false);
 });
 it('rejects out-of-range source indexes before requesting or writing anything',async()=>{
  const fetcher=vi.fn();const service=createInterestService({fetcher});
  for(const index of [-1,14,1.5,NaN])await expect(service.refreshSource(index)).rejects.toThrow('source_index_invalid');
  expect(fetcher).not.toHaveBeenCalled();
 });
});
