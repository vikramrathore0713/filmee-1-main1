import {test,expect} from '@playwright/test';
import {mockBoxOfficeFixture} from './helpers/box-office-fixture';
import king from '../../server/box-office/king-snapshot.json' with {type:'json'};

test('King opens from Advance, switches markets and shows refreshed ticket counts',async({page})=>{
 await mockBoxOfficeFixture(page);
 await page.route('https://**/*',route=>route.abort());
 await page.clock.setFixedTime(new Date('2026-12-16T04:00:00Z'));
 await page.goto('/tests/e2e/fixtures/box-office.html?start=/box-office%3Flanguage%3DAdvance');
 await page.locator('a[href*="overseas-king-1145110"]').click();
 const select=page.getByLabel('Overseas market',{exact:true});
 await select.selectOption('us');
 await expect(page.getByText('Top cities',{exact:true})).toBeVisible();
 await select.selectOption('worldwide');
 await expect(page.getByText('63,597',{exact:true})).toBeVisible();
 const updated=structuredClone(king);
 updated.overseasAdvance.fetchedAt='2026-12-16T04:00:00Z';
 for(const r of updated.overseasAdvance.regions)if(['worldwide','north-america','us'].includes(r.id))r.tickets++;
 await page.route('**/api/box-office?**',route=>route.request().method()==='POST'
  ?route.fulfill({json:{status:'refreshed',scopeMatched:true,retryAfter:120,data:{language:'Advance',movies:[updated]}}})
  :route.fallback());
 await page.getByRole('button',{name:'Refresh box office collections'}).click();
 await expect(page.getByText('63,598',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('King India has its own INR card, breakdowns, opening day and blocked-seat filter',async({page})=>{
 await mockBoxOfficeFixture(page);
 await page.route('https://**/*',route=>route.abort());
 await page.clock.setFixedTime(new Date('2026-12-18T04:00:00Z'));
 await page.goto('/tests/e2e/fixtures/box-office.html?start=/box-office%3Flanguage%3DAdvance');
 const india=page.locator('a[href*="india-king-1145110"]');
 await expect(india).toContainText('India advance · INR');
 await expect(india).toContainText('35,923');
 await expect(page.locator('a[href*="overseas-king-1145110"]')).toContainText('Overseas · $');
 await india.click();
 await expect(page.getByText('India advance gross',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Overseas market',{exact:true})).toHaveCount(0);
 await expect(page.getByLabel('India booking details')).toContainText('353 cinemas · 104 cities');
 await page.getByLabel('Advance report language').selectOption('hindi');
 await page.getByLabel('Advance report period').selectOption('2026-12-24');
 await page.getByRole('button',{name:'View all cities'}).click();
 await expect(page.getByText('Other cities',{exact:true}).first()).toBeVisible();
 for(const title of ['States','Show times','Show availability','By show date']){
  await expect(page.getByText(title,{exact:true})).toBeVisible();
 }
 await page.getByRole('button',{name:'Filters',exact:true}).click();
 await page.getByLabel('Exclude seats blocked by cinemas').check();
 await page.getByRole('button',{name:'Done',exact:true}).click();
 await expect(page.getByText('19,004',{exact:true}).first()).toBeVisible();
 await expect(page.locator('body')).not.toContainText(/sacnilk|boxoffy/i);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
