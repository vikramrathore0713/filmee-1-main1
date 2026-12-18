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
 await page.locator('.box-office-detail').getByRole('button',{name:'Refresh box office collections'}).click();
 await expect(page.getByText('63,598',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('King opening day shows only published India tables and metrics',async({page})=>{
 await mockBoxOfficeFixture(page);
 await page.route('https://**/*',route=>route.abort());
 await page.clock.setFixedTime(new Date('2026-12-18T12:20:00Z'));
 await page.goto('/tests/e2e/fixtures/box-office.html?start=/box-office%3Flanguage%3DAdvance');
 const india=page.locator('a[href*="india-king-1145110"]');
 await expect(india).toContainText('India advance · INR');
 await expect(india).toContainText('1,42,123');
 await expect(page.locator('a[href*="overseas-king-1145110"]')).toContainText('Overseas · $');
 await india.click();
 await expect(page.getByText('India advance gross',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Overseas market',{exact:true})).toHaveCount(0);
 await expect(page.getByText('Opening day · 24 Dec',{exact:true}).first()).toBeVisible();
 await expect(page.getByLabel('India booking details')).toContainText('244');
 await expect(page.getByLabel('PIC advance bookings')).toContainText('71.5%');
 const pic=page.getByLabel('PIC advance bookings');
 for(const value of ['PIC','PVR · INOX · Cinepolis','₹4.28 cr','89,046','₹481','15.4%','2,666','366'])await expect(pic).toContainText(value);
 await expect(pic.getByRole('progressbar')).toHaveAttribute('value','71.5');
 const excluded=page.getByRole('region',{name:'Excluding blocked seats'});
 for(const value of ['5,160 shows','196 cities','₹4.19 cr','99,825','₹420','9.8%','59,524','₹3 cr','₹2.54 cr','₹5.73 cr'])await expect(excluded).toContainText(value);
 await expect(page.getByRole('button',{name:'Filters'})).toHaveCount(0);
 await expect(page.getByText('Languages',{exact:true})).toBeVisible();
 await expect(page.getByText('Formats',{exact:true})).toBeVisible();
 await page.getByLabel('Details for Hindi',{exact:true}).click();
 await expect(page.getByText('1,42,052',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'View all cities'}).click();
 await page.getByLabel('Search reported cities').fill('Mumbai');
 await page.getByLabel('Details for Mumbai').click();
 await expect(page.getByText('₹483',{exact:true}).first()).toBeVisible();
 await page.getByText('States',{exact:true}).click();
 await expect(page.getByText('Maharashtra',{exact:true})).toBeVisible();
 await page.getByText('Andhra Pradesh & Telangana',{exact:true}).click();
 await expect(page.getByText('Nizam',{exact:true})).toBeVisible();
 await expect(page.locator('body')).not.toContainText(/tracktollywood|sacnilk|boxoffy|filmsdiscourse|unavailable|not published/i);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
