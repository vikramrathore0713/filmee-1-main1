import {readFileSync} from 'node:fs';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {parseBoxoffy,overseasMovie,fetchOverseas,attachOverseas,BOXOFFY_URL,OVERSEAS_ID} from '../server/box-office/boxoffy.js';
import {readCatalog,readMovie,readAllReleases,matchedSource,mergeCatalog} from '../server/box-office/catalog-store.js';
import {boxOfficeCatalogView} from '../utils/boxOfficeCatalogView.js';
import {latestOverseasAdvance,validOverseasAdvance,overseasMoney} from '../utils/overseasAdvance.js';
import {publicBoxOfficeData} from '../server/box-office/public-data.js';
import capture from '../server/box-office/boxoffy-snapshot.json';
import {refreshResult} from '../server/box-office/refresh-result.js';
const raw=JSON.parse(readFileSync(new URL('./fixtures/boxoffy/ramayana.json',import.meta.url),'utf8'));
const html=readFileSync(new URL('./fixtures/boxoffy/ramayana.html',import.meta.url),'utf8');
const worldwideHtml=readFileSync(new URL('./fixtures/boxoffy/ramayana-worldwide.html',import.meta.url),'utf8');
const expandedHtml=readFileSync(new URL('./fixtures/boxoffy/ramayana-uk-expanded.html',import.meta.url),'utf8');
const dataFieldsHtml=readFileSync(new URL('./fixtures/boxoffy/ramayana-data-fields.html',import.meta.url),'utf8');
const refreshedRaw=JSON.parse(readFileSync(new URL('./fixtures/boxoffy/ramayana-refreshed.json',import.meta.url),'utf8'));
const metadata={id:'656908',title:'Ramayana: Rise of a Legend',releaseDate:'2026-11-05',posterPath:'/poster.jpg'};
const at=new Date('2026-10-18T01:33:00Z');const data=()=>parseBoxoffy(structuredClone(raw),html,metadata,at);
const movie=()=>overseasMovie(metadata,data());
const chainRaw=JSON.parse(readFileSync(new URL('./fixtures/boxoffy/ramayana-chain-scopes.json',import.meta.url),'utf8'));
const chainHtml=readFileSync(new URL('./fixtures/boxoffy/ramayana-chain-scopes.html',import.meta.url),'utf8');
describe('independent national and chain-only UK observations',()=>{
 const checked=new Date('2026-10-19T13:10:00Z');
 it('accepts the captured national headline and reconciled Cineworld-only dates without inventing Showcase dates',()=>{
  const report=parseBoxoffy(chainRaw,chainHtml,metadata,checked),uk=report.regions.find(r=>r.id==='uk');
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions[0]).toMatchObject({tickets:44841,estimatedGross:841089});
  expect(uk).toMatchObject({tickets:5472,estimatedGross:73872,usdEquivalent:97903,datesScope:'Cineworld only · Includes blocked seats',countLabel:'Seats unavailable'});
  expect(uk.dates.reduce((n,row)=>n+row.tickets,0)).toBe(4985);
  expect(uk.dates).toHaveLength(4);expect(uk.note).toContain('487 modelled Showcase');
  expect(report.regions[0].note).toContain('not paid ticket sales');
 });
 it.each([['cwGone:4985','cwGone:4984'],['scGone:487','scGone:486'],['scGone:487,',''],["['Thu 5 Nov',1888]","['Thu 5 Nov',1887]"],['cwGone:4985','cwGone:(()=>4985)()']])('rejects an inconsistent or executable consumed chain component: %s',(before,after)=>{
  const changed=chainHtml.replace(before,after);expect(changed).not.toBe(chainHtml);
  expect(()=>parseBoxoffy(chainRaw,changed,metadata,checked)).toThrow();
 });
 it('accepts a future complete national date table without mislabelling it as Cineworld-only',()=>{
  const page=chainHtml.replace("['Thu 5 Nov',1888]","['Thu 5 Nov',2375]");
  const uk=parseBoxoffy(chainRaw,page,metadata,checked).regions.find(r=>r.id==='uk');
  expect(uk.dates.reduce((n,row)=>n+row.tickets,0)).toBe(5472);expect(uk.datesScope).toBeUndefined();
  expect(uk.note).not.toContain('date table also covers Cineworld only');
 });
});
afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();});
describe('source data isolated from presentation changes',()=>{
 it('matches the revised source headline and uses adjusted UK bookings instead of raw off-sale seats',()=>{
  const report=parseBoxoffy(refreshedRaw,dataFieldsHtml,metadata,new Date(capture.overseasAdvance.fetchedAt));
  expect(validOverseasAdvance(report)).toBe(true);expect(report.regions[0]).toMatchObject({tickets:39489,estimatedGross:738221});
  expect(report.regions.find(r=>r.id==='uk')).toMatchObject({tickets:5678,estimatedGross:76653,usdEquivalent:101588});
  expect(report.regions.find(r=>r.id==='uk').dates.map(row=>row.tickets)).toEqual([1873,1378,1243,1184]);
  expect(report.regions.find(r=>r.id==='uk').tickets).not.toBe(11838);expect(report.regions.find(r=>r.id==='ca').tickets).toBe(1473);
  expect(latestOverseasAdvance(parseBoxoffy(raw,expandedHtml,metadata,at),report)).toBe(report);
 });
 it('ignores changing text and nested annotations without executing them',()=>{
  (globalThis as any).__sourceNoteExecuted=false;
  try{
   const page=dataFieldsHtml.replace(/foot:[\s\S]+?(?=showsRead:)/,'foot:(()=>{globalThis.__sourceNoteExecuted=true;return "note";})(),\n  ').replace('ev:{tickets:','ev:{annotation:(()=>{globalThis.__sourceNoteExecuted=true;return "note";})(),tickets:').replace('const ATP_FMT = {','const ATP_FMT = {annotation:(()=>{globalThis.__sourceNoteExecuted=true;return "note";})(),');
   expect(page).not.toBe(dataFieldsHtml);expect(parseBoxoffy(refreshedRaw,page,metadata,new Date(capture.overseasAdvance.fetchedAt)).regions[0].tickets).toBe(39489);expect((globalThis as any).__sourceNoteExecuted).toBe(false);
  }finally{delete (globalThis as any).__sourceNoteExecuted;}
 });
 it.each(['duplicate','computed','spread','financial-expression'])('rejects ambiguous or executable data fields: %s',async kind=>{
  let page=dataFieldsHtml;
  if(kind==='duplicate')page=page.replace('tickets:1473','tickets:1473,tickets:1473');
  if(kind==='computed')page=page.replace('const CA = {','const CA = {["tickets"]:1473,');
  if(kind==='spread')page=page.replace('const CA = {','const CA = {...{},');
  if(kind==='financial-expression')page=page.replace('tickets:5678','tickets:(()=>5678)()');
  expect(page).not.toBe(dataFieldsHtml);expect(()=>parseBoxoffy(refreshedRaw,page,metadata,new Date(capture.overseasAdvance.fetchedAt))).toThrow();
  if(kind==='financial-expression'){
   vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');
   const fetcher=async(url:any)=>new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:metadata.title,release_date:metadata.releaseDate}):String(url).endsWith('.json')?JSON.stringify(refreshedRaw):page);
   const failed=await fetchOverseas([],fetcher,{clock:()=>new Date(capture.overseasAdvance.fetchedAt)});expect(failed.overseasRefresh).toMatchObject({stage:'parse',code:'parser_boxoffy_data_field',contract:'data_field',field:'UK.tickets'});
  }
 });
});
describe('Boxoffy overseas source',()=>{
 it('formats compact dollar values while distinguishing Australian dollars',()=>{
  expect(overseasMoney(521286,'USD')).toBe('$521k');expect(overseasMoney(18935,'USD')).toBe('$18.9k');expect(overseasMoney(45390,'AUD')).toBe('A$45.4k');expect(overseasMoney(27770,'GBP')).toBe('£27.8k');
 });
 it('matches the captured headline, including extra US dates and counted Canada, without mixing Australia or INR',()=>{
  const d=data();expect(validOverseasAdvance(d)).toBe(true);
  expect(d.regions[0]).toMatchObject({tickets:27464,estimatedGross:521286,currency:'USD',partial:true});
  expect(d.regions.find(r=>r.id==='us')).toMatchObject({tickets:26003,estimatedGross:502351});
  expect(d.regions.find(r=>r.id==='au')).toMatchObject({tickets:1486,estimatedGross:45390,currency:'AUD',partial:true});
  expect(d.regions.find(r=>r.id==='uk')).toMatchObject({tickets:2057,estimatedGross:27770,currency:'GBP',shows:225,cinemas:9,listedCinemas:101,listedShows:1438,partial:true});
  expect(d.regions.find(r=>r.id==='uk').dates.map(r=>r.tickets)).toEqual([819,617,621]);
  expect(d.dates.map(r=>r.label)).toEqual(['2026-11-04','2026-11-05','2026-11-06','2026-11-07','2026-11-08']);
  expect(d.formats.reduce((sum,r)=>sum+r.tickets,0)).toBe(18009);expect(movie().records).toEqual([]);
 });
 it.each(['film','release','totals','negative','unknown-price','missing-country','uk-totals','future'])('rejects changed or inconsistent %s data',kind=>{
  const d=structuredClone(raw);let page=html,m={...metadata};
  if(kind==='film')d.film='Another movie';if(kind==='release')m.releaseDate='2026-11-06';if(kind==='totals')d.total.sold++;
  if(kind==='negative')d.metros[0].tot.sold=-1;if(kind==='unknown-price')page=page.replace('Standard:15','Standard:0');
  if(kind==='missing-country')page=page.replace('const CA =','const OMITTED_CA =');if(kind==='future')d.scan='2026-10-19T01:00:00Z';
  if(kind==='uk-totals')page=page.replace('showsTotal:1438','showsTotal:224');
  expect(()=>parseBoxoffy(d,page,m,at)).toThrow();
 });
 it('parses only literal data and never executes source code',()=>{
  (globalThis as any).__boxoffyExecuted=false;
  const malicious=html.replace(/const CA =[^;]+;/,'const CA = (()=>{globalThis.__boxoffyExecuted=true;return {};})();');
  expect(()=>parseBoxoffy(raw,malicious,metadata,at)).toThrow();expect((globalThis as any).__boxoffyExecuted).toBe(false);delete (globalThis as any).__boxoffyExecuted;
 });
 it('fetches the fixed public sources and Filmee metadata, retaining verified data on failure',async()=>{
  vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');
  const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:metadata.title,release_date:metadata.releaseDate,poster_path:metadata.posterPath}):String(url).endsWith('.json')?JSON.stringify(raw):worldwideHtml));
  const live=await fetchOverseas([],fetcher,{clock:()=>at});expect(live.source.verifiedTitle).toBe(metadata.title);expect(live.overseasAdvance.regions[0]).toMatchObject({id:'worldwide',tickets:34430});expect(fetcher).toHaveBeenCalledTimes(3);
  const failed=await fetchOverseas([live],async()=>new Response('',{status:404}),{clock:()=>at});expect(failed.overseasAdvance).toEqual(live.overseasAdvance);expect(failed.overseasAdvanceUnavailable).toBe(true);
 });
 it('retains newer saved snapshots while accepting a verified downward correction',()=>{
  const d=data(),old={...d,usScanAt:'2026-10-16T01:00:00Z',fetchedAt:'2026-10-18T02:00:00Z'};
  expect(latestOverseasAdvance(d,old)).toBe(d);
  const correction=structuredClone(d);correction.fetchedAt='2026-10-18T02:00:00Z';correction.regions[0].tickets--;
  expect(latestOverseasAdvance(d,correction)).toBe(correction);
  const merged=mergeCatalog({movies:[movie()]},{movies:[{...movie(),overseasAdvance:old}]},at.toISOString());expect(merged.movies[0].overseasAdvance.usScanAt).toBe(d.usScanAt);
 });
 it('keeps a successful live report fresh when a read overlays an older verified seed',()=>{
  const current=movie();current.overseasAdvance.fetchedAt='2026-10-18T04:00:00Z';
  const seed={...movie(),overseasRefresh:{status:'validated',attemptedAt:at.toISOString()}};
  const result=attachOverseas({movies:[current]},seed).movies[0];expect(result.overseasAdvance).toBe(current.overseasAdvance);expect(result.overseasAdvanceUnavailable).toBe(false);
  const failed=attachOverseas({movies:[{...current,overseasAdvanceUnavailable:true}]},seed).movies[0];expect(failed.overseasAdvanceUnavailable).toBe(true);
 });
});
describe('independently updated UK counts',()=>{
 it('imports the expanded UK count and published worldwide total even while the older EU footprint differs',()=>{
  const report=parseBoxoffy(raw,expandedHtml,metadata,at);
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions[0]).toMatchObject({tickets:42802,estimatedGross:792815});expect(overseasMoney(report.regions[0].estimatedGross)).toBe('$793k');
  expect(report.regions.find(r=>r.id==='uk')).toMatchObject({tickets:11838,estimatedGross:159813,usdEquivalent:211800,shows:1436,listedShows:1437,cinemas:101});
  expect(report.regions.find(r=>r.id==='uk').dates.map(row=>row.tickets)).toEqual([3906,2872,2591,2469]);
  expect(report.regions.find(r=>r.id==='uk').note).toContain('cannot distinguish held seats');
 });
 it('does not require or execute the unused schedule footprint',()=>{
  const page=expandedHtml.replace(/const EU = [\s\S]+?;\n/,'');expect(page).not.toBe(expandedHtml);
  expect(parseBoxoffy(raw,page,metadata,at).regions[0].tickets).toBe(42802);
  (globalThis as any).__unusedFootprint=false;
  try{expect(parseBoxoffy(raw,page.replace('function tiles()', 'const EU = (()=>{globalThis.__unusedFootprint=true;return {};})();\nfunction tiles()'),metadata,at).regions[0].tickets).toBe(42802);expect((globalThis as any).__unusedFootprint).toBe(false);}finally{delete (globalThis as any).__unusedFootprint;}
 });
 it.each([['showsTotal:1437','showsTotal:1435'],['cinemasTotal:101','cinemasTotal:100'],['seats:328092','seats:10000'],["['Thu 5 Nov',3906]","['Thu 5 Nov',3905]"],['atpGbp:13.50','atpGbp:0']])('still rejects inconsistent counted data: %s',(before,after)=>{
  const page=expandedHtml.replace(before,after);expect(page).not.toBe(expandedHtml);expect(()=>parseBoxoffy(raw,page,metadata,at)).toThrow();
 });
 it('classifies schema failures separately from transport failures while retaining the last verified observations',async()=>{
  vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');
  const fetcher=vi.fn(async(url:any)=>new Response(String(url).includes('api.themoviedb')?JSON.stringify({id:656908,title:metadata.title,release_date:metadata.releaseDate,poster_path:metadata.posterPath}):String(url).endsWith('.json')?JSON.stringify(raw):expandedHtml.replace('showsTotal:1437','showsTotal:1435')));
  const failed=await fetchOverseas([movie()],fetcher,{clock:()=>at});
  expect(failed.overseasAdvance).toEqual(movie().overseasAdvance);expect(failed.overseasRefresh).toMatchObject({status:'failed',stage:'parse',code:'parser_boxoffy_uk_counts',contract:'uk_counts'});
  expect(refreshResult({movies:[failed]}).failures).toContainEqual(expect.objectContaining({source:'overseas',stage:'parse',code:'parser_boxoffy_uk_counts'}));
  const blocked=await fetchOverseas([movie()],async()=>new Response('',{status:403}),{clock:()=>at});expect(blocked.overseasRefresh).toMatchObject({stage:'fetch',code:'source_access_restricted',httpStatus:403});
 });
 it('preserves a source-requested retry delay in the scheduled refresh result',async()=>{
  vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('TMDB_KEY','');
  const limited=await fetchOverseas([movie()],async()=>new Response('',{status:429,headers:{'Retry-After':'120'}}),{clock:()=>at});
  expect(limited.overseasRefresh).toMatchObject({stage:'fetch',code:'source_rate_limited',httpStatus:429,retryAfterMs:120000});
  expect(refreshResult({movies:[limited]}).failures).toContainEqual(expect.objectContaining({source:'overseas',code:'source_rate_limited',retryAfterMs:120000}));
 });
});
describe('published worldwide advance total',()=>{
 it('matches the published roll-up in dollars without adding overlapping regions or local currencies',()=>{
  const report=parseBoxoffy(raw,worldwideHtml,metadata,at),world=report.regions[0];
  expect(validOverseasAdvance(report)).toBe(true);expect(world).toMatchObject({id:'worldwide',tickets:34430,estimatedGross:643027,currency:'USD',countryCount:4,partial:true});
  expect(report.regions.find(r=>r.id==='uk')).toMatchObject({tickets:3466,estimatedGross:46791,usdEquivalent:62012,currency:'GBP'});
  expect(report.regions.find(r=>r.id==='au')).toMatchObject({tickets:3500,estimatedGross:90498,usdEquivalent:59729,currency:'AUD'});
  expect(world.estimatedGross).toBe(521286+62012+59729);expect(world.estimatedGross).not.toBe(521286+46791+90498);
  expect(overseasMoney(world.estimatedGross)).toBe('$643k');expect(overseasMovie(metadata,report).records).toEqual([]);
 });
 it.each(['overlap','currency','unknown-expression'])('rejects an invalid published worldwide %s',kind=>{
  let page=worldwideHtml;
  if(kind==='overlap')page=page.replace('tix:naTix+UK.tickets+AU.tickets','tix:naTix+UK.tickets+UK.tickets+AU.tickets');
  if(kind==='currency')page=page.replace('usd:62012','usd:"62012"');
  if(kind==='unknown-expression')page=page.replace('usd:naUsd+UK.usd+AU.usd','usd:anotherSource.total');
  expect(page).not.toBe(worldwideHtml);expect(()=>parseBoxoffy(raw,page,metadata,at)).toThrow();
 });
 it('never executes source expressions when reading the worldwide total',()=>{
  (globalThis as any).__worldExecuted=false;
  const page=worldwideHtml.replace('usd:naUsd+UK.usd+AU.usd','usd:(()=>{globalThis.__worldExecuted=true;return 1;})()');
  expect(page).not.toBe(worldwideHtml);expect(()=>parseBoxoffy(raw,page,metadata,at)).toThrow();expect((globalThis as any).__worldExecuted).toBe(false);delete (globalThis as any).__worldExecuted;
 });
 it('preserves a verified worldwide total if a later fallback loses that section',()=>{
  const before=parseBoxoffy(raw,worldwideHtml,metadata,at),fallback=parseBoxoffy(raw,html,metadata,new Date(+at+60000));
  expect(latestOverseasAdvance(before,fallback)).toBe(before);
  const broken=structuredClone(before);broken.regions[0].estimatedGross++;expect(validOverseasAdvance(broken)).toBe(false);
 });
 it('upgrades an identical newer country-only save without inventing a worldwide check time',async()=>{
  const legacy=structuredClone(capture);legacy.overseasAdvance.regions=legacy.overseasAdvance.regions.filter(r=>r.id!=='worldwide');
  for(const region of legacy.overseasAdvance.regions)delete (region as any).usdEquivalent;
  legacy.overseasAdvance.fetchedAt=new Date(Date.parse(capture.overseasAdvance.fetchedAt)+60000).toISOString();legacy.source.lastSuccessfulFetch=legacy.overseasAdvance.fetchedAt;
  const db={doc:(path:string)=>({get:async()=>({data:()=>path==='box_office_catalog/hindi-2026'?{movies:[legacy]}:undefined})})};
  const catalog=await readCatalog(db,'Hindi',{readOnly:true});const current=catalog.movies.find((m:any)=>m.source.id===OVERSEAS_ID);
  expect(current.overseasAdvance.regions[0]).toMatchObject({id:'worldwide',tickets:39489,estimatedGross:738221});
  expect(current.overseasAdvance.fetchedAt).toBe(capture.overseasAdvance.fetchedAt);expect(current.source.lastSuccessfulFetch).toBe(capture.source.lastSuccessfulFetch);
 });
 it.each(['country-amount','country-coverage','detail','source-revision'])('does not replace different newer %s observations with an older complete capture',kind=>{
  const complete=parseBoxoffy(raw,worldwideHtml,metadata,at),legacy=structuredClone(complete);legacy.regions=legacy.regions.filter(r=>r.id!=='worldwide');legacy.fetchedAt=new Date(+at+60000).toISOString();
  if(kind==='country-amount')legacy.regions.find(r=>r.id==='uk').estimatedGross++;
  if(kind==='country-coverage')legacy.regions.find(r=>r.id==='uk').shows++;
  if(kind==='detail')legacy.dates[0].tickets++;
  if(kind==='source-revision')legacy.usScanAt=new Date(Date.parse(legacy.usScanAt)+60000).toISOString();
  expect(latestOverseasAdvance(legacy,complete)).toBe(legacy);
 });
});
describe('native prepared catalogue and release lifecycle',()=>{
 it('is available in Advance and movie links without a source scrape or fabricated India totals',async()=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(at);
  const catalog=await readCatalog(null,'Hindi',{readOnly:true});const m=catalog.movies.find((m:any)=>m.source.id===OVERSEAS_ID);
  expect(m.source.verifiedTitle).toBe(metadata.title);expect(boxOfficeCatalogView([m],'Advance')).toHaveLength(1);expect(boxOfficeCatalogView([m],'All')).toHaveLength(0);
  expect((await readMovie(null,OVERSEAS_ID,'Hindi',{readOnly:true})).overseasAdvance).toBeTruthy();expect(await matchedSource('656908',null)).toBe(OVERSEAS_ID);
  const all=await readAllReleases(null);expect(all.movies.filter((m:any)=>m.source.id===OVERSEAS_ID)).toHaveLength(1);
  expect(publicBoxOfficeData(catalog,{language:'Advance'}).movies.find((m:any)=>m.source.id===OVERSEAS_ID).overseasAdvance.regions[0].currency).toBe('USD');
 });
 it('attaches overseas bookings to the existing film on release and preserves the old link and all collection records',()=>{
  const collection={source:{id:'sacnilk-real-release',tmdbId:656908,verifiedTitle:metadata.title,releaseDate:metadata.releaseDate,advanceOnly:false},records:[{metric:'worldwide_gross',amount:100,scope:'cumulative',currency:'INR'}]};
  const catalog=attachOverseas({movies:[collection,movie()]},movie());expect(catalog.movies).toHaveLength(1);
  expect(catalog.movies[0].source.aliasIds).toContain(OVERSEAS_ID);expect(catalog.movies[0].records).toEqual(collection.records);
  expect(catalog.movies[0].overseasAdvance.regions[0].currency).toBe('USD');
 });
 it('removes a retained standalone alias even when the canonical film already has a newer report',()=>{
  const current=movie();current.overseasAdvance.fetchedAt='2026-10-18T04:00:00Z';current.source.id='canonical-656908';current.source.advanceOnly=false;
  const combined=mergeCatalog({movies:[movie(),current]},{movies:[current]},at.toISOString());
  expect(combined.movies).toHaveLength(1);expect(combined.movies[0].source.id).toBe(current.source.id);expect(combined.movies[0].overseasAdvance.fetchedAt).toBe('2026-10-18T04:00:00Z');
 });
});

describe('new markets in the published worldwide roll-up',()=>{
 const page=readFileSync(new URL('./fixtures/boxoffy/ramayana-new-markets.html',import.meta.url),'utf8');
 it('ingests Germany without a fixed country count and reconciles the exact source total',()=>{
  const report=parseBoxoffy(refreshedRaw,page,metadata,new Date('2026-10-18T19:00:00Z'));
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions[0]).toMatchObject({tickets:40666,estimatedGross:763248,countryCount:5});
  expect(report.regions.find(r=>r.id==='market-de')).toMatchObject({label:'Germany',tickets:1177,estimatedGross:25027,currency:'USD'});
  expect(overseasMoney(report.regions[0].estimatedGross)).toBe('$763k');
 });
 it('automatically includes another counted market and ignores unrelated presentation expressions',()=>{
  const expanded=page.replace('function tiles()', "const AE={tickets:100,usd:1234,description:(()=>{globalThis.__marketExecuted=true;})()};\nfunction tiles()")
   .replace('tix:naTix+UK.tickets+AU.tickets+DE.tickets','tix:naTix+UK.tickets+AU.tickets+DE.tickets+AE.tickets')
   .replace('usd:naUsd+UK.usd+AU.usd+DE.usd','usd:naUsd+UK.usd+AU.usd+DE.usd+AE.usd')
   .replace("['Rest of world',0,0]","['United Arab Emirates',AE.tickets,AE.usd],['Rest of world',0,0,(()=>{globalThis.__marketExecuted=true;})()]");
  try{
   const report=parseBoxoffy(refreshedRaw,expanded,metadata,new Date('2026-10-18T19:00:00Z'));
   expect(validOverseasAdvance(report)).toBe(true);expect(report.regions[0]).toMatchObject({tickets:40766,estimatedGross:764482,countryCount:6});
   expect(report.regions.some(r=>r.id==='market-ae')).toBe(true);expect((globalThis as any).__marketExecuted).toBeUndefined();
  }finally{delete (globalThis as any).__marketExecuted;}
 });
 it.each(['duplicate-market','overlap','currency','executed-data'])('rejects unsafe or unreconciled new market data: %s',kind=>{
  let modified=page;
  if(kind==='duplicate-market')modified=page.replace("['Rest of world',0,0]","['Germany again',DE.tickets,DE.usd],['Rest of world',0,0]");
  if(kind==='overlap')modified=page.replace('tix:naTix+UK.tickets+AU.tickets+DE.tickets','tix:naTix+UK.tickets+AU.tickets+DE.tickets+CA.tickets');
  if(kind==='currency')modified=page.replace('usd:25027','usd:"25027"');
  if(kind==='executed-data')modified=page.replace('usd:25027','usd:(()=>{globalThis.__badMarket=true;return 25027;})()');
  expect(modified).not.toBe(page);expect(()=>parseBoxoffy(refreshedRaw,modified,metadata,new Date('2026-10-18T19:00:00Z'))).toThrow();expect((globalThis as any).__badMarket).toBeUndefined();
 });
 it('preserves a newer manual success when an older scheduled import finishes later',()=>{
  const before=overseasMovie(metadata,parseBoxoffy(refreshedRaw,page,metadata,new Date('2026-10-18T19:00:00Z')));
  const failed={...structuredClone(capture),overseasAdvanceUnavailable:true,overseasRefresh:{status:'failed',attemptedAt:'2026-10-18T18:59:00Z'}};
  const next=mergeCatalog({movies:[before]},{movies:[failed]},'2026-10-18T19:01:00Z');
  expect(next.movies[0].overseasAdvance.regions[0].estimatedGross).toBe(763248);expect(next.movies[0].overseasAdvanceUnavailable).toBe(false);
 });
});

describe('20 October captured worldwide contract',()=>{
 const feed=JSON.parse(readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-20.json',import.meta.url),'utf8'));
 const page=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-20.html',import.meta.url),'utf8');
 const checked=new Date('2026-10-20T08:44:00Z');
 it('matches the published worldwide headline, preserving all nine US dates and independent currencies',()=>{
  const report=parseBoxoffy(feed,page,metadata,checked);
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions[0]).toMatchObject({tickets:58597,estimatedGross:1081248,countryCount:6});
  expect(report.usScanAt).toBe('2026-10-20T03:00:56.282Z');expect(report.fetchedAt).toBe(checked.toISOString());
  expect(report.dates).toHaveLength(9);expect(report.dates.at(-1).label).toBe('2026-11-12');
  expect(report.regions.find(r=>r.id==='market-nz')).toMatchObject({currency:'USD',tickets:259,estimatedGross:3894});
  expect(report.regions.find(r=>r.id==='au')).toMatchObject({currency:'AUD',tickets:4922,estimatedGross:126955,usdEquivalent:83790});
  expect(report.regions.find(r=>r.id==='north-america')).toMatchObject({tickets:46157,estimatedGross:859584});
  expect(report.regions.filter(r=>!['worldwide','us','ca'].includes(r.id)).reduce((n,r)=>n+r.tickets,0)).toBe(58597);
 });
 it('retains the disclosed undated UK remainder without fabricating daily allocations',()=>{
  const uk=parseBoxoffy(feed,page,metadata,checked).regions.find(r=>r.id==='uk');
  expect(uk.tickets).toBe(6029);expect(uk.dates.reduce((n,r)=>n+r.tickets,0)).toBe(5517);
  expect(uk.datesScope).toBe('Cineworld only · Partial dated coverage');expect(uk.note).toContain('25 Cineworld seats have no assigned date');
  expect(uk.note).toContain('487 modelled Showcase');
 });
 it.each([
  ['wrong undated disclosure','25 tickets from','26 tickets from'],
  ['undisclosed date loss',"['Thu 5 Nov',2181]","['Thu 5 Nov',2180]"],
  ['date overflow',"['Thu 5 Nov',2181]","['Thu 5 Nov',3181]"],
  ['NZ date total','tickets:259, nzd:6943','tickets:258, nzd:6943'],
  ['executable getter','return this.tickets + this.nz.tickets;','return (()=>this.tickets + this.nz.tickets)();'],
  ['wrong rollup currency','return this.usd + this.nz.usd;','return this.usd + this.nz.nzd;'],
  ['computed getter','return this.usd + this.nz.usd;','return this.usd + this.nz["usd"];'],
  ['executable annotation',"byDateNote:'19 Oct full scan", "byDateNote:(()=>0)()+'19 Oct full scan"],
 ])('rejects %s without executing source code',(_name,before,after)=>{
  const changed=page.replace(before,after);expect(changed).not.toBe(page);
  expect(()=>parseBoxoffy(feed,changed,metadata,checked)).toThrow();
 });
});

describe('new counted markets and explicit zero observations',()=>{
 const feed=JSON.parse(readFileSync(new URL('./fixtures/boxoffy/ramayana-zero-market.json',import.meta.url),'utf8'));
 const page=readFileSync(new URL('./fixtures/boxoffy/ramayana-zero-market.html',import.meta.url),'utf8');
 const checked=new Date('2026-10-20T22:10:00Z');
 it('accepts the captured Netherlands figures and the published Sweden zero without assuming a price',()=>{
  const report=parseBoxoffy(feed,page,metadata,checked);
  expect(validOverseasAdvance(report)).toBe(true);expect(report.regions[0]).toMatchObject({tickets:85891,estimatedGross:1270957,countryCount:9});
  expect(report.regions.find(row=>row.id==='market-nl')).toMatchObject({label:'Netherlands',tickets:1546,estimatedGross:24321});
  expect(report.regions.find(row=>row.id==='market-se')).toMatchObject({label:'Sweden',tickets:0,estimatedGross:0});
  expect(report.regions.filter(row=>row.id==='market-se')).toHaveLength(1);
 });
 it.each([
  ['nonzero tickets','const SE = { tickets:0','const SE = { tickets:1'],
  ['unpublished money',"['Sweden',SE.tickets,0]","['Sweden',SE.tickets,SE.usd]"],
  ['conflicting money','const SE = { tickets:0','const SE = { usd:1,tickets:0'],
  ['computed zero',"['Sweden',SE.tickets,0]","['Sweden',SE.tickets,(()=>0)()]"],
  ['foreign reference',"['Sweden',SE.tickets,0]","['Sweden',NL.tickets,0]"],
  ['negative zero','const SE = { tickets:0','const SE = { tickets:-1'],
 ])('rejects %s rather than guessing a missing financial observation',(_kind,before,after)=>{
  const changed=page.replace(before,after);expect(changed).not.toBe(page);expect(()=>parseBoxoffy(feed,changed,metadata,checked)).toThrow();
 });
});

describe('23 October published country roll-ups',()=>{
 const feed=JSON.parse(readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-23.json',import.meta.url),'utf8'));
 const page=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-23.html',import.meta.url),'utf8');
 const checked=new Date('2026-10-23T19:00:00Z');
 it('reconciles current Canada and India coverage to the source worldwide total',()=>{
  const report=parseBoxoffy(feed,page,metadata,checked);
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions[0]).toMatchObject({tickets:233586,estimatedGross:2592632,countryCount:9});
  expect(report.regions.find(r=>r.id==='north-america')).toMatchObject({tickets:70679,estimatedGross:1314851});
  expect(report.regions.find(r=>r.id==='ca')).toMatchObject({tickets:6851,estimatedGross:88789,scope:'Cineplex + Landmark · Partial coverage'});
  expect(report.regions.find(r=>r.id==='ca').note).toContain('Cineplex only');
  expect(report.regions.find(r=>r.id==='market-in')).toMatchObject({tickets:142810,estimatedGross:928743});
  expect(report.usScanAt).toBe('2026-10-23T14:49:01.677Z');expect(report.fetchedAt).toBe(checked.toISOString());
  expect(report.dates).toHaveLength(9);
 });
 it('follows renamed numeric totals and declarative sums without another market-specific parser edit',()=>{
  const changed=page.replaceAll('canTix','totalTix').replaceAll('canUsd','totalUsd')
   .replaceAll('allTix','combinedTix').replaceAll('allUsd','combinedUsd')
   .replace('combinedTix:142810','get combinedTix(){return this.tickets + this.bmsTix;}')
   .replace('combinedUsd:928743','get combinedUsd(){return this.usd + this.addedUsd;}')
   .replace('bmsTix:43402','addedUsd:258248, bmsTix:43402');
  expect(parseBoxoffy(feed,changed,metadata,checked).regions[0]).toMatchObject({tickets:233586,estimatedGross:2592632});
 });
 it.each([
  ['executable getter','return this.tickets + this.lm.tickets;','return (()=>{globalThis.__rollupRan=true;return 6851;})();'],
  ['computed access','return this.tickets + this.lm.tickets;','return this.tickets + this.lm["tickets"];'],
  ['wrong currency','return this.usd + this.lm.usd;','return this.usd + this.lm.cad;'],
  ['cycle','return this.tickets + this.lm.tickets;','return this.canTix;'],
  ['extra statement','return this.tickets + this.lm.tickets;','globalThis.__rollupRan=true;return 6851;'],
  ['non-numeric value','allTix:142810','allTix:"142810"'],
  ['initializer this binding','allTix:142810','allTix:this.tickets + this.bmsTix'],
  ['duplicate consumed field','allTix:142810','allTix:142810,allTix:142811'],
  ['mismatched country','IN.allTix,IN.allUsd','IN.allTix,DE.usd'],
  ['inconsistent headline field','tix:naTix+UK.tickets+AU.anzTix+DE.tickets+IN.allTix','tix:naTix+UK.tickets+AU.anzTix+DE.tickets+IN.tickets'],
  ['unrecognized Canada expression','usSold+xTix()+CA.canTix','usSold+xTix()+CA.canTix+1'],
 ])('rejects %s without evaluating it',(_kind,before,after)=>{
  const changed=page.replace(before,after);expect(changed).not.toBe(page);
  expect(()=>parseBoxoffy(feed,changed,metadata,checked)).toThrow();
  expect((globalThis as any).__rollupRan).toBeUndefined();
 });
});

describe('24 October expanded UK chain coverage',()=>{
 const feed=JSON.parse(readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-25.json',import.meta.url),'utf8'));
 const page=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-25.html',import.meta.url),'utf8');
 const checked=new Date('2026-10-25T02:00:00Z');
 it('reconciles all UK chains and the newer worldwide headline while keeping dates Cineworld-only',()=>{
  const report=parseBoxoffy(feed,page,metadata,checked),uk=report.regions.find(r=>r.id==='uk');
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions[0]).toMatchObject({tickets:283538,estimatedGross:3057583,countryCount:10});
  expect(report.usScanAt).toBe('2026-10-24T18:59:56.082Z');
  expect(uk).toMatchObject({tickets:10844,estimatedGross:146394,usdEquivalent:194016,shows:2136,cinemas:196,
   listedShows:2611,listedCinemas:288,scope:'Multiple UK chains · Source estimate',datesScope:'Cineworld only · Includes blocked seats'});
  expect(uk.dates.map(row=>row.tickets)).toEqual([3376,1665,1560,1103]);
  expect(uk.dates.reduce((n,row)=>n+row.tickets,0)).toBe(7704);
  expect(uk.note).toContain('1,087 Showcase');expect(uk.note).toContain('1,687 Vue');expect(uk.note).toContain('366 other-chain');
  expect(uk.note).not.toContain('modelled Showcase');expect(report.regions[0].note).not.toContain('modelled Showcase');
  expect(report.regions[0].note).toContain('not paid ticket sales');
 });
 it.each([
  ['wrong Vue component','vueGone:1687','vueGone:1686'],
  ['missing other-chain component','othGone:366,',''],
  ['missing Vue component','vueGone:1687,',''],
  ['negative component','othGone:366','othGone:-366'],
  ['computed component','vueGone:1687','["vueGone"]:1687'],
  ['duplicate component','vueGone:1687','vueGone:1687,vueGone:1687'],
  ['executable component','vueGone:1687','vueGone:(()=>{globalThis.__ukChainExecuted=true;return 1687;})()'],
  ['changed Cineworld date',"['Thu 5 Nov',3376]","['Thu 5 Nov',3375]"],
  ['wrong national total','tickets:10844','tickets:10845'],
 ])('rejects %s and preserves strict financial validation',(_kind,before,after)=>{
  const changed=page.replace(before,after);expect(changed).not.toBe(page);
  expect(()=>parseBoxoffy(feed,changed,metadata,checked)).toThrow();expect((globalThis as any).__ukChainExecuted).toBeUndefined();
 });
});
