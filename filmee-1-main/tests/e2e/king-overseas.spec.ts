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
