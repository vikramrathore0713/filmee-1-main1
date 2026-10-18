import {test,expect} from '@playwright/test';
import capture from '../../server/box-office/boxoffy-snapshot.json' with {type:'json'};

async function open(page:any,movie=structuredClone(capture)){
 await page.clock.install({time:new Date('2026-10-18T02:00:00Z')});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.route('https://**/*',route=>route.abort());
 await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',body:"export const useAuth=()=>({user:null,loading:false});"}));
 await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:"export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';export const mockDb={getMe:async()=>null,getUserMovies:async()=>[],subscribeToUnreadNotificationCount:()=>()=>{}};"}));
 await page.route('**/api/box-office?**',route=>route.fulfill({json:{movies:[movie]}}));
 await page.goto('/tests/e2e/fixtures/box-office.html');
 await page.getByRole('button',{name:'Box Office',exact:true}).click();
}
test('overseas Advance opens the Filmee film, separates countries and shows compact native breakdowns',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});await open(page);
 await expect(page.locator('main.box-office-catalog [data-box-office-card]')).toHaveCount(0);
 await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');
 const card=page.locator('[data-box-office-card]').filter({hasText:capture.source.verifiedTitle});
 await expect(card).toContainText('$521k');await expect(card).toContainText('27,464 tickets');await expect(card).not.toContainText('₹');
 await card.click();const detail=page.locator('main.box-office-detail');const hero=detail.getByRole('region',{name:'Overseas advance summary',exact:true});
 await expect(hero).toContainText('Estimated ticket value');await expect(hero).toContainText('27,464');
 await expect(hero.getByRole('link',{name:`Open movie details for ${capture.source.verifiedTitle}`})).toHaveAttribute('href','/movie/656908');
 const countries=detail.getByRole('region',{name:'North America by country'});await expect(countries).toContainText('United States');await expect(countries).toContainText('Canada');
 const market=detail.getByRole('combobox',{name:'Overseas market'});await market.selectOption('us');await expect(hero).toContainText('$502k');await expect(hero).toContainText('26,003');
 await detail.locator('summary').filter({hasText:'By show date'}).click();await expect(detail.getByText('4 Nov',{exact:true})).toBeVisible();
 await market.selectOption('au');await expect(hero).toContainText('A$45.4k');await expect(hero).toContainText('1,486');await expect(hero).toContainText('Tickets · counted minimum');await expect(detail).not.toContainText('US$');
 await market.selectOption('ca');await expect(hero).toContainText('$18.9k');await expect(hero).toContainText('1,461');
 await market.selectOption('uk');await expect(hero).toContainText('£27.8k');await expect(hero).toContainText('2,057');await expect(hero).toContainText('225');await expect(hero).toContainText('9 of 101');await expect(hero).not.toContainText('$');
 await detail.locator('summary').filter({hasText:'By show date'}).click();await expect(detail.getByText('819',{exact:true})).toBeVisible();await expect(market.getByRole('option',{name:'Middle East'})).toHaveCount(0);
 await market.selectOption('north-america');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('overseas-mobile.png'),fullPage:true});
 await page.setViewportSize({width:320,height:740});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.setViewportSize({width:1440,height:900});await page.screenshot({path:info.outputPath('overseas-desktop.png'),fullPage:true});
});
test('the top-right refresh updates overseas figures without a schedule, while failures retain saved data',async({page})=>{
 await open(page);await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');await page.locator('[data-box-office-card]').click();
 const detail=page.locator('main.box-office-detail'),button=detail.getByRole('button',{name:'Refresh box office collections'});
 const updated=structuredClone(capture);updated.overseasAdvance.regions[0].tickets=28000;updated.overseasAdvance.fetchedAt='2026-10-18T02:01:00Z';
 let requests=0;
 await page.route('**/api/box-office?**refresh=1',async route=>{
  requests++;const url=new URL(route.request().url());expect(route.request().method()).toBe('POST');expect(url.searchParams.get('movie')).toBe(capture.source.id);
  await route.fulfill({status:requests===1?200:503,json:{status:requests===1?'refreshed':'failed',scopeMatched:true,retryAfter:requests===1?1:30,data:{movies:[updated]}}});
 });
 await button.click();await expect(detail.getByRole('region',{name:'Overseas advance summary'})).toContainText('28,000');
 await page.clock.fastForward(2000);await button.click();await expect(detail).toContainText('Source refresh is delayed. Saved figures remain available');await expect(detail.getByRole('region',{name:'Overseas advance summary'})).toContainText('28,000');
 expect(requests).toBe(2);
});
test('released collections stay in INR with overseas bookings inside Daily collections',async({page})=>{
 const movie:any=structuredClone(capture);movie.source.advanceOnly=false;movie.source.releaseDate='2026-10-17';movie.records=[{id:'ww',metric:'worldwide_gross',scope:'cumulative',language:'all',amount:100,importedAt:'2026-10-18T01:00:00Z'}];
 await open(page,movie);const card=page.locator('[data-box-office-card]');await expect(card).toContainText('₹100 cr');await expect(card).not.toContainText('US$');await card.click();
 const detail=page.locator('main.box-office-detail');await expect(detail.getByRole('region',{name:'Collection summary',exact:true})).toContainText('₹100 cr');
 await expect(detail.getByRole('region',{name:'Daily collections',exact:true}).getByRole('region',{name:'Overseas advance summary'})).toContainText('$521k');
});
