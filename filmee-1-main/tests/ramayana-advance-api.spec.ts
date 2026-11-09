import savedRelease from '../server/box-office/ramayana-collections-snapshot.json' with {type:'json'};
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {ramayanaIndia} from '../server/box-office/ramayana-seed.js';
const mocks=vi.hoisted(()=>({db:{},isolated:{},refresh:vi.fn(),validation:vi.fn()}));
vi.mock('../server/box-office/store.js',()=>({database:()=>mocks.db}));
vi.mock('../server/box-office/ramayana-advance.js',()=>({refreshRamayanaAdvance:mocks.refresh}));
vi.mock('../server/box-office/manual-refresh.js',()=>({manualCollections:vi.fn(),readManualCollections:vi.fn(),validationStore:mocks.validation}));
vi.mock('../server/box-office/github-auth.js',()=>({verifyGitHubToken:async(token:string)=>token==='workflow-fixture'?{ref:'refs/heads/main',event_name:'schedule',workflow_ref:'vikramrathore0713/filmee-1-main1/.github/workflows/box-office-refresh.yml@refs/heads/main'}:false}));
import handler from '../api/box-office.js';
const response=()=>({setHeader:vi.fn(),status:vi.fn().mockReturnThis(),json:vi.fn()});
const request=(mode='import',token='workflow-fixture')=>({method:'POST',query:{language:'Hindi',target:'ramayana-inr',mode},headers:{authorization:`Bearer ${token}`}});
beforeEach(()=>{vi.useFakeTimers({toFake:['Date']});vi.setSystemTime('2026-10-19T00:00:00Z');vi.clearAllMocks();mocks.validation.mockReturnValue(mocks.isolated);mocks.refresh.mockResolvedValue({status:'not_due',movie:ramayanaIndia,nextCheckAt:'2026-10-20T01:30:00Z'});});
afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();});
it('requires the existing workflow authorization before any scheduled source work',async()=>{
 const res=response();await handler(request('import','not-authorized'),res);expect(res.status).toHaveBeenCalledWith(401);expect(mocks.refresh).not.toHaveBeenCalled();
});
it('accepts publisher data only from the authorized workflow and passes it to the parser path',async()=>{
 const sourceReport={format:'rss',body:'<?xml version="1.0"?><rss version="2.0"></rss>'},req={...request(),body:{sourceReport}},res=response();
 await handler(req,res);expect(res.status).toHaveBeenCalledWith(200);
 expect(mocks.refresh).toHaveBeenCalledWith(mocks.db,{sourceReport,force:true});
 const invalid=response();await handler({...request(),body:{sourceReport,extra:true}},invalid);expect(invalid.status).toHaveBeenCalledWith(400);
 const unauthorized=response();await handler({...request('import','not-authorized'),body:{sourceReport}},unauthorized);expect(unauthorized.status).toHaveBeenCalledWith(401);
});
it('imports only the fixed Hindi Ramayana target through the existing store',async()=>{
 const res=response();await handler(request(),res);expect(res.status).toHaveBeenCalledWith(200);expect(mocks.refresh).toHaveBeenCalledWith(mocks.db);
 expect(res.json.mock.calls[0][0]).toMatchObject({mode:'import',status:'not_due',preview:false,data:{movies:[{source:{id:'sacnilk-9986'},records:[]}]}});
});
it('keeps preview imports blocked and validation financial writes isolated',async()=>{
 vi.stubEnv('VERCEL_ENV','preview');const blocked=response();await handler(request(),blocked);expect(blocked.status).toHaveBeenCalledWith(403);expect(mocks.refresh).not.toHaveBeenCalled();
 const res=response();await handler(request('validate'),res);expect(mocks.refresh).toHaveBeenCalledWith(mocks.isolated);expect(res.json.mock.calls[0][0].preview).toBe(true);
});
it('rejects arbitrary target, language and batch choices without source work',async()=>{
 for(const query of [{target:'some-other-film'},{language:'Tamil'},{batch:'0'},{movie:'sacnilk-other'}]){
  const req=request(),res=response();await handler({...req,query:{...req.query,...query}},res);expect(res.status).toHaveBeenCalledWith(400);
 }
 expect(mocks.refresh).not.toHaveBeenCalled();
});

it('serves saved released figures without claiming a failed live workflow check succeeded',async()=>{
 vi.setSystemTime(Date.parse(savedRelease.source.lastSuccessfulFetch)+1000);
 mocks.refresh.mockResolvedValue({status:'failed',movie:ramayanaIndia,nextCheckAt:'2026-11-05T22:00:00Z',failure:{code:'collections_unavailable'}});
 const res=response();await handler(request(),res);
 expect(res.status).toHaveBeenCalledWith(503);const body=res.json.mock.calls[0][0];expect(body.status).toBe('failed');
 expect(body.data.movies[0]).toMatchObject({source:{advanceOnly:false},storage:'verified-snapshot',stale:true});
 expect(body.data.movies[0].records.find((row:any)=>row.scope==='cumulative')).toMatchObject({metric:'india_gross',amount:50.33});
});

it('includes verified saved audience reports in ordinary deployed GET responses',async()=>{
 vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON','');vi.setSystemTime('2026-11-10T02:00:00Z');
 const res=response();await handler({method:'GET',query:{language:'Hindi',movie:'sacnilk-9986',verify:'audience'},headers:{}},res);
 expect(res.status).toHaveBeenCalledWith(200);
 expect(res.json.mock.calls[0][0].movies[0].collectionInsights.find((i:any)=>i.date==='2026-11-09')).toMatchObject({tickets:3525693,shows:25516,savedReport:true});
});
