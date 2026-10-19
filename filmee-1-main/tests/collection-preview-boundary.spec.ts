import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({publish:vi.fn(),set:vi.fn(),transaction:vi.fn()}));
vi.mock('../server/bookmyshow/github-auth.js',()=>({validClaims:()=>true,validTrackerClaims:()=>true,verifyGitHubToken:async()=>true}));
vi.mock('../server/box-office/store.js',()=>({database:()=>({doc:(path:string)=>({path,get:async()=>({data:()=>({lastGood:true})}),set:mocks.set}),runTransaction:mocks.transaction})}));
vi.mock('../server/bookmyshow/tracker.js',()=>({trackerInventory:async()=>[],refreshTrackerMovie:vi.fn(),publishTracker:async(db:any)=>{
 await db.doc('bookmyshow_tracker/current').set({untrustedPreviewFigure:1});mocks.publish();return {status:'available',movies:1};
}}));
beforeEach(()=>{vi.resetModules();vi.clearAllMocks();});afterEach(()=>vi.unstubAllEnvs());
describe('BMS private preview publication boundary',()=>{
 it('stages authenticated preview publications without touching production documents',async()=>{
  vi.stubEnv('VERCEL_ENV','preview');const handler=(await import('../api/bookmyshow-refresh.js')).default;
  const response:any={setHeader:vi.fn(),status:vi.fn().mockReturnThis(),json:vi.fn()};
  await handler({method:'POST',query:{tracker:'1'},headers:{authorization:'Bearer fixture'}},response);
  expect(response.status).toHaveBeenCalledWith(200);expect(mocks.publish).toHaveBeenCalledOnce();expect(mocks.set).not.toHaveBeenCalled();expect(mocks.transaction).not.toHaveBeenCalled();
 });
});
