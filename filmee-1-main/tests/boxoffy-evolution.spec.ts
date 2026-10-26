import {readFileSync} from 'node:fs';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {parseBoxoffy,fetchOverseas} from '../server/box-office/boxoffy.js';
import {validOverseasAdvance} from '../utils/overseasAdvance.js';

const feed=JSON.parse(readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-26.json',import.meta.url),'utf8'));
const page=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-26.html',import.meta.url),'utf8');
const checked=new Date('2026-10-26T11:30:00Z');
const indiaRelease={iso_3166_1:'IN',release_dates:[{type:3,release_date:'2026-11-05T00:00:00.000Z'}]};
const metadata={id:'656908',title:'Ramayana: Rise of a Legend',releaseDate:'2026-11-04',releaseDates:[indiaRelease]};
afterEach(()=>vi.unstubAllEnvs());

describe('Boxoffy source evolution',()=>{
 it('accepts the real changed primary TMDB date using its independently verified Indian theatrical release',()=>{
  const report=parseBoxoffy(feed,page,metadata,checked);
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions[0]).toMatchObject({tickets:323144,estimatedGross:3423339});
  expect(report.releaseDate).toBe('2026-11-05');
  expect(report.usScanAt).toBe('2026-10-26T02:25:42.375Z');
 });
 it.each(['missing','wrong-country','premiere-only','digital-only','wrong-year','wrong-film'])('still rejects unverified identity or release evidence: %s',kind=>{
  const changed=structuredClone(metadata);
  if(kind==='missing')changed.releaseDates=[];
  if(kind==='wrong-country')changed.releaseDates[0].iso_3166_1='US';
  if(kind==='premiere-only')changed.releaseDates[0].release_dates[0].type=1;
  if(kind==='digital-only')changed.releaseDates[0].release_dates[0].type=4;
  if(kind==='wrong-year')changed.releaseDate='2027-11-04';
  if(kind==='wrong-film')changed.id='12345';
  expect(()=>parseBoxoffy(feed,page,changed,checked)).toThrow();
 });
 it('fetches regional identity in the existing metadata request and preserves the source release identity',async()=>{
  vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');
  const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('themoviedb')?JSON.stringify({id:656908,title:metadata.title,release_date:metadata.releaseDate,release_dates:{results:metadata.releaseDates}}):String(url).endsWith('.json')?JSON.stringify(feed):page));
  const movie=await fetchOverseas([],fetcher,{clock:()=>checked});
  expect(movie.overseasAdvanceUnavailable).toBe(false);expect(movie.source.releaseDate).toBe('2026-11-05');
  expect(movie.overseasAdvance.regions[0]).toMatchObject({tickets:323144,estimatedGross:3423339});
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(fetcher.mock.calls.find(([url])=>String(url).includes('themoviedb'))?.[0]).toContain('append_to_response=release_dates');
 });
 it('discovers additional UK chains without a new hardcoded chain list',()=>{
  // Split the existing other-chain total into a newly published Odeon component.
  const changed=page.replace('othGone : 366','othGone : 266 , odeonGone : 100');
  expect(changed).not.toBe(page);
  const report=parseBoxoffy(feed,changed,metadata,checked),uk=report.regions.find(r=>r.id==='uk');
  expect(report.regions[0].estimatedGross).toBe(3423339);expect(uk.tickets).toBe(10844);
  expect(uk.note).toContain('100 odeon');expect(uk.dates.reduce((n,r)=>n+r.tickets,0)).toBe(7704);
  for(const invalid of ['101','-1','"100"','(()=>100)()'])expect(()=>parseBoxoffy(feed,changed.replace('odeonGone : 100',`odeonGone : ${invalid}`),metadata,checked)).toThrow();
 });
 it('reads a new market in a separate script and a renamed rendering function without executing annotations',()=>{
  const changed=page.replace('function tiles()', '</script><script>const AE={tickets:100,usd:1234,note:(()=>{globalThis.__boxoffyRan=true;})()};</script><script>function renderTotals()')
   .replace('tix : naTix +','tix : AE.tickets + naTix +').replace('usd : naUsd +','usd : AE.usd + naUsd +')
   .replace("[ 'Rest of world' , 0 , 0 ]","['United Arab Emirates',AE.tickets,AE.usd],[ 'Rest of world' , 0 , 0 ]");
  const report=parseBoxoffy(feed,changed,metadata,checked);
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions[0]).toMatchObject({tickets:323244,estimatedGross:3424573,countryCount:11});
  expect(report.regions.find(r=>r.id==='market-ae')).toMatchObject({tickets:100,estimatedGross:1234});
  expect((globalThis as any).__boxoffyRan).toBeUndefined();
 });
 it('keeps accepting a growing country table beyond the old 24-row ceiling',()=>{
  const codes=Array.from({length:30},(_,i)=>`X${String.fromCharCode(65+i%26)}${i<26?'A':'B'}`);
  const changed=page.replace('function tiles()',`${codes.map(code=>`const ${code}={tickets:1,usd:2};`).join('\n')}\nfunction tiles()`)
   .replace('tix : naTix +',`tix : ${codes.map(code=>`${code}.tickets`).join('+')} + naTix +`)
   .replace('usd : naUsd +',`usd : ${codes.map(code=>`${code}.usd`).join('+')} + naUsd +`)
   .replace("[ 'Rest of world' , 0 , 0 ]",`${codes.map(code=>`['Market ${code}',${code}.tickets,${code}.usd]`).join(',')},[ 'Rest of world' , 0 , 0 ]`);
  const report=parseBoxoffy(feed,changed,metadata,checked);
  expect(validOverseasAdvance(report)).toBe(true);expect(report.regions[0]).toMatchObject({tickets:323174,estimatedGross:3423399,countryCount:40});
 });
});
