import {readFileSync} from 'node:fs';
import {describe,expect,it,vi} from 'vitest';
import {load} from 'cheerio';
import {parseSourceMovie} from '../server/box-office/sacnilk.js';
import {readMovie,compactCatalog} from '../server/box-office/catalog-store.js';
import {manualCollections} from '../server/box-office/manual-refresh.js';
import {readDailyTrend} from '../server/box-office/daily-collections.js';
import {total} from '../services/boxOfficeService';
const html=readFileSync(new URL('./fixtures/box-office/spiderman-daily-2026-10-26.html',import.meta.url),'utf8');
const url='https://www.sacnilk.com/movie/Spider_Man_Brand_New_Day_2026';
const at='2026-10-26T22:50:00Z';
const expected={id:'sacnilk-13805',sourceMovieId:'13805'};
const parsed=()=>parseSourceMovie(html,url,at,expected);
const daily=(movie:any,language='all',metric='india_net')=>movie.records.filter((r:any)=>r.scope==='daily'&&r.language===language&&r.metric===metric);

describe('released-film all-language daily collections',()=>{
 it('imports all 89 published days and gross values, including explicit zeroes, independently of language coverage',()=>{
  const movie=parsed(),all=daily(movie);
  expect(all).toHaveLength(89);expect(daily(movie,'all','india_gross')).toHaveLength(89);
  expect(all[0]).toMatchObject({releaseDay:1,collectionDate:'2026-07-30',amount:60.6,currency:'INR'});
  expect(all[2].amount).toBe(70.25);expect(daily(movie,'all','india_gross')[0].amount).toBe(72.4351);
  expect(all.at(-1)).toMatchObject({releaseDay:89,collectionDate:'2026-10-26',amount:0,status:null});
  expect(Number(all.reduce((n:number,r:any)=>n+r.amount,0).toFixed(8))).toBe(500.78);
  expect(new Set(movie.records.map(r=>r.id)).size).toBe(movie.records.length);
 });
 it('retains older cards without article links and their exact dates, while leaving missing language days absent',()=>{
  const movie=parsed(),english=daily(movie,'english'),kannada=daily(movie,'kannada');
  expect(english).toHaveLength(82);expect(english.find((r:any)=>r.releaseDay===88)).toMatchObject({collectionDate:'2026-10-25',amount:0.01,sourceUrl:url});
  expect(kannada.some((r:any)=>r.releaseDay===30)).toBe(false);
  expect(kannada.find((r:any)=>r.releaseDay===31)).toMatchObject({collectionDate:'2026-08-29',amount:0.01});
 });
 it('does not manufacture an all-language total if only language cards are published',()=>{
  const $=load(html);$('#daywiseNetChart').closest('section').remove();
  const movie=parseSourceMovie($.html(),url,at,expected);
  expect(daily(movie)).toHaveLength(0);expect(daily(movie,'english')).toHaveLength(82);
 });
 it('imports explicit released-film language panels with separate net and gross rows',()=>{
  const $=load(html);$('.dw-days').closest('section').remove();$('#daywiseNetChart').closest('section').remove();
  $('body').append(`<nav><button data-ds-dlang="all">All</button><button data-ds-dlang="l1">Hindi</button><button data-ds-dlang="l2">Telugu</button></nav>
   <div data-ds-dpanel="all"><table><thead><tr><th>Day</th><th>India net</th><th>India gross</th></tr></thead><tbody><tr><td><a href="/quicknews/day-1">Day 1</a></td><td>₹60.60 Cr</td><td>₹72.44 Cr</td></tr></tbody></table></div>
   <div data-ds-dpanel="l1"><table><thead><tr><th>Day</th><th>Hindi net</th><th>Hindi gross</th></tr></thead><tbody><tr><td><a href="/quicknews/day-1">Day 1</a></td><td>₹47.50 Cr</td><td>₹57.00 Cr</td></tr></tbody></table></div>
   <div data-ds-dpanel="l2"><table><thead><tr><th>Day</th><th>Telugu net</th><th>Telugu gross</th></tr></thead><tbody><tr><td><a href="/quicknews/day-1">Day 1</a></td><td>₹6.00 Cr</td><td>₹7.05 Cr</td></tr></tbody></table></div>`);
  const movie=parseSourceMovie($.html(),url,at,expected);
  expect([daily(movie)[0].amount,daily(movie,'all','india_gross')[0].amount]).toEqual([60.6,72.44]);
  expect([daily(movie,'hindi')[0].amount,daily(movie,'hindi','india_gross')[0].amount]).toEqual([47.5,57]);
  expect([daily(movie,'telugu')[0].amount,daily(movie,'telugu','india_gross')[0].amount]).toEqual([6,7.05]);
 });
 it('uses verified all-language daily rows when a source omits the matching cumulative card',()=>{
  const movie={records:[{metric:'india_net',scope:'daily',language:'all',collectionDate:'2026-11-05',releaseDay:1,amount:64.85},{metric:'india_net',scope:'daily',language:'hindi',collectionDate:'2026-11-05',releaseDay:1,amount:47.5}]};
  expect(total(movie as any,'india_net')).toBe(64.85);
  movie.records.unshift({metric:'india_net',scope:'cumulative',language:'all',collectionDate:null,amount:70} as any);expect(total(movie as any,'india_net')).toBe(70);
 });
 it('replaces an older cumulative card with a higher complete daily total and keeps worldwide above its markets',()=>{
  const movie={records:[
   {metric:'india_net',scope:'daily',language:'all',collectionDate:'2026-11-05',releaseDay:1,amount:64.85},
   {metric:'india_net',scope:'daily',language:'all',collectionDate:'2026-11-06',releaseDay:2,amount:48.05},
   {metric:'india_gross',scope:'cumulative',language:'all',amount:107.46},
   {metric:'india_gross',scope:'daily',language:'all',collectionDate:'2026-11-05',releaseDay:1,amount:77.5},
   {metric:'india_gross',scope:'daily',language:'all',collectionDate:'2026-11-06',releaseDay:2,amount:57.3},
   {metric:'overseas_gross',scope:'cumulative',language:'all',amount:50},
   {metric:'worldwide_gross',scope:'cumulative',language:'all',amount:127.5},
  ]} as any;
  expect(total(movie,'india_net')).toBe(112.9);expect(total(movie,'india_gross')).toBe(134.8);expect(total(movie,'worldwide_gross')).toBe(184.8);
 });
it('does not present a sparse daily subtotal as a cumulative total',()=>{
 const movie={records:[{metric:'india_net',scope:'daily',language:'all',collectionDate:'2026-11-06',releaseDay:2,amount:20}]} as any;
 expect(total(movie,'india_net')).toBeUndefined();
});
 it('uses the same importer for another released title, identity and release date',()=>{
  const page=html.replaceAll('Spider-Man: Brand New Day','Another Released Film').replaceAll('Spider_Man_Brand_New_Day_2026','Another_2026');
  const movie=parseSourceMovie(page,'https://www.sacnilk.com/movie/Another_2026',at,{id:'another-release'});
  expect(movie.source.verifiedTitle).toBe('Another Released Film');expect(daily(movie)).toHaveLength(89);
  expect(daily(movie)[0].movieId).toBe('another-release');
 });
 it('imports the captured Dhurandhar history and paid preview without adding a missing all-language preview',()=>{
  const body=readFileSync(new URL('./fixtures/box-office/dhurandhar-daily-2026-10-26.html',import.meta.url),'utf8');
  const movie=parseSourceMovie(body,'https://www.sacnilk.com/movie/Dhurandhar_2_2026',at,{id:'sacnilk-13053'});
  expect(daily(movie)).toHaveLength(106);expect(daily(movie,'hindi').find((r:any)=>r.releaseDay===0)).toMatchObject({collectionDate:'2026-03-18',releaseDay:0});
  expect(daily(movie).some((r:any)=>r.releaseDay===0)).toBe(false);
 });
 it('keeps long histories out of single-document catalogue summaries without dropping bookings or changing the full detail',()=>{
  const movie=parsed();movie.records.push({...movie.records[0],id:'booking',scope:'daily',metric:'advance_booking_gross'});
  const summary=compactCatalog({movies:[movie]}).movies[0];
  expect(daily(summary)).toHaveLength(0);expect(daily(movie)).toHaveLength(89);
  expect(summary.records.some((r:any)=>r.id==='booking')).toBe(true);
  expect(summary.records.filter((r:any)=>r.scope==='cumulative')).toEqual(movie.records.filter((r:any)=>r.scope==='cumulative'));
 });
 it('does not sum an all-language card with its chart or with the individual languages',()=>{
  const $=load(html),section=$('.dw-days').first().closest('section').clone();
  section.find('h2').text('All Languages - Daily Net Collection');section.find('.dw-day').slice(1).parent().remove();section.find('.dw-net').text('₹60.60 Cr');$('body').append(section);
  const movie=parseSourceMovie($.html(),url,at,expected);
  expect(daily(movie)).toHaveLength(89);expect(daily(movie)[0].amount).toBe(60.6);
  const conflict=$.html().replace('₹60.60 Cr','₹60.65 Cr');expect(conflict).not.toBe($.html());
  expect(()=>parseSourceMovie(conflict,url,at,expected)).toThrow('Conflicting');
 });
 it.each(['length','duplicate-day','negative','string-money','executable','missing-day-label','wrong-card-date'])('rejects %s rather than guessing a total or executing chart code',kind=>{
  const $=load(html),section=$('#daywiseNetChart').closest('section');
  let code=section.find('script').text();
  if(kind==='length')code=code.replace('const netData = [60.6,','const netData = [');
  if(kind==='duplicate-day')code=code.replace('"Day 2"','"Day 1"');
  if(kind==='negative')code=code.replace('const netData = [60.6,','const netData = [-60.6,');
  if(kind==='string-money')code=code.replace('const netData = [60.6,','const netData = ["60.6",');
  if(kind==='executable')code=code.replace('const netData = [60.6,','const netData = [(()=>{globalThis.__dailyRan=true;return 60.6;})(),');
  if(kind==='missing-day-label')code=code.replace('"Day 1"','"Unknown"');
  if(kind==='wrong-card-date')$('.dw-days').first().find('.dw-dt').first().text('31 Jul 2026');
  section.find('script').text(code);
  expect(()=>parseSourceMovie($.html(),url,at,expected)).toThrow();expect((globalThis as any).__dailyRan).toBeUndefined();
 });
 it('aligns year-boundary chart days by the verified release, without inventing missing labels',()=>{
  const $=load('<section><h2>Daywise Collection Trend</h2><canvas id="daywiseNetChart"></canvas><script>function initDaywiseNetChart(){const labels=["Day 1","Day 3"];const netData=[1,0];}</script></section>');
  expect(readDailyTrend($,'2026-12-31',[])).toEqual([{day:1,date:'2026-12-31',net:1,gross:null},{day:3,date:'2027-01-02',net:0,gross:null}]);
 });
 it('keeps a source-empty trend empty rather than publishing an invented zero day',()=>{
  const $=load('<section><h2>Daywise Collection Trend</h2><canvas id="daywiseNetChart"></canvas><script>function initDaywiseNetChart(){const labels=[];const netData=[];const grossData=[];}</script></section>');
  expect(readDailyTrend($,'2026-07-30',[])).toEqual([]);
 });
 it.each([false,true])('publishes detailed daily totals through the real manual refresh, with preview isolation (%s)',async preview=>{
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(at);vi.stubEnv('VERCEL_ENV',preview?'preview':'production');
  try{
   const seed=parsed();Object.assign(seed.source,{availableLanguages:['English'],tmdbId:969681,filmeeMovieId:'969681'});seed.records=seed.records.filter(r=>r.language!=='all'||r.scope!=='daily');
   const saved=new Map<string,any>([['box_office_catalog/english-2026',{language:'English',movies:[seed]}],['box_office_movies/'+seed.source.id,seed]]);
   const before=structuredClone([...saved]);let chain=Promise.resolve();
   const db={doc:(path:string)=>({path,get:async()=>({data:()=>structuredClone(saved.get(path))})}),runTransaction:(fn:any)=>{
    const work=chain.then(async()=>{const writes:any[]=[];const result=await fn({get:(r:any)=>r.get(),set:(r:any,v:any)=>writes.push([r.path,structuredClone(v)])});writes.forEach(([p,v])=>saved.set(p,v));return result;});chain=work.catch(()=>{});return work;
   }};
   const fetcher=vi.fn(async()=>new Response(html));
   const run=(store:any,scope:any)=>manualCollections(store,scope,{preview,fetcher});
   const result=await run(db,{language:'English',movie:seed.source.id});
   expect(result).toMatchObject({status:'refreshed',preview});expect(daily(result.data.movies[0])).toHaveLength(89);
   expect(daily(result.data.movies[0],'english')).toHaveLength(82);
   if(preview)expect([...saved].filter(([p])=>!p.startsWith('box_office_public_refresh/'))).toEqual(before);
   else expect(daily(await readMovie(db,seed.source.id,'English',{readOnly:true}))).toHaveLength(89);
   expect(fetcher).toHaveBeenCalledOnce();
  }finally{vi.useRealTimers();vi.unstubAllEnvs();}
 });
});
