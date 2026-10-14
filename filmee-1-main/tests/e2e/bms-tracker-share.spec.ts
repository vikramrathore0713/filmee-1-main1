import {expect,test} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
import {bmsShareMovies,bmsSharePayload,bmsShareSetup} from './helpers/bms-share-fixture';
async function open(page:any){await page.getByRole('button',{name:'Share tracker',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Share BMS tracker',exact:true});await expect(dialog.locator('.review-share-sheet')).toBeVisible();await expect(dialog.getByRole('button',{name:'Share image',exact:true})).toBeEnabled();return dialog;}
async function records(page:any){return page.evaluate(()=>(window as any).__bmsText);}
for(const [label,sort,expected] of [
 ['Today','daily',['Ramayana','Avengers: Doomsday','King','Love & War','Spirit']],
 ['7 days','weekly',['Avengers: Doomsday','Ramayana','King','Love & War','Spirit']],
 ['Total','total',['Avengers: Doomsday','Love & War','Ramayana','Spirit','Maatrubhumi: May War Rest in Peace']],
] as const)test(`${label} exports the real selected top five at 1080px with readable text`,async({page},info)=>{
 await bmsShareSetup(page);await page.getByRole('tab',{name:label,exact:true}).click();const dialog=await open(page);const rendered=await records(page);
 const titles=Array.from({length:5},(_,index)=>rendered.filter((r:any)=>r.x===204 && r.y>=282+index*136 && r.y<282+(index+1)*136 && r.font.startsWith('600 ') && Number(r.font.match(/([\d.]+)px/)?.[1])>=26).map((r:any)=>r.value).join(' '));expect(titles).toEqual([...expected]);
 expect(rendered.some((r:any)=>r.value==='1,61,000')).toBe(true);expect(rendered.some((r:any)=>r.value==='+3,000 today'&&r.color==='#98d8b8')).toBe(true);expect(rendered.some((r:any)=>r.value==='+11,000 7D'&&r.color==='#bca6ec')).toBe(true);
 for(const r of rendered){expect(r.x,r.value).toBeGreaterThanOrEqual(0);expect(r.x+r.width,r.value).toBeLessThanOrEqual(1080);expect(r.top,r.value).toBeGreaterThanOrEqual(0);expect(r.bottom,r.value).toBeLessThan(1080);}
 for(let index=0;index<5;index++){
  const y=282+index*136,row=rendered.filter((r:any)=>r.x===204 && r.y>=y && r.y<y+124),date=row.at(-1);
  expect(date.top-Math.max(...row.slice(0,-1).map((r:any)=>r.bottom)),'release date must clear title descenders').toBeGreaterThanOrEqual(9.9);
  expect(Math.min(...row.map((r:any)=>r.top))).toBeGreaterThanOrEqual(y+8);expect(date.bottom).toBeLessThanOrEqual(y+116);
 }
 const request=page.waitForEvent('download');await dialog.getByRole('button',{name:'Download PNG',exact:true}).click();const download=await request;
 expect(download.suggestedFilename()).toBe(`filmee-bms-${sort}-2026-10-14.png`);const png=await readFile((await download.path())!);expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([1080,1080]);await writeFile(info.outputPath(`bms-${sort}.png`),png);
 await dialog.getByRole('button',{name:'Copy link',exact:true}).click();expect(await page.evaluate(()=>(window as any).__copiedBms)).toBe(`https://www.filmeeweb.com/bms-tracker${sort==='daily'?'':`?sort=${sort}`}`);
 expect(rendered.map((r:any)=>r.value).join(' ')).not.toMatch(/Search movies|Try again|Login|FilmsDiscourse/);
});
test('export time follows each save/share tap rather than the data refresh or cached preview',async({page})=>{
 await bmsShareSetup(page);const dialog=await open(page);
 const stamp=()=>page.evaluate(()=>(window as any).__bmsText.filter((r:any)=>r.y===116).at(-1).value);
 expect(await stamp()).toMatch(/5:30\s*pm IST/i);
 await page.clock.setFixedTime(new Date('2026-10-14T12:07:00Z'));
 const event=page.waitForEvent('download');await dialog.getByRole('button',{name:'Download PNG',exact:true}).click();await event;
 expect(await stamp()).toMatch(/5:37\s*pm IST/i);
 await page.clock.setFixedTime(new Date('2026-10-14T19:02:00Z'));
 const next=page.waitForEvent('download');await dialog.getByRole('button',{name:'Download PNG',exact:true}).click();expect((await next).suggestedFilename()).toBe('filmee-bms-daily-2026-10-15.png');
 expect(await stamp()).toMatch(/12:32\s*am IST/i);expect(await page.evaluate(()=>(window as any).__bmsRenders)).toBe(1);
});
test('PWA status-bar safe area keeps the tracker header and back/search controls below it',async({page})=>{
 await bmsShareSetup(page);await page.setViewportSize({width:393,height:852});
 await page.evaluate(()=>document.documentElement.style.setProperty('--safe-area-top','59px'));
 for(const selector of ['.bms-tracker-header h1','.bms-tracker-header button']){
  for(const item of await page.locator(selector).all()){expect((await item.boundingBox())!.y).toBeGreaterThanOrEqual(59);await expect(item).toBeInViewport();}
 }
});
test('prepared images are reused across taps and reopened previews',async({page})=>{
 await bmsShareSetup(page);let dialog=await open(page);const first=page.waitForEvent('download');await dialog.getByRole('button',{name:'Download PNG',exact:true}).click();await first;
 expect(await page.evaluate(()=>(window as any).__bmsRenders)).toBe(1);await dialog.getByRole('button',{name:'Close tracker share'}).click();await expect(dialog).toHaveCount(0);dialog=await open(page);expect(await page.evaluate(()=>(window as any).__bmsRenders)).toBe(1);
});
test('native sharing sends the prepared PNG and production link; unsupported mixed shares stay file-only',async({page})=>{
 await bmsShareSetup(page);await page.evaluate(()=>{Object.defineProperty(navigator,'share',{configurable:true,value:async(data:any)=>{(window as any).__bmsShares.push({url:data.url,text:data.text,type:data.files[0].type,name:data.files[0].name,active:(navigator as any).userActivation?.isActive});}});Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});});
 const dialog=await open(page);await dialog.getByRole('button',{name:'Share image',exact:true}).click();let shares=await page.evaluate(()=>(window as any).__bmsShares);expect(shares[0]).toMatchObject({type:'image/png',url:'https://www.filmeeweb.com/bms-tracker'});expect(shares[0].text).toContain('What’s gaining hype');if(shares[0].active!==undefined)expect(shares[0].active).toBe(true);
 await page.evaluate(()=>Object.defineProperty(navigator,'canShare',{configurable:true,value:(data:any)=>!data.url}));await dialog.getByRole('button',{name:'Share image',exact:true}).click();shares=await page.evaluate(()=>(window as any).__bmsShares);expect(shares[1].url).toBeUndefined();expect(shares[1].type).toBe('image/png');await expect(dialog).toContainText('Copy the link separately');expect(await page.evaluate(()=>(window as any).__bmsRenders)).toBe(1);
});
test('iPhone saves use file-only sharing without generating again after the gesture',async({page})=>{
 await bmsShareSetup(page);await page.evaluate(()=>{Object.defineProperty(navigator,'userAgent',{configurable:true,value:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'});Object.defineProperty(navigator,'share',{configurable:true,value:async(data:any)=>{(window as any).__bmsShares.push({url:data.url,text:data.text,type:data.files[0].type});}});Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});});const dialog=await open(page);await dialog.getByRole('button',{name:'Download PNG',exact:true}).click();expect(await page.evaluate(()=>(window as any).__bmsShares)).toEqual([{url:undefined,text:undefined,type:'image/png'}]);await expect(dialog).toContainText('Choose Save Image');expect(await page.evaluate(()=>(window as any).__bmsRenders)).toBe(1);
});
test('missing history stays neutral; long titles and large figures remain inside their rows',async({page})=>{
 const payload={...bmsSharePayload,movies:bmsShareMovies.map(m=>m.movieId==='656908'?{...m,dailyGain:null,weeklyGain:null,totalInterested:2000000000}:m)};await bmsShareSetup(page,payload);await page.getByRole('tab',{name:'Total',exact:true}).click();await open(page);const rendered=await records(page);expect(rendered.some((r:any)=>r.value==='— today')).toBe(true);expect(rendered.some((r:any)=>r.value==='— 7D')).toBe(true);expect(rendered.some((r:any)=>r.value==='+0 today')).toBe(true);for(const r of rendered.filter((r:any)=>r.y>282&&r.y<960)){expect(r.x+r.width,r.value).toBeLessThanOrEqual(1036);expect(r.bottom,r.value).toBeLessThan(956);}
});
test('poster failures are recoverable and never export a broken poster; copying the link still works',async({page})=>{
 await bmsShareSetup(page);await page.route('https://image.tmdb.org/t/p/**',r=>r.fulfill({status:503,body:'unavailable',headers:{'Access-Control-Allow-Origin':'*'}}));await page.getByRole('button',{name:'Share tracker',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Share BMS tracker'});await expect(dialog.getByRole('alert')).toContainText('poster could not load');await dialog.getByRole('button',{name:'Copy link',exact:true}).click();expect(await page.evaluate(()=>(window as any).__copiedBms)).toBe('https://www.filmeeweb.com/bms-tracker');
 await page.route('https://image.tmdb.org/t/p/**',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#484064"/></svg>'}));await dialog.getByRole('button',{name:'Retry image',exact:true}).click();await expect(dialog.getByRole('button',{name:'Share image',exact:true})).toBeEnabled();
});
for(const viewport of [{width:320,height:740},{width:393,height:852},{width:844,height:390}])test(`${viewport.width}x${viewport.height} share preview keeps controls reachable`,async({page})=>{
 await page.setViewportSize(viewport);await bmsShareSetup(page);const dialog=await open(page);for(const name of ['Close tracker share','Share image','Download PNG','Copy link'])await expect(dialog.getByRole('button',{name,exact:true})).toBeInViewport({ratio:1});expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});
