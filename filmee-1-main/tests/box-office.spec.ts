// @vitest-environment node
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import {validClaims,verifyGitHubToken} from '../server/box-office/github-auth.js';
import {describe,it,expect,vi} from 'vitest';
import {amountInCrore,discoverPilot,parsePilot,fetchPilot} from '../server/box-office/sacnilk.js';
import {applyImport,failureState,ingest} from '../server/box-office/store.js';
import {crore} from '../services/boxOfficeService';
import handler from '../api/box-office.js';
const html=readFileSync(new URL('./fixtures/box-office/sacnilk-pilot.html',import.meta.url),'utf8');
const url='https://www.sacnilk.com/movie/drishyam_3_hindi_2026';
const now='2026-10-08T01:43:20.161Z';const parsed=()=>parsePilot(html,url,now);
function memoryStore(seed:any={}) {
 let data=structuredClone(seed); const ref={};
 return {doc:()=>ref,read:()=>data,runTransaction:async(fn:any)=>fn({get:async()=>({data:()=>structuredClone(data)}),set:(_ref:any,d:any)=>{data=structuredClone(d);}})};
}
describe('authorized Sacnilk pilot ingestion',()=>{
 it('discovers the exact title from listing links; rejects ambiguity and another film',()=>{
  expect(discoverPilot(`<a href="/movie/drishyam_3_hindi_2026">Drishyam 3: The Conclusion (Bollywood)</a>`)).toBe(url);
  expect(()=>discoverPilot('<a href="/movie/drishyam_3">Drishyam 3</a>')).toThrow();
  expect(()=>parsePilot(html.replaceAll('Drishyam 3: The Conclusion','Drishyam 2'),url,now)).toThrow();
  expect(()=>parsePilot(html.replaceAll('2026-10-02','2025-10-02'),url,now)).toThrow();
 });
 it('imports four separate explicit totals and six Hindi daily net and gross rows',()=>{
  const p=parsed();expect(p.source.sourceMovieId).toBe('14121');expect(p.source.releaseDate).toBe('2026-10-02');
  expect(p.records.filter((r:any)=>r.scope==='cumulative').map((r:any)=>[r.metric,r.amount])).toEqual([['worldwide_gross',366.5],['india_net',232.5],['india_gross',279],['overseas_gross',87.5]]);
  expect(p.records.filter((r:any)=>r.scope==='daily' && r.metric==='india_net').map((r:any)=>r.amount)).toEqual([62,53.5,61,21,19.5,15.5]);
  expect(p.records.filter((r:any)=>r.scope==='daily' && r.metric==='india_gross')[0].amount).toBe(74.4);
  expect(p.records.every((r:any)=>r.status===null && r.currency==='INR' && r.unit==='crore')).toBe(true);
 });
 it('parses explicit crore units and trims only unnecessary display zeros',()=>{
  expect(amountInCrore('₹1,234.567 Cr')).toBe(1234.567);expect(crore(232.5)).toBe('₹232.5 cr');expect(crore(undefined)).toBe('Unavailable');expect(crore(0)).toBe('₹0 cr');expect(()=>amountInCrore('₹232.50')).toThrow();
 });
 it('leaves missing fields absent; detects unrecognized layouts',()=>{
  const p=parsePilot(html.replace('<div class="text-sm text-gray-600 mb-3">Overseas</div>','<div>Not reported</div>'),url,now);
  expect(p.records.some((r:any)=>r.metric==='overseas_gross')).toBe(false);
  expect(()=>parsePilot(html.replaceAll('₹','x'),url,now)).toThrow();
 });
 it('re-imports without duplicate identities or redundant history',()=>{
  const first=applyImport(null,parsed(),now);const second=applyImport(first,parsed(),now);expect(second.records).toEqual(first.records);expect(second.history).toEqual(first.history);
 });
 it('corrects the existing record and keeps bounded history',()=>{
  const first=applyImport(null,parsed(),now);const change=parsed();change.records[0].amount=367;
  const next=applyImport(first,change,now);expect(next.records.length).toBe(first.records.length);expect(next.records[0].amount).toBe(367);expect(next.history.at(-1)).toMatchObject({oldAmount:366.5,newAmount:367});
  expect(applyImport({...next,history:Array(60).fill(next.history[0])},change,now).history.length).toBe(50);
 });
 it('preserves previously valid values if an individual field disappears',()=>{
  const first=applyImport(null,parsed(),now);const p=parsed();p.records=p.records.filter((r:any)=>r.metric!=='overseas_gross');expect(applyImport(first,p,now).records.find((r:any)=>r.metric==='overseas_gross').amount).toBe(87.5);
 });
 it('records failure and exponential backoff without overwriting successful data',()=>{
  const first=applyImport(null,parsed(),now);const failed=failureState(first,now,'Source HTTP 503');expect(failed.records).toEqual(first.records);expect(failed.source).toEqual(first.source);expect(failed.nextAttemptAt).toBe('2026-10-08T01:58:20.161Z');expect(failed.lastFailure.message).toBe('Source HTTP 503');
 });
 it('holds a transaction lease, blocks overlapping imports, then updates once',async()=>{
  const db=memoryStore();let release:any;const pending=new Promise(r=>release=r);const fetcher=vi.fn(async()=>{await pending;return parsed();});
  const run=ingest(db,fetcher,async()=>({tmdbId:1269325}));await vi.waitFor(()=>expect(fetcher).toHaveBeenCalledOnce());await expect(ingest(db,fetcher,async()=>({}))).rejects.toThrow('locked');release();await run;expect(db.read().records.length).toBe(16);expect(db.read().lease).toBe(null);
 });
 it('retains successful data when the protected import fails',async()=>{
  const first=applyImport(null,parsed(),now);const db=memoryStore(first);await expect(ingest(db,async()=>{throw new Error('Source markup changed');},async()=>({}))).rejects.toThrow();expect(db.read().records).toEqual(first.records);expect(db.read().lastFailure).toBeTruthy();
 });
 it('uses bounded source retries',async()=>{
  const f=vi.fn(async()=>new Response('',{status:503}));await expect(fetchPilot(f)).rejects.toThrow('503');expect(f).toHaveBeenCalledTimes(2);
 });
 it('rejects unauthenticated writes and reads the verified backend snapshot',async()=>{
  const fetch=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response('',{status:503}));
  const response=()=>{const r:any={setHeader:vi.fn(),status:vi.fn(),json:vi.fn()};r.status.mockReturnValue(r);return r;};const r=response();await handler({method:'POST',headers:{}},r);expect(r.status).toHaveBeenCalledWith(401);
  const get=response();await handler({method:'GET',query:{movie:'sacnilk-drishyam-conclusion-2026'}},get);expect(get.json.mock.calls[0][0].movies[0].source.tmdbId).toBe(1269325);expect(get.json.mock.calls[0][0].movies[0].history).toBeUndefined();
  fetch.mockRestore();
 });
});

describe('free hourly scheduler authentication',()=>{
 const now=Math.floor(Date.now()/1000);
 const claims={iss:'https://token.actions.githubusercontent.com',aud:'filmee-box-office',repository:'vikramrathore0713/filmee-1-main1',ref:'refs/heads/main',workflow_ref:'vikramrathore0713/filmee-1-main1/.github/workflows/box-office-refresh.yml@refs/heads/main',event_name:'schedule',iat:now,nbf:now,exp:now+300};
 it('limits imports to our exact workflow, repository and approved refs',()=>{
  expect(validClaims(claims,now)).toBe(true);expect(validClaims({...claims,ref:'refs/pull/50/merge'},now)).toBe(false);expect(validClaims({...claims,repository:'other/repo'},now)).toBe(false);expect(validClaims({...claims,workflow_ref:'other-workflow'},now)).toBe(false);expect(validClaims({...claims,exp:now-1},now)).toBe(false);expect(validClaims({...claims,aud:'wrong'},now)).toBe(false);
 });
 it('permits the exact main publication and detail preview workflows while rejecting other branches and workflows',()=>{
  const ref='refs/heads/preview/box-office-detail-design';const preview={...claims,ref,workflow_ref:`${claims.repository}/.github/workflows/box-office-refresh.yml@${ref}`};
  expect(validClaims({...preview,event_name:'workflow_dispatch'},now)).toBe(true);
  expect(validClaims({...preview,event_name:'push'},now)).toBe(true);
  const ramayana='refs/heads/preview/ramayana-dual-source-day2-nov6',ramayanaPreview={...claims,ref:ramayana,workflow_ref:`${claims.repository}/.github/workflows/box-office-refresh.yml@${ramayana}`};
  expect(validClaims({...ramayanaPreview,event_name:'workflow_dispatch'},now)).toBe(true);
  expect(validClaims({...ramayanaPreview,event_name:'push'},now)).toBe(false);
  const totals='refs/heads/preview/ramayana-consistent-totals-nov6',totalsPreview={...claims,ref:totals,workflow_ref:`${claims.repository}/.github/workflows/box-office-refresh.yml@${totals}`};
  expect(validClaims({...totalsPreview,event_name:'workflow_dispatch'},now)).toBe(true);
  expect(validClaims({...totalsPreview,event_name:'push'},now)).toBe(false);
  expect(validClaims({...claims,event_name:'push'},now)).toBe(true);
  expect(validClaims({...preview,ref:'refs/heads/preview/unapproved',event_name:'push'},now)).toBe(false);
  expect(validClaims({...preview,workflow_ref:`${claims.repository}/.github/workflows/other.yml@${ref}`,event_name:'push'},now)).toBe(false);
 });
 it('verifies the JWT signature against issuer keys and rejects forged tokens',async()=>{
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});const jwk={...publicKey.export({format:'jwk'}),kid:'box-office-auth-test'};
  const header=Buffer.from(JSON.stringify({alg:'RS256',kid:jwk.kid})).toString('base64url');const payload=Buffer.from(JSON.stringify(claims)).toString('base64url');const unsigned=header+'.'+payload;const token=unsigned+'.'+sign('RSA-SHA256',Buffer.from(unsigned),privateKey).toString('base64url');
  const fetcher=vi.fn(async()=>new Response(JSON.stringify({keys:[jwk]}),{status:200}));expect(await verifyGitHubToken(token,fetcher)).toMatchObject({repository:claims.repository});expect(await verifyGitHubToken(unsigned+'.Zm9yZ2Vk',fetcher)).toBe(false);expect(await verifyGitHubToken('untrusted')).toBe(false);
 });
});

describe('explicit advance booking observations',()=>{
 it('preserves source precision, occupancy and only explicit final status',async()=>{
  const {parseAdvance}=await import('../server/box-office/advance.js');const source=parsed().source;
  const html=readFileSync(new URL('./fixtures/box-office/sacnilk-advance.html',import.meta.url),'utf8');
  const records=parseAdvance(html,'https://www.sacnilk.com/livetracker/drishyam_3_hindi_2026_Advance-Booking-Live',now,source);
  expect(records).toHaveLength(13);expect(records[1]).toMatchObject({amount:31.6460136,metric:'advance_booking_gross',unit:'crore',occupancyPercent:25,tickets:882211,shows:16125,status:'final',releaseDay:1,collectionDate:'2026-10-02'});expect(records[8].status).toBe(null);expect(records[8].sourceStatus).toContain('Open');expect(crore(records[1].amount)).toBe('₹31.6460136 cr');
  expect(()=>parseAdvance(html.replace('Drishyam 3: The Conclusion','Drishyam 2'),'https://www.sacnilk.com',now,source)).toThrow();
 });
 it('tracks occupancy corrections independently of monetary corrections',()=>{
  const initial=parsed();initial.records[0].occupancyPercent=10;const first=applyImport(null,initial,now);const changed=structuredClone(initial);changed.records[0].occupancyPercent=12;const next=applyImport(first,changed,now);expect(next.history.at(-1).changedFields.occupancyPercent).toEqual({before:10,after:12});expect(next.records.length).toBe(first.records.length);
 });
});
