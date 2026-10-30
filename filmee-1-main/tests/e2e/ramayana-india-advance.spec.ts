import {test,expect,type Page} from '@playwright/test';
import {ramayanaIndia} from '../../server/box-office/ramayana-seed.js';
import overseas from '../../server/box-office/boxoffy-snapshot.json' with {type:'json'};
import {readMovie} from '../../server/box-office/catalog-store.js';

async function setup(page:Page,movie:any=structuredClone(ramayanaIndia),start='/home'){
 await page.clock.install({time:new Date('2026-10-19T15:00:00Z')});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.route('https://**/*',route=>route.abort());
 await page.route('**/src/firebase.ts*',route=>route.fulfill({contentType:'application/javascript',body:"export const auth={authStateReady:async()=>{},currentUser:null};export const db={};export const firebaseApp={};export const authPersistenceReady=Promise.resolve();export const loadAnalytics=async()=>null;"}));
 await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({user:null,loading:false});'}));
 await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:"export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';export const mockDb={getMe:async()=>null,getUserMovies:async()=>[],subscribeToUnreadNotificationCount:()=>()=>{}};"}));
 await page.route('**/api/box-office?**',route=>{
  const url=new URL(route.request().url()),id=url.searchParams.get('movie');
  return route.fulfill({json:{movies:id?[movie,overseas].filter(item=>item.source.id===id):[movie,overseas]}});
 });
 await page.goto('/tests/e2e/fixtures/box-office.html?start='+encodeURIComponent(start));
 if(start!=='/home')return;
 await page.getByRole('button',{name:'Box Office',exact:true}).click();
 await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');
}
const detail=(page:Page)=>page.locator('main.box-office-detail:not([inert] *)').filter({visible:true});

test('verified Sacnilk cities replace missing cinemas without mixing report clocks or empty metrics',async({page},info)=>{
 const {readFileSync}=await import('node:fs');const {fetchSacnilkRamayana}=await import('../../server/box-office/sacnilk-ramayana.js');
 const at='2026-10-29T14:00:00Z',fixture=(name:string)=>readFileSync(new URL('../fixtures/box-office/ramayana-2026-10-29-'+name+'.html',import.meta.url),'utf8');
 const movie=await fetchSacnilkRamayana(structuredClone(ramayanaIndia),{at,fetcher:async(url:any)=>new Response(fixture(String(url).includes('/livetracker/')?'live':'day'))});
 await setup(page,movie,'/box-office/movie-9986?language=Advance');await page.clock.setSystemTime(new Date(at));
 const report=detail(page),hero=report.getByRole('region',{name:'Advance booking summary',exact:true});
 await expect(hero).toContainText('₹15.9496 cr');await expect(hero.getByText('Cities',{exact:true})).toBeVisible();
 await expect(hero.getByText('195',{exact:true})).toBeVisible();await expect(hero).not.toContainText(/Cinemas|Unavailable|—/);
 await expect(hero.locator('.bo-headline-metrics > div')).toHaveCount(3);
 await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
 for(const theme of ['dark','light']){
  await page.evaluate(theme=>{document.documentElement.classList.remove('dark','light');document.documentElement.classList.add(theme);},theme);
  for(const width of [320,390,1440]){
   await page.setViewportSize({width,height:844});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await expect(hero.getByText('Cities',{exact:true})).toBeVisible();
  }
 }
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:info.outputPath('ramayana-verified-cities.png'),fullPage:true});
 await report.getByRole('combobox',{name:'Advance report language'}).selectOption('hindi');
 await expect(hero.getByText('Cities (all)',{exact:true})).toBeVisible();await expect(hero.getByText('195',{exact:true})).toBeVisible();
 await expect(hero.locator('.bo-headline-metrics > div')).toHaveCount(1);
 await expect(hero).not.toContainText(/Tickets sold|Shows|Cinemas|Unavailable|—/);
});

for(const initial of ['India advance · INR','Overseas · $'])for(const back of ['app','browser']){
 test(`separate reports return to the Advance overview with ${back} Back after opening ${initial}`,async({page})=>{
  await setup(page);
  await page.locator('[data-box-office-card]').filter({hasText:initial}).click();await expect(detail(page)).toHaveCount(1);
  await expect(detail(page).getByRole('navigation',{name:'Ramayana advance reports'})).toHaveCount(0);
  await expect(detail(page).locator('.bo-overseas-banner')).toHaveCount(0);
  if(back==='app')await detail(page).getByRole('button',{name:'Go back',exact:true}).click();
  else await page.goBack();
  await expect(page).toHaveURL(/\/box-office\?language=Advance$/);
  await expect(page.getByRole('combobox',{name:'Box Office language'})).toHaveValue('Advance');
  await expect(page.locator('[data-box-office-card]')).toHaveCount(2);
  await page.locator('main.box-office-catalog:not([inert] *)').getByRole('button',{name:'Go back',exact:true}).click();await expect(page).toHaveURL(/\/home$/);
 });
}

for(const path of ['movie-9986','overseas-ramayana-656908']){
 test(`directly opened ${path} returns to the Advance overview without a market switcher`,async({page})=>{
  await setup(page,undefined,`/box-office/${path}?language=Advance`);
  await expect(detail(page)).toHaveCount(1);
  await expect(detail(page).getByRole('navigation',{name:'Ramayana advance reports'})).toHaveCount(0);
  await expect(detail(page).locator('.bo-overseas-banner')).toHaveCount(0);
  await detail(page).getByRole('button',{name:'Go back',exact:true}).click();
  await expect(page).toHaveURL(/\/box-office\?language=Advance$/);
  await expect(page.getByRole('combobox',{name:'Box Office language'})).toHaveValue('Advance');
 });
}

test('guests see separate INR and overseas cards, a coming-soon report and compact independent detail pages',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});await setup(page);
 const cards=page.locator('[data-box-office-card]');await expect(cards).toHaveCount(2);
 const india=cards.filter({hasText:'India advance · INR'});await expect(india).toContainText('Coming soon');await expect(india).not.toContainText('₹0');await expect(india).not.toContainText('$');
 const dollars=cards.filter({hasText:'Overseas · $'});await expect(dollars).toContainText('$738k');
 await india.click();const report=detail(page);await expect(report.getByRole('heading',{name:'Advance Bookings',exact:true})).toBeVisible();
 const overview=report.getByRole('region',{name:'India advance availability'});
 await expect(overview.getByRole('heading',{name:'Coming soon'})).toBeVisible();await expect(overview).not.toContainText('Worldwide advance');await expect(overview).toContainText('Checks every 30 minutes while viewed');await expect(overview).not.toContainText('$');await expect(overview).not.toContainText('Refresh delayed');
 await expect(report.getByRole('navigation',{name:'Ramayana advance reports'})).toHaveCount(0);
 await expect(report).not.toContainText(/sacnilk|boxoffy/i);
 await page.screenshot({path:info.outputPath('ramayana-inr-coming-soon-mobile.png'),fullPage:true});
 await report.getByRole('button',{name:'Go back',exact:true}).click();
 await page.locator('[data-box-office-card]').filter({hasText:'Overseas · $'}).click();
 const foreign=detail(page);await expect(foreign.getByRole('heading',{name:'Overseas Advance'})).toBeVisible();await expect(foreign.locator('.bo-overseas-banner')).toHaveCount(0);
 await expect(foreign.getByRole('navigation',{name:'Ramayana advance reports'})).toHaveCount(0);
 await expect(foreign.getByRole('region',{name:'Overseas advance summary'})).toContainText('$738k');
 await foreign.getByText('About these figures',{exact:true}).click();await expect(foreign).not.toContainText(/sacnilk|boxoffy/i);
 await foreign.getByRole('button',{name:'Go back',exact:true}).click();
 await page.locator('[data-box-office-card]').filter({hasText:'India advance · INR'}).click();await expect(detail(page).getByRole('heading',{name:'Coming soon'})).toBeVisible();
});

test('INR coming-soon layout fits small iOS widths, desktop and both themes',async({page},info)=>{
 await setup(page);await page.locator('[data-box-office-card]').filter({hasText:'India advance · INR'}).click();
 // The incoming detail layer is translated until the route handoff completes.
 // Measure the final layout, as the other report layout checks do.
 await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route','/box-office/movie-9986');
 await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
 for(const theme of ['dark','light']){
  await page.evaluate(theme=>{document.documentElement.classList.remove('dark','light');document.documentElement.classList.add(theme);},theme);
  for(const width of [320,390,1440]){
   await page.setViewportSize({width,height:844});
   await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await expect(detail(page).getByRole('heading',{name:'Coming soon'})).toBeVisible();
   expect((await detail(page).getByRole('button',{name:'Go back',exact:true}).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({path:info.outputPath(`ramayana-inr-${theme}-desktop.png`),fullPage:true});
 }
});

test('published INR data opens directly in the detailed report and survives a failed refresh',async({page})=>{
 const template:any=await readMovie(null,'sacnilk-advance-Jailer_2_2025','Hindi',{readOnly:true});
 const movie:any={...template,source:{...template.source,...ramayanaIndia.source,advanceBookingUrl:'https://www.sacnilk.com/livetracker/Ramayana_Part_1_2026_Advance-Booking-Live',advanceFetchedAt:'2026-10-20T01:30:00Z',advanceCheckAt:'2026-10-20T01:30:00Z',advanceCheckStatus:'validated',sourceUpdatedAt:'2026-10-20T01:30:00Z'},records:[...template.records.map((row:any)=>({...row,movieId:ramayanaIndia.source.id})),{id:'ww-inr',metric:'advance_booking_gross',scope:'cumulative',territory:'worldwide',currency:'INR',language:'all',amount:15,importedAt:'2026-10-20T01:30:00Z'}],stale:false};
 await setup(page,movie);await page.clock.setSystemTime(new Date('2026-10-20T02:00:00Z'));
 await page.locator('[data-box-office-card]').filter({hasText:'India advance · INR'}).click();
 const report=detail(page),summary=report.getByRole('region',{name:'Advance booking summary',exact:true});
 await expect(report.getByRole('region',{name:'Detailed advance bookings'})).toBeVisible();
 await expect(report.locator('.bo-inr-overview')).toHaveCount(0);
 await expect(report).not.toContainText(/Worldwide advance|Worldwide INR figures|Checks 10 am/);
 await expect(summary.locator('[data-box-office-headline]')).toContainText('₹');
 await report.getByRole('combobox',{name:'Advance report language'}).selectOption('hindi');
 const savedGross=await summary.locator('[data-box-office-headline]').innerText();
 await page.route('**/api/box-office?**refresh=1',route=>route.fulfill({status:503,json:{status:'failed',scopeMatched:true,retryAfter:30,data:{movies:[movie]}}}));
 await report.getByRole('button',{name:'Refresh box office collections'}).click();await expect(report).toContainText('Source refresh is delayed');await expect(summary.locator('[data-box-office-headline]')).toHaveText(savedGross);
 await expect(report.getByRole('region',{name:'Overseas advance summary'})).toHaveCount(0);await expect(report).not.toContainText(/sacnilk|boxoffy/i);
});

test('replacement India source keeps opening-day scope and published language figures without old data or unsupported seat filters',async({page},info)=>{
 const {readFileSync}=await import('node:fs');const {parseTrackRamayana}=await import('../../server/box-office/tracktollywood-ramayana.js');
 const movie=parseTrackRamayana(readFileSync(new URL('../fixtures/box-office/tracktollywood-ramayana-2026-10-20.html',import.meta.url),'utf8'),'2026-10-20T16:00:00Z',structuredClone(ramayanaIndia));
 await setup(page,movie);await page.clock.setSystemTime(new Date('2026-10-20T16:00:00Z'));await page.locator('[data-box-office-card]').filter({hasText:'India advance · INR'}).click();
 const report=detail(page),summary=report.getByRole('region',{name:'Advance booking summary',exact:true});
 await expect(summary.locator('[data-box-office-headline]')).toHaveText('₹3.75 cr');await expect(summary).toContainText('68,577');await expect(summary).toContainText('3,273');await expect(summary).toContainText('Day 1');await expect(summary).not.toContainText('All dates');
 await expect(report.getByRole('button',{name:'Filters',exact:true})).toHaveCount(0);await expect(report.locator('.bo-inr-overview')).toHaveCount(0);
 await report.getByRole('combobox',{name:'Advance report language'}).selectOption('hindi');await expect(summary.locator('[data-box-office-headline]')).toHaveText('₹3.52 cr');await expect(summary).toContainText('62,939');await expect(summary).toContainText('3,204');
 await report.getByRole('combobox',{name:'Advance report language'}).selectOption('tamil');await expect(summary.locator('[data-box-office-headline]')).toHaveText('Unavailable');
 await report.getByRole('combobox',{name:'Advance report language'}).selectOption('all');await report.getByText('About these figures',{exact:true}).click();await expect(report).toContainText('Blocked-seat adjustments are not published.');await expect(report).not.toContainText(/sacnilk|boxoffy|tracktollywood/i);
 await page.screenshot({path:info.outputPath('ramayana-new-india-source.png'),fullPage:true});
});

test('manual India refresh switches to the newer, higher report without mixing provider totals or branding',async({page},info)=>{
 const {readFileSync}=await import('node:fs');const {fetchRamayanaAdvance}=await import('../../server/box-office/ramayana-advance.js');const {parseTrackRamayana}=await import('../../server/box-office/tracktollywood-ramayana.js');
 const {RAMAYANA_INDIA_LIVE_URL,RAMAYANA_INDIA_ADVANCE_URL}=await import('../../utils/ramayanaAdvance.js');
 const fixture=(name:string)=>readFileSync(new URL('../fixtures/box-office/'+name,import.meta.url),'utf8');
 const tt=fixture('tracktollywood-ramayana-2026-10-20.html'),live=fixture('ramayana-dual-2026-10-20-tracker.html'),day=fixture('ramayana-dual-2026-10-20-day1.html');
 const movie=await fetchRamayanaAdvance(ramayanaIndia,{clock:()=>new Date('2026-10-20T22:00:00Z'),fetcher:async(url:any)=>String(url)==='https://api.firecrawl.dev/v2/scrape'?new Response(JSON.stringify({success:true,data:{rawHtml:tt,metadata:{statusCode:200,sourceURL:RAMAYANA_INDIA_ADVANCE_URL,url:RAMAYANA_INDIA_ADVANCE_URL,proxyUsed:'basic'}}})):new Response(String(url)===RAMAYANA_INDIA_LIVE_URL?live:day)});
 await setup(page,parseTrackRamayana(tt,'2026-10-20T16:00:00Z',structuredClone(ramayanaIndia)));await page.clock.setSystemTime(new Date('2026-10-20T22:00:00Z'));
 await page.locator('[data-box-office-card]').filter({hasText:'India advance · INR'}).click();
 const report=detail(page),summary=report.getByRole('region',{name:'Advance booking summary',exact:true});await expect(summary.locator('[data-box-office-headline]')).toHaveText('₹3.75 cr');
 await page.route('**/api/box-office?**',route=>route.fulfill({json:{status:'refreshed',scopeMatched:true,preview:true,retryAfter:0,data:{movies:[movie]},movies:[movie,overseas]}}));
 await report.getByRole('button',{name:'Refresh box office collections'}).click();
 await expect(summary.locator('[data-box-office-headline]')).toHaveText('₹4.768 cr');await expect(summary).toContainText('83,303');await expect(summary).toContainText('3,500');await expect(summary).toContainText('Day 1');
 await expect(report).toContainText('Live total updated ahead of the detailed report');await expect(report.getByRole('button',{name:'Filters',exact:true})).toBeVisible();
 await report.getByRole('combobox',{name:'Advance report language'}).selectOption('hindi');await expect(summary.locator('[data-box-office-headline]')).toHaveText('₹4.5185 cr');
 await report.getByRole('combobox',{name:'Advance report language'}).selectOption('all');await expect(report.locator('.bo-inr-overview,.bo-advance-markets,.bo-overseas-banner')).toHaveCount(0);await expect(report).not.toContainText(/sacnilk|boxoffy|tracktollywood/i);
 await page.screenshot({path:info.outputPath('ramayana-dual-india-refresh.png'),fullPage:true});
});

test('an overdue India report automatically picks up recovered figures while keeping language selection',async({page},info)=>{
 const {readFileSync}=await import('node:fs');const {parseTrackRamayana}=await import('../../server/box-office/tracktollywood-ramayana.js');
 const fixture=(day:string)=>readFileSync(new URL('../fixtures/box-office/tracktollywood-ramayana-'+day+'.html',import.meta.url),'utf8');
 const current=parseTrackRamayana(fixture('2026-10-27'),'2026-10-27T23:00:00Z',structuredClone(ramayanaIndia));
 const saved={...parseTrackRamayana(fixture('2026-10-20'),'2026-10-20T16:00:00Z',structuredClone(ramayanaIndia)),storage:'firestore',stale:true};
 await setup(page,saved);await page.clock.setFixedTime(new Date('2026-10-27T23:00:00Z'));
 await page.locator('[data-box-office-card]').filter({hasText:'India advance · INR'}).click();
 const report=detail(page),summary=report.getByRole('region',{name:'Advance booking summary',exact:true}),language=report.getByRole('combobox',{name:'Advance report language'});
 await language.selectOption('hindi');await expect(summary.locator('[data-box-office-headline]')).toHaveText('₹3.52 cr');
 Object.assign(saved,current,{storage:'firestore',stale:false});
 await page.clock.fastForward(30_000);await page.clock.runFor(100);
 await expect(language).toHaveValue('hindi');await expect(summary.locator('[data-box-office-headline]')).toHaveText('₹10.96 cr');
 await language.selectOption('all');await expect(summary.locator('[data-box-office-headline]')).toHaveText('₹12.9 cr');await expect(summary).toContainText('2,39,199');
 await expect(report.getByText('Refresh delayed · Showing the last verified figures')).toHaveCount(0);
 for(const theme of ['dark','light'])for(const width of [320,390,1440]){
  await page.evaluate(theme=>{document.documentElement.classList.remove('light','dark');document.documentElement.classList.add(theme);},theme);await page.setViewportSize({width,height:900});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.screenshot({path:info.outputPath('ramayana-india-auto-recovered.png'),fullPage:true});
});
