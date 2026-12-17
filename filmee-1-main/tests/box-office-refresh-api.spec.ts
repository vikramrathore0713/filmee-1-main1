import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import overseas from '../server/box-office/boxoffy-snapshot.json';
const mocks=vi.hoisted(()=>({read:vi.fn(),all:vi.fn(),import:vi.fn(),validate:vi.fn(),retain:vi.fn(),manual:vi.fn(),overseas:vi.fn(),db:vi.fn(()=>({})),authorize:vi.fn()}));
vi.mock('../server/box-office/upcoming-source.js',async original=>({...await original(),fetchTrackedCatalog:mocks.validate}));
vi.mock('../server/box-office/catalog-store.js',()=>({readCatalog:mocks.read,readMovie:mocks.read,readAllReleases:mocks.all,ingestCatalog:mocks.import,matchedSource:vi.fn(),hydrateAdvanceReports:async(_db:any,movies:any)=>movies}));
vi.mock('../server/box-office/overseas-pipeline.js',()=>({collectOverseas:mocks.overseas,overseasJobId:()=>"overseas"}));
vi.mock('../server/box-office/store.js',()=>({database:mocks.db}));
vi.mock('../server/box-office/github-auth.js',()=>({verifyGitHubToken:mocks.authorize}));
vi.mock('@vercel/functions',()=>({waitUntil:mocks.retain}));
vi.mock('../server/box-office/manual-refresh.js',()=>({manualCollections:mocks.manual,readManualCollections:vi.fn()}));
const now='2026-10-14T13:00:00Z';
const movie=(time:string)=>({source:{id:'tracked',advanceBookingUrl:'https://www.sacnilk.com/livetracker/Tracked_2026_Advance-Booking-Live',releaseDate:'2026-10-16',advanceFetchedAt:time,lastSuccessfulFetch:time,sourceUpdatedAt:time},records:[{metric:'advance_booking_gross',amount:1,importedAt:time}],advanceReport:{sourceUrl:'https://www.sacnilk.com/quicknews/Tracked_2026_Overall_Advance_Booking_Report',importedAt:time,dataAsOf:time,summary:{gross:{value:1}},dates:[{showDate:'2026-10-16'}]},storage:'firestore',stale:false,refreshStatus:'hourly'});
const response=()=>{const res:any={setHeader:vi.fn(),status:vi.fn(),json:vi.fn()};res.status.mockReturnValue(res);return res;};
beforeEach(()=>{vi.resetModules();vi.clearAllMocks();vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(now);vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','test-configured');mocks.authorize.mockResolvedValue(false);});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
describe('prepared response and background import lifetime',()=>{
 it.each([
  ['production','refs/heads/preview/backend-reliability',undefined,true],
  ['preview','refs/heads/main',undefined,true],
  ['production','refs/heads/main','validate',true],
  ['production','refs/heads/main',undefined,false],
 ])('isolates overseas publication for environment %s and identity %s',async(environment,ref,mode,preview)=>{
  vi.stubEnv('VERCEL_ENV',String(environment));mocks.authorize.mockResolvedValue({ref,event_name:'workflow_dispatch'});mocks.overseas.mockResolvedValue({status:'refreshed',snapshot:{private:true}});
  const handler=(await import('../api/box-office.js')).default,res=response();
  await handler({method:'POST',query:{target:'overseas',...(mode?{mode}:{})},headers:{}},res);
  expect(mocks.overseas).toHaveBeenCalledWith(expect.anything(),{preview});expect(res.json.mock.calls[0][0]).not.toHaveProperty('snapshot');
 });
 it.each(['preview','production'])('serves overdue overseas data immediately and recovers only in production (%s)',async environment=>{
  vi.stubEnv('VERCEL_ENV',environment);vi.stubEnv('VERCEL','1');vi.setSystemTime('2026-10-19T13:00:00Z');
  const saved={...structuredClone(overseas),storage:'firestore'};
  mocks.all.mockResolvedValue({movies:[saved],storage:'firestore'});mocks.manual.mockResolvedValue({status:'refreshed',retryAfter:120});
  const handler=(await import('../api/box-office.js')).default,res=response();
  await handler({method:'GET',query:{language:'Advance',verify:environment},headers:{}},res);
  expect(res.status).toHaveBeenCalledWith(200);expect(res.json.mock.calls[0][0].movies[0]).toMatchObject({stale:true,lastCheckedAt:saved.overseasAdvance.fetchedAt});
  if(environment==='production'){
   expect(mocks.retain).toHaveBeenCalledOnce();await mocks.retain.mock.calls[0][0];
   expect(mocks.manual).toHaveBeenCalledWith(expect.anything(),{language:'Advance',movie:saved.source.id});
  }else{expect(mocks.retain).not.toHaveBeenCalled();expect(mocks.manual).not.toHaveBeenCalled();}
  expect(mocks.import).not.toHaveBeenCalled();
 });
 it('retains a stalled recovery after responding and coalesces concurrent overseas readers',async()=>{
  vi.stubEnv('VERCEL_ENV','production');vi.stubEnv('VERCEL','1');vi.setSystemTime('2026-10-26T11:30:00Z');
  const saved={...structuredClone(overseas),storage:'firestore'};mocks.read.mockResolvedValue(saved);mocks.all.mockResolvedValue(saved);
  let finish!:(value:any)=>void;mocks.manual.mockImplementation(()=>new Promise(resolve=>finish=resolve));
  const handler=(await import('../api/box-office.js')).default;
  const a=response(),b=response();
  await handler({method:'GET',query:{language:'Advance',movie:saved.source.id,verify:'a'}},a);
  await handler({method:'GET',query:{language:'Hindi',movie:saved.source.id,verify:'b'}},b);
  expect(a.status).toHaveBeenCalledWith(200);expect(b.status).toHaveBeenCalledWith(200);
  expect(mocks.manual).toHaveBeenCalledOnce();expect(mocks.retain).toHaveBeenCalledOnce();
  finish({status:'refreshed',retryAfter:120});await mocks.retain.mock.calls[0][0];
  await handler({method:'GET',query:{language:'Advance',movie:saved.source.id,verify:'c'}},response());
  expect(mocks.manual).toHaveBeenCalledOnce();
 });
 it('does not recover fresh overseas figures or artwork reads',async()=>{
  vi.stubEnv('VERCEL_ENV','production');vi.stubEnv('VERCEL','1');vi.setSystemTime('2026-10-26T11:30:00Z');
  const saved={...structuredClone(overseas),storage:'firestore'};saved.overseasAdvance.fetchedAt='2026-10-26T11:29:00Z';mocks.read.mockResolvedValue(saved);mocks.all.mockResolvedValue(saved);
  const handler=(await import('../api/box-office.js')).default;
  await handler({method:'GET',query:{language:'Advance',movie:saved.source.id,verify:'fresh'}},response());
  saved.overseasAdvance.fetchedAt='2026-10-25T00:00:00Z';
  await handler({method:'GET',query:{language:'Advance',movie:saved.source.id,artwork:'1',verify:'artwork'}},response());
  expect(mocks.manual).not.toHaveBeenCalled();expect(mocks.retain).not.toHaveBeenCalled();
 });
 it('serves stored preview data without starting a shared-database recovery',async()=>{
  vi.stubEnv('VERCEL_ENV','preview');mocks.read.mockResolvedValue(movie('2026-10-14T00:00:00Z'));
  const handler=(await import('../api/box-office.js')).default,res=response();
  await handler({method:'GET',query:{language:'Hindi',movie:'tracked',verify:'preview'},headers:{}},res);
  expect(res.status).toHaveBeenCalledWith(200);expect(mocks.retain).not.toHaveBeenCalled();expect(mocks.import).not.toHaveBeenCalled();
  expect(res.json.mock.calls[0][0].movies[0].stale).toBe(true);
 });
 it('rejects an invalid partition before reading storage or scraping sources',async()=>{
  mocks.authorize.mockResolvedValue({ref:'refs/heads/preview/box-office-resilience',event_name:'push'});
  const handler=(await import('../api/box-office.js')).default,res=response();
  await handler({method:'POST',query:{language:'Hindi',mode:'validate',batch:'3'},headers:{}},res);
  expect(res.status).toHaveBeenCalledWith(400);expect(mocks.validate).not.toHaveBeenCalled();expect(mocks.read).not.toHaveBeenCalled();
 });
 it('allows the named preview to validate sources without imports, recovery, or writes',async()=>{
  mocks.authorize.mockResolvedValue({ref:'refs/heads/preview/box-office-resilience',event_name:'push'});
  mocks.read.mockResolvedValue({movies:[movie(now)]});mocks.validate.mockResolvedValue({movies:[movie(now)]});
  const handler=(await import('../api/box-office.js')).default,res=response();
  await handler({method:'POST',query:{language:'Hindi',mode:'validate'},headers:{}},res);
  expect(res.status).toHaveBeenCalledWith(200);expect(res.json.mock.calls[0][0]).toMatchObject({mode:'validate',status:'complete',importedAt:null});
  expect(mocks.read).toHaveBeenCalledWith(expect.anything(),'Hindi',{readOnly:true});
  expect(mocks.import).not.toHaveBeenCalled();expect(mocks.retain).not.toHaveBeenCalled();
 });
 it.each(['refs/heads/preview/box-office-resilience','refs/heads/preview/box-office-identity'])('denies database publication from %s even when mode is forged',async(ref)=>{
  mocks.authorize.mockResolvedValue({ref,event_name:'workflow_dispatch'});
  const handler=(await import('../api/box-office.js')).default,res=response();
  await handler({method:'POST',query:{language:'Hindi',mode:'import',attempt:'3'},headers:{}},res);
  expect(res.status).toHaveBeenCalledWith(403);expect(mocks.import).not.toHaveBeenCalled();expect(mocks.validate).not.toHaveBeenCalled();
 });
 it('serves dated saved data without traffic-triggered recovery outside scheduled slots',async()=>{
  const saved=movie('2026-10-14T00:00:00Z');mocks.read.mockResolvedValue(saved);
  let finish!:(value:null)=>void;mocks.import.mockImplementation(()=>new Promise(resolve=>finish=resolve));
  const handler=(await import('../api/box-office.js')).default,res=response();
  await handler({method:'GET',query:{language:'Hindi',movie:'tracked',verify:'cold'}},res);
  expect(res.status).toHaveBeenCalledWith(200);expect(res.json).toHaveBeenCalledOnce();
  expect(res.json.mock.calls[0][0].movies[0].advanceReport).toEqual(saved.advanceReport);
  expect(res.json.mock.calls[0][0].movies[0].source.sourceUpdatedAt).toBe('2026-10-14T00:00:00Z');
  expect(mocks.retain).not.toHaveBeenCalled();expect(mocks.import).not.toHaveBeenCalled();
 });
 it('does not start background work for fresh data or a missing film',async()=>{
  mocks.read.mockResolvedValueOnce(movie(now)).mockResolvedValueOnce(null);
  const handler=(await import('../api/box-office.js')).default;
  await handler({method:'GET',query:{language:'Hindi',movie:'tracked',verify:'fresh'}},response());
  const missing=response();await handler({method:'GET',query:{language:'Hindi',movie:'missing',verify:'missing'}},missing);
  expect(missing.json.mock.calls[0][0].movies).toEqual([]);expect(mocks.retain).not.toHaveBeenCalled();expect(mocks.import).not.toHaveBeenCalled();
 });
 it('keeps explicit POST imports protected and cannot select a source URL through public query parameters',async()=>{
  const handler=(await import('../api/box-office.js')).default,res=response();
  await handler({method:'POST',query:{language:'Hindi',url:'https://example.com/private'},headers:{}},res);
  expect(res.status).toHaveBeenCalledWith(401);expect(mocks.import).not.toHaveBeenCalled();expect(mocks.retain).not.toHaveBeenCalled();
 });
});


it('serves artwork metadata without starting production financial recovery',async()=>{
 vi.stubEnv('VERCEL_ENV','production');const saved=movie('2026-10-14T00:00:00Z');saved.source.posterPath='/verified.jpg';saved.source.tmdbId=123;saved.source.filmeeMovieId='123';mocks.read.mockResolvedValue(saved);
 const handler=(await import('../api/box-office.js')).default,res=response();
 await handler({method:'GET',query:{language:'Hindi',movie:'tracked',artwork:'1',verify:'artwork'},headers:{}},res);
 expect(res.json.mock.calls[0][0]).toEqual({posterPath:'/verified.jpg',tmdbId:123,filmeeMovieId:'123'});
 expect(mocks.import).not.toHaveBeenCalled();expect(mocks.retain).not.toHaveBeenCalled();
});


it('serves cached All releases publicly without starting per-visitor imports and rejects an All import',async()=>{
 vi.stubEnv('VERCEL_ENV','production');mocks.all.mockResolvedValue({movies:[movie(now)],lastSuccessfulFetch:now});
 const handler=(await import('../api/box-office.js')).default,res=response();
 await handler({method:'GET',query:{language:'All'},headers:{}},res);
 expect(res.status).toHaveBeenCalledWith(200);expect(res.json.mock.calls[0][0].movies).toHaveLength(1);
 expect(mocks.all).toHaveBeenCalledOnce();expect(mocks.retain).not.toHaveBeenCalled();expect(mocks.import).not.toHaveBeenCalled();
 const denied=response();await handler({method:'POST',query:{language:'All'},headers:{}},denied);expect(denied.status).toHaveBeenCalledWith(400);
});

it('reads only unreleased active trackers for Advance while keeping private imports restricted',async()=>{
 const upcoming=movie(now),released={...movie(now),source:{...movie(now).source,id:'released',advanceOnly:false,releaseDate:'2026-10-01'},records:[{metric:'worldwide_gross',scope:'cumulative',language:'all',amount:5}]};
 mocks.all.mockResolvedValue({movies:[upcoming,released]});
 const handler=(await import('../api/box-office.js')).default,res=response();await handler({method:'GET',query:{language:'Advance'},headers:{}},res);
 expect(res.status).toHaveBeenCalledWith(200);expect(res.json.mock.calls[0][0].movies.map((item:any)=>item.source.id)).toEqual(['tracked']);expect(mocks.import).not.toHaveBeenCalled();
 const denied=response();await handler({method:'POST',query:{language:'Advance'},headers:{}},denied);expect(denied.status).toHaveBeenCalledWith(400);
});

it.each(['preview','production'])('recovers overdue Ramayana India independently only in %s',async environment=>{
 const {ramayanaIndia}=await import('../server/box-office/ramayana-seed.js');
 vi.stubEnv('VERCEL_ENV',environment);vi.stubEnv('VERCEL','1');vi.setSystemTime('2026-10-27T23:00:00Z');
 const saved={...structuredClone(ramayanaIndia),storage:'firestore',source:{...ramayanaIndia.source,advanceCheckAt:'2026-10-27T18:00:00Z',advanceCheckStatus:'validated'}};
 mocks.read.mockResolvedValue(saved);mocks.all.mockResolvedValue({movies:[saved],storage:'firestore'});mocks.manual.mockResolvedValue({status:'refreshed',retryAfter:120});
 const handler=(await import('../api/box-office.js')).default,res=response();
 await handler({method:'GET',query:{language:'Advance',verify:'india'}},res);
 expect(res.status).toHaveBeenCalledWith(200);
 if(environment==='production'){
  expect(mocks.retain).toHaveBeenCalledOnce();await mocks.retain.mock.calls[0][0];expect(mocks.manual).toHaveBeenCalledWith(expect.anything(),{language:'Advance',movie:'sacnilk-9986'});
 }else{expect(mocks.retain).not.toHaveBeenCalled();expect(mocks.manual).not.toHaveBeenCalled();}
 expect(mocks.import).not.toHaveBeenCalled();
});
it('does not start India financial recovery on artwork requests',async()=>{
 const {ramayanaIndia}=await import('../server/box-office/ramayana-seed.js');
 vi.stubEnv('VERCEL_ENV','production');vi.stubEnv('VERCEL','1');vi.setSystemTime('2026-10-27T23:00:00Z');
 mocks.read.mockResolvedValue({...structuredClone(ramayanaIndia),storage:'firestore'});
 const handler=(await import('../api/box-office.js')).default;
 await handler({method:'GET',query:{language:'Hindi',movie:'sacnilk-9986',artwork:'1',verify:'india-art'}},response());
 expect(mocks.manual).not.toHaveBeenCalled();expect(mocks.retain).not.toHaveBeenCalled();
});

it('recovers both saved King cards independently after a slow aggregate read',async()=>{
 vi.setSystemTime('2026-12-18T04:00:00Z');
 vi.stubEnv('VERCEL_ENV','preview');
 const {default:india}=await import('../server/box-office/king-india-snapshot.json');
 const {default:abroad}=await import('../server/box-office/king-snapshot.json');
 const pair=[india,abroad];
 mocks.all.mockImplementation(async(_db,{movie})=>movie
  ?{...pair.find(row=>row.source.id===movie),storage:'firestore'}
  :{movies:pair.map(row=>({...row,storage:'verified-snapshot',stale:true}))});
 const handler=(await import('../api/box-office.js')).default,res=response();
 await handler({method:'GET',query:{language:'Advance'}},res);
 expect(mocks.all).toHaveBeenCalledTimes(3);
 const {movies}=res.json.mock.calls[0][0];
 expect(movies.map(row=>row.storage)).toEqual(['firestore','firestore']);
 expect(JSON.stringify(movies)).not.toMatch(/sacnilk|boxoffy/i);
 expect(mocks.manual).not.toHaveBeenCalled();
});
