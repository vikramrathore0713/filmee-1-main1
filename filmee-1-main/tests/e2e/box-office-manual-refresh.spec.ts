import {test,expect} from '@playwright/test';
import {boxOfficeFixture,mockBoxOfficeFixture} from './helpers/box-office-fixture';
test.beforeEach(async({page})=>{await page.route('https://**/*',route=>route.abort());await mockBoxOfficeFixture(page);});
async function open(page:any){await page.goto('/tests/e2e/fixtures/box-office.html');await page.getByRole('button',{name:'Box Office',exact:true}).click();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');}
const button=(page:any)=>page.getByRole('button',{name:'Refresh box office collections'}).filter({visible:true});
test('refreshes current collections, keeps saved cards while busy, and respects cooldown at 320px',async({page},info)=>{
 await page.setViewportSize({width:320,height:740});await page.emulateMedia({reducedMotion:'reduce'});let finish!:()=>void;const gate=new Promise<void>(resolve=>finish=resolve);let calls=0;
 await page.route('**/api/box-office?**refresh=1',async route=>{
  expect(route.request().method()).toBe('POST');expect(new URL(route.request().url()).searchParams.get('language')).toBe('All');calls++;await gate;
  const data=await boxOfficeFixture('All');for(const movie of data.movies)for(const row of movie.records){if(row.metric==='worldwide_gross'){row.amount=1234;row.importedAt='2026-10-20T00:00:00Z';}}
  await route.fulfill({json:{status:'refreshed',scopeMatched:true,retryAfter:120,preview:false,data}});
 });
 await open(page);const cards=page.locator('.bo-catalog-card');await expect(cards.first()).toBeVisible();const before=await cards.count();
 await button(page).click();await expect(button(page)).toBeDisabled();await expect(button(page)).toHaveAttribute('aria-busy','true');await expect(cards).toHaveCount(before);finish();
 await expect(page.getByText('Collections updated.')).toBeVisible();await expect(page.getByText('₹1,234 cr',{exact:true}).first()).toBeVisible();await expect(button(page)).toBeDisabled();expect(calls).toBe(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('manual-collections-320.png')});
});
test('film refresh targets its current source ID and language; source failures keep saved totals',async({page})=>{
 await open(page);await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Hindi');
 await page.getByRole('link').filter({has:page.getByRole('heading',{name:'Drishyam: The Conclusion',exact:true})}).click();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route','/box-office/movie-14121');await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
 await page.getByRole('combobox',{name:'Collection language'}).selectOption('hindi');await expect(page.getByRole('table')).toBeVisible();
 await page.route('**/api/box-office?**refresh=1',async route=>{
  const url=new URL(route.request().url());expect(url.searchParams.get('movie')).toBe('sacnilk-drishyam-conclusion-2026');expect(url.searchParams.get('language')).toBe('Hindi');
  await route.fulfill({status:503,json:{status:'failed',scopeMatched:true,retryAfter:30,data:await boxOfficeFixture('Hindi','sacnilk-drishyam-conclusion-2026')}});
 });
 await page.locator('[data-route-path="/box-office/movie-14121"]').getByRole('button',{name:'Refresh box office collections'}).click();await expect(page.getByText('Refresh is delayed. Saved figures remain available; try again shortly.')).toBeVisible();await expect(page.getByText('₹366.5 cr',{exact:true}).filter({visible:true})).toBeVisible();await expect(page.getByRole('table')).toBeVisible();
});
test('joins a running job with read-only status polling and preserves filters',async({page})=>{
 let posts=0,gets=0;
 await page.route('**/api/box-office?**refresh=1',async route=>{
  const read=route.request().method()==='GET';read?gets++:posts++;
  await route.fulfill({status:read?200:202,json:read?{status:'refreshed',scopeMatched:true,retryAfter:120,preview:true,data:await boxOfficeFixture('Tamil')}:{status:'running',retryAfter:30}});
 });
 await open(page);await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Tamil');await page.getByRole('searchbox',{name:'Search 2026 films'}).fill('Jailer');
 await page.clock.install();await button(page).click();await expect(page.getByText('A shared refresh is running. Figures will update when it finishes.')).toBeVisible();await page.clock.fastForward(5000);
 await expect(page.getByText('Figures checked. Preview changes are not published.')).toBeVisible();expect(posts).toBe(1);expect(gets).toBe(1);
 await expect(page.getByRole('searchbox',{name:'Search 2026 films'})).toHaveValue('Jailer');await expect(page.getByRole('combobox',{name:'Box Office language'})).toHaveValue('Tamil');
});
