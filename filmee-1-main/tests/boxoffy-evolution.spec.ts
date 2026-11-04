import {readFileSync} from 'node:fs';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {parseBoxoffy,fetchOverseas} from '../server/box-office/boxoffy.js';
import {validOverseasAdvance,publishedOverseasMarketId} from '../utils/overseasAdvance.js';
import {diagnostic} from '../server/box-office/source-request.js';
import {failureInfo} from '../server/collection/runtime.js';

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

const expandedFeed=JSON.parse(readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-27.json',import.meta.url),'utf8'));
const expandedPage=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-10-27.html',import.meta.url),'utf8');
const expandedClock=new Date('2026-10-27T23:00:00Z');
const withPublishedRows=(rows:string,tickets=0,usd=0,extra='')=>expandedPage
 .replace("['Rest of world',0,0]",`${rows},['Rest of world',0,0]`)
 .replace('tix:naTix+',`tix:${tickets}+naTix+`).replace('usd:naUsd+',`usd:${usd}+naUsd+`)
 .replace('function renderTotals()',`${extra}\nfunction renderTotals()`);

describe('nested source market objects',()=>{
 it.each([
  ['EXTRA.ie','const EXTRA={ie:{tickets:100,usd:1234}};'],
  ['EU.ireland','const EU={ireland:{tickets:100,usd:1234}};'],
  ['MARKETS.europe.ireland','const MARKETS={europe:{ireland:{tickets:100,usd:1234}}};'],
 ])('reads the complete country path %s without requiring a top-level country variable',(path,declaration)=>{
  const html=withPublishedRows(`['Ireland',${path}.tickets,${path}.usd]`,100,1234,declaration);
  const report=parseBoxoffy(expandedFeed,html,metadata,expandedClock);
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions.find(r=>r.id==='market-source-ireland')).toMatchObject({label:'Ireland',tickets:100,estimatedGross:1234,currency:'USD'});
  expect(report.regions[0]).toMatchObject({tickets:397903,estimatedGross:4140526,countryCount:13});
 });
 it('reads all additional markets independently from a shared source container',()=>{
  const html=withPublishedRows("['Ireland',EXTRA.ie.tickets,EXTRA.ie.usd],['Spain',EXTRA.es.tickets,EXTRA.es.usd]",140,1734,'const EXTRA={ie:{tickets:100,usd:1234},es:{tickets:40,usd:500}};');
  const report=parseBoxoffy(expandedFeed,html,metadata,expandedClock);
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions[0]).toMatchObject({tickets:397943,estimatedGross:4141026,countryCount:14});
  expect(report.regions.find(r=>r.id==='market-source-spain')).toMatchObject({tickets:40,estimatedGross:500});
 });
 it('preserves zero observations and applies existing pure getter and accessor restrictions',()=>{
  const zero=withPublishedRows("['Ireland',EXTRA.ie.tickets,EXTRA.ie.usd]",0,0,'const EXTRA={ie:{tickets:0,usd:0}};');
  expect(parseBoxoffy(expandedFeed,zero,metadata,expandedClock).regions.find(r=>r.id==='market-source-ireland')).toMatchObject({tickets:0,estimatedGross:0});
  const html=withPublishedRows("['Ireland',ieTix(),EXTRA.ie.usd||0]",100,1234,'const EXTRA={ie:{first:{tickets:60,usd:734},second:{tickets:40,usd:500},get tickets(){return this.first.tickets+this.second.tickets;},get usd(){return this.first.usd+this.second.usd;}}}; function ieTix(){return EXTRA.ie.tickets||0;}');
  const report=parseBoxoffy(expandedFeed,html,metadata,expandedClock);
  expect(validOverseasAdvance(report)).toBe(true);expect(report.regions.find(r=>r.id==='market-source-ireland')).toMatchObject({tickets:100,estimatedGross:1234});
 });
 it.each([
  ['another market currency',"['Ireland',EXTRA.ie.tickets,EXTRA.es.usd]",''],
  ['local currency',"['Ireland',EXTRA.ie.tickets,EXTRA.ie.eur]",''],
  ['wrong unit',"['Ireland',EXTRA.ie.usd,EXTRA.ie.tickets]",''],
  ['computed country',"['Ireland',EXTRA['ie'].tickets,EXTRA.ie.usd]",''],
  ['computed field',"['Ireland',EXTRA.ie['tickets'],EXTRA.ie.usd]",''],
  ['duplicate country reference',"['Ireland',EXTRA.ie.tickets,EXTRA.ie.usd],['Another Ireland',EXTRA.ie.tickets,EXTRA.ie.usd]",''],
  ['duplicate country property',"['Ireland',EXTRA.ie.tickets,EXTRA.ie.usd]",'duplicate'],
  ['getter side effect',"['Ireland',EXTRA.ie.tickets,EXTRA.ie.usd]",'mutation'],
  ['cross-unit getter',"['Ireland',EXTRA.ie.tickets,EXTRA.ie.usd]",'wrong-getter'],
 ])('rejects %s without executing code',(_name,rows,kind)=>{
  let declaration='const EXTRA={ie:{tickets:100,usd:1234,eur:1234},es:{tickets:100,usd:1234}};';
  if(kind==='duplicate')declaration='const EXTRA={ie:{tickets:100,usd:1234},ie:{tickets:100,usd:1234}};';
  if(kind==='mutation')declaration='const EXTRA={ie:{get tickets(){globalThis.__nestedMarketRan=true;return 100;},usd:1234}};';
  if(kind==='wrong-getter')declaration='const EXTRA={ie:{first:{usd:100},get tickets(){return this.first.usd;},usd:1234}};';
  expect(()=>parseBoxoffy(expandedFeed,withPublishedRows(rows,100,1234,declaration),metadata,expandedClock)).toThrow();
  expect((globalThis as any).__nestedMarketRan).toBeUndefined();
 });
});

describe('declarative country accessors in worldwide tables',()=>{
 it.each([
  ['numeric fallback','IE.tickets||0','IE.usd||0',''],
  ['scalar aliases','IE_TIX','IE_USD','const IE_TIX=IE.tickets||0,IE_USD=IE.usd||0;'],
  ['pure helpers','ieTix()','ieUsd()','function ieTix(){return IE.tickets||0;} function ieUsd(){return IE.usd||0;}'],
  ['nested helpers and aliases','ieTix()','IE_USD','const IE_TIX=IE.tickets||0,IE_USD=ieUsd(); function ieTix(){return IE_TIX;} function ieUsd(){return IE.usd||0;}'],
 ])('retains country units and stable IDs through %s',(_name,tickets,usd,accessors)=>{
  const html=withPublishedRows(`['Ireland',${tickets},${usd}]`,100,1234,`const IE={tickets:100,usd:1234}; ${accessors}`);
  expect(html).not.toBe(expandedPage);
  const report=parseBoxoffy(expandedFeed,html,metadata,expandedClock);
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions.find(r=>r.id==='market-ie')).toMatchObject({label:'Ireland',tickets:100,estimatedGross:1234,currency:'USD'});
  expect(report.regions[0]).toMatchObject({tickets:397903,estimatedGross:4140526,countryCount:13});
 });
 it('reads explicit zero helpers without inferring absent values',()=>{
  const extra='const IE={tickets:0,usd:0}; function ieTix(){return IE.tickets||0;} function ieUsd(){return IE.usd||0;}';
  const html=withPublishedRows("['Ireland',ieTix(),ieUsd()]",0,0,extra);
  expect(parseBoxoffy(expandedFeed,html,metadata,expandedClock).regions.find(r=>r.id==='market-ie')).toMatchObject({tickets:0,estimatedGross:0});
  expect(()=>parseBoxoffy(expandedFeed,html.replace('tickets:0,usd:0','tickets:0'),metadata,expandedClock)).toThrow();
 });
 it('accepts a pure helper for an explicitly published numeric row',()=>{
  const html=withPublishedRows("['Ireland',ieTix(),ieUsd()]",100,1234,'function ieTix(){return 100;} function ieUsd(){return 1234;}');
  const report=parseBoxoffy(expandedFeed,html,metadata,expandedClock);
  expect(validOverseasAdvance(report)).toBe(true);expect(report.regions.find(r=>r.id==='market-source-ireland')).toMatchObject({tickets:100,estimatedGross:1234});
 });
 it.each([
  ['foreign money','IE.tickets||0','DE.usd||0',''],
  ['wrong units','IE.usd||0','IE.tickets||0',''],
  ['missing money','IE.tickets||0','IE.missing||0',''],
  ['computed property','IE["tickets"]||0','IE.usd||0',''],
  ['helper arguments','ieTix(1)','IE.usd||0','function ieTix(){return IE.tickets;}'],
  ['helper cycle','ieTix()','IE.usd||0','function ieTix(){return ieTix();}'],
  ['alias cycle','IE_TIX','IE.usd||0','const IE_TIX=IE_OTHER,IE_OTHER=IE_TIX;'],
  ['duplicate alias','IE_TIX','IE.usd||0','var IE_TIX=100;var IE_TIX=100;'],
  ['side effect','ieTix()','IE.usd||0','function ieTix(){globalThis.__countryAccessorRan=true;return IE.tickets;}'],
  ['duplicate country alias','IE.tickets||0','IE.usd||0',"const IE_ALIAS_TIX=IE.tickets,IE_ALIAS_USD=IE.usd;"],
 ])('rejects %s and retains all financial checks',(_name,tickets,usd,accessors)=>{
  const rows=`['Ireland',${tickets},${usd}]`+(_name==='duplicate country alias'?",['Another Ireland',IE_ALIAS_TIX,IE_ALIAS_USD]":'');
  const html=withPublishedRows(rows,100,1234,`const IE={tickets:100,usd:1234}; ${accessors}`);
  expect(()=>parseBoxoffy(expandedFeed,html,metadata,expandedClock)).toThrow();
  expect((globalThis as any).__countryAccessorRan).toBeUndefined();
 });
});

describe('published worldwide numeric market tables',()=>{
 it('accepts explicit published zero counts and amounts without a JavaScript country object',()=>{
  const page=withPublishedRows("['Singapore',0,0]");expect(page).not.toBe(expandedPage);
  const report=parseBoxoffy(expandedFeed,page,metadata,expandedClock);
  expect(validOverseasAdvance(report)).toBe(true);expect(report.regions[0]).toMatchObject({tickets:397803,estimatedGross:4139292,countryCount:13});
  expect(report.regions.find(r=>r.id==='market-source-singapore')).toMatchObject({tickets:0,estimatedGross:0,currency:'USD'});
 });
 it('uses only declared ticket and USD cells and includes each new market once',()=>{
  const page=withPublishedRows("['Singapore',100,1234]",100,1234);
  const report=parseBoxoffy(expandedFeed,page,metadata,expandedClock);
  expect(validOverseasAdvance(report)).toBe(true);expect(report.regions[0]).toMatchObject({tickets:397903,estimatedGross:4140526});
  const market=report.regions.find(r=>r.id==='market-source-singapore');expect(market).toMatchObject({tickets:100,estimatedGross:1234,currency:'USD'});expect(market.shows).toBeUndefined();expect(market.cinemas).toBeUndefined();
  market.id='market-source-another-country';expect(validOverseasAdvance(report)).toBe(false);
 });
 it('supports bounded scalar declarations and price arithmetic without executing the page',()=>{
  const page=withPublishedRows("['Singapore',NEW_TIX,NEW_USD]",100,1234,'const NEW_TIX=50+50,NEW_USD=Math.round(NEW_TIX*12.34);');
  const report=parseBoxoffy(expandedFeed,page,metadata,expandedClock);expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions.find(r=>r.id==='market-source-singapore')).toMatchObject({tickets:100,estimatedGross:1234});
 });
 it('preserves all existing countries while accepting an expanded literal country table',()=>{
  const countries=['Singapore','Malaysia','Spain','Italy','Denmark','Finland','Norway','Poland','Austria','Switzerland','Japan','South Korea'];
  const report=parseBoxoffy(expandedFeed,withPublishedRows(countries.map(label=>JSON.stringify([label,0,0])).join(',')),metadata,expandedClock);
  expect(validOverseasAdvance(report)).toBe(true);expect(report.regions[0]).toMatchObject({tickets:397803,estimatedGross:4139292,countryCount:24});
  for(const country of countries)expect(report.regions.filter(r=>r.label===country)).toHaveLength(1);
  expect(report.regions.find(r=>r.id==='market-in')).toMatchObject({label:'India',tickets:251000});
 });
 it('reconciles a source table displaying parent totals and exact child country rows without counting them twice',()=>{
  const original=parseBoxoffy(expandedFeed,expandedPage,metadata,expandedClock);
  const rows=['us','ca','au','market-nz'].map(id=>{
   const region=original.regions.find(r=>r.id===id);return JSON.stringify([region.label,region.tickets,region.currency==='USD'?region.estimatedGross:region.usdEquivalent]);
  }).join(',');
  const report=parseBoxoffy(expandedFeed,withPublishedRows(rows),metadata,expandedClock);
  expect(validOverseasAdvance(report)).toBe(true);expect(report.regions).toEqual(original.regions);expect(report.regions[0]).toMatchObject({tickets:397803,estimatedGross:4139292,countryCount:12});
  const us=original.regions.find(r=>r.id==='us');
  expect(()=>parseBoxoffy(expandedFeed,withPublishedRows(JSON.stringify(['United States',us.tickets,us.estimatedGross]),us.tickets,us.estimatedGross),metadata,expandedClock)).toThrow();
 });
 it('accepts a source-published nonzero remainder only when the worldwide totals include it',()=>{
  const page=expandedPage.replace("['Rest of world',0,0]","['Rest of world',2,30]").replace('tix:naTix+','tix:2+naTix+').replace('usd:naUsd+','usd:30+naUsd+');
  const report=parseBoxoffy(expandedFeed,page,metadata,expandedClock);
  expect(validOverseasAdvance(report)).toBe(true);expect(report.regions[0]).toMatchObject({tickets:397805,estimatedGross:4139322});
  expect(report.regions.find(r=>r.id==='market-source-rest-of-world')).toMatchObject({tickets:2,estimatedGross:30});
 });
 it.each([
  ['unreconciled tickets',"['Singapore',1,0]",0,0,''],
  ['unreconciled money',"['Singapore',1,1]",1,2,''],
  ['unavailable money',"['Singapore',1,0]",1,0,''],
  ['value without tickets',"['Singapore',0,1]",0,1,''],
  ['missing amount',"['Singapore',1,null]",1,0,''],
  ['numeric string',"['Singapore','0',0]",0,0,''],
  ['noninteger count',"['Singapore',0.5,1]",0,1,''],
  ['negative count',"['Singapore',-1,0]",0,0,''],
  ['duplicate country',"['Singapore',0,0],['singapore',0,0]",0,0,''],
  ['overlapping US',"['United States',0,0]",0,0,''],
  ['overlapping US alias',"['USA',0,0]",0,0,''],
  ['overlapping NZ',"['New Zealand',0,0]",0,0,''],
  ['another country through aliases',"['Singapore',NEW_TIX,NEW_USD]",0,0,'const NEW_TIX=DE.tickets,NEW_USD=DE.usd;'],
  ['executable data',"['Singapore',(()=>{globalThis.__publishedMarketRan=true;return 0;})(),0]",0,0,''],
 ])('rejects %s while preserving all financial and expression checks',(_name,rows,tickets,usd,extra)=>{
  expect(()=>parseBoxoffy(expandedFeed,withPublishedRows(String(rows),Number(tickets),Number(usd),String(extra)),metadata,expandedClock)).toThrow();
  expect((globalThis as any).__publishedMarketRan).toBeUndefined();
 });
 it('normalizes stable market IDs without accepting missing or mismatched IDs',()=>{
  expect(publishedOverseasMarketId('South Korea')).toBe('market-source-south-korea');
  expect(publishedOverseasMarketId('Réunion')).toBe(publishedOverseasMarketId('Reunion'));
  expect(publishedOverseasMarketId('')).toBeNull();
  const report=parseBoxoffy(expandedFeed,withPublishedRows("['Singapore',0,0]"),metadata,expandedClock),market=report.regions.at(-1);
  market.id=null;market.label='日本';expect(validOverseasAdvance(report)).toBe(false);
 });
});

describe('27 October public worldwide contract',()=>{
 it.each([
  ['lagging dated sample',"['Thu 5 Nov',4394]","['Thu 5 Nov',4393]",true],
  ['unreported sample cinema count','counted:428, cinemas:38','counted:428',false],
  ['unreported sample show count','shows:428, counted:428','shows:428',false],
  ['unreported chain ticket count','ev:{tickets:3015,','ev:{',false],
 ])('keeps independently reconciled national figures with a %s',(_name,from,to,hasCoverage)=>{
  const changed=expandedPage.replace(from,to);expect(changed).not.toBe(expandedPage);
  const report=parseBoxoffy(expandedFeed,changed,metadata,expandedClock),au=report.regions.find(r=>r.id==='au');
  expect(validOverseasAdvance(report)).toBe(true);expect(report.regions[0]).toMatchObject({tickets:397803,estimatedGross:4139292});
  expect(au).toMatchObject({tickets:15246,estimatedGross:390611,usdEquivalent:257803,currency:'AUD',partial:true});
  expect(au.dates).toBeUndefined();expect(au.note).toContain('partial chain/date breakdown');
  if(hasCoverage)expect(au).toMatchObject({shows:865,cinemas:85});
  else {expect(au.shows).toBeUndefined();expect(au.cinemas).toBeUndefined();expect(au.note).toContain('omitted');}
 });
 it('still rejects contradictory Australian financial counts and inconsistent worldwide totals',()=>{
  const changed=expandedPage.replace('ev:{tickets:3015,','ev:{tickets:30150,');expect(changed).not.toBe(expandedPage);
  expect(()=>parseBoxoffy(expandedFeed,changed,metadata,expandedClock)).toThrow(expect.objectContaining({code:'parser_boxoffy_australia_ticket_reconciliation'}));
  for(const [from,to] of [['aud:361179','aud:"361179"'],['aud:361179','aud:-1'],['usd:naUsd+UK.usd','usd:1+naUsd+UK.usd']]){
   const invalid=expandedPage.replace(from,to);expect(invalid).not.toBe(expandedPage);expect(()=>parseBoxoffy(expandedFeed,invalid,metadata,expandedClock)).toThrow();
  }
 });
 it('permits absent Australian operational coverage but never accepts half-present or invalid coverage',()=>{
  const report=parseBoxoffy(expandedFeed,expandedPage.replace('counted:428, cinemas:38','counted:428'),metadata,expandedClock),au=report.regions.find(r=>r.id==='au');
  expect(validOverseasAdvance(report)).toBe(true);
  expect(validOverseasAdvance({...report,regions:report.regions.filter(r=>r.id!=='worldwide')})).toBe(false);
  au.shows=0;expect(validOverseasAdvance(report)).toBe(false);
  au.cinemas=0;expect(validOverseasAdvance(report)).toBe(true);
  au.shows=-1;expect(validOverseasAdvance(report)).toBe(false);
 });
 it('reconciles the complete source including independent US cinemas, new markets and explicitly modelled chains',()=>{
  const report=parseBoxoffy(expandedFeed,expandedPage,metadata,expandedClock);
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.regions[0]).toMatchObject({tickets:397803,estimatedGross:4139292,countryCount:12});
  expect(report.regions[0].note).toContain('source-modelled Odeon and Village');
  expect(report.regions.find(r=>r.id==='us')).toMatchObject({tickets:90879,estimatedGross:1801898,partial:true});
  expect(report.regions.find(r=>r.id==='us').note).toContain('807 independently tracked');
  expect(report.dates.reduce((n,r)=>n+r.tickets,0)).toBe(90072);
  expect(report.regions.find(r=>r.id==='uk')).toMatchObject({tickets:17521,estimatedGross:236534,usdEquivalent:313478,datesScope:'Cineworld only · Partial dated coverage'});
  expect(report.regions.find(r=>r.id==='uk').note).toContain('5,069 Odeon tickets estimated by the source');
  expect(report.regions.find(r=>r.id==='au')).toMatchObject({tickets:15246,estimatedGross:390611,usdEquivalent:257803});
  expect(report.regions.find(r=>r.id==='market-nz')).toMatchObject({tickets:977,estimatedGross:14403});
  expect(report.regions.find(r=>r.id==='market-se')).toMatchObject({tickets:32,estimatedGross:476});
  expect(report.regions.find(r=>r.id==='market-ph')).toMatchObject({tickets:43,estimatedGross:557});
  expect(report.regions.find(r=>r.id==='market-af')).toMatchObject({label:'Africa (SA + Kenya)',tickets:398,estimatedGross:4888});
  expect(report.usScanAt).toBe(new Date(expandedFeed.scan).toISOString());
 });
 it.each([
  ['mutation','return EST.odeon.c+EST.village.c;','globalThis.__boxoffyRan=true; return EST.odeon.c+EST.village.c;'],
  ['cycle','return EST.odeon.c+EST.village.c;','return estTix();'],
  ['arguments','estTix()','estTix(1)'],
  ['computed property','EST.odeon.c','EST["odeon"].c'],
  ['wrong conversion','EST.odeon.c*UK.atpGbp*UK.fx','EST.odeon.c*UK.atpGbp*AU.fx'],
  ['wrong estimate','EST.odeon.c+EST.village.c','EST.odeon.c+EST.village.c+1'],
  ['wrong US supplement','US_IND.tickets','US_IND.usd'],
  ['missing price','atpAud:25.66','priceAud:25.66'],
  ['inconsistent world','tix:naTix+UK.tickets','tix:naTix+UK.tickets+1'],
  ['mismatched market','PH.tickets,PH.usd','PH.tickets,AF.usd'],
  ['function result instead of money','SE.usd||0','(()=>476)()'],
 ])('rejects %s without executing source code',(_name,from,to)=>{
  const changed=expandedPage.replace(from,to);expect(changed).not.toBe(expandedPage);
  expect(()=>parseBoxoffy(expandedFeed,changed,metadata,expandedClock)).toThrow();
  expect((globalThis as any).__boxoffyRan).toBeUndefined();
 });
 it('accepts a later measured Sweden zero using its numeric fallback without inferring missing money',()=>{
  const changed=expandedPage.replace('tickets:32,usd:476','tickets:0,usd:0');
  expect(changed).not.toBe(expandedPage);
  const report=parseBoxoffy(expandedFeed,changed,metadata,expandedClock);
  expect(report.regions.find(r=>r.id==='market-se')).toMatchObject({tickets:0,estimatedGross:0});
  expect(report.regions[0]).toMatchObject({tickets:397771,estimatedGross:4138816});
 });
});

it('accepts renamed estimate helpers and additional declared chains without changing the adapter',()=>{
 const changed=expandedPage.replaceAll('odeonUsd','ukEstimateUsd').replaceAll('villageUsd','auEstimateUsd').replaceAll('estTix','estimatedTickets').replaceAll('estUsd','estimatedValue')
  .replace('odeon:{c:5069','otherUk:{c:5069').replaceAll('EST.odeon.c','EST.otherUk.c');
 const report=parseBoxoffy(expandedFeed,changed,metadata,expandedClock);
 expect(report.regions[0]).toMatchObject({tickets:397803,estimatedGross:4139292});
 expect(report.regions.find(r=>r.id==='uk').note).toContain('OtherUk tickets estimated by the source');
});

it('can read pure price helpers moved into another script without executing either script',()=>{
 const helper='function odeonUsd(){ return Math.round(EST.odeon.c*UK.atpGbp*UK.fx); }';
 expect(expandedPage).toContain(helper);
 const changed=expandedPage.replace(helper,'').replace('</body>','<script>'+helper+'</script></body>');
 expect(parseBoxoffy(expandedFeed,changed,metadata,expandedClock).regions[0]).toMatchObject({tickets:397803,estimatedGross:4139292});
});

describe('safe actionable Boxoffy parser diagnostics',()=>{
 it.each([
  ["['Ireland',0.5,1]",'ticket_count'],
  ["['Ireland',1,0.5]",'usd_value'],
  ["['Ireland',0,0],['Ireland',0,0]",'duplicate_market'],
 ])('identifies a failing row check with controlled categories', (rows,reason)=>{
  let caught:any;try{parseBoxoffy(expandedFeed,withPublishedRows(rows),metadata,expandedClock);}catch(error){caught=error;}
  expect(failureInfo(diagnostic(caught))).toMatchObject({code:'parser_boxoffy_worldwide_market_rows',check:reason,ticketShape:'literal',usdShape:'literal'});
 });
 it.each([
  ['UK counts','showsTotal:','showsTotal:1,oldShowsTotal:','parser_boxoffy_uk_counts','uk_counts',undefined],
  ['country numeric expression','tickets:32,usd:476','tickets:32,usd:(()=>476)()','parser_boxoffy_country_numbers','country_numbers','SE.usd'],
  ['consumed data field','tickets:0, usd:0','tickets:(()=>0)(), usd:0','parser_boxoffy_data_field','data_field','US_EXTRA.tickets'],
  ['worldwide total','tix:naTix+UK.tickets','tix:1+naTix+UK.tickets','parser_boxoffy_worldwide_totals','worldwide_totals',undefined],
 ])('identifies %s without changing the rejection or leaking source bodies',(_name,from,to,code,contract,field)=>{
  const changed=expandedPage.replace(from,to);expect(changed).not.toBe(expandedPage);
  let caught:any;try{parseBoxoffy(expandedFeed,changed,metadata,expandedClock);}catch(error){caught=error;}
  expect(caught).toBeTruthy();const result=failureInfo(diagnostic(caught));
  expect(result).toMatchObject({code,category:'parser',contract,...(field?{field}:{})});
  expect(Object.keys(result)).not.toEqual(expect.arrayContaining(['message','stack','body']));
  expect(JSON.stringify(result)).not.toContain('<script');
 });
 it('retains the expression contract alongside the existing controlled expression code',()=>{
  const changed=expandedPage.replace('return EST.odeon.c+EST.village.c;','return estTix();');
  expect(changed).not.toBe(expandedPage);
  let caught:any;try{parseBoxoffy(expandedFeed,changed,metadata,expandedClock);}catch(error){caught=error;}
  expect(failureInfo(diagnostic(caught))).toMatchObject({code:'parser_boxoffy_expression_changed',contract:'worldwide_totals',category:'parser'});
 });
 it('strips uncontrolled diagnostic context and source strings',()=>{
  const unsafe={code:'parser_boxoffy_data_field',contract:'https://example.com?token=sensitive',field:'UK.tickets=sensitive',check:'sensitive',ticketShape:'sensitive',usdShape:'sensitive',ticketPath:'https://sensitive',usdPath:'IE.usd=sensitive',body:'sensitive',message:'sensitive',stack:'sensitive'};
  const result=failureInfo(diagnostic(unsafe));expect(result.contract).toBeUndefined();expect(result.field).toBeUndefined();expect(JSON.stringify(result)).not.toContain('sensitive');
  expect(failureInfo({code:'collector_failed',contract:'data_field',field:'UK.tickets'})).not.toHaveProperty('contract');
 });
});

describe('1 November captured live source contract',()=>{
 const liveFeed=JSON.parse(readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-11-01.json',import.meta.url),'utf8'));
 const livePage=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-11-01.html',import.meta.url),'utf8');
 const now=new Date('2026-11-01T11:00:00Z');
 it('reconciles the actual short ticket fields and grouped European sums with the world headline',()=>{
  const report=parseBoxoffy(liveFeed,livePage,metadata,now);
  expect(validOverseasAdvance(report)).toBe(true);
  expect(report.usScanAt).toBe('2026-10-31T21:17:52.130Z');
  expect(report.regions[0]).toMatchObject({tickets:630236,estimatedGross:6207772});
  expect(report.regions.find(r=>r.label==='Ireland')).toMatchObject({tickets:1031,estimatedGross:13734});
  expect(report.regions.find(r=>r.id==='north-america')).toMatchObject({tickets:158158,estimatedGross:2973363});
 });
 it.each([
  ['wrong units','EU2.IE.t,EU2.IE.usd','EU2.IE.usd,EU2.IE.usd'],
  ['different country','EU2.IE.t,EU2.IE.usd','EU2.IE.t,EU2.BE.usd'],
  ['wrong sum','a+v.t,0','a+v.usd,0'],
  ['side effects','a+v.t,0','a+(globalThis.__boxoffyExecuted=true),0'],
  ['computed field','a+v.t,0',"a+v['t'],0"],
  ['nonzero seed','a+v.t,0','a+v.t,1'],
  ['duplicate records','IE:{t:1031','IE:{t:1,usd:1},IE:{t:1031'],
 ])('rejects %s rather than publishing unverified totals',(_name,from,to)=>{
  const changed=livePage.replace(from,to);expect(changed).not.toBe(livePage);
  expect(()=>parseBoxoffy(liveFeed,changed,metadata,now)).toThrow();
  expect((globalThis as any).__boxoffyExecuted).toBeUndefined();
 });
});

it('reads explicitly numbered ticket and USD day fields without accepting wrong units',()=>{
 const base=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-11-01.html',import.meta.url),'utf8');
 const data=JSON.parse(readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-11-01.json',import.meta.url),'utf8'));
 const page=base.replace(/allTix:(\d+)/,'d2Tix:$1, get allTix(){ return this.d2Tix; }').replace(/allUsd:(\d+)/,'d2Usd:$1, get allUsd(){ return this.d2Usd; }');
 expect(page).not.toBe(base);
 expect(parseBoxoffy(data,page,metadata,new Date('2026-11-01T11:00:00Z')).regions[0]).toMatchObject({tickets:630236,estimatedGross:6207772});
 expect(()=>parseBoxoffy(data,page.replace('return this.d2Tix','return this.d2Usd'),metadata,new Date('2026-11-01T11:00:00Z'))).toThrow();
});

describe('4 November source-declared partial format pricing',()=>{
 const feed=JSON.parse(readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-11-04.json',import.meta.url),'utf8'));
 const page=readFileSync(new URL('./fixtures/boxoffy/ramayana-2026-11-04.html',import.meta.url),'utf8');
 const now=new Date('2026-11-04T05:00:00Z');
 it('reproduces the actual worldwide value and retains unassigned format/language coverage',()=>{
  const r=parseBoxoffy(feed,page,metadata,now);
  expect(validOverseasAdvance(r)).toBe(true);
  expect(r.regions[0]).toMatchObject({tickets:2464353,estimatedGross:14478665});
  expect(r.formats.reduce((n,row)=>n+row.tickets,0)).toBe(194818);
  expect(r.languages.reduce((n,row)=>n+row.tickets,0)).toBe(194818);
  expect(r.dates.reduce((n,row)=>n+row.tickets,0)).toBe(195855);
  expect(r.formatScope).toContain('194,818 of 195,855');expect(r.languageScope).toContain('Partial');
  expect(r.regions.find(row=>row.id==='us')).toMatchObject({partial:true});
  expect(r.regions.find(row=>row.id==='us').note).toContain('Unclassified tickets are not assigned');
 });
 it.each([
  ['modified pricing arithmetic','v+=o.sold*p','v+=o.sold*p+1'],
  ['unsupported default price','return blendedATP();','return 19;'],
  ['modified headline multiplier','usSold*atp','usSold*19'],
  ['executable price callback','v+=o.sold*p','v+=globalThis.__boxoffyPriceExecuted=1'],
 ])('rejects %s instead of guessing a price',(_name,from,to)=>{
  const changed=page.replace(from,to);expect(changed).not.toBe(page);
  expect(()=>parseBoxoffy(feed,changed,metadata,now)).toThrow();
  expect((globalThis as any).__boxoffyPriceExecuted).toBeUndefined();
 });
 it('requires full map/date agreement and rejects over-counted or unequal breakdown coverage',()=>{
  for(const field of ['total','byDate','byFmt','byLang']){
   const d=structuredClone(feed);
   if(field==='total')d.total.sold++;
   else if(field==='byDate')Object.values(d.metros[0].byDate)[0].sold++;
   else if(field==='byFmt')Object.values(d.metros[0].byFmt)[0].sold+=d.total.sold;
   else Object.values(d.metros[0].byLang)[0].sold++;
   expect(()=>parseBoxoffy(d,page,metadata,now)).toThrow();
  }
 });
});
