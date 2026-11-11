import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {parseTrackerSource,parseTrackerHistory,TRACKER_SOURCE} from '../server/bookmyshow/tracker-source.js';
import {saveBmsObservation,readBmsGains,comparableBmsGain} from '../server/bookmyshow/tracker-history.js';
import {publishedInterestCount} from '../utils/bookMyShow.js';
import {historicalGain,publishTracker,saveDailySnapshots,readTracker,clearTrackerRead} from '../server/bookmyshow/tracker.js';
import {rankTracker,trackerEligible,validateTracker,trackerRefreshBoundary,trackerNeedsRefresh,formatTrackerCheckTime} from '../utils/bmsTracker.js';
import {validTrackerClaims,validClaims} from '../server/bookmyshow/github-auth.js';
const now=new Date('2026-10-14T12:00:00Z'),clock=()=>now;
const fixture=(name:string)=>readFileSync(new URL(`./fixtures/bms-tracker/${name}.html`,import.meta.url),'utf8');
const source=parseTrackerSource(fixture('list'),now);
const movie=(overrides={})=>({movieId:'1003596',eventId:'ET00439706',title:'Avengers: Doomsday',posterPath:'/poster.jpg',releaseDate:'2026-12-16',upcoming:true,totalInterested:383000,dailyGain:2000,weeklyGain:16000,observedAt:source.updatedAt,...overrides});
const payload=(movies=[movie()])=>({schemaVersion:1,countSource:'bookmyshow',gainSource:'filmsdiscourse',referenceUpdatedAt:source.updatedAt,preparedAt:now.toISOString(),sourceUpdatedAt:source.updatedAt,movies,windowDays:120});
function store(){const saved=new Map<string,any>();let chain=Promise.resolve();const db={doc:(path:string)=>({path,get:vi.fn(async()=>({data:()=>saved.get(path)})),set:async(value:any,opts?:any)=>saved.set(path,opts?.merge?{...saved.get(path),...value}:value)}),collection:()=>({get:async()=>({docs:[...saved].filter(([p])=>p.startsWith('bookmyshow_interest_cache/')).map(([p,v])=>({id:p.split('/')[1],data:()=>v}))})}),runTransaction:(fn:any)=>{const task=chain.then(()=>fn({get:(ref:any)=>ref.get(),set:(ref:any,value:any)=>saved.set(ref.path,value)}));chain=task.then(()=>undefined,()=>undefined);return task;}};return {db,saved};}
beforeEach(()=>clearTrackerRead());afterEach(()=>vi.unstubAllEnvs());
describe('source figures and real dated history',()=>{
 it('reads all nine published films, Indian counts and the actual source clock',()=>{expect(source.movies).toHaveLength(9);expect(source.updatedAt).toBe('2026-10-14T03:42:01.000Z');expect(source.movies[2]).toMatchObject({title:'Ramayana',totalInterested:161000,dailyGain:3000,weeklyGain:11000});});
 it.each([['ET00439706',2000,16000],['ET00451914',3000,11000],['ET00452121',0,1000]])('calculates %s gains from exact prior calendar days', (event,daily,weekly)=>{const history=parseTrackerHistory(fixture(String(event)),String(event));expect(historicalGain(history[0].count,history[0].period,history,1)).toBe(daily);expect(historicalGain(history[0].count,history[0].period,history,7)).toBe(weekly);});
 it('keeps absent history distinct from a recorded zero and ignores noncomparable days',()=>{expect(historicalGain(100,'2026-10-14',[{period:'2026-10-12',count:100}],1)).toBeNull();expect(historicalGain(100,'2026-10-14',[{period:'2026-10-13',count:100}],1)).toBe(0);});
 it('rejects wrong event histories, invalid clocks and invalid totals',()=>{expect(()=>parseTrackerHistory(fixture('ET00452121'),'ET00439706')).toThrow('identity');for(const html of [fixture('list').replace(source.updatedAt,'2025-10-14T03:42:01Z'),fixture('list').replace('3,83,000','invalid')])expect(()=>parseTrackerSource(html,now)).toThrow();});
 it('preserves snapshots across repeated/concurrent runs and appends source corrections',async()=>{const {db,saved}=store();const h=[{period:'2026-10-13',count:381000}];await Promise.all([saveDailySnapshots(db,'1003596','ET00439706',h,source.updatedAt,clock),saveDailySnapshots(db,'1003596','ET00439706',h,source.updatedAt,clock)]);await saveDailySnapshots(db,'1003596','ET00439706',[{...h[0],count:382000}],source.updatedAt,clock);const record=[...saved.values()][0];expect(saved.size).toBe(1);expect(record.observations.map((o:any)=>o.count)).toEqual([381000,382000]);expect(record.timezone).toBe('Asia/Kolkata');});
 it('publishes independent BMS totals with reported reference gains verified against reference history',async()=>{
  const {db,saved}=store();const listing={eventId:'ET00439706',sourceUrl:'https://in.bookmyshow.com/movies/chandigarh/avengers-doomsday/ET00439706',publishedCount:'384K+',checkedAt:now.toISOString()};
  saved.set('bookmyshow_interest_cache/movie-1003596',{movie:{id:'1003596',title:'Avengers: Doomsday',posterPath:'/poster.jpg',releaseDate:'2026-12-16',updatedAt:now.toISOString()},listings:[listing]});
  for(const [days,count] of [[1,380000],[7,365000]])await saveBmsObservation(db,'1003596',{...listing,checkedAt:new Date(+now-days*86400000).toISOString()},count,clock);
  const fetcher=vi.fn(async(input:any)=>new Response(fixture(String(input).includes('?film=')?'ET00439706':'list'),{headers:{'content-type':'text/html'}}));
  const result=await publishTracker(db,{fetcher,clock});expect(result.movies).toBe(1);expect(result.referenceRefreshed).toBe(true);expect(saved.get('bookmyshow_tracker/current').movies[0]).toMatchObject({totalInterested:384000,dailyGain:2000,weeklyGain:16000,releaseDate:'2026-12-16'});expect(fetcher).toHaveBeenCalledTimes(2);
  saved.get('bookmyshow_interest_cache/movie-1003596').listings[0]={...listing,publishedCount:'386K+',checkedAt:new Date(+now+300000).toISOString()};
  const read=await readTracker(db,new Date(+now+300000));expect(read.movies[0]).toMatchObject({totalInterested:386000,dailyGain:2000,weeklyGain:16000});
  expect(read.sourceUpdatedAt).toBe(new Date(+now+300000).toISOString());
  await publishTracker(db,{fetcher:async()=>new Response('',{status:503}),clock});expect(saved.get('bookmyshow_tracker/current').movies[0].totalInterested).toBe(386000);
 });
 it('retains BMS totals but withholds reference gains when dated evidence is missing or belongs to another event',async()=>{
  const {db,saved}=store();
  saved.set('bookmyshow_interest_cache/movie-1003596',{movie:{id:'1003596',title:'Avengers: Doomsday',posterPath:'/poster.jpg',releaseDate:'2026-12-16',updatedAt:now.toISOString()},listings:[{eventId:'ET00439706',sourceUrl:'https://in.bookmyshow.com/movies/chandigarh/avengers-doomsday/ET00439706',publishedCount:'384K+',checkedAt:now.toISOString()}]});
  for(const history of [new Response('',{status:503}),new Response(fixture('ET00452121'),{headers:{'content-type':'text/html'}})]){
   const fetcher=async(input:any)=>String(input).includes('?film=')?history:new Response(fixture('list'),{headers:{'content-type':'text/html'}});
   const result=await publishTracker(db,{fetcher,clock});expect(result.referenceRefreshed).toBe(false);
   expect(saved.get('bookmyshow_tracker/current').movies[0]).toMatchObject({totalInterested:384000,dailyGain:null,weeklyGain:null});
  }
 });
 it('preserves real snapshots idempotently and never treats imported reference history as timed observations',async()=>{
  const {db,saved}=store(),listing={eventId:'ET00451914',publishedCount:'163K+',checkedAt:now.toISOString()};
  await Promise.all([saveBmsObservation(db,'656908',listing,163000,clock),saveBmsObservation(db,'656908',listing,163000,clock)]);
  expect(saved.size).toBe(1);expect([...saved.values()][0].observations).toHaveLength(1);
  expect(await readBmsGains(db,'656908',listing,163000)).toEqual({dailyGain:null,weeklyGain:null});
  const observedAt=new Date(+now-86400000).toISOString();expect(comparableBmsGain(163000,now.toISOString(),[{count:163000,observedAt}],1)).toBe(0);
  expect(comparableBmsGain(163000,now.toISOString(),[{count:162000,observedAt:new Date(+now-86400000+4*3600000).toISOString()}],1)).toBeNull();
  expect(comparableBmsGain(163000,now.toISOString(),[{count:162000,observedAt:new Date(+now-86400000+2*3600000).toISOString()}],1)).toBe(1000);
  expect(publishedInterestCount('163K+')).toBe(163000);expect(publishedInterestCount('92.9K+')).toBe(92900);expect(publishedInterestCount('1.2M+')).toBe(1200000);expect(publishedInterestCount('bad')).toBeNull();
 });
 it('preserves the last aggregate if the source fails or regresses its update clock',async()=>{const {db,saved}=store();saved.set('bookmyshow_tracker/current',payload());await expect(publishTracker(db,{clock,fetcher:async()=>new Response('',{status:503})})).rejects.toThrow();expect(saved.get('bookmyshow_tracker/current')).toEqual(payload());});
});
describe('eligibility and ranking',()=>{
 it('includes today and day 120, excludes past/day121 and includes explicitly upcoming TBA',()=>{for(const date of ['2026-10-14','2027-02-11',null])expect(trackerEligible(movie({releaseDate:date}),120,now)).toBe(true);for(const date of ['2026-10-13','2027-02-12','2026-02-30'])expect(trackerEligible(movie({releaseDate:date}),120,now)).toBe(false);expect(trackerEligible(movie({releaseDate:null,upcoming:false}),120,now)).toBe(false);});
 it('orders all three modes independently, returns five and keeps unknown gains below true zero',()=>{const rows=[movie({movieId:'1',dailyGain:3000,weeklyGain:11000,totalInterested:161000}),movie({movieId:'2',dailyGain:2000,weeklyGain:16000}),movie({movieId:'3',dailyGain:0,weeklyGain:1000,totalInterested:207000}),movie({movieId:'4',dailyGain:0,weeklyGain:1000,totalInterested:151000}),movie({movieId:'5',dailyGain:null,weeklyGain:null,totalInterested:999999}),movie({movieId:'6',dailyGain:200,weeklyGain:1200,totalInterested:92900})];expect(rankTracker(rows,'daily','',120,now).map(m=>m.movieId)).toEqual(['1','2','6','3','4']);expect(rankTracker(rows,'weekly','',120,now).map(m=>m.movieId)).toEqual(['2','1','6','3','4']);expect(rankTracker(rows,'total','',120,now).map(m=>m.movieId)).toEqual(['5','2','3','1','4']);});
 it('breaks ties with total then release date and sorts seven-day increases rather than percentages',()=>{const rows=[movie({movieId:'3',releaseDate:'2026-12-18'}),movie({movieId:'2',releaseDate:'2026-12-17'}),movie({movieId:'1',totalInterested:400000,weeklyGain:15000})];expect(rankTracker(rows,'daily','',120,now).map(m=>m.movieId)).toEqual(['1','2','3']);expect(rankTracker(rows,'weekly','',120,now).map(m=>m.movieId)).toEqual(['2','3','1']);});
 it('uses configurable release windows and filters before selecting five',()=>{expect(rankTracker([movie()],'total','',30,now)).toHaveLength(0);expect(rankTracker([movie()],'total','avengers',120,now)).toHaveLength(1);expect(rankTracker([movie()],'total','King',120,now)).toHaveLength(0);});
});
describe('prepared public reads and schedule security',()=>{
 it('recovers missed periods without rescraping current counts and ignores out-of-window films',()=>{
  const fresh=payload([movie({observedAt:now.toISOString()})]);expect(trackerNeedsRefresh(fresh,now)).toBe(false);
  expect(trackerNeedsRefresh({...fresh,preparedAt:'2026-10-13T12:00:00Z'},now)).toBe(true);
  expect(trackerNeedsRefresh(payload([movie({observedAt:'2026-10-13T16:00:00Z'})]),now)).toBe(true);
  expect(trackerNeedsRefresh({...fresh,movies:[...fresh.movies,movie({movieId:'2',releaseDate:'2027-05-01',observedAt:'2026-10-13T16:00:00Z'})]},now)).toBe(false);
  expect(trackerNeedsRefresh(null,now)).toBe(true);
  for(const month of ['01','07'])expect(formatTrackerCheckTime(`2026-${month}-14T15:00:00Z`)).toMatch(/8:30 pm IST/i);
 });
 it('clears recovered per-period failures without reverting a newer published observation',async()=>{
  const {db,saved}=store();const observedAt=now.toISOString();
  saved.set('bookmyshow_tracker/current',{...payload([movie({observedAt,totalInterested:172000})]),countSource:'bookmyshow',gainSource:'filmsdiscourse',referenceUpdatedAt:source.updatedAt,lastFailure:true});
  saved.set('bookmyshow_interest_cache/movie-1003596',{listings:[{eventId:'ET00439706',sourceUrl:'https://in.bookmyshow.com/movies/chandigarh/avengers-doomsday/ET00439706',publishedCount:'169K+',checkedAt:new Date(+now-60000).toISOString()}]});
  const read=await readTracker(db,now);expect(read.movies[0].totalInterested).toBe(172000);expect(read.lastFailure).toBe(false);expect(read.status).toBe('available');expect(read.sourceUpdatedAt).toBe(observedAt);
 });
 it('reads prepared/cache documents once, shares concurrent reads and performs no source requests',async()=>{const {db,saved}=store();saved.set('bookmyshow_tracker/current',payload());const spy=vi.spyOn(db,'doc');await Promise.all([readTracker(db,now),readTracker(db,now)]);await readTracker(db,now);expect(spy).toHaveBeenCalledTimes(2);expect(spy).toHaveBeenCalledWith('bookmyshow_tracker/current');});
 it('rejects expired counts and malformed data, and labels delayed updates stale',()=>{expect(validateTracker(payload(),new Date('2026-10-17T12:00:00Z'))).toBeNull();expect(validateTracker(payload([movie({totalInterested:-1})]),now)?.movies).toHaveLength(0);expect(validateTracker({...payload(),lastFailure:true},now)?.status).toBe('stale');});
 it('uses UTC in winter and summer, and validates only the exact tracker workflow identity',()=>{for(const month of ['01','07']){expect(trackerRefreshBoundary(new Date(`2026-${month}-14T21:59:59Z`)).toISOString()).toBe(`2026-${month}-14T10:00:00.000Z`);expect(trackerRefreshBoundary(new Date(`2026-${month}-14T22:00:00Z`)).getUTCHours()).toBe(22);}const at=Math.floor(+now/1000),ref='refs/heads/main',repo='vikramrathore0713/filmee-1-main1';const claims={iss:'https://token.actions.githubusercontent.com',aud:'filmee-bms-tracker',repository:repo,ref,workflow_ref:`${repo}/.github/workflows/bms-tracker-refresh.yml@${ref}`,event_name:'schedule',iat:at,nbf:at,exp:at+300};expect(validTrackerClaims(claims,at)).toBe(true);expect(validTrackerClaims({...claims,workflow_ref:`${repo}/.github/workflows/bookmyshow-refresh.yml@${ref}`},at)).toBe(true);expect(validClaims(claims,at)).toBe(false);for(const change of [{aud:'filmee-bookmyshow'},{repository:'other/repo'},{workflow_ref:'another'},{ref:'refs/heads/other'},{event_name:'pull_request'},{exp:at-1}])expect(validTrackerClaims({...claims,...change},at)).toBe(false);const workflow=readFileSync(new URL('../../.github/workflows/bookmyshow-refresh.yml',import.meta.url),'utf8');expect(workflow).toContain("cron: '0 10 * * *'");});
});

describe('reference display contract and independent BMS counts',()=>{
 function seeded(){
  const state=store(),listing={eventId:'ET00439706',sourceUrl:'https://in.bookmyshow.com/movies/chandigarh/avengers-doomsday/ET00439706',publishedCount:'384K+',checkedAt:now.toISOString()};
  state.saved.set('bookmyshow_interest_cache/movie-1003596',{movie:{id:'1003596',title:'Avengers: Doomsday',posterPath:'/poster.jpg',releaseDate:'2026-12-16',updatedAt:now.toISOString()},listings:[listing]});return {...state,listing};
 }
 const referenceFetch=(history=fixture('ET00439706'),list=fixture('list'))=>vi.fn(async(input:any)=>new Response(String(input).includes('?film=')?history:list,{headers:{'content-type':'text/html'}}));
 it('keeps exact reference gains independent when rounded BMS snapshots imply different deltas',async()=>{
  const {db,saved,listing}=seeded();await saveBmsObservation(db,'1003596',{...listing,checkedAt:new Date(+now-86400000).toISOString()},370000,clock);
  await publishTracker(db,{clock,fetcher:referenceFetch()});const data=saved.get('bookmyshow_tracker/current');
  expect(data).toMatchObject({countSource:'bookmyshow',gainSource:'filmsdiscourse',referenceUpdatedAt:source.updatedAt});
  expect(data.movies[0]).toMatchObject({totalInterested:384000,publishedCount:'384K+',dailyGain:2000,weeklyGain:16000});expect(data.movies[0].gainApproximate).toBeUndefined();
  expect(saved.get('bookmyshow_daily_snapshots/1003596_ET00439706_2026-10-14').origin).toBe(TRACKER_SOURCE);
  expect([...saved.values()].some(record=>record.origin==='bookmyshow')).toBe(true);
 });
 it('withholds an inconsistent period without discarding the other verified period or BMS total',async()=>{
  const {db,saved}=seeded(),list=fixture('list').replace('Since previous day <b>2000</b>','Since previous day <b>9000</b>');
  const result=await publishTracker(db,{clock,fetcher:referenceFetch(fixture('ET00439706'),list)});
  expect(result.referenceRefreshed).toBe(false);expect(saved.get('bookmyshow_tracker/current').movies[0]).toMatchObject({totalInterested:384000,dailyGain:null,weeklyGain:16000});
 });
 it('rejects a reference history revision that disagrees with its own leaderboard count',async()=>{
  const {db,saved}=seeded(),history=fixture('ET00439706').replace('383000','384000');
  const result=await publishTracker(db,{clock,fetcher:referenceFetch(history)});expect(result.referenceRefreshed).toBe(false);expect(saved.get('bookmyshow_tracker/current').movies[0]).toMatchObject({totalInterested:384000,dailyGain:null,weeklyGain:null});
 });
 it('retains recent verified reference gains during an outage without resetting their source clock',async()=>{
  const {db,saved}=seeded();await publishTracker(db,{clock,fetcher:referenceFetch()});
  const result=await publishTracker(db,{clock,fetcher:async()=>new Response('',{status:503})});expect(result.referenceRefreshed).toBe(false);
  expect(saved.get('bookmyshow_tracker/current')).toMatchObject({gainSource:'filmsdiscourse',referenceUpdatedAt:source.updatedAt});expect((await readTracker(db,now)).movies[0]).toMatchObject({totalInterested:384000,dailyGain:2000,weeklyGain:16000});
 });
 it('keeps a newer verified reference revision when a cached older page is returned',async()=>{
  const {db,saved}=seeded(),referenceUpdatedAt='2026-10-14T04:00:00.000Z';
  saved.set('bookmyshow_tracker/current',{...payload([movie({dailyGain:2500,weeklyGain:16500})]),referenceUpdatedAt});
  const fetcher=referenceFetch();const result=await publishTracker(db,{clock,fetcher});
  expect(result.referenceRefreshed).toBe(false);expect(fetcher).toHaveBeenCalledTimes(1);
  expect(saved.get('bookmyshow_tracker/current')).toMatchObject({referenceUpdatedAt,movies:[{totalInterested:384000,dailyGain:2500,weeklyGain:16500}]});
 });
 it('does not overwrite a newer reference revision published by a concurrent refresh',async()=>{
  const {db,saved}=seeded(),fetcher=referenceFetch();
  const raced=async(input:any)=>{const response=await fetcher(input);if(String(input).includes('?film='))saved.set('bookmyshow_tracker/current',{...payload(),referenceUpdatedAt:'2026-10-14T04:00:00.000Z'});return response;};
  await expect(publishTracker(db,{clock,fetcher:raced})).rejects.toThrow('tracker_reference_older_revision');
  expect(saved.get('bookmyshow_tracker/current').referenceUpdatedAt).toBe('2026-10-14T04:00:00.000Z');
 });
 it.each(['bookmyshow','missing-clock','future-clock','expired'])('never relabels %s data as current reference gains after an outage',async kind=>{
  const {db,saved}=seeded();saved.set('bookmyshow_tracker/current',{...payload(),gainSource:kind==='bookmyshow'?'bookmyshow':'filmsdiscourse',referenceUpdatedAt:kind==='missing-clock'?undefined:kind==='future-clock'?new Date(+now+3600000).toISOString():kind==='expired'?new Date(+now-2*86400000).toISOString():source.updatedAt});
  await publishTracker(db,{clock,fetcher:async()=>new Response('',{status:503})});
  expect(saved.get('bookmyshow_tracker/current').movies[0]).toMatchObject({totalInterested:384000,dailyGain:null,weeklyGain:null});
 });
 it.each([false,true])('expires reference gains even if the BMS cache is older or absent: %s',async absent=>{
  const {db,saved,listing}=seeded();saved.set('bookmyshow_tracker/current',{...payload(),referenceUpdatedAt:new Date(+now-2*86400000).toISOString()});
  if(absent)saved.delete('bookmyshow_interest_cache/movie-1003596');else saved.get('bookmyshow_interest_cache/movie-1003596').listings=[{...listing,checkedAt:'2026-10-14T02:00:00Z'}];
  const read=await readTracker(db,now);expect(read.movies[0]).toMatchObject({totalInterested:383000,dailyGain:null,weeklyGain:null});
 });
 it('expires the reference at the age limit even on a warm public-read cache',async()=>{
  const {db,saved}=seeded();saved.set('bookmyshow_tracker/current',{...payload(),referenceUpdatedAt:new Date(+now-2*86400000+1000).toISOString()});
  expect((await readTracker(db,now)).movies[0].dailyGain).toBe(2000);
  expect((await readTracker(db,new Date(+now+1000))).movies[0]).toMatchObject({totalInterested:384000,dailyGain:null,weeklyGain:null});
 });
 it('restores the captured 21 October gains while keeping the newer independent Ramayana BMS count',async()=>{
  const {db,saved}=store(),at=new Date('2026-10-21T12:00:00Z');
  saved.set('bookmyshow_interest_cache/movie-656908',{movie:{id:'656908',title:'Ramayana: Rise of a Legend',releaseDate:'2026-11-05',posterPath:'/poster.jpg',updatedAt:at.toISOString()},listings:[{eventId:'ET00451914',sourceUrl:'https://in.bookmyshow.com/movies/chandigarh/ramayana/ET00451914',publishedCount:'333K+',checkedAt:at.toISOString()}]});
  const result=await publishTracker(db,{clock:()=>at,fetcher:referenceFetch(fixture('2026-10-21-ET00451914'),fixture('2026-10-21-list'))});
  expect(result.referenceRefreshed).toBe(true);expect(saved.get('bookmyshow_tracker/current').movies[0]).toMatchObject({totalInterested:333000,publishedCount:'333K+',dailyGain:61000,weeklyGain:147000});
  expect((await readTracker(db,at)).movies[0]).toMatchObject({totalInterested:333000,dailyGain:61000,weeklyGain:147000});
 });
 it('publishes captured gains across concurrent batches, including genuine daily and weekly zeros',async()=>{
  const {db,saved}=store(),at=new Date('2026-10-21T12:00:00Z');
  const rows=[['1003596','ET00439706','402K+',3000,18000],['656908','ET00451914','333K+',61000,147000],['1235057','ET00384768','208K+',0,1000],['1475768','ET00452351','119K+',0,0],['1145110','ET00455480','94.6K+',400,1500],['1214368','ET00118953','28.8K+',100,600]] as const;
  for(const [id,eventId,publishedCount] of rows)saved.set(`bookmyshow_interest_cache/movie-${id}`,{movie:{id,title:eventId,releaseDate:null,posterPath:null,updatedAt:at.toISOString()},listings:[{eventId,sourceUrl:`https://in.bookmyshow.com/movies/chandigarh/verified/${eventId}`,publishedCount,checkedAt:at.toISOString()}]});
  const fetcher=vi.fn(async(input:any)=>new Response(fixture(`2026-10-21-${new URL(String(input)).searchParams.get('film') || 'list'}`),{headers:{'content-type':'text/html'}}));
  const result=await publishTracker(db,{clock:()=>at,fetcher});expect(result).toMatchObject({referenceRefreshed:true,movies:6,withDailyHistory:6,withWeeklyHistory:6});
  const read=await readTracker(db,at);
  for(const [movieId,,publishedCount,dailyGain,weeklyGain] of rows)expect(read.movies.find((m:any)=>m.movieId===movieId)).toMatchObject({publishedCount,totalInterested:publishedInterestCount(publishedCount),dailyGain,weeklyGain});
 });
});

it('imports the captured Nov 11 King gains from the reference independently of BMS totals',async()=>{
 const {db,saved}=store(),at=new Date('2026-11-11T14:00:00Z');
 saved.set('bookmyshow_interest_cache/movie-1145110',{movie:{id:'1145110',title:'King',releaseDate:'2026-12-24',posterPath:null,updatedAt:at.toISOString()},listings:[{eventId:'ET00455480',sourceUrl:'https://in.bookmyshow.com/movies/chandigarh/king/ET00455480',publishedCount:'120K+',checkedAt:at.toISOString()}]});
 await publishTracker(db,{clock:()=>at,fetcher:async(input:any)=>new Response(fixture(String(input).includes('?film=')?'2026-11-11-ET00455480':'2026-11-11-list'),{headers:{'content-type':'text/html'}})});
 expect((await readTracker(db,at)).movies.find((m:any)=>m.movieId==='1145110')).toMatchObject({totalInterested:120000,dailyGain:2000,weeklyGain:16000});
});
