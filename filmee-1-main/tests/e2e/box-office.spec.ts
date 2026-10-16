import {boxOfficePath} from '../../utils/boxOfficeIds.js';
import {test,expect} from '@playwright/test';
import metadata from '../fixtures/box-office/tmdb-pilot.json' with {type:'json'};
const pilot='Drishyam: The Conclusion';
test.beforeEach(async({page})=>{await page.route('https://**/*',route=>route.abort());await page.goto('/tests/e2e/fixtures/box-office.html');});
async function open(page:any,language='Hindi'){await page.getByRole('button',{name:'Box Office',exact:true}).click();await expect(page.getByRole('heading',{name:'Indian Box Office',exact:true})).toBeVisible();if(language!=='All'){await page.getByRole('combobox',{name:'Box Office language'}).selectOption(language);await expect(page.getByRole('heading',{name:pilot,exact:true})).toBeVisible();}await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');}
async function detail(page:any){await open(page);await page.getByRole('link',{name:new RegExp(pilot)}).click();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route','/box-office/movie-14121');await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');await expect(page.getByRole('heading',{name:'Daily collections'})).toBeVisible();}
test('dollar sign entry opens native source-backed totals and a readable daily table',async({page})=>{
 const button=page.getByRole('button',{name:'Box Office',exact:true});await expect(button.locator('svg')).toHaveClass(/lucide-dollar-sign/);const b=await button.boundingBox();expect(b?.height).toBeGreaterThanOrEqual(44);
 await detail(page);await expect(page.getByText('₹366.5 cr',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.getByText('₹232.5 cr',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.getByText('₹279 cr',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.getByText('₹87.5 cr',{exact:true}).filter({visible:true})).toBeVisible();
 await expect(page.getByRole('table')).toBeVisible();await expect(page.getByRole('row')).toHaveCount(4);await page.getByRole('button',{name:/View all days/}).click();await expect(page.getByRole('row')).toHaveCount(7);await expect(page.getByText('₹62 cr',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.locator('[data-route-path="/box-office/movie-14121"]')).not.toContainText(/sacnilk|saknilk/i);await expect(page.getByRole('link',{name:/source/i})).toHaveCount(0);
});
test('returning through native routes preserves home scroll and mounted feed',async({page})=>{
 await page.mouse.wheel(0,760);await expect.poll(()=>page.evaluate(()=>Math.round(window.scrollY))).toBe(760);await detail(page);
 await page.locator('[data-route-path="/box-office/movie-14121"]').getByRole('button',{name:'Go back',exact:true}).click();await expect(page).toHaveURL(/\/box-office$/);await page.locator('[data-route-path="/box-office"]').getByRole('button',{name:'Go back',exact:true}).click();await expect(page).toHaveURL(/\/home$/);await expect.poll(()=>page.evaluate(()=>Math.round(window.scrollY))).toBe(760);expect(await page.evaluate(()=>(window as any).__homeMounts)).toBe(1);
});
test('mobile dimensions have no horizontal clipping including expanded daily figures',async({page})=>{
 await page.setViewportSize({width:320,height:740});await detail(page);await page.getByRole('button',{name:/View all days/}).click();await page.getByRole('button',{name:/Booking breakdown/}).click();await page.getByRole('button',{name:/Show all/}).click();await expect(page.getByText('₹31.646 cr',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.getByText('25%',{exact:true}).filter({visible:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:'/tmp/filmee-box-office-mobile.png',fullPage:true});
});
test('missing totals remain unavailable; unsupported daily sections stay hidden',async({page,request})=>{
 const body=await (await request.get('/api/box-office?movie=sacnilk-drishyam-conclusion-2026')).json();body.movies[0].records=body.movies[0].records.filter((r:any)=>r.scope==='cumulative' && r.metric!=='overseas_gross');await page.route('**/api/box-office**',r=>r.fulfill({json:body}));await open(page);await page.getByRole('link',{name:new RegExp(pilot)}).click();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');await expect(page.getByText('Unavailable',{exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Daily collections'})).toHaveCount(0);await expect(page.getByText('₹0 cr',{exact:true})).toHaveCount(0);
});
test('initial network failure offers retry and skeleton before recovery',async({page,request})=>{
 const body=await(await request.get('/api/box-office?movie=sacnilk-drishyam-conclusion-2026')).json();let fail=true;await page.route('**/api/box-office**',async r=>{await new Promise(resolve=>setTimeout(resolve,350));await r.fulfill(fail?{status:503,json:{error:'Unavailable'}}:{json:body});});
 await page.getByRole('button',{name:'Box Office',exact:true}).click();await expect(page.getByRole('status',{name:'Loading box office'})).toBeVisible();await expect(page.getByRole('heading',{name:'Collections unavailable'})).toBeVisible();fail=false;await page.getByRole('button',{name:'Retry',exact:true}).click();await expect(page.getByRole('heading',{name:pilot,exact:true})).toBeVisible();
});

test('verified existing movie record links back to its box office detail',async({page})=>{
 await page.route('**/api/tmdb?**',r=>r.fulfill({json:metadata}));await detail(page);await page.getByRole('link',{name:`Open movie details for ${pilot}`,exact:true}).click();await expect(page).toHaveURL(/\/movie\/1269325$/);await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route','/movie/1269325');await page.locator('[data-route-path="/movie/1269325"]').getByRole('button',{name:'Box Office View collections →'}).click();await expect(page).toHaveURL(/\/box-office\/movie-14121$/);
});

test('defaults to All releases, filters all six languages and preserves selection after detail',async({page})=>{
 await open(page,'All');const select=page.getByRole('combobox',{name:'Box Office language'});await expect(select).toHaveValue('All');await expect(select.locator('option')).toHaveCount(7);await expect(select.locator('option:checked')).toHaveText('All releases');const data=await(await page.request.get('/api/box-office?language=All')).json();const today=new Date().toISOString().slice(0,10);const newest=[...data.movies].filter((m:any)=>m.source.releaseDate && m.source.releaseDate<=today).sort((a:any,b:any)=>b.source.releaseDate.localeCompare(a.source.releaseDate));
 const titles=await page.locator('[data-route-path="/box-office"]').getByRole('link').locator('h2').allTextContents();
 const released=titles.map(title=>data.movies.find((m:any)=>(m.source.filmeeTitle || m.source.verifiedTitle)===title)).filter((m:any)=>m?.source.releaseDate && m.source.releaseDate<=today);
 expect(released[0].source.releaseDate).toBe(newest[0].source.releaseDate);
 for(const language of ['Hindi','Tamil','Telugu','Kannada','Malayalam','English']){await select.selectOption(language);await expect(page.getByRole('link').filter({has:page.locator('h2')}).first()).toBeVisible();await expect(select).toHaveValue(language);await expect(page.getByRole('link').filter({has:page.locator('h2')}).first()).toBeVisible();}
 await page.getByRole('link').filter({has:page.locator('h2')}).first().click();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');await expect(page).toHaveURL(/\/box-office\/movie-/);await page.locator(`[data-route-path="${new URL(page.url()).pathname}"]`).getByRole('button',{name:'Go back',exact:true}).click();await expect(page.getByRole('combobox',{name:'Box Office language'})).toHaveValue('English');
});

test('large totals and a long daily history fit 320px without dropping table rows',async({page,request})=>{
 await page.setViewportSize({width:320,height:740});await open(page);const body=await(await request.get('/api/box-office?language=Hindi')).json();const film=body.movies[0];const title=film.source.filmeeTitle || film.source.verifiedTitle;await page.getByRole('searchbox',{name:'Search 2026 films'}).fill(film.source.verifiedTitle);await page.getByRole('link',{name:new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))}).click();await expect(page).toHaveURL(new RegExp(boxOfficePath(film.source.id)));await expect(page.locator(`[data-route-path="${boxOfficePath(film.source.id)}"]`).getByRole('heading',{name:title,exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 const details=await(await request.get(`/api/box-office?movie=${film.source.id}`)).json();const rows=details.movies[0].records.filter((r:any)=>r.scope==='daily'&&r.metric==='india_net');if(rows.length){const reveal=page.getByRole('button',{name:/View all days/});if(await reveal.count())await reveal.click();expect(await page.getByRole('row').count()).toBe(rows.filter((r:any)=>r.language===rows[0].language).length+1);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);}
});

test('compact daily list shows exact values, changes and expands beyond three days',async({page})=>{
 await detail(page);await expect(page.locator('svg[aria-label*="India net chart"]')).toHaveCount(0);await expect(page.getByRole('button',{name:'Cumulative',exact:true})).toHaveCount(0);await expect(page.getByRole('row')).toHaveCount(4);await expect(page.getByText('First day',{exact:true})).toBeVisible();await expect(page.getByText('↓ 13.7% vs previous day',{exact:true})).toBeVisible();await expect(page.getByText('↑ 14.0% vs previous day',{exact:true})).toBeVisible();
 const reveal=page.getByRole('button',{name:'View all days (6)',exact:true});await expect(reveal).toHaveAttribute('aria-expanded','false');await reveal.click();const collapse=page.getByRole('button',{name:'Show first 3 days',exact:true});await expect(collapse).toHaveAttribute('aria-expanded','true');await expect(page.getByRole('row')).toHaveCount(7);await expect(page.getByRole('row',{name:/D6 Oct 7 ₹15\.5 cr/})).toBeVisible();await collapse.click();await expect(page.getByRole('row')).toHaveCount(4);
});

test('advance booking preview and expandable details expose only source-backed fields',async({page})=>{
 await detail(page);const card=page.getByRole('heading',{name:'Day-wise bookings'}).locator('..');await expect(card).toContainText('Advance gross');await expect(card).toContainText('Tickets sold');await expect(card).toContainText('Occupancy');const toggle=page.getByRole('button',{name:/Booking breakdown/});await expect(toggle).toHaveAttribute('aria-expanded','false');await toggle.click();await expect(toggle).toHaveAttribute('aria-expanded','true');await expect(page.getByText('Shows',{exact:true}).first()).toBeVisible();await expect(card).not.toContainText(/Seats booked|Total capacity/);
});

test('Jailer 2 appears without searching in the Tamil and Hindi catalogues',async({page},testInfo)=>{
 await page.clock.install({time:new Date('2026-10-11T14:00:00Z')});
 await page.setViewportSize({width:393,height:852});await open(page);
 const select=page.getByRole('combobox',{name:'Box Office language'});
 const landing=page.locator('[data-route-path="/box-office"]');
 for(const language of ['Tamil','Hindi']){
  await select.selectOption(language);await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
  await expect(page.getByRole('searchbox',{name:'Search 2026 films'})).toHaveValue('');
  const card=landing.getByRole('link').filter({has:page.getByRole('heading',{name:'Jailer 2',exact:true})});
  await expect(card).toBeVisible();await expect(card).toContainText('Advance booking');await expect(card).toContainText('Upcoming');
  const box=await card.boundingBox();expect(box!.y+box!.height).toBeLessThan(852-64);
  await landing.evaluate(async element=>{await Promise.allSettled(element.getAnimations({subtree:true}).map(animation=>animation.finished));});
  await page.screenshot({path:testInfo.outputPath(`jailer-2-${language.toLowerCase()}-catalogue.png`)});
 }
});

test('upcoming Jailer 2 exposes advance sales in each supported language without collection totals',async({page},testInfo)=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.clock.install({time:new Date('2026-10-11T14:00:00Z')});
 await page.setViewportSize({width:393,height:852});await open(page);
 const select=page.getByRole('combobox',{name:'Box Office language'});
 for(const language of ['Hindi','Tamil','Telugu']){
  await select.selectOption(language);await expect(page).toHaveURL(new RegExp(`language=${language}$`));await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');await page.getByRole('searchbox',{name:'Search 2026 films'}).fill('Jailer 2');
  const card=page.locator('[data-route-path="/box-office"]').getByRole('link').filter({has:page.getByRole('heading',{name:'Jailer 2',exact:true})});
  await expect(card).toContainText('Upcoming');await expect(card).toContainText('Advance booking');const expected:any={Hindi:['₹1.62 lakh','635'],Tamil:['₹9.25 cr','4,98,429'],Telugu:['₹26.34 lakh','17,130']};await expect(card).toContainText(expected[language][0]);await expect(card).toContainText(expected[language][1]);await expect(card).not.toContainText('Worldwide gross');
  await card.click();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
  const detail=page.locator('[data-route-path="/box-office/movie-advance-Jailer_2_2025"]');
  await expect(detail.getByRole('region',{name:'Detailed advance bookings'})).toContainText(expected[language][1]);
  await expect(detail.getByRole('heading',{name:'Daily collections'})).toHaveCount(0);
  await expect(detail.getByRole('region',{name:'Collection summary'})).toHaveCount(0);
  await detail.locator('summary').filter({hasText:'By show date'}).click();await expect(detail.getByText('₹7.35 cr',{exact:true}).last()).toBeVisible();await expect(detail.getByText('₹2.18 cr',{exact:true})).toBeVisible();
  await expect(detail.getByRole('link',{name:'Open movie details for Jailer 2'})).toHaveAttribute('href','/movie/1234139');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  if(language==='Tamil'){await detail.evaluate(async element=>{await Promise.allSettled(element.getAnimations({subtree:true}).map(animation=>animation.finished));});await page.screenshot({path:testInfo.outputPath('upcoming-jailer-2.png'),fullPage:true});}
  await detail.getByRole('button',{name:'Go back',exact:true}).click();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');await expect(select).toHaveValue(language);
 }
 expect(errors).toEqual([]);
});

test('upcoming advance summary handles missing observations and reduced motion at 320px',async({page,request})=>{
 await page.clock.install({time:new Date('2026-10-11T14:00:00Z')});await page.emulateMedia({reducedMotion:'reduce'});await page.setViewportSize({width:320,height:740});
 const body=await(await request.get('/api/box-office?language=Tamil&movie=sacnilk-advance-Jailer_2_2025')).json();
 body.movies[0].records.forEach((record:any)=>{record.tickets=null;record.shows=null;});delete body.movies[0].advanceReport;delete body.movies[0].advanceDayReports;body.movies[0].stale=true;
 await open(page);await page.getByRole('searchbox',{name:'Search 2026 films'}).fill('Jailer 2');
 await page.route('**/api/box-office*movie=*',route=>route.fulfill({json:body}));
 await page.getByRole('link').filter({has:page.getByRole('heading',{name:'Jailer 2',exact:true})}).click();
 const detail=page.locator('[data-route-path="/box-office/movie-advance-Jailer_2_2025"]');await expect(detail.getByRole('region',{name:'Advance booking summary'}).getByText('Unavailable',{exact:true})).toHaveCount(2);await expect(detail).toContainText('Showing the last verified figures');
 await detail.getByRole('button',{name:/Booking breakdown/}).click();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test('source alias search finds the canonical Filmee title and verified poster',async({page})=>{
 await page.route('https://image.tmdb.org/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>'}));await open(page);await page.getByRole('searchbox',{name:'Search 2026 films'}).fill('Dhurandhar 2: The Revenge');const card=page.getByRole('link').filter({has:page.getByRole('heading',{name:'Dhurandhar: The Revenge',exact:true})});await expect(card).toHaveCount(1);await expect(card.locator('img')).toHaveAttribute('src',/image\.tmdb\.org\/t\/p\/w342\/ov8vrRLZGoXHpYjSY9Vpv1tHJX7\.jpg/);await card.click();await expect(page).toHaveURL(/\/box-office\/movie-13053/);await expect(page.locator('[data-route-path="/box-office/movie-13053"]').getByRole('heading',{name:'Dhurandhar: The Revenge',exact:true})).toBeVisible();
});

test('clean landing and detail show The Vvaan with its Filmee poster and generic URL',async({page})=>{
 await page.route('https://image.tmdb.org/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>'}));await open(page);const landing=page.locator('[data-route-path="/box-office"]');await expect(landing).not.toContainText(/sacnilk|saknilk|January–December|Newest releases first|Collections are film totals/i);await expect(page.getByRole('link',{name:/source/i})).toHaveCount(0);await page.getByRole('searchbox',{name:'Search 2026 films'}).fill('Vvan - Force of the Forrest');const card=page.getByRole('link').filter({has:page.getByRole('heading',{name:'The Vvaan',exact:true})});await expect(card).toHaveAttribute('href','/box-office/movie-12059?language=Hindi');await expect(card.locator('img')).toHaveAttribute('src',/fygsmzrKBGV3O4ky6l26wKF8QBA\.jpg/);await card.click();await expect(page).toHaveURL(/\/box-office\/movie-12059/);const detail=page.locator('[data-route-path="/box-office/movie-12059"]');await expect(detail.getByRole('heading',{name:'Indian Box Office',exact:true})).toBeVisible();await expect(detail.getByRole('heading',{name:'The Vvaan',exact:true})).toBeVisible();await expect(detail).not.toContainText(/sacnilk|saknilk/i);
});
