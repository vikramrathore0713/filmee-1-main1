import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {parseSourceMovie} from '../../server/box-office/sacnilk.js';
const html=readFileSync(new URL('../fixtures/box-office/spiderman-daily-2026-10-26.html',import.meta.url),'utf8');
const source='https://www.sacnilk.com/movie/Spider_Man_Brand_New_Day_2026';
const movie=()=>({...parseSourceMovie(html,source,'2026-10-26T22:50:00Z',{id:'sacnilk-13805',availableLanguages:['English']}),stale:false,storage:'firestore'});

async function open(page:any,getMovie:()=>any){
 await page.route('https://**/*',route=>route.abort());
 await page.route('**/src/firebase.ts*',route=>route.fulfill({contentType:'application/javascript',body:'export const auth={authStateReady:async()=>{},currentUser:null};export const db={};export const firebaseApp={};export const authPersistenceReady=Promise.resolve();export const loadAnalytics=async()=>null;'}));
 await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({user:null,loading:false});'}));
 await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:"export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';export const mockDb={getMe:async()=>null,getUserMovies:async()=>[],getMovieReviews:async()=>[],getUserMovieStatus:async()=>null,getMovieInterestState:async()=>({interested:false,count:0}),subscribeToUnreadNotificationCount:()=>()=>{}};"}));
 await page.route('**/api/box-office?**',route=>{
  const url=new URL(route.request().url());const movies=[getMovie()];
  return route.fulfill({json:url.searchParams.get('refresh')==='1'?{status:'refreshed',preview:true,scopeMatched:true,retryAfter:0,data:{movies}}:{movies}});
 });
 await page.goto('/tests/e2e/fixtures/box-office.html?start='+encodeURIComponent('/box-office/movie-13805?language=English'));
 await expect(page.locator('main.box-office-detail').getByRole('heading',{name:'Daily collections',exact:true})).toBeVisible();
 return page.locator('main.box-office-detail');
}

for(const width of [320,390,1440])for(const theme of ['light','dark'])test(`all-language daily totals and language history at ${width}px in ${theme}`,async({page},info)=>{
 await page.setViewportSize({width,height:900});await page.emulateMedia({reducedMotion:'reduce'});
 const detail=await open(page,movie);
 await page.evaluate(theme=>{document.documentElement.classList.remove('light','dark');document.documentElement.classList.add(theme);},theme);
 const language=detail.getByRole('combobox',{name:'Collection language'});
 await expect(language).toHaveValue('all');await expect(language.getByRole('option')).toHaveCount(7);
 const total=detail.locator('[aria-label="Reported daily collection total"]');await expect(total).toContainText('89 reported days');await expect(total).toContainText('₹500.78 cr');
 const table=detail.getByRole('table',{name:'all day-wise India net collections'});
 await expect(table.getByRole('row').filter({hasText:/^D89/})).toContainText('₹0 cr');await expect(table.getByRole('row')).toHaveCount(4);await expect(table).not.toContainText('70.249999');
 await detail.getByRole('button',{name:'View all days (89)'}).click();await expect(table.getByRole('row')).toHaveCount(90);
 await expect(table.getByRole('row').filter({hasText:/^D89/})).toContainText('₹0 cr');
 await language.selectOption('english');await expect(total).toContainText('82 reported days');await expect(detail.getByRole('table')).toContainText('D88');
 await language.selectOption('kannada');await expect(total).toContainText('9 reported days');await expect(detail.getByRole('table')).toContainText('D');
 await language.selectOption('all');await expect(detail.locator('.fc-fold[open]')).toHaveCount(0);await detail.getByRole('combobox',{name:'Collection metric'}).selectOption('india_gross');await expect(total).toContainText('India gross');await detail.getByRole('combobox',{name:'Chart view'}).selectOption('cumulative');await expect(detail.getByRole('img',{name:/cumulative India gross trend/})).toBeVisible();await detail.getByRole('combobox',{name:'Collection metric'}).selectOption('india_net');
 await detail.getByText('Data freshness',{exact:true}).click();await expect(detail).not.toContainText('Sacnilk');await expect(detail).not.toContainText('TrackTollywood');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await expect(detail.getByRole('button',{name:'View all days (89)'})).toBeVisible();
 await page.screenshot({path:info.outputPath(`daily-totals-${theme}-${width}.png`),fullPage:true});
});

test('refresh upgrades an existing released report and preserves a subsequently selected language',async({page})=>{
 let saved=movie();saved.records=saved.records.filter(r=>r.language!=='all'||r.scope!=='daily');
 const detail=await open(page,()=>saved),language=detail.getByRole('combobox',{name:'Collection language'});
 await expect(language).toHaveValue('all');await expect(detail.getByText('Daily figures for this language and metric are not available.')).toBeVisible();
 saved=movie();await detail.getByRole('button',{name:'Refresh box office collections'}).click();
 await expect(language).toHaveValue('all');
 await language.selectOption('tamil');await detail.getByRole('button',{name:'Refresh box office collections'}).click();
 await expect(language).toHaveValue('tamil');await expect(detail.locator('[aria-label="Reported daily collection total"]')).toContainText('reported days');
});

test('long film titles and large amounts remain readable at 320px',async({page},info)=>{
 await page.setViewportSize({width:320,height:852});
 const saved=movie();saved.source.filmeeTitle='Ramayana: Rise of a Legend — A Very Long Film Title Across Multiple Languages';
 saved.records=saved.records.map(r=>r.metric==='worldwide_gross'?{...r,amount:12345678.1234}:r);
 const detail=await open(page,()=>saved),hero=detail.getByRole('region',{name:'Collection summary'});
 await expect(hero).toContainText(saved.source.filmeeTitle);
 for(const node of await hero.locator('.bo-movie-title,.bo-headline,dd').all())expect(await node.evaluate(n=>n.scrollWidth<=n.clientWidth)).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('large-collections-320.png'),fullPage:true});
});

test('audience and regional filters show only the selected report date',async({page})=>{
 const saved:any=movie();saved.collectionInsights=['2026-10-25','2026-10-26'].map((date,i)=>({date,language:'all',tickets:100+i,shows:10+i,occupancyPercent:40+i,averageTicketPrice:200,breakdowns:[{kind:'cities',label:i?'Mumbai':'Bengaluru',amount:1+i,tickets:50,shows:4,occupancyPercent:60},{kind:'states',label:i?'Maharashtra':'Karnataka',amount:1+i,tickets:50,shows:4,occupancyPercent:60}]}));
 const detail=await open(page,()=>saved),audience=detail.locator('.fc-fold').filter({has:page.locator('summary').filter({hasText:'Audience & shows'})}),regions=detail.locator('.fc-fold').filter({has:page.locator('summary').filter({hasText:'Regions & formats'})});
 await audience.locator('summary').first().click();await expect(audience).toContainText('101');
 await audience.getByRole('combobox',{name:'Audience report date'}).selectOption('2026-10-25');await expect(audience).toContainText('100');
 await regions.locator('summary').first().click();await expect(regions).toContainText('Bengaluru');await expect(regions).not.toContainText('Mumbai');
 await regions.getByRole('combobox',{name:'Breakdown'}).selectOption('states');await expect(regions).toContainText('Karnataka');
 await regions.getByRole('combobox',{name:'Audience report date'}).selectOption('2026-10-26');await expect(regions).toContainText('Maharashtra');await expect(regions).not.toContainText('Karnataka');
});

test('verified Ramayana saved reports display actual Nov 9 audience and regional values',async({page})=>{
 const snapshot=JSON.parse(readFileSync(new URL('../../server/box-office/ramayana-audience-snapshot.json',import.meta.url),'utf8'));
 const saved:any=movie();saved.collectionInsights=snapshot.insights;
 await page.setViewportSize({width:390,height:844});
 const detail=await open(page,()=>saved);
 const audience=detail.locator('.fc-fold').filter({has:page.locator('summary').filter({hasText:'Audience & shows'})});
 await audience.locator('summary').first().click();
 await expect(audience).toContainText('Saved report');await expect(audience).toContainText('35,25,693');await expect(audience).toContainText('25,516');await expect(audience).toContainText('62.6%');await expect(audience).toContainText('₹360');
 const regions=detail.locator('.fc-fold').filter({has:page.locator('summary').filter({hasText:'Regions & formats'})});
 await regions.locator('summary').first().click();await expect(regions).toContainText('Saved report');await expect(regions).toContainText('Bengaluru');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
