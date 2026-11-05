import savedRelease from '../../server/box-office/ramayana-collections-snapshot.json' with {type:'json'};
import {withVerifiedRamayanaCollections} from '../../server/box-office/ramayana-collection-fallback.js';
import {boxOfficePath} from '../../utils/boxOfficeIds.js';
import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {parseTrackRamayanaCollections} from '../../server/box-office/ramayana-collections.js';
import {ramayanaIndia} from '../../server/box-office/ramayana-seed.js';
import {RAMAYANA_INR_ID} from '../../utils/ramayanaAdvance.js';
const html=readFileSync(new URL('../fixtures/box-office/tracktollywood-ramayana-2026-11-05.html',import.meta.url),'utf8');
const released=parseTrackRamayanaCollections(html,'2026-11-05T11:10:00Z',ramayanaIndia);
for(const state of ['live','pending','saved']){
 const published=state!=='pending';const gross=state==='saved'?'50.33':'45.89';const day=state==='saved'?'50.29':'45.85';
 test(`released Ramayana is visible in regular box office (${state==='saved'?'saved verified figures':published?'live gross':'awaiting collections'})`,async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('https://**/*',route=>route.abort());
  await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',body:`export const useAuth=()=>({user:{id:'preview-reader'},loading:false});`}));
  await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:`export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';export const mockDb={getMe:async()=>null,getUserMovies:async()=>[],subscribeToUnreadNotificationCount:()=>()=>{}};`}));
  const movie=state==='saved'?withVerifiedRamayanaCollections(structuredClone(ramayanaIndia),Date.parse(savedRelease.source.lastSuccessfulFetch)+1000):published?released:structuredClone(ramayanaIndia);
  await page.route('**/api/box-office?**',route=>{
   const url=new URL(route.request().url());
   if(url.searchParams.has('artwork'))return route.fulfill({json:{posterPath:null,filmeeMovieId:'656908'}});
   return route.fulfill({json:{language:url.searchParams.get('language')||'All',movies:[movie]}});
  });
  await page.goto('/tests/e2e/fixtures/box-office.html?start=/box-office');
  const card=page.getByRole('link').filter({has:page.getByRole('heading',{name:'Ramayana: Rise of a Legend',exact:true})});
  await expect(card).toBeVisible();
  if(published){await expect(card).toContainText('India gross');await expect(card).toContainText(gross);}
  else await expect(card).toContainText('Collections coming soon');
  if(state==='saved')await expect(card).toContainText('Saved figures');
  await card.click();
  await expect(page).toHaveURL(new RegExp(boxOfficePath(RAMAYANA_INR_ID)));
  const detail=page.locator(`[data-route-path="${boxOfficePath(RAMAYANA_INR_ID)}"]`);
  await expect(detail.getByRole('heading',{name:'Indian Box Office',exact:true})).toBeVisible();
  const summary=detail.getByRole('region',{name:'Collection summary'});
  if(published){
   await expect(summary).toContainText('India gross');await expect(summary).toContainText(gross);await expect(summary).toContainText('Live estimate');
   await expect(summary).not.toContainText('Worldwide gross');
   if(state==='saved')await expect(summary).toContainText('Last fetched');
   const daily=detail.getByRole('table',{name:'all day-wise India gross collections'});
   await expect(daily).toBeVisible();await expect(daily).toContainText(day);
   await detail.getByText('Data freshness',{exact:true}).click();
   await expect(detail.getByRole('link',{name:'TrackTollywood',exact:true})).toHaveAttribute('href','https://tracktollywood.com/box-office-collection/ramayana-part-1/');
  }else await expect(summary).toContainText('Collections coming soon');
 });
}
