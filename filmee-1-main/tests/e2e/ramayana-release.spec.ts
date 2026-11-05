import {boxOfficePath} from '../../utils/boxOfficeIds.js';
import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {parseTrackRamayanaCollections} from '../../server/box-office/ramayana-collections.js';
import {ramayanaIndia} from '../../server/box-office/ramayana-seed.js';
import {RAMAYANA_INR_ID} from '../../utils/ramayanaAdvance.js';
const html=readFileSync(new URL('../fixtures/box-office/tracktollywood-ramayana-2026-11-05.html',import.meta.url),'utf8');
const released=parseTrackRamayanaCollections(html,'2026-11-05T11:10:00Z',ramayanaIndia);
for(const published of [true,false]){
 test(`released Ramayana is visible in regular box office (${published?'live gross':'awaiting collections'})`,async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('https://**/*',route=>route.abort());
  await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',body:`export const useAuth=()=>({user:{id:'preview-reader'},loading:false});`}));
  await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:`export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';export const mockDb={getMe:async()=>null,getUserMovies:async()=>[],subscribeToUnreadNotificationCount:()=>()=>{}};`}));
  const movie=published?released:structuredClone(ramayanaIndia);
  await page.route('**/api/box-office?**',route=>{
   const url=new URL(route.request().url());
   if(url.searchParams.has('artwork'))return route.fulfill({json:{posterPath:null,filmeeMovieId:'656908'}});
   return route.fulfill({json:{language:url.searchParams.get('language')||'All',movies:[movie]}});
  });
  await page.goto('/tests/e2e/fixtures/box-office.html?start=/box-office');
  const card=page.getByRole('link').filter({has:page.getByRole('heading',{name:'Ramayana: Rise of a Legend',exact:true})});
  await expect(card).toBeVisible();
  if(published){await expect(card).toContainText('India gross');await expect(card).toContainText('45.89');}
  else await expect(card).toContainText('Collections coming soon');
  await card.click();
  await expect(page).toHaveURL(new RegExp(boxOfficePath(RAMAYANA_INR_ID)));
  const detail=page.locator(`[data-route-path="${boxOfficePath(RAMAYANA_INR_ID)}"]`);
  await expect(detail.getByRole('heading',{name:'Indian Box Office',exact:true})).toBeVisible();
  const summary=detail.getByRole('region',{name:'Collection summary'});
  if(published){
   await expect(summary).toContainText('India gross');await expect(summary).toContainText('45.89');await expect(summary).toContainText('Live estimate');
   await expect(summary).not.toContainText('Worldwide gross');
   const daily=detail.getByRole('table',{name:'all day-wise India gross collections'});
   await expect(daily).toBeVisible();await expect(daily).toContainText('45.85');
   await detail.getByText('Data freshness',{exact:true}).click();
   await expect(detail.getByRole('link',{name:'TrackTollywood',exact:true})).toHaveAttribute('href','https://tracktollywood.com/box-office-collection/ramayana-part-1/');
  }else await expect(summary).toContainText('Collections coming soon');
 });
}
