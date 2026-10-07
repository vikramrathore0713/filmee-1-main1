import { expect, test } from '@playwright/test';

test('idle route warming is bounded, while profile intent still prepares its code', async ({ page }) => {
    const routes = new Set<string>();
    page.on('request', request => {
        const path = new URL(request.url()).pathname;
        if (path.startsWith('/pages/')) routes.add(path);
    });
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { results: [] } }));
    await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({ contentType: 'application/javascript',
        body: `export const useAuth = () => ({user: {id:'viewer'}, loading:false});` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg'; export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
        export const mockDb = {currentUser:{id:'viewer'}, getMe:async()=>({id:'viewer'}), getUserMovies:async()=>[],
            getMovieInterestCounts:async()=>({}), subscribeToUnreadNotificationCount:()=>()=>{},
            getComments:async()=>[], getUserStats:async()=>({})};` }));
    await page.goto('/tests/e2e/fixtures/fluid-navigation.html');
    await expect(page.getByRole('heading', { name: 'Filmee Home' })).toBeVisible();
    await expect.poll(() => routes.has('/pages/Search.tsx') && routes.has('/pages/Compose.tsx')).toBe(true);
    for (const name of ['Profile', 'News', 'Notifications', 'PersonDetails', 'Experience', 'Leaderboard', 'Videos']) {
        expect(routes.has(`/pages/${name}.tsx`), `unrelated ${name} must remain deferred`).toBe(false);
    }
    await page.getByRole('button', {name:'Profile', exact:true}).focus();
    await expect.poll(() => routes.has('/pages/Profile.tsx')).toBe(true);
});

test('a real Home carousel paints its known title before delayed details and preserves the page on revisits', async ({ page }) => {
    let finish!: () => void;
    const detailsReady = new Promise<void>(resolve => { finish = resolve; });
    let reads = 0;
    await page.route('https://**/*', route => route.abort());
    await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({ contentType: 'application/javascript',
        body: `export const useAuth = () => ({user: {id:'viewer'}, loading:false});` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg'; export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
        export const mockDb = {currentUser:{id:'viewer'}, getMe:async()=>({id:'viewer'}), getUserMovies:async()=>[],
            getUserMovieStatus:async()=>null, getMovieInterestState:async()=>({interested:false,count:0}), subscribeToUnreadNotificationCount:()=>()=>{},
            getMovieReviews:async()=>[], getUserReviewForMovie:async()=>null, getMovieInterestCounts:async()=>({})};` }));
    await page.route('**/api/tmdb*', async route => {
        if (new URL(route.request().url()).searchParams.get('endpoint') !== '/movie/99') {
            await route.fulfill({json:{results:[]}}); return;
        }
        reads++;
        await detailsReady;
        await route.fulfill({json: {id:99, title:'Known film', release_date:'2020-01-01', vote_average:8,
            overview:'Additional verified detail.', genres:[], credits:{cast:[],crew:[]}, recommendations:{results:[]}}});
    });
    await page.goto('/tests/e2e/fixtures/navigation.html');
    await page.getByRole('button', {name:'Open Known film', exact:true}).click();
    await expect(page.getByRole('heading', {name:'Known film', exact:true})).toBeVisible();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
    await expect(page.getByRole('button', {name:'Watched', exact:true})).toBeDisabled();
    await expect(page.getByRole('button', {name:'Watchlist', exact:true})).toBeDisabled();
    await expect(page.getByRole('status', {name:'Loading movie details'})).toHaveCount(0);
    finish();
    await expect(page.getByText('Additional verified detail.')).toBeVisible();
    await expect(page.getByRole('button', {name:'Watchlist', exact:true})).toBeEnabled();
    await page.evaluate(() => { (window as any).__movieHeading = document.querySelector('h1'); });
    for (let repeat=0; repeat<3; repeat++) {
        await page.getByRole('button', {name:'Home', exact:true}).click();
        await page.getByRole('button', {name:'Open Known film', exact:true}).click();
        await expect(page.getByRole('heading', {name:'Known film', exact:true})).toBeVisible();
        expect(await page.evaluate(() => (window as any).__movieHeading === document.querySelector('[data-route-path="/movie/99"] h1'))).toBe(true);
    }
    expect(reads).toBe(1);
});

test('release notification can close even when optional browser storage is full', async ({page}) => {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({json:{results:[]}}));
    await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({contentType:'application/javascript',
        body:`export const useAuth = () => ({user:{id:'viewer'},loading:false});`}));
    await page.route('**/mockDb.ts*', route => route.fulfill({contentType:'application/javascript', body:`
        export const DEFAULT_AVATAR='/filmee-mark.svg'; export const TMDB_IMAGE_BASE=''; export const TMDB_BACKDROP_BASE='';
        export const mockDb={currentUser:{id:'viewer'},getMe:async()=>({id:'viewer'}),
            getUserMovies:async()=>[{movieId:'42',movie:{id:'42',title:'Released film',poster:'/filmee-mark.svg',release_date:new Date().toISOString().split('T')[0]}}],
            getMovieInterestCounts:async()=>({}),subscribeToUnreadNotificationCount:()=>()=>{},getComments:async()=>[],getUserStats:async()=>({})};`}));
    await page.goto('/tests/e2e/fixtures/fluid-navigation.html');
    await expect(page.getByRole('button',{name:'Close release notification'})).toBeVisible();
    await page.evaluate(() => { Storage.prototype.setItem = () => {throw new DOMException('Full','QuotaExceededError');}; });
    await page.getByRole('button',{name:'Close release notification'}).click();
    await expect(page.getByRole('dialog',{name:'Released film released today'})).toHaveCount(0);
    await expect(page.getByRole('heading',{name:'Filmee Home'})).toBeVisible();
});

for (const flow of ['login','signup'] as const) {
    test(`${flow} handles rapid submits and reaches ${flow === 'login' ? 'Home' : 'verification'} using the existing forms`, async ({page}) => {
        const errors:string[]=[];
        page.on('pageerror',error=>errors.push(error.message));
        await page.route('https://**/*',route=>route.abort());
        await page.route('**/api/tmdb*',route=>route.fulfill({json:{results:[]}}));
        await page.route('**/components/AuthProvider.tsx*',route=>route.fulfill({contentType:'application/javascript',
            body:`export const useAuth=()=>({user:null,loading:false});`}));
        await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:`
            export const DEFAULT_AVATAR='/filmee-mark.svg'; export const TMDB_IMAGE_BASE=''; export const TMDB_BACKDROP_BASE='';
            window.__authRequests={login:0,register:0,email:0};
            let finish; window.__finishAuth=()=>finish();
            export const mockDb={currentUser:null,getMe:async()=>null,getUserMovies:async()=>[],
                login:()=>{window.__authRequests.login++;return new Promise(resolve=>{finish=resolve;});},
                register:()=>{window.__authRequests.register++;return new Promise(resolve=>{finish=resolve;});},
                isEmailTaken:async()=>{window.__authRequests.email++;return false;},isUsernameTaken:async()=>false,
                getMovieInterestCounts:async()=>({}),subscribeToUnreadNotificationCount:()=>()=>{},getComments:async()=>[],getUserStats:async()=>({})};`}));
        await page.goto(`/tests/e2e/fixtures/fluid-navigation.html?entry=/${flow}`);
        if(flow==='signup') {
            await page.getByLabel('Full name').fill('Avery');
            await page.getByLabel('Email address').fill('avery@example.test');
            await page.getByLabel('Password',{exact:true}).fill('test-password');
            await page.getByRole('button',{name:'Continue to profile'}).click();
            await page.getByLabel('Username',{exact:true}).fill('avery');
            await expect(page.getByRole('button',{name:'Create account'})).toBeEnabled();
        } else {
            await page.getByLabel('Email or username').fill('avery');
            await page.getByLabel('Password',{exact:true}).fill('test-password');
        }
        const submit=page.getByRole('button',{name:flow==='login'?'Sign in':'Create account'});
        await submit.evaluate(button=>{ const form=button.closest('form')!;
            for(let tap=0;tap<5;tap++) form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})); });
        await expect(page.getByRole('button',{name:flow==='login'?'Signing in':'Creating your profile'})).toBeDisabled();
        await expect.poll(()=>page.evaluate(key=>(window as any).__authRequests[key],flow==='login'?'login':'register')).toBe(1);
        await page.evaluate(()=>(window as any).__finishAuth());
        await expect(page.getByRole('heading',{name:flow === 'login' ? 'Filmee Home' : 'Verify your email'})).toBeVisible();
        if (flow === 'signup') expect(await page.evaluate(() => (window as any).__authRequests.email)).toBe(0);
        expect(errors).toEqual([]);
    });
}

test('posting a review acknowledges rapid taps, retains a failed draft, and opens the new review from the live feed', async ({page}) => {
    const account={id:'writer',username:'writer',displayName:'Writer',isProfileSetup:true,lastHomeOpenedAt:'2026-10-01T00:00:00Z'};
    await page.addInitScript(() => localStorage.setItem('filmee:pwa-install-help-acknowledged:writer', 'true'));
    await page.route('https://**/*',route=>route.abort());
    await page.route('**/services/authSessionService.ts*',route=>route.fulfill({contentType:'application/javascript',body:`
        const account=${JSON.stringify(account)};
        export const authSessionService={getCachedUser:()=>account,subscribe:cb=>{cb(account);return()=>{};}};`}));
    await page.route('**/mockDb.ts*',route=>route.fulfill({contentType:'application/javascript',body:`
        export const DEFAULT_AVATAR='/filmee-mark.svg';export const TMDB_IMAGE_BASE='';export const TMDB_BACKDROP_BASE='';
        const account=${JSON.stringify(account)};let reviews=[],listeners=new Set();
        window.__postCalls=0;let finish,fail;window.__finishPost=()=>finish();window.__failPost=()=>fail(new Error('Connection lost'));
        export const mockDb={currentUser:account,getMe:async()=>account,updateUser:async()=>{},getUserMovies:async()=>[],
            subscribeToUnreadNotificationCount:()=>()=>{},subscribeToNotifications:()=>()=>{},
            subscribeToDialogs:cb=>{cb([]);return()=>{};},
            subscribeToReviews:cb=>{listeners.add(cb);cb(reviews);return()=>listeners.delete(cb);},
            getBadgeEligibleReviewCounts:async()=>({writer:0}),getUserReviewForMovie:async()=>null,
            addReview:payload=>{window.__postCalls++;return new Promise((resolve,reject)=>{
                fail=reject;finish=()=>{reviews=[{...payload,id:'new-review',userId:account.id,userDisplayName:account.displayName,userUsername:account.username,
                    createdAt:new Date().toISOString(),likes:0,likedBy:[],comments:0,reposts:0,repostedBy:[]}];listeners.forEach(cb=>cb(reviews));resolve();};});},
            getReview:async()=>reviews[0],getComments:async()=>[],getUserStats:async()=>({}),getMovieInterestCounts:async()=>({})};`}));
    await page.route('**/api/tmdb*',route=> {
        const endpoint=new URL(route.request().url()).searchParams.get('endpoint');
        if(endpoint==='/search/multi') return route.fulfill({json:{results:[{id:42,title:'Test film',release_date:'2020-01-01',media_type:'movie'}],total_pages:1}});
        if(endpoint==='/movie/42') return route.fulfill({json:{id:42,title:'Test film',release_date:'2020-01-01'}});
        return route.fulfill({json:{results:[],total_pages:1}});
    });
    await page.goto('/tests/e2e/fixtures/home-review-share.html');
    await page.getByRole('button',{name:'Create',exact:true}).click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
    await page.getByRole('button',{name:'Review',exact:true}).click();
    await page.getByRole('searchbox',{name:'Search for a movie or series to review'}).fill('Test film');
    await page.getByRole('button',{name:/Test film Movie/}).click();
    await page.getByRole('radio',{name:'Recommended: Easy to pass along.'}).locator('..').click();
    const text=page.getByRole('textbox',{name:'Review text'});
    await text.fill('A newly posted review that is ready to read.');
    const post=page.getByRole('button',{name:'Post review',exact:true});
    await post.evaluate(button=>{const form=button.closest('form')!;for(let i=0;i<5;i++)form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));});
    await expect.poll(()=>page.evaluate(()=>(window as any).__postCalls)).toBe(1);
    await expect(page.getByRole('button',{name:/Posting review/})).toBeDisabled();
    await page.evaluate(()=>(window as any).__failPost());
    await expect(text).toHaveValue('A newly posted review that is ready to read.');
    await expect(post).toBeEnabled();
    await post.click();
    await expect.poll(()=>page.evaluate(()=>(window as any).__postCalls)).toBe(2);
    await page.evaluate(()=>(window as any).__finishPost());
    const published=page.locator('article[data-feed-card]').filter({hasText:'A newly posted review that is ready to read.'});
    await expect(published).toBeVisible();
    await published.getByText('A newly posted review that is ready to read.',{exact:true}).click();
    await expect(page.locator('[data-review-route-layer]')).toHaveAttribute('data-phase','open');
    await expect(page.locator('[data-review-route-layer]')).toContainText('A newly posted review that is ready to read.');
    await page.locator('[data-review-route-layer]').getByRole('button',{name:'Go back',exact:true}).click();
    await expect(published).toBeVisible();
});
