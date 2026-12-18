import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {visit,changes,inactivityMs,validVisit} from '../shared/personalVisit.js';
import {personalReports,syncVisit} from '../server/box-office/personal.js';
import {readAllReleases} from '../server/box-office/catalog-store.js';

const now=Date.parse('2026-12-18T18:00:00Z');
beforeEach(()=>{vi.stubEnv('PERSONAL_TRACKER_SECRET','test-only'.repeat(6));vi.spyOn(Date,'now').mockReturnValue(now);});
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});
async function king(){
  const m=structuredClone(await readAllReleases(null,{movie:'india-king-1145110'}));
  return {m,report:()=>personalReports(m,true).personalReports![0]};
}
describe('personal visit snapshots',()=>{
  it('keeps the last baseline across reloads, automatic updates and corrections',async()=>{
    const {report}=await king(),s=report();
    const initial=visit(null,s,now);
    expect(changes(initial)).toEqual([]);
    const next=visit(initial,s,now+inactivityMs);
    expect(changes(next)).toEqual([0,0,0,0]);
    const updated=visit(next,{...s,values:[s.values[0]*2,s.values[1]-100,null]},now+inactivityMs+100);
    expect(changes(updated)).toEqual([s.values[0],-100,null,100]);
    expect(visit(updated,{...s,at:s.at-1},now+inactivityMs+200)).toBeNull();
    expect(visit(updated,s,now+inactivityMs+250).previous).toEqual(s);
    expect(validVisit({...initial,latest:{...s,values:[null,null,null]}},now)).toBe(false);
  });
  it('separates markets, currencies, providers, blocked seats and periods',async()=>{
    const {m,report}=await king();
    const a=report(),b=personalReports(m,true).personalReports![1];
    expect(a.slot).not.toBe(b.slot);
    const first=visit(null,a,now);
    m.advanceReport.sourceUrl='different';
    expect(visit(first,report(),now+1).restarted).toBe(true);
    m.advanceReport.showDate='2026-12-25';
    expect(visit(first,report(),now+2).previous).toBeNull();
    const overseas=structuredClone(await readAllReleases(null,{movie:'overseas-king-1145110'}));
    const rows=personalReports(overseas,true).personalReports!;
    expect(rows[0].slot).not.toBe(rows[1].slot);
    overseas.overseasAdvance.regions[0].currency='GBP';
    expect(personalReports(overseas,true).personalReports![0].scope).not.toBe(rows[0].scope);
    expect(personalReports(m,false)).toEqual({});
    vi.stubEnv('PERSONAL_TRACKER_DISABLED','1');
    expect(personalReports(m,true)).toEqual({});
  });
  it('uses separate cumulative collection definitions and resets on changed cutoffs',()=>{
    const movie={source:{id:'film',sourceUpdatedAt:new Date(now).toISOString()},records:['india_net','india_gross'].map((metric,i)=>({metric,scope:'cumulative',language:'all',reportingCutoff:'2026-12-17',amount:i+4}))};
    const report=()=>personalReports(movie,true).personalReports![0];
    const s=report();
    expect(s.values).toEqual([5,4,null]);
    movie.records[0].reportingCutoff='2026-12-18';
    expect(report().scope).not.toBe(s.scope);
  });
  it('transfers only signed figures, scopes each read by token and limits writes',async()=>{
    const {m,report}=await king(),prior=report();
    const anonymous=visit(null,prior,now-inactivityMs);
    m.advanceReport.summary.gross.value+=1;
    const current=report();
    const docs=new Map<string,any>();
    const collection=(name:string)=>({doc:(id:string)=>({path:name+'/'+id,collection:(child:string)=>collection(name+'/'+id+'/'+child)})});
    const set=vi.fn((ref,data)=>docs.set(ref.path,data));
    const db={collection,runTransaction:fn=>fn({set,getAll:(user,deleted,ref)=>[
      {data:()=>({isSuspended:user.path==='users/banned'})},{exists:false},{data:()=>docs.get(ref.path)}]})};
    const request=async(uid,body)=>{
      const res={code:0,data:null,setHeader(){},status(n){this.code=n;return this;},json(data){this.data=data;},end(){}};
      await syncVisit({method:'POST',headers:{authorization:'Bearer '+uid},body},res,()=>db,async token=>({uid:token,email_verified:true}));
      return res;
    };
    expect((await request('',{current})).code).toBe(401);
    expect((await request('banned',{current})).code).toBe(403);
    expect((await request('a',{current:{...current,values:[9999,1,1]}})).code).toBe(400);
    const first=await request('a',{current,anonymous});
    expect(changes(first.data.visit)[0]).toBe(1);
    expect((await request('a',{current})).data).toEqual(first.data);
    expect(set).toHaveBeenCalledTimes(1);
    const forged={...anonymous,latest:{...prior,values:[100,20,10]}};
    expect((await request('b',{current,anonymous:forged,uid:'a'})).data.visit.previous).toBeNull();
    expect(docs.size).toBe(2);
  });
});
it('rejects a preview proof in production even when both use the same project',async()=>{
  vi.stubEnv('VERCEL_ENV','preview');
  const {report}=await king();
  const current=report();
  vi.stubEnv('VERCEL_ENV','production');
  const res={status:vi.fn().mockReturnThis(),setHeader:vi.fn(),end:vi.fn()};
  const db=vi.fn();
  await syncVisit({method:'POST',headers:{authorization:'Bearer test'},body:{current}},res,db,vi.fn());
  expect(res.status).toHaveBeenCalledWith(400);
  expect(db).not.toHaveBeenCalled();
});
