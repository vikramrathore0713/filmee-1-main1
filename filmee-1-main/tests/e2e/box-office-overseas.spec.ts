import {test,expect} from '@playwright/test';
import capture from '../../server/box-office/boxoffy-snapshot.json' with {type:'json'};
import {readFileSync} from 'node:fs';
import {parseBoxoffy,overseasMovie} from '../../server/box-office/boxoffy.js';
import chainFeed from '../fixtures/boxoffy/ramayana-chain-scopes.json' with {type:'json'};

async function open(page:any,movie=structuredClone(capture)){
 await page.clock.install({time:new Date(Date.parse(movie.overseasAdvance.fetchedAt)+60000)});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.route('https://**/*',route=>route.abort());
 // MovieDetails also imports the public prediction service; keep this fixture
 // independent of a developer's local Firebase configuration and credentials.
 await page.route('**/src/firebase.ts*',route=>route.fulfill({contentType:'application/javascript',body:"export const auth={authStateReady:async()=>{},currentUser:null};export const db={};export const firebaseApp={};export const authPersistenceReady=Promise.resolve();export const loadAnalytics=async()=>null;"}));
 await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',body:"export const useAuth=()=>({user:null,loading:false});"}));
 await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:"export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';export const mockDb={getMe:async()=>null,getUserMovies:async()=>[],getMovieReviews:async()=>[],getUserMovieStatus:async()=>null,getMovieInterestState:async()=>({interested:false,count:0}),subscribeToUnreadNotificationCount:()=>()=>{}};"}));
 await page.route('**/services/movieInterestSubscription.ts*',route=>route.fulfill({contentType:'application/javascript',body:'export function subscribeMovieInterests(ids,_viewer,publish){publish(Object.fromEntries(ids.map(id=>[id,{count:0,interested:false}])));return()=>{};}'}));
 await page.route('**/api/box-office?**',route=>route.fulfill({json:new URL(route.request().url()).searchParams.has('tmdb')?{sourceId:movie.source.id}:{movies:[movie]}}));
 await page.goto('/tests/e2e/fixtures/box-office.html');
 await page.getByRole('button',{name:'Box Office',exact:true}).click();
}
test('overseas Advance opens the Filmee film, separates countries and shows compact native breakdowns',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});await open(page);
 await expect(page.locator('main.box-office-catalog [data-box-office-card]')).toHaveCount(0);
 await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');
 const card=page.locator('[data-box-office-card]').filter({hasText:capture.source.verifiedTitle});
 await expect(card).toContainText('Worldwide advance');await expect(card).toContainText('$738k');await expect(card).toContainText('39,489 tickets');await expect(card).not.toContainText('₹');
 await card.click();const detail=page.locator('main.box-office-detail');const hero=detail.getByRole('region',{name:'Overseas advance summary',exact:true});
 await expect(hero).toContainText('Estimated ticket value');await expect(hero).toContainText('39,489');await expect(hero).toContainText('Worldwide advance booking');
 await expect(hero.getByRole('link',{name:`Open movie details for ${capture.source.verifiedTitle}`})).toHaveAttribute('href','/movie/656908');
 const world=detail.getByRole('region',{name:'Worldwide by market'});await expect(world).toContainText('North America');await expect(world).toContainText('$102k');await expect(world).toContainText('$66.5k');await expect(world.locator('li')).toHaveCount(3);
 const market=detail.getByRole('combobox',{name:'Overseas market'});await expect(market).toHaveValue('worldwide');await market.selectOption('north-america');
 const countries=detail.getByRole('region',{name:'North America by country'});await expect(countries).toContainText('United States');await expect(countries).toContainText('Canada');await expect(hero).toContainText('$570k');
 await market.selectOption('us');await expect(hero).toContainText('$551k');await expect(hero).toContainText('28,438');
 await detail.locator('summary').filter({hasText:'By show date'}).click();await expect(detail.getByText('4 Nov',{exact:true})).toBeVisible();
 await market.selectOption('au');await expect(hero).toContainText('A$101k');await expect(hero).toContainText('3,900');await expect(hero).toContainText('Tickets · counted minimum');await expect(detail).not.toContainText('US$');
 await market.selectOption('ca');await expect(hero).toContainText('$19.1k');await expect(hero).toContainText('1,473');
 await market.selectOption('uk');await expect(hero).toContainText('£76.7k');await expect(hero).toContainText('5,678');await expect(hero).toContainText('1,436');await expect(hero).toContainText('101 of 101');await expect(hero).not.toContainText('$');
 await expect(detail.locator('summary').filter({hasText:'By show date'})).toContainText('United Kingdom · Source estimate');await expect(detail.locator('summary').filter({hasText:'By show date'})).not.toContainText('Counted tickets');
 await detail.locator('summary').filter({hasText:'By show date'}).click();await expect(detail.getByText('1,873',{exact:true})).toBeVisible();await expect(market.getByRole('option',{name:'Middle East'})).toHaveCount(0);
 await market.selectOption('worldwide');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('overseas-mobile.png'),fullPage:true});
 await page.setViewportSize({width:320,height:740});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.setViewportSize({width:1440,height:900});await page.screenshot({path:info.outputPath('overseas-desktop.png'),fullPage:true});
});
test('the guest movie page shows the worldwide amount and opens the report with Worldwide selected',async({page},info)=>{
 await page.setViewportSize({width:320,height:780});
 await page.route('**/services/experienceService.ts*',route=>route.fulfill({contentType:'application/javascript',body:'export const getWeeklyExperienceMovie=async()=>null;'}));
 await page.route('**/api/bookmyshow-interests?**',route=>route.fulfill({json:{status:'unavailable',listings:[]}}));
 await page.route('**/api/tmdb?**',route=>route.fulfill({json:{id:656908,title:capture.source.verifiedTitle,release_date:capture.source.releaseDate,genres:[],overview:'Ramayana',credits:{cast:[],crew:[]},videos:{results:[]},images:{backdrops:[],posters:[],logos:[]},recommendations:{results:[]}}}));
 await open(page);await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');await page.locator('[data-box-office-card]').click();
 await page.getByRole('link',{name:`Open movie details for ${capture.source.verifiedTitle}`}).click();
 // Visible incoming details may still be translated in their fixed route layer.
 // Measure the final movie layout after the same handoff used by other layout tests.
 await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route','/movie/656908');
 await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
 const entry=page.getByRole('button',{name:/Box Office.*\$738k worldwide advance/});await expect(entry).toBeVisible();await expect(entry).toContainText('Estimated');
 expect((await entry.boundingBox())!.height).toBeLessThan(120);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await entry.screenshot({path:info.outputPath('movie-worldwide-total-320.png')});
 await entry.click();await expect(page.locator('main.box-office-detail').filter({visible:true}).getByRole('combobox',{name:'Overseas market'})).toHaveValue('worldwide');
});
test('the top-right refresh updates overseas figures without a schedule, while failures retain saved data',async({page})=>{
 await open(page);await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');await page.locator('[data-box-office-card]').click();
 const detail=page.locator('main.box-office-detail'),button=detail.getByRole('button',{name:'Refresh box office collections'});
 const updated=structuredClone(capture);for(const row of updated.overseasAdvance.regions)if(['worldwide','north-america','us'].includes(row.id))row.tickets+=500;updated.overseasAdvance.fetchedAt=new Date(Date.parse(capture.overseasAdvance.fetchedAt)+120000).toISOString();
 let requests=0;
 await page.route('**/api/box-office?**refresh=1',async route=>{
  requests++;const url=new URL(route.request().url());expect(route.request().method()).toBe('POST');expect(url.searchParams.get('movie')).toBe(capture.source.id);
  await route.fulfill({status:requests===1?200:503,json:{status:requests===1?'refreshed':'failed',scopeMatched:true,retryAfter:requests===1?1:30,data:{movies:[updated]}}});
 });
 await button.click();await expect(detail.getByRole('region',{name:'Overseas advance summary'})).toContainText('39,989');
 await page.clock.fastForward(2000);await button.click();await expect(detail).toContainText('Refresh is delayed. Saved figures remain available');await expect(detail.getByRole('region',{name:'Overseas advance summary'})).toContainText('39,989');
 expect(requests).toBe(2);
});
test('released collections stay in INR with overseas bookings in expandable advance details',async({page})=>{
 const movie:any=structuredClone(capture);movie.source.advanceOnly=false;movie.source.releaseDate='2026-10-17';movie.records=[{id:'ww',metric:'worldwide_gross',scope:'cumulative',language:'all',amount:100,importedAt:'2026-10-18T01:00:00Z'}];
 await open(page,movie);const card=page.locator('[data-box-office-card]');await expect(card).toContainText('₹100 cr');await expect(card).not.toContainText('US$');await card.click();
 const detail=page.locator('main.box-office-detail');await expect(detail.getByRole('region',{name:'Collection summary',exact:true})).toContainText('₹100 cr');
 const bookings=detail.locator('.fc-fold').filter({has:page.locator('summary').filter({hasText:'Advance bookings'})});await expect(bookings).not.toHaveAttribute('open','');await bookings.locator('summary').first().click();await expect(bookings.getByRole('region',{name:'Overseas advance summary'})).toContainText('$738k');
});

test('new counted markets appear in worldwide totals and filters without missing coverage numbers',async({page})=>{
 const movie=structuredClone(capture);
 movie.overseasAdvance=parseBoxoffy(
  JSON.parse(readFileSync(new URL('../fixtures/boxoffy/ramayana-refreshed.json',import.meta.url),'utf8')),
  readFileSync(new URL('../fixtures/boxoffy/ramayana-new-markets.html',import.meta.url),'utf8'),
  {id:'656908',title:movie.source.verifiedTitle,releaseDate:movie.source.releaseDate,posterPath:movie.source.posterPath},
  new Date('2026-10-18T19:00:00Z'),
 );
 await open(page,movie);await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');
 const card=page.locator('[data-box-office-card]');await expect(card).toContainText('$763k');await card.click();
 const detail=page.locator('main.box-office-detail'),hero=detail.getByRole('region',{name:'Overseas advance summary',exact:true});
 await expect(hero).toContainText('40,666');await expect(hero).toContainText('Markets tracked');
 const market=detail.getByRole('combobox',{name:'Overseas market'});
 await expect(detail.getByRole('region',{name:'Worldwide by market'})).toContainText('Germany');
 await market.selectOption('market-de');await expect(hero).toContainText('$25k');await expect(hero).toContainText('1,177');
 await expect(detail).not.toContainText('NaN');await expect(hero).not.toContainText('Shows counted');
 await page.setViewportSize({width:320,height:780});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('updated UK headline and Cineworld-only dates refresh together without mislabelling blocked seats as sales',async({page})=>{
 const movie=structuredClone(capture);
 movie.overseasAdvance=parseBoxoffy(chainFeed,readFileSync(new URL('../fixtures/boxoffy/ramayana-chain-scopes.html',import.meta.url),'utf8'),{id:'656908',title:movie.source.verifiedTitle,releaseDate:movie.source.releaseDate,posterPath:movie.source.posterPath},new Date('2026-10-19T13:10:00Z'));
 movie.overseasAdvanceUnavailable=false;
 await page.setViewportSize({width:393,height:852});await open(page,movie);
 await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');await page.locator('[data-box-office-card]').click();
 const detail=page.locator('main.box-office-detail'),hero=detail.getByRole('region',{name:'Overseas advance summary',exact:true});
 await expect(hero).toContainText('$841k');await expect(hero).toContainText('44,841');
 await detail.getByRole('combobox',{name:'Overseas market'}).selectOption('uk');
 await expect(hero).toContainText('5,472');await expect(hero).toContainText('Seats unavailable');await expect(hero).toContainText('£73.9k');
 await expect(detail.getByRole('region',{name:'Overseas market selection'})).toContainText('487 modelled Showcase seats');
 const dates=detail.locator('summary').filter({hasText:'By show date'});await expect(dates).toContainText('Cineworld only');await dates.click();
 await expect(detail.getByText('1,888',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('refreshed overseas report includes Netherlands and a real Sweden zero without stale or missing-money placeholders',async({page})=>{
 const {readFileSync}=await import('node:fs');
 const raw=JSON.parse(readFileSync(new URL('../fixtures/boxoffy/ramayana-zero-market.json',import.meta.url),'utf8')),html=readFileSync(new URL('../fixtures/boxoffy/ramayana-zero-market.html',import.meta.url),'utf8');
 const report=parseBoxoffy(raw,html,{id:'656908',title:capture.source.verifiedTitle,releaseDate:'2026-11-05'},new Date('2026-10-20T22:10:00Z'));
 const next=overseasMovie({id:'656908',title:capture.source.verifiedTitle,releaseDate:'2026-11-05',posterPath:null},report);
 await open(page);await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');await page.locator('[data-box-office-card]').click();
 const detail=page.locator('main.box-office-detail:not([inert] *)').filter({visible:true}),hero=detail.getByRole('region',{name:'Overseas advance summary',exact:true});
 await page.route('**/api/box-office?**refresh=1',route=>route.fulfill({json:{status:'refreshed',scopeMatched:true,retryAfter:0,preview:false,data:{movies:[next]}}}));
 await detail.getByRole('button',{name:'Refresh box office collections'}).click();await expect(hero).toContainText('$1.27M');await expect(hero).toContainText('85,891');
 const markets=detail.getByRole('region',{name:'Worldwide by market'});await expect(markets).toContainText('Netherlands');await expect(markets).toContainText('Sweden');
 const market=detail.getByRole('combobox',{name:'Overseas market'});await market.selectOption('market-nl');await expect(hero).toContainText('$24.3k');await expect(hero).toContainText('1,546');
 await market.selectOption('market-se');await expect(hero).toContainText('$0');await expect(hero).toContainText('Sweden');await expect(hero).not.toContainText(/Unavailable|Coming soon/);await expect(detail).not.toContainText(/boxoffy|sacnilk|tracktollywood/i);
});

test('manual refresh publishes the expanded UK total without assigning other chains to Cineworld dates',async({page},info)=>{
 const raw=JSON.parse(readFileSync(new URL('../fixtures/boxoffy/ramayana-2026-10-25.json',import.meta.url),'utf8'));
 const html=readFileSync(new URL('../fixtures/boxoffy/ramayana-2026-10-25.html',import.meta.url),'utf8');
 const meta={id:'656908',title:capture.source.verifiedTitle,releaseDate:'2026-11-05',posterPath:null};
 const next=overseasMovie(meta,parseBoxoffy(raw,html,meta,new Date('2026-10-25T02:00:00Z')));
 const old={...structuredClone(capture),overseasAdvanceUnavailable:true,stale:true};
 await page.setViewportSize({width:info.project.name.startsWith('mobile')?390:1440,height:900});
 await open(page,old);await page.clock.setFixedTime(new Date('2026-10-25T02:00:00Z'));
 await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');await page.locator('[data-box-office-card]').click();
 const detail=page.locator('main.box-office-detail').filter({visible:true}),hero=detail.getByRole('region',{name:'Overseas advance summary',exact:true});
 await page.route('**/api/box-office?**refresh=1',route=>route.fulfill({json:{status:'refreshed',scopeMatched:true,retryAfter:0,preview:false,data:{movies:[next]}}}));
 await detail.getByRole('button',{name:'Refresh box office collections'}).click();
 await expect(hero).toContainText('$3.06M');await expect(hero).toContainText('2,83,538');
 await detail.getByRole('combobox',{name:'Overseas market'}).selectOption('uk');
 await expect(hero).toContainText('10,844');await expect(hero).toContainText('£146k');
 const market=detail.getByRole('region',{name:'Overseas market selection'});
 await expect(market).toContainText('1,687 Vue');await expect(market).toContainText('366 other-chain');await expect(market).not.toContainText('modelled Showcase');
 const dates=detail.locator('summary').filter({hasText:'By show date'});await expect(dates).toContainText('Cineworld only');await dates.click();
 await expect(detail.getByText('3,376',{exact:true})).toBeVisible();await expect(detail.getByText('1,665',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('uk-expanded-refresh.png'),fullPage:true});
});

test('an overdue overseas report picks up recovered figures without losing the selected market',async({page},info)=>{
 const at=new Date('2026-10-26T11:30:00Z');
 const raw=JSON.parse(readFileSync(new URL('../fixtures/boxoffy/ramayana-2026-10-26.json',import.meta.url),'utf8'));
 const html=readFileSync(new URL('../fixtures/boxoffy/ramayana-2026-10-26.html',import.meta.url),'utf8');
 const meta={id:'656908',title:capture.source.verifiedTitle,releaseDate:'2026-11-04',releaseDates:[{iso_3166_1:'IN',release_dates:[{type:3,release_date:'2026-11-05T00:00:00.000Z'}]}]};
 const next=overseasMovie({...meta,releaseDate:'2026-11-05'},parseBoxoffy(raw,html,meta,at));
 const saved={...structuredClone(capture),storage:'firestore',overseasAdvanceUnavailable:true,stale:true};
 await page.setViewportSize({width:info.project.name.startsWith('mobile')?390:1440,height:900});
 await open(page,saved);await page.clock.setFixedTime(at);
 await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');
 await page.locator('[data-box-office-card]').filter({hasText:capture.source.verifiedTitle}).click();
 const detail=page.locator('main.box-office-detail'),market=detail.getByRole('combobox',{name:'Overseas market'});
 await market.selectOption('uk');await expect(detail.getByText('Refresh delayed · Showing saved overseas figures.')).toBeVisible();
 Object.assign(saved,next,{storage:'firestore'});
 await page.clock.fastForward(30_000);await page.clock.runFor(100);
 await expect(detail.getByText('Refresh delayed · Showing saved overseas figures.')).toHaveCount(0);
 await expect(market).toHaveValue('uk');
 const hero=detail.getByRole('region',{name:'Overseas advance summary',exact:true});await expect(hero).toContainText('10,844');
 await market.selectOption('worldwide');await expect(hero).toContainText('3,23,144');await expect(hero).toContainText('$3.42M');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('overseas-recovered-2026-10-26.png'),fullPage:true});
});

test('expanded source estimates remain labelled separately from measured dates and native currencies',async({page},info)=>{
 const json=JSON.parse(readFileSync(new URL('../fixtures/boxoffy/ramayana-2026-10-27.json',import.meta.url),'utf8')),html=readFileSync(new URL('../fixtures/boxoffy/ramayana-2026-10-27.html',import.meta.url),'utf8');
 const meta={id:'656908',title:capture.source.verifiedTitle,releaseDate:'2026-11-05',posterPath:null},report=parseBoxoffy(json,html,meta,new Date('2026-10-27T23:00:00Z'));
 await open(page,overseasMovie(meta,report));await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');await page.locator('[data-box-office-card]').click();
 const detail=page.locator('main.box-office-detail').filter({visible:true}),hero=detail.getByRole('region',{name:'Overseas advance summary',exact:true}),market=detail.getByRole('combobox',{name:'Overseas market'});
 await expect(hero).toContainText('$4.14M');await expect(hero).toContainText('3,97,803');
 await expect(detail.getByRole('region',{name:'Overseas market selection'})).toContainText('source-modelled Odeon and Village');
 await market.selectOption('uk');await expect(hero).toContainText('17,521');await expect(hero).toContainText('£237k');await expect(detail.getByRole('region',{name:'Overseas market selection'})).toContainText('5,069 Odeon tickets estimated');
 await expect(detail.locator('summary').filter({hasText:'By show date'})).toContainText('Partial dated coverage');
 await market.selectOption('au');await expect(hero).toContainText('A$391k');await expect(hero).toContainText('15,246');
 await market.selectOption('us');await expect(hero).toContainText('90,879');await expect(detail.getByRole('region',{name:'Overseas market selection'})).toContainText('807 independently tracked tickets');await expect(detail.locator('summary').filter({hasText:'By show date'})).toContainText('Map dates only');
 await market.selectOption('market-ph');await expect(hero).toContainText('$557');await market.selectOption('market-af');await expect(hero).toContainText('$4.89k');
 for(const theme of ['dark','light'])for(const width of [320,390,1440]){
  await page.evaluate(theme=>{document.documentElement.classList.remove('light','dark');document.documentElement.classList.add(theme);},theme);await page.setViewportSize({width,height:900});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.screenshot({path:info.outputPath('ramayana-overseas-expanded-estimates.png'),fullPage:true});
});
