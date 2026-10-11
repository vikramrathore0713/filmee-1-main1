import { expect, test, type Page } from '@playwright/test';

const account = { id: 'startup-member', username: 'filmfan', displayName: 'Film fan', isProfileSetup:true,
    profileImageUrl:'/filmee-mark.svg', lastHomeOpenedAt:'2026-10-01T00:00:00Z' };

async function setup(page: Page, scenario: string) {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { configurable:true, value:true }));
    await page.addInitScript(scenario => { (window as any).__feedScenario = sessionStorage.getItem('feedScenario') ?? scenario; }, scenario);
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json:{results:[],total_pages:1} }));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({contentType:'application/javascript',body:`
        const account=${JSON.stringify(account)}; export const authSessionService={getCachedUser:()=>account,subscribe:cb=>{cb(account);return()=>{}}};
    `}));
    await page.route('**/mockDb.ts*', route => route.fulfill({contentType:'application/javascript',body:`
        export const DEFAULT_AVATAR='/filmee-mark.svg'; export const TMDB_IMAGE_BASE=''; export const TMDB_BACKDROP_BASE='';
        const account=${JSON.stringify(account)};
        const post={id:'fast-dialog',userId:account.id,user:account.displayName,username:account.username,userAvatar:account.profileImageUrl,
            text:'A fast first post.',createdAt:'2026-10-01T00:00:00Z',likes:0,likedBy:[],comments:0,reposts:0,repostedBy:[]};
        window.__feedAttempts={dialogs:0,reviews:0};
        window.__badgeLookups=0;
        function subscribe(source,callback,fail) {
            const attempt=++window.__feedAttempts[source]; let active=true;
            const mode=window.__feedScenario;
            const delay=(mode==='slow-reviews'&&source==='reviews'||mode==='slow-both')?6000:20;
            const timer=setTimeout(()=>{
                if(!active)return;
                if(mode==='transient' && attempt===1)fail(Object.assign(new Error('Connection interrupted'),{code:'unavailable'}));
                else if(mode==='permanent')fail(Object.assign(new Error('Not permitted'),{code:'permission-denied'}));
                else callback(source==='dialogs'?[post]:[],{cursor:null,hasMore:false});
            },delay);
            return()=>{active=false;clearTimeout(timer)};
        }
        export const mockDb={currentUser:account,getMe:async()=>account,updateUser:async()=>{},getUserMovies:async()=>[],
            subscribeToNotifications:(_id,callback)=>{callback(0);return()=>{}},
            getBadgeEligibleReviewCounts:async()=>{window.__badgeLookups++;return{}},
            subscribeToDialogs:(cb,fail)=>subscribe('dialogs',cb,fail),subscribeToReviews:(cb,fail)=>subscribe('reviews',cb,fail)};
    `}));
    await page.goto('/tests/e2e/fixtures/home-review-share.html');
}

test('first posts render without waiting for the other source', async ({ page }) => {
    await setup(page,'slow-reviews');
    await expect(page.getByRole('article').filter({hasText:'A fast first post.'})).toBeVisible({timeout:2000});
    await expect(page.getByText("We couldn't load your cinema feed.")).toHaveCount(0);
    expect(await page.evaluate(()=>(window as any).__badgeLookups)).toBe(0);
});

test('transient first-load errors recover without pressing Retry', async ({ page }) => {
    await setup(page,'transient');
    await expect(page.getByRole('article').filter({hasText:'A fast first post.'})).toBeVisible({timeout:4000});
    expect(await page.evaluate(()=> (window as any).__feedAttempts.dialogs)).toBeGreaterThan(1);
    await expect(page.locator('section[aria-labelledby="home-stream-heading"]').getByRole('button',{name:'Retry',exact:true})).toHaveCount(0);
});

test('real failures retain a working manual retry', async ({page})=>{
    await setup(page,'permanent');
    await page.locator('section[aria-labelledby="home-stream-heading"]').getByRole('button',{name:'Retry',exact:true}).waitFor();
    await page.evaluate(()=>{(window as any).__feedScenario='healthy'});
    await page.locator('section[aria-labelledby="home-stream-heading"]').getByRole('button',{name:'Retry',exact:true}).click();
    await expect(page.getByRole('article').filter({hasText:'A fast first post.'})).toBeVisible();
});


test('saved posts paint immediately on reload while both sources are slow', async ({page})=>{
    await setup(page,'healthy');
    await expect(page.getByRole('article').filter({hasText:'A fast first post.'})).toBeVisible();
    await expect.poll(()=>page.evaluate(async()=>{
        return new Promise(resolve=>{
            const request=indexedDB.open('filmee-offline',1);
            request.onsuccess=()=>{
                const db=request.result;
                const read=db.transaction('feed-v1','readonly').objectStore('feed-v1').get('startup-member');
                read.onsuccess=()=>{resolve(read.result?.savedAt ?? null);db.close()};
                read.onerror=()=>{resolve(null);db.close()};
            };
        });
    })).not.toBeNull();
    await page.evaluate(()=>sessionStorage.setItem('feedScenario','slow-both'));
    await page.reload();
    await expect(page.getByRole('article').filter({hasText:'A fast first post.'})).toBeVisible({timeout:2000});
});

test('IndexedDB hydration cannot delay network posts or overwrite them later',async({page})=>{
    await page.route('**/utils/homeFeedStore.ts*',route=>{
        if(route.request().url().includes('feed-original'))return route.continue();
        return route.fulfill({contentType:'application/javascript',body:`
            import {homeFeedStore as store} from '/utils/homeFeedStore.ts?feed-original';
            const hydrate=store.hydrate;
            store.hydrate=async(userId)=>{await new Promise(resolve=>setTimeout(resolve,3500));return hydrate(userId)};
            export const homeFeedStore=store;
        `});
    });
    await setup(page,'healthy');
    await expect(page.getByRole('article').filter({hasText:'A fast first post.'})).toBeVisible({timeout:2000});
    await page.waitForTimeout(3800);
    await expect(page.getByRole('article').filter({hasText:'A fast first post.'})).toBeVisible();
});
