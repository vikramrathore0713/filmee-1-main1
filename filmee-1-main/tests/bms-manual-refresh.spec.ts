import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {manualRefresh,readManualRefresh} from '../server/bookmyshow/manual-refresh.js';
import {clearTrackerRead} from '../server/bookmyshow/tracker.js';
const now=new Date('2026-10-16T12:00:00Z');
function store(){const saved=new Map<string,any>();let chain=Promise.resolve();const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(saved.get(path))}),set:async(data:any)=>saved.set(path,structuredClone(data))}),runTransaction:(fn:any)=>{const task=chain.then(async()=>{const writes:any[]=[];const result=await fn({get:(ref:any)=>ref.get(),set:(ref:any,data:any)=>writes.push([ref.path,structuredClone(data)])});for(const [path,data]of writes)saved.set(path,data);return result;});chain=task.catch(()=>{});return task;}};
 const movie={movieId:'656908',eventId:'ET00451914',title:'Ramayana',posterPath:'/poster.jpg',releaseDate:'2026-11-05',upcoming:true,totalInterested:172000,dailyGain:3000,weeklyGain:14000,observedAt:now.toISOString()};
 saved.set('bookmyshow_tracker/current',{schemaVersion:1,countSource:'bookmyshow',gainSource:'filmsdiscourse',referenceUpdatedAt:now.toISOString(),preparedAt:now.toISOString(),sourceUpdatedAt:now.toISOString(),movies:[movie]});
 return{db,saved};}
beforeEach(()=>clearTrackerRead());afterEach(()=>vi.unstubAllEnvs());
const service=()=>({refreshTrackedMovie:vi.fn().mockResolvedValue({status:'available'})});
const publish=vi.fn(async()=>({referenceRefreshed:true}));
describe('explicit public BMS refresh',()=>{
 it('forces only the server-owned verified inventory through the existing pipeline and republishes reference gains',async()=>{
  const {db}=store(),s=service();const result=await manualRefresh(db,{clock:()=>now,serviceFactory:()=>s,publish});
  expect(result.status).toBe('refreshed');expect(result.data.movies[0].totalInterested).toBe(172000);expect(result.data.movies[0].dailyGain).toBe(3000);
  expect(s.refreshTrackedMovie.mock.calls.length).toBeGreaterThan(0);expect(s.refreshTrackedMovie.mock.calls.every(args=>args[3].force===true)).toBe(true);
  expect(result.retryAfter).toBe(120);
 });
 it('coalesces concurrent visitors and enforces a global cooldown after completion',async()=>{
  const {db}=store(),s=service();let finish!:()=>void;const blocked=new Promise<void>(r=>finish=r);let first=true;
  s.refreshTrackedMovie.mockImplementation(async()=>{if(first){first=false;await blocked;}return{status:'available'};});
  const work=manualRefresh(db,{clock:()=>now,serviceFactory:()=>s,publish});
  await vi.waitFor(()=>expect(s.refreshTrackedMovie).toHaveBeenCalled());
  const joined=await manualRefresh(db,{clock:()=>now,serviceFactory:()=>s,publish});expect(joined.status).toBe('running');const count=s.refreshTrackedMovie.mock.calls.length;
  const check=await readManualRefresh(db,now);expect(check.status).toBe('running');expect(s.refreshTrackedMovie.mock.calls.length).toBe(count);
  finish();await work;const after=s.refreshTrackedMovie.mock.calls.length;
  expect((await manualRefresh(db,{clock:()=>now,serviceFactory:()=>s,publish})).status).toBe('cooldown');expect(s.refreshTrackedMovie.mock.calls.length).toBe(after);
 });
 it('keeps verified saved figures on failures and distinguishes delayed reference gains from success',async()=>{
  const f=store();const result=await manualRefresh(f.db,{clock:()=>now,serviceFactory:service,publish:async()=>({referenceRefreshed:false})});expect(result.status).toBe('partial');expect(result.data.movies[0].totalInterested).toBe(172000);
  const other=store();const failed=await manualRefresh(other.db,{clock:()=>now,serviceFactory:service,publish:async()=>{throw Error('upstream failed');}});expect(failed.status).toBe('failed');expect(failed.retryAfter).toBe(30);expect(failed.data.movies[0].totalInterested).toBe(172000);
 });
 it('recovers an expired worker lease without exposing a private producer identity',async()=>{
  const {db,saved}=store();saved.set('bookmyshow_tracker/manual-refresh',{status:'running',token:'private-token',leaseUntil:new Date(+now-1000).toISOString(),nextAllowedAt:new Date(+now-1000).toISOString()});
  const check=await readManualRefresh(db,now);expect(check.status).toBe('failed');expect(JSON.stringify(check)).not.toContain('private-token');
  expect((await manualRefresh(db,{clock:()=>now,serviceFactory:service,publish})).status).toBe('refreshed');
 });
});

it('returns preview gains from its isolated store without publishing financial or BMS observations',async()=>{
 vi.stubEnv('VERCEL_ENV','preview');const {db,saved}=store();const original=structuredClone(saved.get('bookmyshow_tracker/current'));
 const result=await manualRefresh(db,{clock:()=>now,serviceFactory:({db:isolated}:any)=>({refreshTrackedMovie:vi.fn(async()=>{await isolated.doc('bookmyshow_interest_cache/probe').set({verified:true});return{status:'available'};})}),publish:async isolated=>{
  const ref=isolated.doc('bookmyshow_tracker/current'),data=(await ref.get()).data();data.movies[0].dailyGain=4000;await ref.set(data);return{referenceRefreshed:true};
 }});
 expect(result.status).toBe('refreshed');expect(result.preview).toBe(true);expect(result.data.movies[0].dailyGain).toBe(4000);expect(saved.get('bookmyshow_tracker/current')).toEqual(original);expect(saved.has('bookmyshow_interest_cache/probe')).toBe(false);
});

it('captures verified reference gains while BMS reads are busy and publishes them after the source budget is exhausted',async()=>{
 const {db,saved}=store(),at=new Date('2026-11-11T14:00:00Z');
 (db as any).collection=()=>({get:async()=>({docs:[...saved].filter(([p])=>p.startsWith('bookmyshow_interest_cache/')).map(([p,v])=>({id:p.split('/')[1],data:()=>v}))})});
 saved.set('bookmyshow_interest_cache/movie-1145110',{movie:{id:'1145110',title:'King',releaseDate:'2026-12-24',posterPath:null,updatedAt:at.toISOString()},listings:[{eventId:'ET00455480',sourceUrl:'https://in.bookmyshow.com/movies/chandigarh/king/ET00455480',publishedCount:'120K+',checkedAt:at.toISOString()}]});
 saved.delete('bookmyshow_tracker/current');
 let release!:()=>void;const blocked=new Promise<void>(r=>release=r);let exhausted=false;
 const fetcher=vi.fn(async(input:any)=>{if(exhausted)throw Error('BMS consumed the source budget');return new Response(readFileSync(new URL(`./fixtures/bms-tracker/2026-11-11-${String(input).includes('?film=')?'ET00455480':'list'}.html`,import.meta.url),'utf8'),{headers:{'content-type':'text/html'}});});
 const work=manualRefresh(db,{clock:()=>at,fetcher,serviceFactory:()=>({refreshTrackedMovie:async()=>{await blocked;return{status:'available'};}})});
 try{await vi.waitFor(()=>expect(fetcher.mock.calls.some(([url])=>String(url).endsWith('?film=ET00455480'))).toBe(true));}finally{exhausted=true;release();}
 const result=await work;
 expect(result.status).toBe('refreshed');expect(result.data.referenceUpdatedAt).toBe('2026-11-11T05:19:32.000Z');
 expect(result.data.movies.find((m:any)=>m.movieId==='1145110')).toMatchObject({totalInterested:120000,dailyGain:2000,weeklyGain:16000});
});
