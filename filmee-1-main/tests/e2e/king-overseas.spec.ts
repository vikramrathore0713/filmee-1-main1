import {test,expect} from '@playwright/test';
import {boxOfficeFixture,mockBoxOfficeFixture} from './helpers/box-office-fixture';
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
 await page.clock.setFixedTime(new Date('2026-12-18T13:55:00Z'));
 await page.goto('/tests/e2e/fixtures/box-office.html?start=/box-office%3Flanguage%3DAdvance');
 const india=page.locator('a[href*="india-king-1145110"]');
 await expect(india).toContainText('India advance · INR');
 await expect(india).toContainText('1,42,123');
 await expect(page.locator('a[href*="overseas-king-1145110"]')).toContainText('Overseas · $');
 await india.click();
 await expect(page.locator('.bo-hero-total .bo-eyebrow')).toHaveText('All India advance gross (OPENING DAY 24th Dec)');
 await expect(page.getByLabel('Overseas market',{exact:true})).toHaveCount(0);
 await expect(page.getByText('Opening day · 24 Dec',{exact:true}).first()).toBeVisible();
 const gross=page.getByLabel('All India opening-day gross');
 for(const value of ['With blocked seats','₹5.99 cr','1,42,123 tickets','Without blocked seats','₹5.08 cr','1,23,585 tickets','5,896 shows'])await expect(gross).toContainText(value);
 await expect(page.getByLabel('India booking details')).toContainText('244');
 const pic=page.getByLabel('PIC advance bookings');
 const sold=pic.getByRole('button',{name:'Without blocked seats'});
 const indiaReport=pic.getByRole('button',{name:'With Blocked Seats'});
 await expect(sold).toHaveAttribute('aria-pressed','true');
 await expect(pic.getByText(/All cinemas/i)).toHaveCount(0);
 await expect(pic.getByRole('button')).toHaveCount(2);
 await expect(pic.getByText('Opening day · 24 Dec',{exact:true})).toBeVisible();
 await expect(pic).not.toContainText(/All days|Day 2|25 Dec|87,899|24,544|1,56,677/);
 for(const value of ['PVR · INOX · Cinepolis','1,06,974','₹5.27 cr','₹4.42 cr','49.7% of 2,15,406 tickets','11:53'])await expect(pic).toContainText(value);
 await expect(pic.getByRole('progressbar',{name:'PIC share of tickets without blocked seats'})).toHaveAttribute('value','49.7');
 await expect(pic).not.toContainText('1,43,599');
 await indiaReport.click();
 await expect(indiaReport).toHaveAttribute('aria-pressed','true');
 await expect(pic).toContainText('Opening day · 24 Dec');
 for(const value of ['₹6.95 cr','1,43,599','₹484','23.1%','2,802','387','₹5.84 cr','11:53'])await expect(pic).toContainText(value);
 await expect(pic).not.toContainText('1,06,974');
 await expect(pic.getByRole('progressbar',{name:'PIC share of India advance gross'})).toHaveAttribute('value','64.1');
 await sold.click();
 await expect(pic).toContainText('1,06,974');
 await expect(pic).not.toContainText('64.1%');
 await expect(page.getByText(/FILMEE adds 3,000 tickets and ₹0.50 cr/)).toHaveCount(0);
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
 await expect(page.locator('body')).not.toContainText(/tracktollywood|sacnilk|boxoffy|unavailable|not published/i);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('KING India applies two immediate opening-day corrections without reloading',async({page})=>{
 await mockBoxOfficeFixture(page);
 await page.route('https://**/*',route=>route.abort());
 await page.clock.setFixedTime(new Date('2026-12-20T14:00:00Z'));
 const id='india-king-1145110';
 const data=await boxOfficeFixture('Advance',id);
 const movie=data.movies[0];
 let requests=0;
 await page.route('**/api/box-office?**',route=>{
  if(route.request().method()!=='POST')return route.fallback();
  const amount=++requests===1?12.01:12.73;
  movie.advanceReport.summary.gross.value=amount;
  movie.records[0].amount=amount;
  movie.source.sourceUpdatedAt=movie.advanceReport.dataAsOf='2026-12-20T13:0'+requests+':00Z';
  return route.fulfill({json:{status:'refreshed',scopeMatched:true,retryAfter:0,data}});
 });
 await page.goto('/tests/e2e/fixtures/box-office.html?start=/box-office/india-king-1145110%3Flanguage%3DAdvance');
 const gross=page.getByLabel('All India opening-day gross');
 await expect(gross).toContainText('₹5.99 cr');
 for(const amount of ['₹12.01 cr','₹12.73 cr']){
  await page.locator('.box-office-detail').getByRole('button',{name:'Refresh box office collections'}).click();
  await expect(gross).toContainText(amount);
 }
 expect(requests).toBe(2);
});

test('KING India lists all published dates and defaults to the following show date at each IST midnight',async({page})=>{
 await mockBoxOfficeFixture(page);
 await page.route('https://**/*',route=>route.abort());
 await page.clock.install({time:new Date('2026-12-23T18:29:00Z')});
 await page.goto('/tests/e2e/fixtures/box-office.html?start=/box-office%3Flanguage%3DAdvance');
 const card=page.locator('a[href*="india-king-1145110"]');
 await card.click();
 const picker=page.getByLabel('Advance report period');
 await expect(page.getByLabel('PIC advance bookings')).toBeVisible();
 await expect(picker).toHaveValue('2026-12-24');
 await page.clock.fastForward(60000);
 await expect(picker).toHaveValue('2026-12-25');
 await expect(picker.locator('option')).toHaveCount(5);
 const daily=page.getByLabel('All India daily gross');
 for(const value of ['₹17.1 cr','5,04,610 tickets','₹12.95 cr','3,89,184 tickets','16% occupancy','12% occupancy'])await expect(daily).toContainText(value);
 await expect(page.getByLabel('PIC advance bookings')).toHaveCount(0);
 await picker.selectOption('2026-12-24');
 await expect(page.getByLabel('PIC advance bookings')).toBeVisible();
 await page.clock.fastForward(86400000);
 await expect(picker).toHaveValue('2026-12-26');
 await expect(picker.locator('option')).toHaveCount(5);
 await expect(daily).toContainText('₹11.01 cr');
 for(const day of [25,26,27,28]){
  await picker.selectOption('2026-12-'+day);
  await expect(page.getByLabel('India booking details')).toContainText('Day '+(day-23));
  await expect(page.locator('body')).not.toContainText(/unavailable|sacnilk|N\/A/i);
  await page.getByRole('button',{name:'View all cities'}).click();
  await expect(page.getByRole('region',{name:'Top cities'})).toContainText('Others');
  await page.getByPlaceholder('Search reported cities').fill('Chennai');
  await expect(page.getByRole('region',{name:'Top cities'})).toContainText('Chennai');
  await page.getByLabel('City language').selectOption('hindi');
  await page.getByRole('group',{name:'Breakdown figures'}).getByText('Without blocked seats').click();
  await expect(page.getByRole('region',{name:'Top cities'})).toContainText('Hindi');
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('KING shows only the selected date’s verified PIC figures',async({page})=>{
 await page.route('https://**/*',route=>route.abort());
 await page.clock.setFixedTime(new Date('2026-12-25T03:00:00Z'));
 const data=await boxOfficeFixture('Advance','india-king-1145110');
 const report=data.movies[0].advanceReport;
 const second={...report.pic,showDate:'2026-12-25',sold:{...report.pic.sold,tickets:99999}};
 report.picDays={dataAsOf:second.dataAsOf,importedAt:second.importedAt,reports:[report.pic,second]};
 await page.route('**/api/box-office?**',route=>route.fulfill({json:data}));
 await page.goto('/tests/e2e/fixtures/box-office.html?start=/box-office/india-king-1145110%3Flanguage%3DAdvance');
 const picker=page.getByLabel('Advance report period');
 await expect(picker).toHaveValue('2026-12-26');
 const pic=page.getByLabel('PIC advance bookings');
 await expect(pic).toHaveCount(0);
 await picker.selectOption('2026-12-25');
 await expect(pic).toContainText('99,999');
 await pic.getByRole('button',{name:'With Blocked Seats'}).click();
 await expect(pic).toContainText('1,42,099');
 await picker.selectOption('2026-12-26');
 await expect(pic).toHaveCount(0);
 await expect(page.locator('body')).not.toContainText(/unavailable/i);
});
