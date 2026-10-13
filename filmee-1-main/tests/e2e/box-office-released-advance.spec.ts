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
 const detail=page.locator('main.box-office-detail');const bookings=detail.getByRole('region',{name:'Advance bookings',exact:true});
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
