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

for(const initial of ['India & worldwide · INR','Overseas · $'])for(const back of ['app','browser']){
 test(`repeated market switches return to the Advance overview with ${back} Back after opening ${initial}`,async({page})=>{
  await setup(page);
  await page.locator('[data-box-office-card]').filter({hasText:initial}).click();await expect(detail(page)).toHaveCount(1);
  const initialHistory=await page.evaluate(()=>({length:history.length,index:history.state.idx}));
  for(const market of ['Overseas','India & worldwide','Overseas','India & worldwide']){
   const link=detail(page).getByRole('navigation').getByRole('link',{name:new RegExp(market)});
   await link.click();await expect(detail(page).getByRole('link',{name:new RegExp(market)})).toHaveAttribute('aria-current','page');await expect(detail(page)).toHaveCount(1);
  }
  expect(await page.evaluate(()=>({length:history.length,index:history.state.idx}))).toEqual(initialHistory);
  if(back==='app')await detail(page).getByRole('button',{name:'Go back',exact:true}).click();
  else await page.goBack();
  await expect(page).toHaveURL(/\/box-office\?language=Advance$/);
  await expect(page.getByRole('combobox',{name:'Box Office language'})).toHaveValue('Advance');
  await expect(page.locator('[data-box-office-card]')).toHaveCount(2);
  await page.locator('main.box-office-catalog:not([inert] *)').getByRole('button',{name:'Go back',exact:true}).click();await expect(page).toHaveURL(/\/home$/);
 });
}

for(const path of ['movie-9986','overseas-ramayana-656908']){
 test(`directly opened ${path} returns to the Advance overview after switching`,async({page})=>{
  await setup(page,undefined,`/box-office/${path}?language=Advance`);
  for(const market of ['Overseas','India & worldwide']){
   await detail(page).getByRole('navigation').getByRole('link',{name:new RegExp(market)}).click();
   await expect(detail(page).getByRole('link',{name:new RegExp(market)})).toHaveAttribute('aria-current','page');await expect(detail(page)).toHaveCount(1);
  }
  await detail(page).getByRole('button',{name:'Go back',exact:true}).click();
  await expect(page).toHaveURL(/\/box-office\?language=Advance$/);
  await expect(page.getByRole('combobox',{name:'Box Office language'})).toHaveValue('Advance');
 });
}

test('guests see separate INR and overseas cards, a coming-soon report and highlighted overseas navigation',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});await setup(page);
 const cards=page.locator('[data-box-office-card]');await expect(cards).toHaveCount(2);
 const india=cards.filter({hasText:'India & worldwide · INR'});await expect(india).toContainText('Coming soon');await expect(india).not.toContainText('₹0');await expect(india).not.toContainText('$');
 const dollars=cards.filter({hasText:'Overseas · $'});await expect(dollars).toContainText('$738k');
 await india.click();const report=detail(page);await expect(report.getByRole('heading',{name:'Advance Bookings',exact:true})).toBeVisible();
 const overview=report.getByRole('region',{name:'India and worldwide advance in INR'});
 await expect(overview.getByRole('heading',{name:'Coming soon'})).toBeVisible();await expect(overview).toContainText('India advance');await expect(overview).toContainText('Worldwide advance');await expect(overview).toContainText('10 am & 10 pm IST');await expect(overview).not.toContainText('$');await expect(overview).not.toContainText('Refresh delayed');
 await expect(report.getByRole('navigation',{name:'Ramayana advance reports'}).getByRole('link',{name:/India & worldwide/})).toHaveAttribute('aria-current','page');
 await expect(report).not.toContainText(/sacnilk|boxoffy/i);
 await page.screenshot({path:info.outputPath('ramayana-inr-coming-soon-mobile.png'),fullPage:true});
 await report.getByRole('navigation').getByRole('link',{name:/Overseas/}).click();
 const foreign=detail(page);await expect(foreign.getByRole('heading',{name:'Overseas Advance'})).toBeVisible();await expect(foreign.locator('.bo-market-tag.is-overseas')).toHaveText('Overseas');
 await expect(foreign.getByRole('region',{name:'Overseas advance summary'})).toContainText('$738k');
 await foreign.getByText('About these figures',{exact:true}).click();await expect(foreign).not.toContainText(/sacnilk|boxoffy/i);
 await expect(foreign.getByRole('link',{name:/Overseas/})).toHaveAttribute('aria-current','page');
 await foreign.getByRole('link',{name:/India & worldwide/}).click();await expect(detail(page).getByRole('heading',{name:'Coming soon'})).toBeVisible();
});

test('INR coming-soon layout fits small iOS widths, desktop and both themes',async({page},info)=>{
 await setup(page);await page.locator('[data-box-office-card]').filter({hasText:'India & worldwide · INR'}).click();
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
   for(const link of await detail(page).getByRole('navigation').getByRole('link').all())expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({path:info.outputPath(`ramayana-inr-${theme}-desktop.png`),fullPage:true});
 }
});

test('published INR data reuses report filters, preserves worldwide scope, and survives a failed refresh',async({page})=>{
 const template:any=await readMovie(null,'sacnilk-advance-Jailer_2_2025','Hindi',{readOnly:true});
 const movie:any={...template,source:{...template.source,...ramayanaIndia.source,advanceBookingUrl:'https://www.sacnilk.com/livetracker/Ramayana_Part_1_2026_Advance-Booking-Live',advanceFetchedAt:'2026-10-20T01:30:00Z',advanceCheckAt:'2026-10-20T01:30:00Z',advanceCheckStatus:'validated',sourceUpdatedAt:'2026-10-20T01:30:00Z'},records:[...template.records.map((row:any)=>({...row,movieId:ramayanaIndia.source.id})),{id:'ww-inr',metric:'advance_booking_gross',scope:'cumulative',territory:'worldwide',currency:'INR',language:'all',amount:15,importedAt:'2026-10-20T01:30:00Z'}],stale:false};
 await setup(page,movie);await page.clock.setSystemTime(new Date('2026-10-20T02:00:00Z'));
 await page.locator('[data-box-office-card]').filter({hasText:'India & worldwide · INR'}).click();
 const report=detail(page),overview=report.getByRole('region',{name:'India and worldwide advance in INR'});
 await expect(overview).toContainText('₹15 cr');await expect(report.getByRole('region',{name:'Detailed advance bookings'})).toBeVisible();
 await report.getByRole('combobox',{name:'Advance report language'}).selectOption('hindi');await expect(overview).toContainText('All languages');await expect(overview).toContainText('₹15 cr');
 await page.route('**/api/box-office?**refresh=1',route=>route.fulfill({status:503,json:{status:'failed',scopeMatched:true,retryAfter:30,data:{movies:[movie]}}}));
 await report.getByRole('button',{name:'Refresh box office collections'}).click();await expect(report).toContainText('Source refresh is delayed');await expect(overview).toContainText('₹15 cr');
 await expect(report.getByRole('region',{name:'Overseas advance summary'})).toHaveCount(0);await expect(report).not.toContainText(/sacnilk|boxoffy/i);
});
