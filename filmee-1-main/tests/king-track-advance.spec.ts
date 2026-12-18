import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {collectKingIndia,parseTrackKingIndia,readKingIndia} from '../server/box-office/king-india.js';
import prior from '../server/box-office/king-india-snapshot.json' with {type:'json'};

const url='https://tracktollywood.com/box-office-collection/king/';
const now='2026-12-18T16:00:00Z';
// Synthetic KING variant of the site's existing advance layout. Not live figures.
const html=readFileSync(new URL('./fixtures/box-office/tracktollywood-ramayana-2026-10-20.html',import.meta.url),'utf8')
 .replaceAll('ramayana-part-1','king').replaceAll('Ramayana: Part 1','King')
 .replaceAll('Nitesh Tiwari','Siddharth Anand')
 .replaceAll('2026-11-05','2026-12-24').replaceAll('2026-10-20','2026-12-18');

const dbWithPrior=()=>{
 const saved=new Map<string,any>([['collection_pipeline/king-india',{snapshot:prior}]]);
 const db={doc:(key:string)=>({key,get:async()=>({data:()=>saved.get(key)})}),
  runTransaction:async(fn:any)=>fn({get:(doc:any)=>doc.get(),set:(doc:any,data:any)=>saved.set(doc.key,data)})};
 return {db,saved};
};
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
it('keeps only provider-scoped opening-day totals and breakdowns',()=>{
 const data=parseTrackKingIndia(html,now);
 expect(data.records).toHaveLength(1);
 expect(data.source).toMatchObject({id:'india-king-1145110',advanceBookingUrl:url,sourceUpdatedAt:'2026-12-18T15:44:00.000Z'});
 expect(data.advanceReport).toMatchObject({showDate:'2026-12-24',blockedSeatAdjustments:false,summary:{gross:{value:3.75,withoutBlocked:null}}});
 expect(data.advanceReport.cities).toHaveLength(20);
 expect(data.advanceReport.states).toHaveLength(22);
 expect(data.advanceHeadline).toBeUndefined();
});
it('fails closed for the wrong scope or source revision',()=>{
 expect(()=>parseTrackKingIndia(html.replace('"headlineLabel":"India Advance"','"headlineLabel":"Worldwide"'),now)).toThrow();
 const data=parseTrackKingIndia(html,now);
 expect(()=>parseTrackKingIndia(html.replaceAll('21:14 IST','21:10 IST'),now,data)).toThrow(/revision regressed/);
});
it('never uses the previous provider for an unavailable or blocked source',async()=>{
 vi.useFakeTimers({toFake:['Date']});
 vi.setSystemTime(new Date(now));
 vi.stubEnv('KING_INDIA_ADVANCE_SOURCE','tracktollywood');
 const {db,saved}=dbWithPrior(),fetcher=vi.fn(async()=>new Response('',{status:403}));
 expect(await readKingIndia(db)).toMatchObject({records:[],advanceUnavailable:true});
 expect((await collectKingIndia(db,{fetcher})).status).toBe('failed');
 expect(fetcher).toHaveBeenCalledTimes(1);
 expect(fetcher.mock.calls[0][0]).toBe(url);
 expect(await readKingIndia(db)).toMatchObject({records:[],advanceUnavailable:true});
 expect(saved.get('collection_pipeline/king-india').snapshot).toEqual(prior);
});
