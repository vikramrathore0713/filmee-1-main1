import { expect, test, type Page } from '@playwright/test';

async function setup(page: Page, stalled = false) {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({contentType:'application/javascript',body:`
        export const useAuth = () => ({user:{id:'viewer',username:'viewer',displayName:'Viewer'},loading:false});
        export const AuthProvider = ({children}) => children;
        export const AuthenticatedRoute = () => null;
    `}));
    await page.route('**/mockDb.ts*', route => route.fulfill({contentType:'application/javascript',body:`
        export const DEFAULT_AVATAR = '/filmee-mark.svg'; export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
        const delay = value => ${stalled ? 'new Promise(() => {})' : 'new Promise(resolve => setTimeout(() => resolve(value), 700))'};
        export const mockDb = {
            currentUser:{id:'viewer',username:'viewer',displayName:'Viewer'},
            subscribeToUnreadNotificationCount: () => () => {}, getUserMovies:async()=>[],
            getReview: id => {
                window.__reviewReads=(window.__reviewReads||0)+1;
                window.__shellAtRequest=!!document.querySelector('[data-review-shell]');
                return delay({id,movieId:'42',movieTitle:'The Last Horizon',movieYear:2026,moviePoster:'/filmee-mark.svg',userAvatar:'/filmee-mark.svg',rating:4.5,ratingMode:'stars',userId:'writer',userDisplayName:'Avery Stone',userUsername:'avery',text:'Quietly refreshed review text',createdAt:'2026-10-04T00:00:00Z',likes:12,likedBy:[],comments:1,reposts:2,repostedBy:[]});
            },
            getComments: id => {window.__replyReads=(window.__replyReads||0)+1; return delay([{id:'reply-'+id,dialogId:id,userId:'reply-author',username:'reader',user:'Reader',text:'An asynchronously loaded reply',createdAt:'2026-10-04T00:00:00Z',likes:0,likedBy:[]}]);},
            getUserStats:async()=>({reviewsCount:21}),getUserByUsername:async()=>null,
            toggleReviewLike:async()=>{},toggleCommentLike:async()=>{},
        };
    `}));
    await page.goto('/tests/e2e/fixtures/review-navigation.html?home=1&posts=3');
    await expect(page.locator('[data-feed-card]')).toHaveCount(3);
    await page.getByRole('button',{name:'Filter: Following'}).click();
    await page.getByRole('button',{name:'Saved: no'}).click();
    await page.evaluate(() => {
        scrollTo({top:350,behavior:'instant'});
        (window as any).__feed=document.querySelector('[data-test-feed]');
        (window as any).__card=document.querySelector('[data-feed-card]');
        (window as any).__image=document.querySelector('[alt="Loaded film 0"]');
        (window as any).__gaps=[];
        let previous=0;
        const frame=(now:number)=>{ if(document.querySelector('[data-review-route-layer][data-phase="opening"]') && previous) (window as any).__gaps.push(now-previous); previous=now; requestAnimationFrame(frame); };
        requestAnimationFrame(frame);
    });
}

test('slow reads never precede the seeded shell; background updates and replies reuse their cache', async ({page}) => {
    await setup(page);
    const text=page.locator('[data-feed-card]').first().getByText('A quiet story with a final scene that stays with you.',{exact:false});
    await text.click();
    const layer=page.locator('[data-review-route-layer]');
    await expect(layer.locator('[data-review-shell]')).toBeVisible();
    await expect(layer.getByText('The Last Horizon',{exact:true})).toBeVisible();
    await expect(layer.locator('[data-replies-skeleton]')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__shellAtRequest)).toBe(true);
    await expect(layer.getByText('Quietly refreshed review text',{exact:true})).toBeVisible();
    await expect(layer.getByText('An asynchronously loaded reply',{exact:true})).toBeVisible();
    const measurements=await page.evaluate(() => {
        const latest=(name:string)=>performance.getEntriesByName(`filmee:${name}`).at(-1)?.startTime ?? -1;
        return {pointer:latest('reviewPointerDown'),navigation:latest('navigationStart'),shell:latest('reviewShellPaint'),interactive:latest('reviewInteractive'),updated:latest('reviewDataUpdated'),gaps:(window as any).__gaps};
    });
    console.log('REVIEW_PERFORMANCE',test.info().project.name,JSON.stringify(measurements));
    await test.info().attach('review-open-performance.json',{body:JSON.stringify(measurements,null,2),contentType:'application/json'});
    for (const stage of ['pointer','navigation','shell','interactive','updated'] as const) expect(measurements[stage]).toBeGreaterThanOrEqual(0);
    // Run latency budgets in an isolated profiling pass, without concurrent builds/unit workers.
    if (process.env.FILMEE_PERFORMANCE_BUDGETS === '1') {
        expect(measurements.navigation-measurements.pointer).toBeLessThan(100);
        expect(measurements.shell-measurements.navigation).toBeLessThan(200);
        expect(measurements.interactive-measurements.navigation).toBeLessThan(200);
    }
    expect(measurements.updated).toBeGreaterThan(measurements.shell);
    await layer.getByRole('button',{name:'Go back'}).click(); await expect(layer).toHaveCount(0);
    const before=await page.evaluate(() => ({top:scrollY,reviews:(window as any).__reviewReads,replies:(window as any).__replyReads}));
    await text.click(); await expect(layer.getByText('An asynchronously loaded reply',{exact:true})).toBeVisible();
    await expect(layer.getByText('Quietly refreshed review text',{exact:true})).toBeVisible();
    if (process.env.FILMEE_CAPTURE_PREVIEW === '1') await layer.screenshot({path:`/tmp/filmee-premium-review-${test.info().project.name}.png`});
    await expect(layer.locator('[data-replies-skeleton]')).toHaveCount(0);
    await layer.getByRole('button',{name:'Go back'}).click(); await expect(layer).toHaveCount(0);
    expect(await page.evaluate(() => ({top:scrollY,reviews:(window as any).__reviewReads,replies:(window as any).__replyReads}))).toEqual(before);
    expect(await page.evaluate(() => ({mounts:(window as any).__feedMounts,feed:(window as any).__feed===document.querySelector('[data-test-feed]'),card:(window as any).__card===document.querySelector('[data-feed-card]'),image:(window as any).__image===document.querySelector('[alt="Loaded film 0"]')}))).toEqual({mounts:1,feed:true,card:true,image:true});
    await expect(page.getByRole('button',{name:'Filter: For you'})).toBeVisible();
    await expect(page.getByRole('button',{name:'Saved: yes'})).toBeVisible();
});

test('stalled network permits repeated opens of different reviews and exact scroll restoration', async ({page}) => {
    await setup(page,true);
    for(const index of [0,1,0,2,1]) {
        const card=page.locator('[data-feed-card]').nth(index);
        const text=card.getByText('A quiet story with a final scene that stays with you.',{exact:false});
        const top=await text.evaluate(node=>{
            // A new user scroll retires the previous Back restoration guard.
            window.dispatchEvent(new WheelEvent('wheel'));
            scrollTo({top:scrollY+node.getBoundingClientRect().top-180,behavior:'instant'});
            return scrollY;
        });
        await text.click();
        const layer=page.locator('[data-review-route-layer]');
        await expect(layer.locator('[data-review-shell]')).toBeVisible();
        await expect(layer.getByRole('button',{name:'Go back'})).toBeEnabled();
        await layer.getByRole('button',{name:'Go back'}).click(); await expect(layer).toHaveCount(0);
        expect(await page.evaluate(()=>scrollY)).toBe(top);
    }
    expect(await page.evaluate(()=>(window as any).__feedMounts)).toBe(1);
    expect(await page.evaluate(()=>(window as any).__reviewReads)).toBe(3);
    expect(await page.evaluate(()=>(window as any).__replyReads)).toBeLessThanOrEqual(3);
});

test('keyboard opening and reduced motion keep the shell immediately usable', async ({page})=>{
    await page.emulateMedia({reducedMotion:'reduce'}); await setup(page,true);
    const card=page.locator('[data-feed-card]').first(); await card.focus(); await page.keyboard.press('Enter');
    const layer=page.locator('[data-review-route-layer]');
    await expect(layer).toHaveAttribute('data-phase','open');
    expect(await layer.evaluate(node=>({opacity:getComputedStyle(node).opacity,left:node.getBoundingClientRect().left}))).toEqual({opacity:'1',left:0});
    await page.keyboard.press('Escape'); await expect(layer).toHaveCount(0);
});

test('native touch acknowledges the press immediately and scrolling produces no haptic', async ({page,isMobile,browserName})=>{
    test.skip(!isMobile || browserName !== 'chromium','Native touch uses the Chromium protocol.');
    await page.addInitScript(()=>{
        (window as any).__nativeHaptics=[];
        (window as any).Capacitor={isNativePlatform:()=>true,isPluginAvailable:()=>true,nativePromise:(plugin:string,method:string)=>{
            (window as any).__nativeHaptics.push({plugin,method}); return Promise.resolve();
        }};
    });
    await setup(page,true);
    const text=page.locator('[data-feed-card]').first().getByText('A quiet story with a final scene that stays with you.',{exact:false});
    await text.scrollIntoViewIfNeeded();
    await page.evaluate(()=>{
        window.addEventListener('pointerdown',event=>{
            const card=(event.target as Element).closest('[data-review-pressable]');
            if(!card)return;
            const start=performance.now();
            const painted=()=>{
                if(new DOMMatrixReadOnly(getComputedStyle(card).transform).a<0.9999){(window as any).__pressPaint=performance.now()-start;return;}
                requestAnimationFrame(painted);
            };
            requestAnimationFrame(painted);
        },{once:true});
    });
    const box=(await text.boundingBox())!;
    const input=await page.context().newCDPSession(page);
    const point=(y:number)=>[{x:box.x+40,y,id:1}];
    await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:point(box.y+10)});
    await expect(page.locator('[data-feed-card]').first()).toHaveAttribute('data-review-pressed','true');
    await page.waitForTimeout(90);
    const pressMs=await page.evaluate(()=>(window as any).__pressPaint);
    expect(pressMs).toBeGreaterThanOrEqual(0);
    if(process.env.FILMEE_PERFORMANCE_BUDGETS==='1')expect(pressMs).toBeLessThan(80);
    console.log('REVIEW_PRESS_PAINT_MS',pressMs);
    await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:point(box.y-100)});
    await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    expect(await page.evaluate(()=>(window as any).__nativeHaptics)).toEqual([]);
    await expect(page.locator('[data-review-route-layer]')).toHaveCount(0);
    await text.click();
    await expect(page.locator('[data-review-route-layer]')).toHaveAttribute('data-phase','open');
    expect(await page.evaluate(()=>(window as any).__nativeHaptics)).toEqual([
        {plugin:'Haptics',method:'selectionStart'}, {plugin:'Haptics',method:'selectionChanged'}, {plugin:'Haptics',method:'selectionEnd'},
    ]);
});
