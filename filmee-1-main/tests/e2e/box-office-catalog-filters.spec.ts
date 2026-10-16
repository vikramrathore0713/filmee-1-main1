import {test,expect} from '@playwright/test';
import {boxOfficeFixture} from './helpers/box-office-fixture';
async function fixtures(){
 const data=await boxOfficeFixture('Hindi');const released=data.movies.find((movie:any)=>movie.source.id==='sacnilk-drishyam-conclusion-2026')!;
 const zero=structuredClone(released);Object.assign(zero.source,{id:'pending-film',verifiedTitle:'New release awaiting collections',filmeeTitle:null,releaseDate:'2026-10-16',sourceMovieId:'pending'});zero.records=zero.records.filter((row:any)=>row.scope==='cumulative').map((row:any)=>({...row,id:'zero-'+row.id,movieId:'pending-film',amount:0}));delete zero.advanceReport;delete zero.advanceDayReports;
 const upcoming=structuredClone(zero);Object.assign(upcoming.source,{id:'future-film',verifiedTitle:'Future film on sale',releaseDate:'2026-11-05',advanceOnly:true,advanceBookingUrl:'https://www.sacnilk.com/livetracker/Future_2026_Advance-Booking-Live'});upcoming.records=[{...zero.records[0],id:'future-booking',movieId:'future-film',metric:'advance_booking_gross',scope:'daily',amount:1,collectionDate:'2026-11-05',tickets:1000,language:'all'}];
 return {released,zero,upcoming};
}
test('All releases and languages show collections; Advance contains only unreleased films and preserves detail navigation',async({page},info)=>{
 await page.clock.install({time:new Date('2026-10-16T19:00:00Z')});await page.setViewportSize({width:320,height:740});await page.emulateMedia({reducedMotion:'reduce'});
 const {released,zero,upcoming}=await fixtures();await page.route('https://**/*',route=>route.abort());
 await page.route('**/api/box-office?**',route=>{const url=new URL(route.request().url());const id=url.searchParams.get('movie');return route.fulfill({json:{movies:id?[released,zero,upcoming].filter(movie=>movie.source.id===id):[released,zero,upcoming]}});});
 await page.goto('/tests/e2e/fixtures/box-office.html');await page.getByRole('button',{name:'Box Office',exact:true}).click();
 const select=page.getByRole('combobox',{name:'Box Office language'});await expect(select).toHaveValue('All');
 const cards=page.locator('a.bo-catalog-card').filter({visible:true});await expect(cards).toHaveCount(1);await expect(cards).toContainText('Drishyam: The Conclusion');
 await select.selectOption('Hindi');await expect(cards).toHaveCount(1);await expect(cards).not.toContainText('₹0 cr');
 await select.selectOption('Advance');await expect(cards).toHaveCount(1);await expect(cards).toContainText('Future film on sale');await expect(cards).toContainText('₹1 cr');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:info.outputPath('advance-filter-320.png')});
 await cards.first().click();await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route','/box-office/future-film');await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
 const detail=page.locator('main.box-office-detail').filter({visible:true});await expect(detail.getByRole('region',{name:'Advance booking summary'})).toContainText('₹1 cr');await expect(detail.getByRole('heading',{name:'Daily collections'})).toHaveCount(0);
 await detail.getByRole('button',{name:'Go back',exact:true}).click();await expect(select).toHaveValue('Advance');await expect(cards).toHaveCount(1);
});
test('manual refresh checks hidden zero films and reveals a film only once positive source collections arrive',async({page})=>{
 await page.clock.install({time:new Date('2026-10-16T19:00:00Z')});const {released,zero}=await fixtures();let updated=false;
 await page.route('https://**/*',route=>route.abort());
 await page.route('**/api/box-office?**',async route=>{
  const refresh=new URL(route.request().url()).searchParams.has('refresh');if(refresh){expect(route.request().method()).toBe('POST');updated=true;}
  const current=structuredClone(zero);if(updated)current.records.forEach((row:any)=>{row.amount=1.25;row.importedAt='2026-10-16T19:01:00Z';});
  const data={movies:[released,current]};await route.fulfill({json:refresh?{status:'refreshed',scopeMatched:true,retryAfter:120,preview:true,data}:data});
 });
 await page.goto('/tests/e2e/fixtures/box-office.html');await page.getByRole('button',{name:'Box Office',exact:true}).click();await expect(page.locator('a.bo-catalog-card').filter({visible:true})).toHaveCount(1);
 await page.getByRole('button',{name:'Refresh box office collections'}).filter({visible:true}).click();const cards=page.locator('a.bo-catalog-card').filter({visible:true});await expect(cards).toHaveCount(2);await expect(cards.filter({hasText:'New release awaiting collections'})).toContainText('₹1.25 cr');
 updated=false;await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.clock.runFor(100);await expect(cards).toHaveCount(2);await expect(cards.filter({hasText:'New release awaiting collections'})).toContainText('₹1.25 cr');
});
