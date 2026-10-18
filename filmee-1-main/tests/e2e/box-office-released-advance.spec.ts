import {readFileSync} from 'node:fs';
import {expect,test} from '@playwright/test';
import {parseAdvance} from '../../server/box-office/advance.js';

const source={id:'sacnilk-drishyam-conclusion-2026',verifiedTitle:'Drishyam 3: The Conclusion',releaseDate:'2026-10-02',releaseYear:2026,sourceMovieId:'14121',canonicalUrl:'https://www.sacnilk.com/movie/drishyam_3_hindi_2026',advanceBookingUrl:'https://www.sacnilk.com/livetracker/drishyam_3_hindi_2026_Advance-Booking-Live',advanceOnly:false,availableLanguages:['Hindi'],posterPath:null,advanceUpdatedAt:'2026-10-13T17:30:00Z'};
const html=readFileSync(new URL('../fixtures/box-office/sacnilk-drishyam-advance-captured.html',import.meta.url),'utf8');
function film(fresh:boolean){
 const at=fresh?'2026-10-13T18:00:00Z':'2026-10-12T13:31:45Z';
 const rows=parseAdvance(html,source.advanceBookingUrl,at,source).map((row:any)=>!fresh && row.collectionDate==='2026-10-13'?{...row,amount:4.4010976,tickets:244481}:row);
 return {source:{...source,advanceFetchedAt:at,lastSuccessfulFetch:at},records:[{id:'ww',metric:'worldwide_gross',scope:'cumulative',language:'all',amount:501.8,importedAt:at},...rows],storage:'fixture',stale:false};
}
test('released bookings refresh from the captured source independently of collections and disclose their age',async({page})=>{
 await page.clock.install({time:new Date('2026-10-13T18:00:00Z')});
 await page.emulateMedia({reducedMotion:'reduce'});let updated=false;
 await page.route('https://**/*',route=>route.abort());
 await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',body:"export const useAuth=()=>({user:{id:'preview-reader'},loading:false});"}));
 await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:"export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';export const mockDb={getMe:async()=>null,getUserMovies:async()=>[],subscribeToUnreadNotificationCount:()=>()=>{}};"}));
 await page.route('**/api/box-office?**',route=>route.fulfill({json:{movies:[film(updated)]}}));
 await page.goto('/tests/e2e/fixtures/box-office.html');await page.getByRole('button',{name:'Box Office',exact:true}).click();
 await page.getByRole('link').filter({hasText:'Drishyam 3: The Conclusion'}).click();
 const detail=page.locator('main.box-office-detail');const daily=detail.getByRole('region',{name:'Daily collections',exact:true});const bookings=daily.getByRole('region',{name:'Day-wise bookings',exact:true});
 await expect(bookings.getByText('₹4.4011 cr',{exact:true}).first()).toBeVisible();
 await expect(bookings.getByText('Booking refresh delayed · Showing the last verified bookings')).toBeVisible();
 await expect(detail).not.toContainText(/sacnilk/i);
 await expect(detail.locator('a[href*="sacnilk"]')).toHaveCount(0);
 updated=true;await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect(bookings.getByText('₹5.1388 cr',{exact:true}).first()).toBeVisible();
 await expect(bookings.getByText('2,87,658',{exact:true}).first()).toBeVisible();
 await expect(bookings.getByText('Booking refresh delayed · Showing the last verified bookings')).toHaveCount(0);
 await expect(detail.getByText('₹501.8 cr',{exact:true})).toBeVisible();
 await expect(detail).not.toContainText(/sacnilk/i);
 await expect(detail.locator('a[href*="sacnilk"]')).toHaveCount(0);
 await page.clock.setSystemTime(new Date('2026-10-13T19:00:00Z'));
 await page.getByRole('button',{name:'Booking breakdown'}).click();
 await expect(bookings.getByText('Wed, Oct 14',{exact:true})).toBeVisible();
 await page.screenshot({path:`/tmp/drishyam-advance-${test.info().project.name}.png`,fullPage:true});
});

test('a released Jailer has one collection card and old advance links open daily collection details',async({page})=>{
 await page.clock.install({time:new Date('2026-10-16T12:00:00Z')});await page.emulateMedia({reducedMotion:'reduce'});
 const canonical={source:{...source,id:'sacnilk-9463',verifiedTitle:'Jailer 2',releaseDate:'2026-10-15',sourceMovieId:'9463',canonicalUrl:'https://www.sacnilk.com/movie/Jailer_2_2026',advanceBookingUrl:'https://www.sacnilk.com/livetracker/Jailer_2_2026_Advance-Booking-Live',availableLanguages:['Tamil'],aliasIds:['sacnilk-advance-Jailer_2_2025']},records:[{id:'net',metric:'india_net',scope:'cumulative',language:'all',amount:59.7,importedAt:'2026-10-16T12:00:00Z'},{id:'ww',metric:'worldwide_gross',scope:'cumulative',language:'all',amount:127.25,importedAt:'2026-10-16T12:00:00Z'},{id:'day1',metric:'india_net',scope:'daily',collectionDate:'2026-10-15',releaseDay:1,language:'all',amount:59.7,importedAt:'2026-10-16T12:00:00Z'},{id:'booking2',metric:'advance_booking_gross',scope:'daily',collectionDate:'2026-10-16',releaseDay:2,language:'all',amount:10.2,tickets:569000,importedAt:'2026-10-16T12:00:00Z'}],storage:'fixture',stale:false};
 let offline=false;
 const compact={...canonical,records:canonical.records.filter(row=>row.scope==='cumulative'||row.metric==='advance_booking_gross')};
 const old={...compact,source:{...canonical.source,id:'sacnilk-advance-Jailer_2_2025',sourceMovieId:null,canonicalUrl:'https://www.sacnilk.com/livetracker/Jailer_2_2025_Advance-Booking-Live',advanceOnly:false,aliasIds:undefined},records:canonical.records.filter(row=>row.metric==='advance_booking_gross')};
 await page.addInitScript(({movies})=>localStorage.setItem('filmee_box_office_v1:All',JSON.stringify({savedAt:Date.now(),movies})),{movies:[compact,old]});
 await page.route('https://**/*',route=>route.abort());
 await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',body:"export const useAuth=()=>({user:{id:'preview-reader'},loading:false});"}));
 await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:"export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';export const mockDb={getMe:async()=>null,getUserMovies:async()=>[],subscribeToUnreadNotificationCount:()=>()=>{}};"}));
 await page.route('**/api/box-office?**',async route=>{if(offline){await route.abort();return;}const detail=new URL(route.request().url()).searchParams.has('movie');if(detail)await new Promise(resolve=>setTimeout(resolve,150));await route.fulfill({json:{movies:detail?[canonical]:[compact,old]}});});
 await page.goto('/tests/e2e/fixtures/box-office.html');await page.getByRole('button',{name:'Box Office',exact:true}).click();
 const catalog=page.locator('main.box-office-catalog');await expect(page.getByRole('combobox',{name:'Box Office language'})).toHaveValue('All');await expect(catalog.locator('[data-box-office-card]')).toHaveCount(1);
 await expect(catalog.locator('[data-box-office-card]')).toContainText('₹127.25 cr');await expect(catalog).not.toContainText('India net Unavailable');
 await page.evaluate(()=>{history.pushState(null,'','/box-office/movie-advance-Jailer_2_2025');window.dispatchEvent(new PopStateEvent('popstate'));});
 const detail=page.locator('main.box-office-detail');await expect(detail.getByRole('region',{name:'Collection summary'})).toContainText('₹127.25 cr');
 const daily=detail.getByRole('region',{name:'Daily collections',exact:true});await expect(daily.getByRole('row',{name:/D1/})).toContainText('₹59.7 cr');
 const bookings=daily.getByRole('region',{name:'Day-wise bookings',exact:true});await expect(bookings).toContainText('₹10.2 cr');
 await expect(detail.getByRole('heading',{name:'Advance bookings',exact:true})).toHaveCount(0);await expect(detail.getByRole('region',{name:'Advance booking summary'})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`/tmp/filmee-release-transition-${test.info().project.name}.png`,fullPage:true});
 offline=true;await detail.getByRole('button',{name:'Go back',exact:true}).click();
 await page.evaluate(()=>{history.pushState(null,'','/box-office/movie-advance-Jailer_2_2025');window.dispatchEvent(new PopStateEvent('popstate'));});
 await expect(page.locator('main.box-office-detail').getByRole('row',{name:/D1/})).toContainText('₹59.7 cr',{timeout:1500});
});

test('upcoming films keep their advance booking fallback until India release day',async({page})=>{
 await page.clock.install({time:new Date('2026-10-14T12:00:00Z')});await page.emulateMedia({reducedMotion:'reduce'});
 const movie={source:{...source,id:'sacnilk-future',verifiedTitle:'Upcoming fixture',releaseDate:'2026-10-15',advanceOnly:true},records:[{id:'advance',metric:'advance_booking_gross',scope:'daily',collectionDate:'2026-10-15',releaseDay:1,language:'all',amount:2.5,tickets:1000,shows:30,importedAt:'2026-10-14T12:00:00Z'}],stale:false,storage:'fixture'};
 await page.route('https://**/*',route=>route.abort());
 await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',body:"export const useAuth=()=>({user:{id:'preview-reader'},loading:false});"}));
 await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:"export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';export const mockDb={getMe:async()=>null,getUserMovies:async()=>[],subscribeToUnreadNotificationCount:()=>()=>{}};"}));
 await page.route('**/api/box-office?**',route=>route.fulfill({json:{movies:[movie]}}));
 await page.goto('/tests/e2e/fixtures/box-office.html');await page.getByRole('button',{name:'Box Office',exact:true}).click();
 await page.getByRole('combobox',{name:'Box Office language'}).selectOption('Advance');
 await page.getByRole('link').filter({hasText:'Upcoming fixture'}).click();
 const detail=page.locator('main.box-office-detail');await expect(detail.getByRole('region',{name:'Advance booking summary'})).toContainText('Total advance gross');
 await expect(detail.getByRole('region',{name:'Advance bookings',exact:true})).toContainText('1,000');
 await expect(detail.getByRole('region',{name:'Advance bookings',exact:true})).toContainText('₹2.5 cr');
 await expect(detail.getByRole('heading',{name:'Daily collections',exact:true})).toHaveCount(0);
});
