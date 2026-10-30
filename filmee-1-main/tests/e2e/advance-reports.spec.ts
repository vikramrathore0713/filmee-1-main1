import {test,expect} from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parseAdvanceReport } from '../../server/box-office/advance-report.js';
import {boxOfficeFixture,mockBoxOfficeFixture} from './helpers/box-office-fixture';
import {movieWithLiveHeadline} from '../helpers/advanceHeadline';
const route='/box-office/movie-advance-Jailer_2_2025';
test.beforeEach(async({page})=>{
 await mockBoxOfficeFixture(page);
 await page.route('https://**/*',request=>request.abort());await page.goto('/tests/e2e/fixtures/box-office.html');
 await page.clock.install({time:new Date('2026-10-11T16:30:00Z')});
 await page.getByRole('button',{name:'Box Office',exact:true}).click();
 // Unreleased films live in Advance; language catalogues contain collections.
 await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');
 await expect(page.getByRole('heading',{name:'Jailer 2',exact:true})).toBeVisible();
});
test('a newer live headline has its own IST clock and keeps older detailed tables dated separately',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-10-12T12:40:00Z'));
 await page.route('**/api/box-office*movie=*',route=>route.fulfill({json:{movies:[movieWithLiveHeadline()]}}));
 const detail=await open(page,'Tamil');const hero=detail.getByRole('region',{name:'Advance booking summary'});
 await expect(hero).toContainText('₹20.914 cr');await expect(hero).toContainText(/6:00\s*pm IST/i);await expect(detail.getByText(/Live total updated ahead/)).toBeVisible();
 await detail.getByRole('combobox',{name:'Advance report language'}).selectOption('all');await expect(hero).toContainText('₹22.0533 cr');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await detail.getByRole('combobox',{name:'Advance report period'}).selectOption('2026-10-15');await expect(hero).toContainText('₹7.35 cr');await expect(detail.getByText(/Live total updated ahead/)).toHaveCount(0);
 await expect(detail).not.toContainText(/sacnilk/i);
 await expect(detail.locator('a[href*="sacnilk"]')).toHaveCount(0);
});
async function open(page:any,language='Hindi',advance=true){
 await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');
 await page.locator('[data-route-path="/box-office"]').getByRole('link').filter({has:page.getByRole('heading',{name:'Jailer 2',exact:true})}).click();
 await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
 const detail=page.locator(`[data-route-path="${route}"]`);
 if(advance)await detail.getByRole('combobox',{name:'Advance report language'}).selectOption(language.toLowerCase());
 return detail;
}
test('the Advance catalogue preserves every releasing language in the report and returns to Advance',async({page})=>{
 const expected:any={Hindi:['₹1.62 lakh','635'],Tamil:['₹9.25 cr','4,98,429'],Telugu:['₹26.34 lakh','17,130']};
 let selected='all';
 for(const language of ['Hindi','Tamil','Telugu']){
  const card=page.locator('[data-route-path="/box-office"]').getByRole('link').filter({has:page.getByRole('heading',{name:'Jailer 2',exact:true})});
  await expect(card).toContainText('Advance booking · All languages');await expect(card).toContainText('₹9.53 cr');await expect(card).toContainText('5,17,000');
  await card.click();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
  const detail=page.locator(`[data-route-path="${route}"]`);await expect(detail.getByRole('combobox',{name:'Advance report language'})).toHaveValue(selected);
  await detail.getByRole('combobox',{name:'Advance report language'}).selectOption(language.toLowerCase());
  await expect(detail.getByRole('region',{name:'Advance booking summary'})).toContainText(expected[language][0]);await expect(detail.getByRole('region',{name:'Advance booking summary'})).toContainText(expected[language][1]);
  await detail.getByRole('button',{name:'Go back',exact:true}).click();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');await expect(page.getByRole('combobox',{name:'Box Office language'})).toHaveValue('Advance');
  selected=language.toLowerCase();
 }
 await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Kannada');await expect(page.getByRole('heading',{name:'Jailer 2',exact:true})).toHaveCount(0);
});
test('full report keeps all-language totals, language formats, city filters and unpublished values distinct',async({page})=>{
 const detail=await open(page);const language=detail.getByRole('combobox',{name:'Advance report language'});
 const cities=detail.locator('[data-report-section="city"]');
 await expect(cities).toContainText('has not been published for this selection');
 await language.selectOption('all');const report=detail.getByRole('region',{name:'Detailed advance bookings'});
 await expect(report).toContainText('₹9.53 cr');await expect(report).toContainText('5,17,000');await expect(report).toContainText('650 cinemas · 219 cities');
 const formats=detail.locator('details').filter({has:page.locator('summary').filter({hasText:'Languages & formats'})});await expect(formats.locator('li')).toHaveCount(5);await expect(formats).toContainText('Tamil EPIQ');await expect(formats).toContainText('Tamil ATMOS');await expect(formats).toContainText('₹265');
 await cities.getByRole('button',{name:'View all cities'}).click();await expect(cities.locator('li')).toHaveCount(11);await expect(cities).toContainText('Others (209 cities)');await cities.getByRole('searchbox').fill('Bengaluru');await expect(cities.locator('li')).toHaveCount(1);await expect(cities).toContainText('₹78.78 lakh');
 await language.selectOption('telugu');await expect(cities.getByRole('searchbox')).toHaveCount(0);await expect(cities.locator('li')).toHaveCount(4);await expect(cities).toContainText('Hyderabad Telangana');await expect(cities).not.toContainText('Chennai');
 await language.selectOption('tamil');await expect(cities).toContainText('Chennai Tamil Nadu');await expect(formats.locator('li')).toHaveCount(3);
});
test('blocked-seat controls and separate day reports never add totals twice',async({page})=>{
 const detail=await open(page,'Tamil');await detail.getByRole('combobox',{name:'Advance report language'}).selectOption('all');
 const report=detail.getByRole('region',{name:'Detailed advance bookings'});await detail.getByRole('button',{name:'Filters',exact:true}).click();const toggle=page.getByRole('checkbox',{name:'Exclude seats blocked by cinemas'});await toggle.check();await page.getByRole('button',{name:'Done',exact:true}).click();await expect(report).toContainText('₹8.19 cr');await expect(report).toContainText('4,45,000');
 await detail.getByRole('combobox',{name:'Advance report period'}).selectOption('2026-10-15');await expect(report).toContainText('₹6.39 cr');await expect(report).toContainText('3,40,000');await expect(report).toContainText('646 cinemas · 217 cities');
 await detail.getByRole('button',{name:/^Filters/}).click();await toggle.uncheck();await page.getByRole('button',{name:'Done',exact:true}).click();await expect(report).toContainText('₹7.35 cr');await detail.getByRole('combobox',{name:'Advance report period'}).selectOption('2026-10-16');await expect(report).toContainText('₹2.18 cr');await expect(report).toContainText('333 cinemas · 116 cities');
 await detail.locator('.bo-section > summary').filter({hasText:'States'}).click();await expect(detail).toContainText('₹2.04 cr');
 await detail.getByRole('combobox',{name:'Advance report language'}).selectOption('hindi');await detail.getByRole('button',{name:/^Filters/}).click();await toggle.check();await page.getByRole('button',{name:'Done',exact:true}).click();const format=detail.locator('details').filter({has:page.locator('summary').filter({hasText:'Languages & formats'})});await expect(format).toContainText('₹0');await expect(format).toContainText('Unavailable');
});
test('complete report is usable at 320px in both themes and reduced motion without horizontal overflow',async({page},testInfo)=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));await page.setViewportSize({width:320,height:740});await page.emulateMedia({reducedMotion:'reduce'});const detail=await open(page,'Tamil');await detail.getByRole('combobox',{name:'Advance report language'}).selectOption('all');
 for(const theme of ['dark','light']){
  await page.evaluate(theme=>(()=>{const root=document.documentElement;root.classList.remove('light','dark');root.classList.add(theme);root.dataset.theme=theme;root.style.colorScheme=theme;})(),theme);
  for(const summary of await detail.locator('details > summary').all())if(!(await summary.evaluate(element=>element.parentElement!.hasAttribute('open'))))await summary.click();
  while(await detail.getByRole('button',{name:/Show all \d+ rows/}).count())await detail.getByRole('button',{name:/Show all \d+ rows/}).first().click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.evaluate(()=>{(document.activeElement as HTMLElement)?.blur();window.scrollTo(0,0);});
  await page.screenshot({path:testInfo.outputPath(`advance-report-${theme}-320.png`),fullPage:true});
  await page.screenshot({path:testInfo.outputPath(`advance-report-${theme}-viewport.png`)});
 }
 expect(errors).toEqual([]);
});
test('failed refresh retains the complete report and recovers without new console errors',async({page,request})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));const body=await boxOfficeFixture('Tamil','sacnilk-advance-Jailer_2_2025');
 body.movies[0].advanceReportUnavailable=true;body.movies[0].advanceDayReportsUnavailable=true;await page.route('**/api/box-office*movie=*',r=>r.fulfill({json:body}));const detail=await open(page,'Tamil');await expect(detail).toContainText('Detailed refresh delayed');
 const clock=await detail.locator('.bo-hero .bo-freshness').innerText();
 await page.route('**/api/box-office*movie=*',r=>r.fulfill({status:503,json:{error:'Unavailable'}}));await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect(detail).toContainText('Connection delayed · Updates will resume automatically.');await expect(detail).toContainText('Showing the last verified figures');
 await expect(detail).toContainText('₹9.25 cr');await expect(detail.getByRole('button',{name:'Refresh box office collections'})).toBeEnabled();await expect(detail.getByRole('combobox',{name:'Advance report language'})).toHaveValue('tamil');
 await expect(detail.locator('.bo-hero .bo-freshness')).toHaveText(clock);
 await page.route('**/api/box-office*movie=*',r=>r.fulfill({json:body}));await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect(detail.getByText('Connection delayed · Updates will resume automatically.',{exact:true})).toHaveCount(0);await expect(detail).toContainText('₹9.25 cr');expect(errors).toEqual([]);
});
test('released films switch to the regular collection view on the same route',async({page,request})=>{
 const body=await boxOfficeFixture('Tamil','sacnilk-advance-Jailer_2_2025');const film=body.movies[0];film.source.advanceOnly=false;film.source.releaseDate='2026-10-10';
 const base=film.records[0];film.records.push({...base,id:'world',scope:'cumulative',metric:'worldwide_gross',amount:20},{...base,id:'net',scope:'cumulative',metric:'india_net',amount:16},{...base,id:'daily',scope:'daily',metric:'india_net',amount:16,collectionDate:'2026-10-10'});
 await page.route('**/api/box-office*movie=*',r=>r.fulfill({json:body}));const detail=await open(page,'Tamil',false);
 await expect(page).toHaveURL(new RegExp(route));await expect(detail.getByRole('region',{name:'Collection summary'})).toContainText('Worldwide gross');await expect(detail.getByRole('region',{name:'Collection summary'})).toContainText('₹20 cr');await expect(detail.getByRole('heading',{name:'Daily collections'})).toBeVisible();await expect(detail.getByRole('region',{name:'Detailed advance bookings'})).toHaveCount(0);
});
test('a refreshed detailed report replaces old figures while retaining language and booking controls', async ({ page, request }) => {
    const body = await boxOfficeFixture('Tamil','sacnilk-advance-Jailer_2_2025');
    const oldBody = structuredClone(body);
    const movie = body.movies[0];
    const sourceUrl = movie.advanceReport.sourceUrl;
    movie.advanceReport = parseAdvanceReport(readFileSync(new URL('../fixtures/box-office/sacnilk-overall-advance-captured.html', import.meta.url), 'utf8'), sourceUrl, '2026-10-12T01:00:00Z', movie.source);
    movie.advanceDayReports = ['first', 'second', 'third'].map((period, index) => parseAdvanceReport(readFileSync(new URL(`../fixtures/box-office/sacnilk-${period}-advance-captured.html`, import.meta.url), 'utf8'), sourceUrl.replace('Overall', ['First_Day', 'Second_Day', 'Third_Day'][index]), '2026-10-12T01:00:00Z', movie.source));
    movie.advanceReportUnavailable = false; movie.advanceDayReportsUnavailable = false; movie.stale = false;
    const detail = await open(page, 'Tamil');
    const hero = detail.getByRole('region', { name: 'Advance booking summary' });
    await expect(hero).toContainText('₹9.25 cr');
    await page.route('**/api/box-office*movie=*', route => route.fulfill({ json: body }));
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.clock.runFor(100);
    await expect(hero).toContainText('₹15.86 cr');
    await expect(detail.getByRole('combobox', { name: 'Advance report language' })).toHaveValue('tamil');
    await expect(detail.getByText(/Detailed refresh delayed/)).toHaveCount(0);
    // A cold server can return an HTTP 200 seed while Firestore is out of quota.
    oldBody.movies[0].stale = true;
    await page.route('**/api/box-office*movie=*', route => route.fulfill({ json: oldBody }));
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.clock.runFor(100);
    await expect(hero).toContainText('₹15.86 cr');
    await expect(detail).toContainText('Detailed refresh delayed');
    await detail.getByRole('combobox', { name: 'Advance report period' }).selectOption('2026-10-17');
    await expect(hero).toContainText('Day 3');
    await expect(detail.getByRole('button', { name: 'Filters', exact: true })).toBeVisible();
});
