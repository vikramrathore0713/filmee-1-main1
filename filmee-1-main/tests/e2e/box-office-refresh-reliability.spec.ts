import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {parseUpcomingMovie} from '../../server/box-office/upcoming-source.js';
import {parseAdvanceReport,overallReportUrl} from '../../server/box-office/advance-report.js';

const url='https://www.sacnilk.com/livetracker/Nayyi_Navelli_2026_Advance-Booking-Live';
const fixture=(name:string)=>readFileSync(new URL(`../fixtures/box-office/sacnilk-nayyi-${name}-captured.html`,import.meta.url),'utf8');
const sourceMovie=()=>{
 const at='2026-10-14T13:00:00Z',movie=parseUpcomingMovie(fixture('live'),url,at);
 movie.advanceReport=parseAdvanceReport(fixture('overall'),overallReportUrl(url),at,movie.source);
 movie.advanceDayReports=[parseAdvanceReport(fixture('first'),overallReportUrl(url).replace('Overall','First_Day'),at,movie.source)];
 return {...movie,storage:'firestore',stale:false,advanceReportUnavailable:false,advanceDayReportsUnavailable:false};
};
test('single-language live counts and all published detail controls survive background recovery',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});let saved=sourceMovie();
 await page.route('https://**/*',route=>route.abort());
 await page.route('**/api/box-office?**',route=>route.fulfill({json:{movies:[saved]}}));
 await page.goto('/tests/e2e/fixtures/box-office.html');await page.clock.install({time:new Date('2026-10-14T13:00:00Z')});
 await page.getByRole('button',{name:'Box Office',exact:true}).click();
 await page.getByRole('link').filter({has:page.getByRole('heading',{name:'Nayyi Navelli',exact:true})}).click();
 await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
 const hero=page.getByRole('region',{name:'Advance booking summary'}),language=page.getByRole('combobox',{name:'Advance report language'});
 await expect(language).toHaveValue('hindi');await expect(hero).toContainText('40,452');await expect(hero).toContainText('1,937');
 await expect(hero.getByText('—',{exact:true})).toBeVisible();await expect(hero).toContainText('₹1.0331 cr');
 expect(await hero.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
 await page.evaluate(()=>document.fonts.ready);await page.clock.runFor(300);
 await page.screenshot({path:info.outputPath('nayyi-hindi-live-390.png')});
 await page.getByRole('combobox',{name:'Advance report period'}).selectOption('2026-10-16');
 await page.getByRole('button',{name:'Filters',exact:true}).click();
 await page.getByRole('checkbox',{name:'Exclude seats blocked by cinemas'}).check();await page.getByRole('button',{name:'Done',exact:true}).click();
 saved={...saved,stale:true,advanceDayReportsUnavailable:true};
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.clock.runFor(100);
 await expect(page.getByText(/Detailed refresh delayed/)).toBeVisible();
 saved=sourceMovie();await page.clock.fastForward(30_000);await page.clock.runFor(100);
 await expect(page.getByText(/Detailed refresh delayed/)).toHaveCount(0);
 await expect(language).toHaveValue('hindi');await expect(page.getByRole('combobox',{name:'Advance report period'})).toHaveValue('2026-10-16');
 await page.getByRole('button',{name:/^Filters/}).click();await expect(page.getByRole('checkbox',{name:'Exclude seats blocked by cinemas'})).toBeChecked();
});
