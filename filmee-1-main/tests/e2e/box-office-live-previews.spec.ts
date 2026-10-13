import {expect,test,type Page} from '@playwright/test';
import {boxOfficeFixture} from './helpers/box-office-fixture';
import {compactReport} from '../../server/box-office/advance-report.js';
import {boxOfficePath} from '../../utils/boxOfficeIds.js';

const id='sacnilk-advance-Jailer_2_2025';
const list=(page:Page)=>page.locator('[data-route-path="/box-office"]');
const card=(page:Page)=>list(page).getByRole('link').filter({has:page.getByRole('heading',{name:'Jailer 2',exact:true})});
const detail=(page:Page)=>page.locator(`[data-route-path="${boxOfficePath(id)}"]:not([hidden])`);
function gate(){let release!:()=>void;const promise=new Promise<void>(resolve=>{release=resolve;});return {promise,release};}
async function settled(page:Page){await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');}
async function fixture(page:Page){
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.route('https://**/*',route=>route.abort());
 await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',body:`export const useAuth=()=>({user:{id:'preview-reader'},loading:false});`}));
 await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:`export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';export const mockDb={getMe:async()=>null,getUserMovies:async()=>[],subscribeToUnreadNotificationCount:()=>()=>{}};`}));
}
async function open(page:Page){await page.goto('/tests/e2e/fixtures/box-office.html');await page.getByRole('button',{name:'Box Office',exact:true}).click();await expect(card(page)).toBeVisible();}
async function movie(fresh:boolean){
 const data=(await boxOfficeFixture('Hindi',id)).movies[0];delete data.advanceHeadline;
 const time=fresh?'2026-10-13T13:00:00Z':'2026-10-13T12:00:00Z';
 data.source.sourceUpdatedAt=time;data.source.lastSuccessfulFetch=time;data.source.lastDetailSuccessfulFetch=time;
 data.advanceReport.dataAsOf=time;data.advanceReport.updatedAt=time;data.advanceReport.importedAt=time;
 const amounts=fresh?[.6408,20,2,.21]:[.3504,10,1,.0006];const languages=['hindi','tamil','telugu','kannada'];
 const template=data.advanceReport.formats.find((row:any)=>row.language==='hindi');
 data.advanceReport.formats=languages.map((language,index)=>({...structuredClone(template),label:language+' 2D',language,gross:{value:amounts[index],withoutBlocked:null},tickets:{value:language==='hindi'?(fresh?36204:15824):(fresh?20000:10000),withoutBlocked:null}}));
 data.advanceReport.languageTotals=data.advanceReport.formats.map((row:any)=>({...row,label:row.language,format:undefined}));
 data.advanceReport.summary.gross.value=amounts.reduce((sum,value)=>sum+value,0);
 data.stale=false;return data;
}
function payload(data:any,full=false){return {movies:[full?data:{...data,advanceReport:compactReport(data.advanceReport),advanceDayReports:undefined}]};}

test('a warm detail paints the same selected-language figures immediately and a late list response cannot undo its update',async({page})=>{
 await fixture(page);const old=await movie(false),fresh=await movie(true);const reports=gate(),lateList=gate();let reads=0;
 await page.route('**/api/box-office?**',async route=>{
  const url=new URL(route.request().url());
  if(url.searchParams.get('movie')){await reports.promise;await route.fulfill({json:payload(fresh,true)});}
  else {if(reads++>0)await lateList.promise;await route.fulfill({json:payload(old)});}
 });
 await open(page);await expect(card(page).getByText('₹35.04 lakh',{exact:true})).toBeVisible();
 await card(page).click();
 await settled(page);
 await expect(detail(page).getByRole('region',{name:'Advance booking summary'}).getByText('₹35.04 lakh',{exact:true})).toBeVisible();
 await expect(detail(page).getByText('Updating film figures and reports…')).toHaveCount(0);
 await expect(detail(page).getByRole('status',{name:'Loading box office'})).toHaveCount(0);
 reports.release();await expect(detail(page).getByText('₹64.08 lakh',{exact:true}).first()).toBeVisible();
 await detail(page).getByRole('button',{name:'Go back',exact:true}).click();
 await expect(card(page).getByText('₹64.08 lakh',{exact:true})).toBeVisible();
 lateList.release();await expect(list(page).getByText('Updating bookings and collections…')).toHaveCount(0);
 await expect(card(page).getByText('₹64.08 lakh',{exact:true})).toBeVisible();
 await expect(card(page).getByText('36,204',{exact:true})).toBeVisible();
 for(const [language,amount] of [['Tamil','₹20 cr'],['Hindi','₹64.08 lakh']]){
  await list(page).getByRole('combobox',{name:'Box Office language'}).selectOption(language);
  await card(page).click();
  await settled(page);
  await expect(detail(page).getByRole('region',{name:'Advance booking summary'}).getByText(amount,{exact:true})).toBeVisible();
  const controls=detail(page).getByRole('region',{name:'Explore bookings'}).getByRole('combobox',{name:'Advance report language'});
  await expect(controls).toHaveCount(1);
  await expect(controls).toHaveValue(language.toLowerCase());
  await detail(page).getByRole('button',{name:'Go back',exact:true}).click();
  await settled(page);
 }
});

test('advance previews refresh while remaining on the list, and all tracked languages reuse newer observations',async({page})=>{
 await fixture(page);const old=await movie(false),fresh=await movie(true);let updated=false,details=0;
 await page.route('**/api/box-office?**',route=>{
  const url=new URL(route.request().url());if(url.searchParams.has('movie'))details++;
  const language=url.searchParams.get('language');return route.fulfill({json:payload(updated && language==='Hindi'?fresh:old)});
 });
 await open(page);await expect(card(page).getByText('₹35.04 lakh',{exact:true})).toBeVisible();
 updated=true;await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect(card(page).getByText('₹64.08 lakh',{exact:true})).toBeVisible();
 for(const [language,amount] of [['Tamil','₹20 cr'],['Telugu','₹2 cr'],['Kannada','₹21 lakh'],['Hindi','₹64.08 lakh']]){
  await list(page).getByRole('combobox',{name:'Box Office language'}).selectOption(language);
  await expect(card(page).getByText(amount,{exact:true})).toBeVisible();
 }
 expect(details).toBe(0);
});

test('released collection previews update without detail navigation and survive an older-language response',async({page})=>{
 await fixture(page);let updated=false,details=0;
 const released=(amount:number,time:string)=>({source:{id:'released-fixture',canonicalUrl:'https://www.sacnilk.com/movie/Released_2026',verifiedTitle:'Released Film',releaseDate:'2026-10-02',releaseYear:2026,lastSuccessfulFetch:time,advanceOnly:false},
  records:['worldwide_gross','india_net'].map(metric=>({id:metric,metric,scope:'cumulative',language:'all',amount,importedAt:time})),stale:false,storage:'fixture'});
 await page.route('**/api/box-office?**',route=>{
  const url=new URL(route.request().url());if(url.searchParams.has('movie'))details++;
  return route.fulfill({json:{movies:[released(updated && url.searchParams.get('language')==='Hindi'?47:42,updated && url.searchParams.get('language')==='Hindi'?'2026-10-13T13:00:00Z':'2026-10-13T12:00:00Z')]}});
 });
 await page.goto('/tests/e2e/fixtures/box-office.html');await page.getByRole('button',{name:'Box Office',exact:true}).click();
 await expect(list(page).getByText('₹42 cr',{exact:true}).first()).toBeVisible();
 updated=true;await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect(list(page).getByText('₹47 cr',{exact:true}).first()).toBeVisible();
 for(const language of ['Tamil','Telugu','Kannada','Malayalam','English','Hindi']){
  await list(page).getByRole('combobox',{name:'Box Office language'}).selectOption(language);
  await expect(list(page).getByText('₹47 cr',{exact:true}).first()).toBeVisible();
 }
 expect(details).toBe(0);
});
