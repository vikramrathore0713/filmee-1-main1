import {expect,test} from '@playwright/test';
const now=new Date('2026-10-14T12:00:00Z');
const base={upcoming:true,observedAt:'2026-10-14T03:42:01.000Z',posterPath:'/poster.jpg',releaseDate:'2026-12-16'};
const movies=[{...base,movieId:'1003596',eventId:'ET00439706',title:'Avengers: Doomsday',totalInterested:383000,dailyGain:2000,weeklyGain:16000},{...base,movieId:'1235057',eventId:'ET00384768',title:'Love & War',totalInterested:207000,dailyGain:0,weeklyGain:1000},{...base,movieId:'656908',eventId:'ET00451914',title:'Ramayana',totalInterested:161000,dailyGain:3000,weeklyGain:11000},{...base,movieId:'881903',eventId:'ET00452121',title:'Spirit',totalInterested:151000,dailyGain:0,weeklyGain:1000,releaseDate:null},{...base,movieId:'1475768',eventId:'ET00452351',title:'Maatrubhumi: May War Rest in Peace',totalInterested:119000,dailyGain:0,weeklyGain:0,releaseDate:null},{...base,movieId:'1145110',eventId:'ET00455480',title:'King',totalInterested:92900,dailyGain:200,weeklyGain:1200},{...base,movieId:'920708',eventId:'ET00471138',title:'Varanasi',totalInterested:82400,dailyGain:100,weeklyGain:1100,releaseDate:'2027-04-07'}];
const payload={schemaVersion:1,preparedAt:now.toISOString(),sourceUpdatedAt:base.observedAt,status:'available',movies,windowDays:120};
async function prepare(page:any){
 await page.clock.install({time:now});await page.route('https://**/*',(route:any)=>route.abort());
 await page.route('**/components/AuthProvider.tsx*',(route:any)=>route.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({user:null,loading:false});'}));
 await page.route('**/api/bookmyshow-interests?tracker=1',(route:any)=>route.fulfill({json:payload}));
}
for(const width of [320,360,393,430,1440])test(`${width}px guest cards fit and preserve 60px 2:3 posters`,async({page},info)=>{
 await page.setViewportSize({width,height:900});await prepare(page);await page.goto('/tests/e2e/fixtures/bms-tracker.html');
 await expect(page.getByRole('heading',{name:'BMS Interest',exact:true})).toBeVisible();const cards=page.locator('[data-bms-movie]');await expect(cards).toHaveCount(5);
 await expect(cards.first()).toContainText('Ramayana');await expect(cards.first()).toContainText('1,61,000');await expect(cards.first()).toContainText('+3,000 since previous day');await expect(cards.first()).toContainText('+11,000 7D');
 const rect=await cards.first().locator('[data-film-poster]').boundingBox();expect(rect!.width).toBe(60);expect(rect!.height).toBe(90);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth)).toBe(false);
 expect(await cards.first().evaluate(el=>getComputedStyle(el).backgroundImage)).toBe('none');
 await expect(page.locator('svg.spark,svg.bms-chart,canvas')).toHaveCount(0);await expect(page.getByText(/sign in|create account/i)).toHaveCount(0);
 await page.screenshot({path:info.outputPath(`bms-tracker-${width}.png`)});
});
test('tabs update ranking without new requests; all cards open the native public movie route',async({page})=>{
 await prepare(page);let requests=0;await page.route('**/api/bookmyshow-interests?tracker=1',route=>{requests++;return route.fulfill({json:payload});});await page.goto('/tests/e2e/fixtures/bms-tracker.html');
 const cards=page.locator('[data-bms-movie]');await expect(cards.first()).toContainText('Ramayana');
 await page.getByRole('tab',{name:'7 days',exact:true}).click();await expect(cards.first()).toContainText('Avengers');await expect(cards.nth(2)).toContainText('King');
 await page.getByRole('tab',{name:'Total',exact:true}).click();await expect(cards.nth(1)).toContainText('Love & War');await expect(cards.nth(4)).toContainText('Maatrubhumi');await expect(cards.nth(4)).toContainText('Release date TBA');
 expect(requests).toBe(1);await expect(cards.first()).toHaveAttribute('href','/movie/1003596');await cards.first().click();await expect(page.getByRole('heading',{name:'Public movie detail'})).toBeVisible();
});
test('shows actual per-movie checks and the latest count time in IST, not the publication time or device timezone',async({page})=>{
 await prepare(page);await page.emulateMedia({colorScheme:'dark'});
 const observedAt='2026-10-14T11:45:00.000Z';
 await page.route('**/api/bookmyshow-interests?tracker=1',route=>route.fulfill({json:{...payload,sourceUpdatedAt:observedAt,movies:movies.map(m=>m.movieId==='656908'?{...m,observedAt}:m)}}));
 await page.goto('/tests/e2e/fixtures/bms-tracker.html');
 await expect(page.locator('[data-bms-movie="656908"] time')).toHaveAttribute('datetime',observedAt);
 await expect(page.locator('[data-bms-movie="656908"] time')).toHaveText(/5:15 pm IST/i);
 await expect(page.locator('.bms-tracker-footer time')).toHaveAttribute('datetime',observedAt);
 await expect(page.locator('.bms-tracker-footer')).toContainText(/Latest count check.*5:15 pm IST/i);
});
test('missing history is neutral, true zero is zero, and cached figures survive a failed request',async({page})=>{
 await prepare(page);const data={...payload,movies:movies.map(m=>m.movieId==='656908'?{...m,dailyGain:null,weeklyGain:null}:m)};
 await page.addInitScript(value=>localStorage.setItem('filmee:bms-tracker:v1',JSON.stringify(value)),data);
 await page.route('**/api/bookmyshow-interests?tracker=1',route=>route.fulfill({status:503,json:{status:'unavailable'}}));await page.goto('/tests/e2e/fixtures/bms-tracker.html');
 await page.getByRole('tab',{name:'Total',exact:true}).click();const ramayana=page.locator('[data-bms-movie="656908"]');await expect(ramayana).toContainText('— since previous day');await expect(ramayana).toContainText('— 7D');await expect(page.locator('[data-bms-movie="1235057"]')).toContainText('+0 since previous day');
 await page.clock.runFor(6000);await expect(page.getByText(/Showing last saved update/)).toBeVisible();await expect(page.locator('[data-bms-movie]')).toHaveCount(5);await expect(page.getByRole('button',{name:'Try again'})).toHaveCount(0);
 await expect(page.locator('.bms-tracker-footer')).toContainText('— means a verified gain isn’t available for that period.');
});
test('loading, empty and network-error states are useful and search filters locally',async({page})=>{
 await prepare(page);await page.route('**/api/bookmyshow-interests?tracker=1',route=>route.fulfill({json:{...payload,movies:[]}}));await page.goto('/tests/e2e/fixtures/bms-tracker.html');await expect(page.getByText(/No upcoming films/)).toBeVisible();
 await page.route('**/api/bookmyshow-interests?tracker=1',route=>route.fulfill({json:payload}));await page.reload();await expect(page.locator('[data-bms-movie]')).toHaveCount(5);
 await page.getByRole('button',{name:'Search movies',exact:true}).click();await page.getByRole('searchbox').fill('Spirit');await expect(page.locator('[data-bms-movie]')).toHaveCount(1);
 await page.evaluate(()=>localStorage.clear());await page.route('**/api/bookmyshow-interests?tracker=1',route=>route.fulfill({status:503,json:{}}));await page.reload();await expect(page.getByText('Loading movie interests')).toBeAttached();await page.clock.runFor(7000);await expect(page.getByText(/temporarily unavailable/)).toBeVisible();
});
test('the actual public app route opens for guests and movie cards reach existing details',async({page})=>{
 await page.clock.install({time:now});await page.route('https://**/*',route=>route.abort());
 await page.route('**/src/firebase.ts*',route=>route.fulfill({contentType:'application/javascript',body:'export const auth={currentUser:null,authStateReady:async()=>{}},db={},firebaseApp={},authPersistenceReady=Promise.resolve();export const loadAnalytics=async()=>null;'}));
 await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:`export const DEFAULT_AVATAR='/filmee-mark.svg',TMDB_API='/api/tmdb',TMDB_IMAGE_BASE='/images',TMDB_BACKDROP_BASE='/images';export const mockDb={getMe:async()=>null,getMovieReviews:async()=>[],getUserMovieStatus:async()=>null,getMovieInterestState:async()=>({count:0,interested:false})};`}));
 await page.route('**/services/movieInterestSubscription.ts*',route=>route.fulfill({contentType:'application/javascript',body:'export function subscribeMovieInterests(ids,_viewer,publish){publish(Object.fromEntries(ids.map(id=>[id,{count:0,interested:false}])));return()=>{};}'}));
 await page.route('**/services/authSessionService.ts*',route=>route.fulfill({contentType:'application/javascript',body:'export const authSessionService={getCachedUser:()=>null,subscribe:callback=>{callback(null);return()=>{};}};'}));
 await page.route('**/api/bookmyshow-interests?tracker=1',route=>route.fulfill({json:payload}));
 await page.route('**/api/tmdb?**',route=>route.fulfill({json:{id:656908,title:'Ramayana',release_date:'2026-11-05',genres:[],overview:'Upcoming movie',credits:{cast:[],crew:[]},videos:{results:[]},images:{backdrops:[],posters:[],logos:[]},recommendations:{results:[]}}}));
 await page.route('**/api/box-office**',route=>route.fulfill({json:{sourceId:null}}));
 await page.goto('/bms-tracker');await expect(page.getByRole('heading',{name:'BMS Interest',exact:true})).toBeVisible();await expect(page).toHaveURL(/\/bms-tracker$/);
 await page.locator('[data-bms-movie="656908"]').click();await expect(page).toHaveURL(/\/movie\/656908$/);await expect(page.getByRole('heading',{name:'Ramayana',exact:true})).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('guests can share the selected tracker tab without a login prompt',async({page})=>{
 await prepare(page);const poster={headers:{'Access-Control-Allow-Origin':'*'},contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#454064"/></svg>'};
 await page.route('https://image.tmdb.org/t/p/**',r=>r.fulfill(poster));await page.route('**/api/tmdb?image=**',r=>r.fulfill(poster));
 await page.addInitScript(()=>{Object.defineProperty(navigator,'share',{configurable:true,value:async(value:any)=>{(window as any).__sharedTracker=value;}});Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});});await page.goto('/tests/e2e/fixtures/bms-tracker.html');await page.getByRole('tab',{name:'7 days',exact:true}).click();await page.getByRole('button',{name:'Share tracker',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Share BMS tracker'});await expect(dialog.getByRole('button',{name:'Share image',exact:true})).toBeEnabled();await dialog.getByRole('button',{name:'Share image',exact:true}).click();expect(await page.evaluate(()=>(window as any).__sharedTracker.url)).toBe('https://www.filmeeweb.com/bms-tracker?sort=weekly');await expect(page.getByText(/sign in|create account/i)).toHaveCount(0);
});
test('saved figures remain readable in Filmee light theme with no overflow',async({page})=>{
 await prepare(page);await page.setViewportSize({width:320,height:852});await page.goto('/tests/e2e/fixtures/bms-tracker.html');await page.evaluate(()=>{document.documentElement.className='light';});await expect(page.locator('[data-bms-movie]')).toHaveCount(5);await expect(page.locator('.bms-daily-gain').first()).toHaveCSS('color','rgb(37, 116, 90)');expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});

test('guests can refresh live counts and gains from the top-right icon without duplicate taps',async({page})=>{
 await prepare(page);let calls=0;let finish!:()=>void;const blocked=new Promise<void>(r=>finish=r);
 await page.route('**/api/bookmyshow-interests?tracker=1&refresh=1',async route=>{calls++;expect(route.request().method()).toBe('POST');expect(route.request().headers().authorization).toBeUndefined();await blocked;await route.fulfill({json:{status:'refreshed',retryAfter:120,completedAt:now.toISOString(),data:{...payload,movies:movies.map(m=>m.movieId==='656908'?{...m,totalInterested:172000,dailyGain:4000,weeklyGain:15000}:m)}}});});
 await page.goto('/tests/e2e/fixtures/bms-tracker.html');const button=page.getByRole('button',{name:'Refresh BMS tracker',exact:true});await expect(button).toBeVisible();const header=await button.boundingBox();const search=await page.getByRole('button',{name:'Search movies',exact:true}).boundingBox();expect(header!.x).toBeGreaterThan(search!.x);
 await button.click();await expect(button).toBeDisabled();await expect(page.locator('[data-bms-movie="656908"]')).toContainText('1,61,000');finish();await expect(page.locator('[data-bms-movie="656908"]')).toContainText('1,72,000');await expect(page.locator('[data-bms-movie="656908"]')).toContainText('+4,000 since previous day');await expect(page.getByText('BMS counts and interest gains refreshed.')).toBeVisible();expect(calls).toBe(1);expect(await page.evaluate(()=>localStorage.getItem('filmee:bms-manual-refresh'))).toBe(now.toISOString());
});
test('a shared running refresh is polled without additional scrape requests',async({page})=>{
 await prepare(page);let posts=0,reads=0;await page.route('**/api/bookmyshow-interests?tracker=1&refresh=1',route=>{if(route.request().method()==='POST'){posts++;return route.fulfill({status:202,json:{status:'running',retryAfter:60}});}reads++;return route.fulfill({json:{status:'refreshed',retryAfter:100,completedAt:now.toISOString(),data:{...payload,movies:movies.map(m=>m.movieId==='656908'?{...m,totalInterested:172000}:m)}}});});
 await page.goto('/tests/e2e/fixtures/bms-tracker.html');await page.getByRole('button',{name:'Refresh BMS tracker'}).click();await expect(page.getByText(/A shared refresh is running/)).toBeVisible();await page.clock.runFor(5500);await expect(page.locator('[data-bms-movie="656908"]')).toContainText('1,72,000');expect(posts).toBe(1);expect(reads).toBe(1);
});
test('refresh displays reference gains alongside a newer independent BMS total in all rankings',async({page})=>{
 await prepare(page);
 const data={...payload,movies:movies.map(m=>m.movieId==='656908'?{...m,totalInterested:333000,publishedCount:'333K+',dailyGain:61000,weeklyGain:147000}:m)};
 await page.route('**/api/bookmyshow-interests?tracker=1&refresh=1',route=>route.fulfill({json:{status:'refreshed',retryAfter:120,completedAt:now.toISOString(),data}}));
 await page.goto('/tests/e2e/fixtures/bms-tracker.html');await page.getByRole('button',{name:'Refresh BMS tracker'}).click();
 const card=page.locator('[data-bms-movie="656908"]');
 for(const tab of ['Today','7 days','Total']){
  await page.getByRole('tab',{name:tab,exact:true}).click();
  await expect(card).toContainText('333K+');await expect(card).toContainText('+61,000 since previous day');await expect(card).toContainText('+1,47,000 7D');
 }
 await expect(page.locator('[data-bms-movie="1235057"]')).toContainText('+0 since previous day');
});
test('a failed manual refresh preserves saved cards, filters and sharing',async({page})=>{
 await prepare(page);await page.route('**/api/bookmyshow-interests?tracker=1&refresh=1',route=>route.fulfill({status:503,json:{status:'failed',retryAfter:30,data:payload}}));await page.goto('/tests/e2e/fixtures/bms-tracker.html');await page.getByRole('button',{name:'Refresh BMS tracker'}).click();await expect(page.getByText(/Refresh is delayed/)).toBeVisible();await expect(page.locator('[data-bms-movie]')).toHaveCount(5);await expect(page.getByRole('button',{name:'Share tracker'})).toBeEnabled();await page.getByRole('tab',{name:'Total',exact:true}).click();await expect(page.locator('[data-bms-movie]')).toHaveCount(5);
});

test('refresh replaces King gains from FilmsDiscourse without rolling back a newer BMS total',async({page})=>{
 const at=new Date('2026-11-11T14:00:00Z');await page.clock.install({time:at});await page.setViewportSize({width:393,height:852});await page.route('https://**/*',route=>route.abort());
 await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({user:null,loading:false});'}));
 const king={...base,movieId:'1145110',eventId:'ET00455480',title:'King',releaseDate:'2026-12-24',totalInterested:120000,publishedCount:'120K+',dailyGain:7000,weeklyGain:15000,observedAt:at.toISOString()};
 const previous={...payload,preparedAt:at.toISOString(),sourceUpdatedAt:at.toISOString(),referenceUpdatedAt:'2026-11-10T05:00:00Z',movies:[king]};
 await page.route('**/api/bookmyshow-interests?tracker=1',route=>route.fulfill({json:previous}));
 await page.route('**/api/bookmyshow-interests?tracker=1&refresh=1',route=>route.fulfill({json:{status:'refreshed',retryAfter:120,completedAt:at.toISOString(),data:{...previous,referenceUpdatedAt:'2026-11-11T05:19:32Z',sourceUpdatedAt:'2026-11-11T13:00:00Z',movies:[{...king,publishedCount:'119K+',totalInterested:119000,observedAt:'2026-11-11T13:00:00Z',dailyGain:2000,weeklyGain:16000}]}}}));
 await page.goto('/tests/e2e/fixtures/bms-tracker.html');const card=page.locator('[data-bms-movie="1145110"]');await expect(card).toContainText('+7,000 since previous day');
 await page.getByRole('button',{name:'Refresh BMS tracker',exact:true}).click();
 await expect(card).toContainText('120K+');await expect(card).toContainText('+2,000 since previous day');await expect(card).toContainText('+16,000 7D');await expect(card).not.toContainText('+7,000');
 await expect(page.locator('.bms-tracker-footer')).toContainText(/Gains updated.*10:49 am IST/i);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
