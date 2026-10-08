import {test,expect} from '@playwright/test';
import metadata from '../fixtures/box-office/tmdb-pilot.json' with {type:'json'};
const pilot='Drishyam 3: The Conclusion';
test.beforeEach(async({page})=>{await page.route('https://**/*',route=>route.abort());await page.goto('/tests/e2e/fixtures/box-office.html');});
async function open(page:any){await page.getByRole('button',{name:'Box Office',exact:true}).click();await expect(page.getByRole('heading',{name:'Box Office',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:pilot,exact:true})).toBeVisible();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');}
async function detail(page:any){await open(page);await page.getByRole('link',{name:new RegExp(pilot)}).click();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route','/box-office/sacnilk-drishyam-conclusion-2026');await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');await expect(page.getByRole('heading',{name:'Daily collections'})).toBeVisible();}
test('dollar sign entry opens native source-backed totals and a readable daily table',async({page})=>{
 const button=page.getByRole('button',{name:'Box Office',exact:true});await expect(button.locator('svg')).toHaveClass(/lucide-dollar-sign/);const b=await button.boundingBox();expect(b?.height).toBeGreaterThanOrEqual(44);
 await detail(page);await expect(page.getByText('₹366.5 cr',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.getByText('₹232.5 cr',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.getByText('₹279 cr',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.getByText('₹87.5 cr',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.getByText('Automatic refresh',{exact:false})).toBeVisible();
 await page.getByText('View day-wise figures (6 days)').click();await expect(page.getByRole('table')).toBeVisible();await expect(page.getByRole('row')).toHaveCount(7);await expect(page.getByText('₹62 cr',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.getByText('₹74.4 cr',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.getByRole('link',{name:'Source: Sacnilk'})).toHaveAttribute('href','https://www.sacnilk.com/movie/drishyam_3_hindi_2026');
});
test('returning through native routes preserves home scroll and mounted feed',async({page})=>{
 await page.mouse.wheel(0,760);await expect.poll(()=>page.evaluate(()=>Math.round(window.scrollY))).toBe(760);await detail(page);
 await page.locator('[data-route-path="/box-office/sacnilk-drishyam-conclusion-2026"]').getByRole('button',{name:'Go back',exact:true}).click();await expect(page).toHaveURL(/\/box-office$/);await page.locator('[data-route-path="/box-office"]').getByRole('button',{name:'Go back',exact:true}).click();await expect(page).toHaveURL(/\/home$/);await expect.poll(()=>page.evaluate(()=>Math.round(window.scrollY))).toBe(760);expect(await page.evaluate(()=>(window as any).__homeMounts)).toBe(1);
});
test('mobile dimensions have no horizontal clipping including expanded daily figures',async({page})=>{
 await page.setViewportSize({width:320,height:740});await detail(page);await page.getByText('View day-wise figures (6 days)').click();await page.getByText('View bookings and occupancy (13 dates)').click();await expect(page.getByText('₹31.6460136 cr',{exact:true})).toBeVisible();await expect(page.getByText('25%',{exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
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
 await page.route('**/api/tmdb?**',r=>r.fulfill({json:metadata}));await detail(page);await page.getByRole('link',{name:'Film details',exact:true}).click();await expect(page).toHaveURL(/\/movie\/1269325$/);await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route','/movie/1269325');await page.locator('[data-route-path="/movie/1269325"]').getByRole('button',{name:'Box Office View collections →'}).click();await expect(page).toHaveURL(/\/box-office\/sacnilk-drishyam-conclusion-2026$/);
});

test('defaults to Hindi, filters all six languages and preserves selection after detail',async({page})=>{
 await open(page);const select=page.getByRole('combobox',{name:'Box Office language'});await expect(select).toHaveValue('Hindi');await expect(select.locator('option')).toHaveCount(6);
 for(const language of ['Tamil','Telugu','Kannada','Malayalam','English']){await select.selectOption(language);await expect(page.getByText(new RegExp(`films · January–December 2026 archive`))).toBeVisible();await expect(select).toHaveValue(language);await expect(page.getByRole('link').filter({has:page.locator('h2')}).first()).toBeVisible();}
 await page.getByRole('link').filter({has:page.locator('h2')}).first().click();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');await expect(page).toHaveURL(/\/box-office\/sacnilk/);await page.locator(`[data-route-path="${new URL(page.url()).pathname}"]`).getByRole('button',{name:'Go back',exact:true}).click();await expect(page.getByRole('combobox',{name:'Box Office language'})).toHaveValue('English');
});
