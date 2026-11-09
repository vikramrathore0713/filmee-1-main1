import {withVerifiedRamayanaAudience} from '../server/box-office/ramayana-audience-fallback.js';
import audienceSnapshot from '../server/box-office/ramayana-audience-snapshot.json' with {type:'json'};
import {describe,it,expect} from 'vitest';
import {collectionView,selectObservations,annotateCollections} from '../utils/collectionModel.js';
import {reconcileCollections,parseTrackCollections,discoverCollectionMapping,fetchMappedCollections} from '../server/box-office/collection-providers.js';
import {parseCollectionHub} from '../server/box-office/collection-hub.js';
import {readFileSync} from 'node:fs';
const row=(day:number,amount:number,extra:any={})=>({id:`${day}`,movieId:'test',metric:'india_net',scope:'daily',territory:'India',currency:'INR',language:'all',collectionDate:`2026-11-0${day}`,reportingPeriod:`2026-11-0${day}`,releaseDay:day,amount,...extra});
const movie=(records:any[])=>({source:{id:'test',verifiedTitle:'Test',releaseDate:'2026-11-01',canonicalUrl:'https://www.sacnilk.com/movie/test'},records});
describe('comparable collection observations',()=>{
 it('accepts a later downward correction, using higher money only at equal financial times',()=>{const old=row(1,10,{financialUpdatedAt:'2026-11-02T10:00:00Z'}),next=row(1,8,{financialUpdatedAt:'2026-11-02T11:00:00Z'});expect(selectObservations([old,next])[0].amount).toBe(8);expect(selectObservations([next,{...next,amount:9}])[0].amount).toBe(9);});
 it('keeps currencies, territories, languages and cutoffs separate',()=>{const a=row(1,10);expect(selectObservations([a,{...a,language:'hindi'},{...a,currency:'USD'},{...a,territory:'overseas'},row(2,12)])).toHaveLength(5);});
 it('uses one language and excludes bookings from totals',()=>{const m=movie([row(1,10),row(1,6,{language:'hindi'}),row(2,20,{metric:'advance_booking_gross'})]);expect(collectionView(m).amount).toBe(10);expect(collectionView(m,'hindi').amount).toBe(6);expect(collectionView(m,'tamil').amount).toBeUndefined();});
 it('separates live days and does not present sparse data as a complete cumulative total',()=>{const m=movie([row(1,10),row(2,3,{coverage:'partial'})]);expect(collectionView(m)).toMatchObject({amount:13,coverage:'partial'});expect(collectionView(m).completed).toHaveLength(1);expect(collectionView(m).live).toHaveLength(1);expect(collectionView(movie([row(2,3)])).amount).toBeUndefined();});
 it('preserves a newer downward cumulative revision at the same cutoff',()=>{const m=movie([row(1,10,{financialUpdatedAt:'2026-11-02T10:00:00Z'}),row(1,8,{scope:'cumulative',collectionDate:null,reportingCutoff:'2026-11-01',financialUpdatedAt:'2026-11-02T11:00:00Z'})]);expect(collectionView(m).amount).toBe(8);});
 it('does not manufacture worldwide figures from unrelated markets',()=>{const m=movie([row(1,30,{metric:'worldwide_gross',territory:'worldwide',scope:'cumulative',collectionDate:null}),row(1,100,{metric:'india_gross'})]);expect(collectionView(m,'all','worldwide_gross').amount).toBe(30);});
 it('does not treat the release-day article timestamp as a financial revision',()=>expect(annotateCollections({...movie([row(1,10)]),source:{...movie([]).source,sourceUpdatedAt:'2026-11-01T00:00:00Z'}},'2026-11-02T00:00:00Z').records[0].financialUpdatedAt).toBeNull());
 it('rejects a contradictory provider and retains a valid single source',()=>{const valid=movie([row(1,8),row(1,10,{id:'gross',metric:'india_gross'})]),bad=movie([row(1,100),row(1,50,{id:'gross',metric:'india_gross'})]);expect(collectionView(reconcileCollections(valid,[bad,valid],'2026-11-02T00:00:00Z')).amount).toBe(8);});
 it('preserves previous verified data when no provider succeeds',()=>{const previous=movie([row(1,10)]);expect(reconcileCollections(previous,[],'2026-11-02')).toBe(previous);});
});
describe('reusable verified provider adapters',()=>{
 const at='2026-11-10T02:00:00Z',url='https://tracktollywood.com/box-office-collection/ramayana-part-1/';
 const track=readFileSync(new URL('./fixtures/box-office/track-collections-detail.html',import.meta.url),'utf8'),hub=readFileSync(new URL('./fixtures/box-office/sac-collections-hub.html',import.meta.url),'utf8');
 const previous={source:{id:'test',verifiedTitle:'Ramayana: Part 1',canonicalUrl:'https://www.sacnilk.com/movie/ramayana_part_1_2026',releaseDate:'2026-11-05',identityEvidence:{director:'Nitesh Tiwari'}},records:[]};
 it('imports date-scoped audience, region, format and collection observations from verified HTML',()=>{const parsed=parseTrackCollections(track,url,previous,at);expect(parsed.records).toHaveLength(7);expect(parsed.collectionInsights[1].tickets).toBeGreaterThan(0);expect(parsed.collectionInsights[1].breakdowns.some(b=>b.kind==='cities')).toBe(true);expect(parsed.records.at(-1).coverage).toBe('partial');expect(parsed.records[1].coverage).toBe('reported');});
 it('works for another verified film without Ramayana IDs or title rules',()=>{const body=track.replaceAll('Ramayana: Part 1','Another Film');const parsed=parseTrackCollections(body,url,{...previous,source:{...previous.source,verifiedTitle:'Another Film',id:'another'}},at);expect(parsed.records.every(r=>r.movieId==='another')).toBe(true);});
 it.each(['title','date','director'])('rejects a mismatched %s',field=>{const source={...previous.source,...(field==='title'?{verifiedTitle:'Other'}:field==='date'?{releaseDate:'2026-11-06'}:{identityEvidence:{director:'Other'}})};expect(()=>parseTrackCollections(track,url,{...previous,source},at)).toThrow();});
 it('reads the hub daily money and footfalls without mixing language values or bookings',()=>{const parsed=parseCollectionHub(hub,'https://www.sacnilk.com/big-release/ramayana_part_1_2026',{...previous,source:{...previous.source,verifiedTitle:'Ramayana'}},at);expect(collectionView(parsed).amount).toBe(346.35);expect(collectionView(parsed,'all','worldwide_gross').amount).toBe(663.9);expect(parsed.records.find(r=>r.metric==='india_net'&&r.language==='all').footfalls).toBe(2526000);expect(parsed.records[0].financialUpdatedAt).toBe('2026-11-09T19:59:00.000Z');});
 it('does not use an unverified discovery title as a mapping',async()=>{const source={...previous.source,verifiedTitle:'Undiscovered'};expect(await discoverCollectionMapping(source,async()=>new Response('<a href="https://tracktollywood.com/box-office-collection/other/"><h3>Different Film</h3></a>'),AbortSignal.timeout(1000))).toBeNull();});
});

it('never adds foreign currencies or regional figures into the India INR total',()=>{expect(collectionView(movie([row(1,10),row(1,500,{currency:'USD'}),row(1,100,{territory:'Karnataka'})])).amount).toBe(10);});
it('keeps a same-day report partial on the India calendar unless explicitly final',()=>{const live=annotateCollections(movie([row(1,10)]),'2026-11-01T10:00:00Z');expect(live.records[0].coverage).toBe('partial');expect(collectionView(live).completed).toHaveLength(0);const final=annotateCollections(movie([row(1,10,{status:'final'})]),'2026-11-01T10:00:00Z');expect(final.records[0].coverage).toBe('reported');});

it('can refresh a previously verified second provider when the primary is unavailable',async()=>{const body=readFileSync(new URL('./fixtures/box-office/track-collections-detail.html',import.meta.url),'utf8');const url='https://tracktollywood.com/box-office-collection/ramayana-part-1/';const old={source:{id:'ramayana',verifiedTitle:'Ramayana: Part 1',releaseDate:'2026-11-05',identityEvidence:{director:'Nitesh Tiwari'},trackCollectionUrl:url},records:[]};const next=await fetchMappedCollections(old,{fetcher:async()=>new Response(body),at:'2026-11-10T02:00:00Z'});expect(next.collectionInsights).toHaveLength(7);expect(collectionView(next,'all','india_gross').amount).toBeGreaterThan(400);});

it('retains verified audience insights during financial-only refreshes and accepts newer revisions',()=>{
 const insight={date:'2026-11-01',language:'all',tickets:123,financialUpdatedAt:'2026-11-02T10:00:00Z'};
 const old={...movie([row(1,10)]),collectionInsights:[insight]};
 const next=reconcileCollections(old,[movie([row(1,12)])],'2026-11-02T12:00:00Z');
 expect(next.collectionInsights).toEqual([insight]);
 const revised={...movie([row(1,12)]),collectionInsights:[{...insight,tickets:100,financialUpdatedAt:'2026-11-02T11:00:00Z'}]};
 expect(reconcileCollections(old,[revised],'2026-11-02T12:00:00Z').collectionInsights[0].tickets).toBe(100);
});

it('projects verified saved audience reports without claiming a live refresh or replacing newer data',()=>{
 const base:any={source:{id:'sacnilk-9986',canonicalUrl:audienceSnapshot.canonicalUrl,releaseDate:audienceSnapshot.releaseDate},records:[],lastCheckedAt:'2026-11-09T10:00:00Z',stale:true};
 const next=withVerifiedRamayanaAudience(base,Date.parse('2026-11-10T02:00:00Z'));
 expect(next.collectionInsights.find((i:any)=>i.date==='2026-11-09')).toMatchObject({tickets:3525693,shows:25516,averageTicketPrice:360,savedReport:true});
 expect(next.lastCheckedAt).toBe(base.lastCheckedAt);expect(next.stale).toBe(true);expect(next.records).toBe(base.records);
 const live={...next.collectionInsights.at(-1),tickets:1,financialUpdatedAt:'2026-11-10T01:00:00Z',savedReport:false};
 expect(withVerifiedRamayanaAudience({...base,collectionInsights:[live]},Date.parse('2026-11-10T02:00:00Z')).collectionInsights.find((i:any)=>i.date===live.date).tickets).toBe(1);
 expect(withVerifiedRamayanaAudience(base,Date.parse('2026-11-01T00:00:00Z'))).toBe(base);
 expect(withVerifiedRamayanaAudience({...base,source:{...base.source,releaseDate:'2027-11-05'}},Date.parse('2026-11-10T02:00:00Z')).collectionInsights).toBeUndefined();
});
