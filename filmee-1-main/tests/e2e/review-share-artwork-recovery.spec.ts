import {expect,test} from '@playwright/test';

test('exports the portrait poster alone through Filmee when the external image domain is blocked',async({page})=>{
    await page.route('https://**/*',route=>route.abort());
    await page.goto('/tests/e2e/fixtures/review-share.html');
    const images=await page.evaluate(()=>{
        const image=(width:number,height:number,color:string)=>{const c=document.createElement('canvas');c.width=width;c.height=height;const ctx=c.getContext('2d')!;ctx.fillStyle=color;ctx.fillRect(0,0,width,height);return c.toDataURL('image/png').split(',')[1];};
        return {poster:image(600,900,'#237a48'),backdrop:image(1600,900,'#3e5288')};
    });
    const recovered:string[]=[];
    await page.route('**/api/tmdb?*',route=>{
        const query=new URL(route.request().url()).searchParams;
        const path=query.get('image');
        if(!path)return route.fulfill({json:{posters:[],backdrops:[]}});
        recovered.push(path);
        return route.fulfill({contentType:'image/png',body:Buffer.from(path.includes('backdrop')?images.backdrop:images.poster,'base64')});
    });
    const result=await page.evaluate(async()=>{
        const {createReviewShareImage}=await import('/utils/reviewShareCard.ts');
        const draws:number[][]=[];const original=CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage=function(...args:any[]){if(this.canvas.width===1080)draws.push([args[0].naturalWidth,args[0].naturalHeight]);return original.apply(this,args as any);};
        let blob:Blob;
        try{blob=await createReviewShareImage({format:'portrait',url:location.origin,review:{
            id:'recovery',movieId:'fixture',movieTitle:'Jailer 2',movieYear:2026,
            moviePoster:'https://image.tmdb.org/t/p/w780/recovery-poster.jpg',movieBackdrop:'https://image.tmdb.org/t/p/w1280/recovery-backdrop.jpg',
            userId:'fixture',userDisplayName:'Film fan',userUsername:'filmfan',rating:4,ratingMode:'stars',text:'Every scene earns its place.',createdAt:'',likes:0,likedBy:[],comments:0,reposts:0,repostedBy:[],
        }});}finally{CanvasRenderingContext2D.prototype.drawImage=original;}
        return {draws,type:blob.type,size:blob.size};
    });
    expect(result.draws).toContainEqual([600,900]);
    expect(result.draws).not.toContainEqual([1600,900]);
    expect(recovered).toContain('/recovery-poster.jpg');expect(recovered).not.toContain('/recovery-backdrop.jpg');
    expect(result.type).toBe('image/png');
});


for(const standalone of [false,true]){
 test(`failed artwork can be retried and the saved PNG reuses the successful preview (${standalone?'PWA mode':'browser'})`,async({page})=>{
    if(standalone)await page.addInitScript(()=>Object.defineProperty(navigator,'standalone',{configurable:true,value:true}));
    await page.route('https://**/*',route=>route.abort());
    let available=false;let imageRequests=0;
    await page.route('**/api/tmdb?*',route=>{
        const params=new URL(route.request().url()).searchParams;
        if(!params.has('image'))return route.fulfill({json:{posters:[],backdrops:[]}});
        imageRequests++;
        if(!available)return route.fulfill({status:503,body:''});
        return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRZkAAAAASUVORK5CYII=','base64')});
    });
    await page.goto('/tests/e2e/fixtures/review-share.html?artwork');
    await page.getByRole('button',{name:'Share review 1',exact:true}).click();
    await expect(page.getByRole('alert')).toContainText('Movie artwork couldn’t load');
    const save=page.getByRole('button',{name:'Save review image',exact:true});await expect(save).toBeDisabled();
    available=true;await page.getByRole('button',{name:'Try again',exact:true}).click();
    await expect(save).toBeEnabled();
    const preview=await page.getByRole('region',{name:'Square share card preview'}).locator('img').getAttribute('src');
    const expected=await page.evaluate(async source=>{
        const bytes=new Uint8Array(await (await fetch(source!)).arrayBuffer());
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(n=>n.toString(16).padStart(2,'0')).join('');
    },preview);
    const requests=imageRequests;
    const pending=page.waitForEvent('download');await save.click();const download=await pending;
    const {readFile}=await import('node:fs/promises');const {createHash}=await import('node:crypto');
    expect(createHash('sha256').update(await readFile((await download.path())!)).digest('hex')).toBe(expected);
    expect(imageRequests).toBe(requests);
 });
}

test('native sharing keeps the tap activation and uses prepared image bytes',async({page})=>{
    await page.addInitScript(()=>{
        Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
        Object.defineProperty(navigator,'share',{configurable:true,value:async(data:ShareData)=>{
            (window as any).__shared={active:navigator.userActivation.isActive,size:data.files?.[0]?.size,type:data.files?.[0]?.type,url:data.url};
        }});
    });
    await page.route('https://**/*',route=>route.abort());
    await page.route('**/api/tmdb?*',route=>route.fulfill({json:{posters:[],backdrops:[]}}));
    await page.goto('/tests/e2e/fixtures/review-share.html');await page.getByRole('button',{name:'Share review 1',exact:true}).click();
    await page.getByRole('button',{name:'Share image',exact:true}).click();
    const shared=await page.evaluate(()=>(window as any).__shared);
    expect(shared.active).toBe(true);expect(shared.size).toBeGreaterThan(1000);expect(shared.type).toBe('image/png');expect(shared.url).toContain('/review/share-fixture');
});

test('Story also recovers its poster while keeping its existing backdrop-free layout',async({page})=>{
    await page.route('https://**/*',route=>route.abort());
    await page.route('**/api/tmdb?*',route=>{
        if(!new URL(route.request().url()).searchParams.has('image'))return route.fulfill({json:{posters:[],backdrops:[]}});
        return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRZkAAAAASUVORK5CYII=','base64')});
    });
    await page.goto('/tests/e2e/fixtures/review-share.html?artwork');await page.getByRole('button',{name:'Share review 1',exact:true}).click();
    await page.getByRole('radio',{name:'Story',exact:false}).click();
    await expect(page.getByRole('region',{name:'Story share card preview'}).locator('img')).toBeVisible();
    await expect(page.getByRole('button',{name:'Save review image'})).toBeEnabled();
});
