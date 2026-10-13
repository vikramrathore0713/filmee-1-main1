import {expect,test} from '@playwright/test';
import {movieWithLiveHeadline} from '../helpers/advanceHeadline';
import {compactReport} from '../../server/box-office/advance-report.js';

test('booking controls are visible immediately and a failed detail read recovers automatically',async({page})=>{
 const full=movieWithLiveHeadline();const compact={...full,advanceReport:compactReport(full.advanceReport),advanceDayReports:undefined};
 let attempts=0;let release!:()=>void;const pending=new Promise<void>(resolve=>{release=resolve;});
 await page.route('https://**/*',route=>route.abort());
 await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',body:"export const useAuth=()=>({user:{id:'prepared-reader'},loading:false});"}));
 await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:"export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';export const mockDb={getMe:async()=>null,getUserMovies:async()=>[],subscribeToUnreadNotificationCount:()=>()=>{}};"}));
 await page.route('**/api/box-office?**',async route=>{
  const url=new URL(route.request().url());
  if(!url.searchParams.has('movie'))return route.fulfill({json:{movies:[compact]}});
  attempts++;
  if(attempts===1){await pending;return route.fulfill({status:503,json:{error:'Transient read failure'}});}
  return route.fulfill({json:{movies:[full]}});
 });
 await page.goto('/tests/e2e/fixtures/box-office.html');await page.getByRole('button',{name:'Box Office',exact:true}).click();
 await page.getByRole('link').filter({hasText:'Jailer 2'}).click();const detail=page.locator('main.box-office-detail');
 await expect(detail.getByRole('combobox',{name:'Advance report language'})).toBeVisible();
 await expect(detail.getByRole('combobox',{name:'Advance report period'})).toBeVisible();await expect(detail.getByRole('button',{name:'Filters',exact:true})).toBeVisible();
 await expect(detail.getByText('Updating film figures and reports…')).toHaveCount(0);await expect(detail.getByRole('button',{name:'Try again'})).toHaveCount(0);
 release();await expect(detail.getByRole('region',{name:'Top cities'})).toBeVisible();expect(attempts).toBe(2);
 await expect(detail.getByRole('combobox',{name:'Advance report period'}).locator('option')).toHaveCount(3);
 await expect(detail).not.toContainText(/sacnilk/i);await expect(detail.locator('a[href*="sacnilk"]')).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>Boolean(localStorage.getItem('filmee_box_office_details_v1')))).toBe(true);
 await detail.getByRole('button',{name:'Go back',exact:true}).click();
 let releaseReload!:()=>void;const blocked=new Promise<void>(resolve=>{releaseReload=resolve;});
 await page.unroute('**/api/box-office?**');await page.route('**/api/box-office?**',async route=>{
  if(new URL(route.request().url()).searchParams.has('movie'))await blocked;
  return route.fulfill({json:{movies:[new URL(route.request().url()).searchParams.has('movie')?full:compact]}});
 });
 await page.goto('/tests/e2e/fixtures/box-office.html');await page.getByRole('button',{name:'Box Office',exact:true}).click();await page.getByRole('link').filter({hasText:'Jailer 2'}).click();
 await expect(page.locator('main.box-office-detail').getByRole('region',{name:'Top cities'})).toBeVisible();
 await expect(page.locator('main.box-office-detail').getByRole('combobox',{name:'Advance report period'}).locator('option')).toHaveCount(3);
 releaseReload();
});
