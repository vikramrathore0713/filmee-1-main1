import { expect, test, type Page } from '@playwright/test';

async function setup(page: Page, publicFlow = false) {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb**', route => route.fulfill({json: {results: []}}));
    await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({contentType: 'application/javascript', body: `
        const user = ${publicFlow ? 'null' : "{id: 'viewer', username: 'viewer', displayName: 'Viewer'}"};
        export const useAuth = () => ({user, loading: false});
    `}));
    await page.route('**/mockDb.ts*', route => route.fulfill({contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg'; export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
        export const mockDb = {currentUser: ${publicFlow ? 'null' : "{id: 'viewer'}"}, getMe: async () => ${publicFlow ? 'null' : "({id:'viewer'})"},
            getMovieInterestCounts: async () => ({}), getUserMovies: async () => [], subscribeToUnreadNotificationCount: () => () => {},
            getComments: () => new Promise(() => {}), getUserStats: () => new Promise(() => {})};
    `}));
    await page.goto(`/tests/e2e/fixtures/fluid-navigation.html${publicFlow ? '?entry=/' : ''}`);
    await page.waitForURL(publicFlow ? '**/' : '**/home');
}
async function settled(page: Page, path: string) {
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', path);
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await expect(page.locator(`[data-route-path="${path}"]:not([hidden])`)).toBeVisible();
}
async function remember(page: Page) {
    await page.getByRole('button', {name: 'Filter: Following'}).click();
    await page.getByRole('textbox', {name: 'Post draft'}).fill('My unfinished thoughts');
    await page.evaluate(() => { const win = window as any; win.__instance = document.querySelector('[data-test-feed]')?.getAttribute('data-test-instance'); win.__feed = document.querySelector('[data-test-feed]'); win.__image = document.querySelector('[alt="Retained poster"]'); win.__nav = document.querySelector('nav[aria-label="Primary navigation"]'); window.dispatchEvent(new WheelEvent('wheel')); window.scrollTo({top: 850, behavior: 'instant'}); });
}
async function restored(page: Page, pixelTolerance = 0) {
    await settled(page, '/home');
    await expect.poll(() => page.evaluate(() => Math.abs(scrollY - 850))).toBeLessThanOrEqual(pixelTolerance);
    await expect(page.getByRole('textbox', {name:'Post draft'})).toHaveValue('My unfinished thoughts');
    expect(await page.evaluate(() => { const win = window as any; return {feed: win.__feed === document.querySelector('[data-test-feed]'), image: win.__image === document.querySelector('[alt="Retained poster"]'), nav: win.__nav === document.querySelector('nav[aria-label="Primary navigation"]'), instance: document.querySelector('[data-test-feed]')?.getAttribute('data-test-instance') === win.__instance}; })).toEqual({feed:true,image:true,nav:true,instance:true});
}

test('cold destination keeps Home painted; primary tabs retain DOM, filters, draft and scroll', async ({page}) => {
    let release!: () => void;
    const prepared = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/fluid-destination.tsx*', async route => { await prepared; await route.continue(); });
    await setup(page); await remember(page);
    const historyLength = await page.evaluate(() => history.length);
    await page.getByRole('button', {name:'Popular',exact:true}).click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','preparing');
    await expect(page.locator('[data-test-feed]')).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(850);
    expect(await page.locator('[data-test-feed]').evaluate(node => getComputedStyle(node).opacity)).toBe('1');
    release(); await settled(page,'/popular');
    await page.getByRole('button',{name:'Tab: Movies'}).click();
    await page.evaluate(() => { window.dispatchEvent(new WheelEvent('wheel')); window.scrollTo({top: 630,behavior:'instant'}); });
    await page.getByRole('button',{name:'Home',exact:true}).click(); await restored(page);
    await page.getByRole('button',{name:'Popular',exact:true}).click(); await settled(page,'/popular');
    await expect(page.getByRole('button',{name:'Tab: Series'})).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(630);
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    await page.getByRole('button',{name:'Home',exact:true}).click(); await restored(page);
});

test('cached primary tabs switch in one paint without fixed layers, scroll or shell jumps', async ({page}) => {
    await setup(page); await remember(page);
    const positions = { '/home': 850, '/popular': 630, '/profile': 480, '/notifications': 310 };
    for (const [name, path] of [['Popular', '/popular'], ['Profile', '/profile'], ['Notifications', '/notifications']] as const) {
        await page.getByRole('button', { name, exact: true }).click();
        await settled(page, path);
        await page.evaluate(top => { window.dispatchEvent(new WheelEvent('wheel')); scrollTo({top, behavior:'instant'}); }, positions[path]);
        // Let the normal scroll event persist each tab's bookmark.
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    }
    await page.getByRole('button', { name: 'Home', exact: true }).click(); await restored(page);
    await page.evaluate(expected => {
        const win = window as any;
        win.__tabFrames = [];
        win.__tabSampling = true;
        const shell = document.querySelector('.app-shell');
        const nav = document.querySelector('nav[aria-label="Primary navigation"]')!;
        const bounds = nav.getBoundingClientRect().toJSON();
        const sample = () => {
            if (!win.__tabSampling) return;
            const viewport = document.querySelector<HTMLElement>('[data-app-route-viewport]')!;
            const views = Array.from(viewport.querySelectorAll<HTMLElement>('[data-route-path]:not([hidden])'));
            const path = viewport.dataset.activeRoute!;
            win.__tabFrames.push({ path, phase: viewport.dataset.transition, scroll: scrollY,
                expectedScroll: expected[path as keyof typeof expected], sameShell: shell === document.querySelector('.app-shell'),
                sameNav: nav === document.querySelector('nav[aria-label="Primary navigation"]'),
                navBounds: nav.getBoundingClientRect().toJSON(), expectedNavBounds: bounds,
                views: views.map(node => ({ path: node.dataset.routePath, position: getComputedStyle(node).position,
                    transform: getComputedStyle(node).transform, left: node.getBoundingClientRect().left,
                    headerTop: node.querySelector('header')?.getBoundingClientRect().top })),
            });
            requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
    }, positions);
    for (const name of ['Popular', 'Profile', 'Home', 'Notifications', 'Popular', 'Home']) {
        await page.getByRole('button', { name, exact: true }).click();
        const path = name === 'Home' ? '/home' : `/${name.toLowerCase()}`;
        await settled(page, path);
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(positions[path as keyof typeof positions]);
    }
    const frames = await page.evaluate(() => { (window as any).__tabSampling = false; return (window as any).__tabFrames; });
    await test.info().attach('primary-tab-paints.json', {body: JSON.stringify(frames), contentType:'application/json'});
    expect(frames.length).toBeGreaterThan(5);
    for (const frame of frames) {
        expect(frame.sameShell && frame.sameNav).toBe(true);
        expect(frame.navBounds).toEqual(frame.expectedNavBounds);
        expect(frame.phase).toBe('settled');
        expect(frame.scroll).toBe(frame.expectedScroll);
        expect(frame.views).toHaveLength(1);
        expect(frame.views[0].path).toBe(frame.path);
        expect(frame.views[0].position).toBe('static');
        expect(frame.views[0].transform).toBe('none');
        if (frame.path === '/home') expect(frame.views[0].headerTop).toBe(0);
    }
    await restored(page);
});

test('network reconnection keeps visited pages, loaded posters, scroll and unfinished state mounted', async ({page}) => {
    await setup(page); await remember(page);
    await page.getByRole('button', {name:'Popular', exact:true}).click(); await settled(page, '/popular');
    await page.getByRole('button', {name:'Tab: Movies'}).click();
    await page.getByRole('button', {name:'Home', exact:true}).click(); await restored(page);
    await page.evaluate(() => { window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')); });
    await expect(page.locator('.app-shell')).toHaveAttribute('data-network', 'online');
    // Reconnection is allowed to refresh data, but not replace the route tree.
    await page.waitForTimeout(350);
    await restored(page);
    await page.getByRole('button', {name:'Popular', exact:true}).click(); await settled(page, '/popular');
    await expect(page.getByRole('button', {name:'Tab: Series'})).toBeVisible();
});

test('nested details and search retain history state with simultaneous opaque coverage', async ({page}) => {
    await setup(page); await remember(page);
    await page.evaluate(() => { const win = window as any; win.__frames = []; const sample = () => { const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-route-path]:not([hidden])')); const nav = document.querySelector('nav'); win.__frames.push([.05,.5,.95].every(x => [.05,.4,.8].every(y => [...nodes,nav].some(node => {if(!node)return false; const r=node.getBoundingClientRect(); return innerWidth*x>=r.left && innerWidth*x<=r.right && innerHeight*y>=r.top && innerHeight*y<=r.bottom;})))); requestAnimationFrame(sample); };requestAnimationFrame(sample); });
    await page.getByRole('button',{name:'Search films'}).click(); await settled(page,'/search');
    await page.getByRole('textbox',{name:'Search state'}).fill('horizon');
    await page.getByRole('button',{name:'Open person'}).click(); await settled(page,'/person/7');
    await page.getByRole('button',{name:'Back',exact:true}).click(); await settled(page,'/search');
    await expect(page.getByRole('textbox',{name:'Search state'})).toHaveValue('horizon');
    await page.goBack(); await restored(page);
    const frames = await page.evaluate(() => (window as any).__frames);
    expect(frames.length).toBeGreaterThan(15); expect(frames.every(Boolean)).toBe(true);
    await test.info().attach('navigation-frame-coverage.json',{body:JSON.stringify(frames),contentType:'application/json'});
});

test('detail padding belongs to its own surface and never changes the outgoing shared container', async ({page}) => {
    await setup(page); await remember(page);
    await page.evaluate(() => {
        const win = window as any;
        win.__insetFrames = [];
        win.__insetSampling = true;
        const main = document.getElementById('main-content')!;
        const sample = () => {
            if (!win.__insetSampling) return;
            win.__insetFrames.push({padding: getComputedStyle(main).paddingBottom,
                sameMain: main === document.getElementById('main-content'),
                phase: document.querySelector<HTMLElement>('[data-app-route-viewport]')?.dataset.transition});
            requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
    });
    await page.getByRole('button', {name:'Open movie', exact:true}).click(); await settled(page, '/movie/42');
    const padding = await page.locator('[data-route-path="/movie/42"]').evaluate(node => parseFloat(getComputedStyle(node).paddingBottom));
    expect(padding).toBeGreaterThan(0);
    await page.getByRole('button', {name:'Back', exact:true}).click(); await restored(page);
    const frames = await page.evaluate(() => { (window as any).__insetSampling = false; return (window as any).__insetFrames; });
    expect(frames.some((frame: any) => frame.phase === 'moving')).toBe(true);
    expect(frames.every((frame: any) => frame.sameMain && frame.padding === '0px')).toBe(true);
    await test.info().attach('shared-container-padding.json', {body:JSON.stringify(frames), contentType:'application/json'});
});

test('primary navigation stays mounted while an immersive write-review screen hides it', async ({page}) => {
    await setup(page); await remember(page);
    await page.getByRole('button', {name:'Write review', exact:true}).click(); await settled(page, '/review');
    await expect(page.locator('nav[aria-label="Primary navigation"]')).toBeHidden();
    expect(await page.evaluate(() => (window as any).__nav === document.querySelector('nav[aria-label="Primary navigation"]'))).toBe(true);
    await page.getByRole('button', {name:'Back', exact:true}).click(); await restored(page);
    await expect(page.locator('nav[aria-label="Primary navigation"]')).toBeVisible();
});

test('account switch clears retained private screens', async ({page}) => {
    await setup(page); await remember(page);
    await page.getByRole('button',{name:'Popular',exact:true}).click(); await settled(page,'/popular');
    await page.evaluate(() => window.dispatchEvent(new Event('test:account-change')));
    await page.getByRole('button',{name:'Home',exact:true}).click(); await settled(page,'/home');
    await expect(page.getByRole('textbox',{name:'Post draft'})).toHaveValue('');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});

test('Dialog shows its seeded post while replies are pending and returns to the same position', async ({page}) => {
    await setup(page); await remember(page);
    await page.getByRole('button',{name:'Open dialog'}).click();
    await expect(page.getByRole('dialog',{name:'Post conversation'}).getByText('Already available dialog text.')).toBeVisible();
    await page.getByRole('button',{name:'Close post details'}).click();
    await expect(page.getByRole('dialog',{name:'Post conversation'})).toHaveCount(0);
    await restored(page);
});

test('detail edge Back controls motion, cancels, then retains the previous tab', async ({page,isMobile,browserName}) => {
    test.skip(!isMobile || browserName !== 'chromium','Touch input uses the Chromium protocol.');
    await setup(page);
    await page.getByRole('button',{name:'Popular',exact:true}).click(); await settled(page,'/popular');
    await page.getByRole('button',{name:'Tab: Movies'}).click();
    await page.getByRole('button',{name:'Open title details'}).click(); await settled(page,'/movie/42');
    const input = await page.context().newCDPSession(page);
    const move = (x:number) => [{x,y:300,id:1}];
    await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:move(10)});
    await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:move(70)});
    await expect.poll(() => page.locator('[data-route-path="/movie/42"]').evaluate(node => node.getBoundingClientRect().left)).toBeGreaterThan(40);
    await page.waitForTimeout(180);
    await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await settled(page,'/movie/42');
    await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:move(10)});
    await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:move(230)});
    await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await settled(page,'/popular');
    await expect(page.getByRole('button',{name:'Tab: Series'})).toBeVisible();
});

test('a vertical detail-edge gesture never prepares Back or resets its scroll', async ({page,isMobile,browserName}) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Touch input uses the Chromium protocol.');
    await setup(page);
    await page.getByRole('button', {name: 'Open movie', exact: true}).click();
    await settled(page, '/movie/42');
    await page.evaluate(() => { window.dispatchEvent(new WheelEvent('wheel')); scrollTo({top: 700, behavior: 'instant'}); });
    const key = await page.evaluate(() => history.state.key);
    const input = await page.context().newCDPSession(page);
    const points = (x: number, y: number) => [{x, y, id: 1, force: 1}];
    await input.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: points(10, 650)});
    // Merely touching the edge must not replace the scroller with a fixed layer.
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    for (const [x, y] of [[28, 634], [82, 484], [112, 350]]) {
        await input.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: points(x, y)});
    }
    await input.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    await settled(page, '/movie/42');
    expect(await page.evaluate(() => history.state.key)).toBe(key);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThanOrEqual(700);
    // With a clearly vertical start, the edge must also allow native momentum.
    await input.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: points(10, 650)});
    await input.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: points(12, 480)});
    await page.waitForTimeout(80);
    await input.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: points(13, 380)});
    await page.waitForTimeout(120);
    await input.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(750);
});

test('landing, sign-in and signup slide continuously and preserve unfinished forms on Back', async ({page}) => {
    await setup(page, true);
    await page.getByRole('button',{name:'Sign in',exact:true}).click(); await settled(page,'/login');
    await page.getByLabel('Email or username').fill('filmlover');
    await page.getByLabel('Password',{exact:true}).fill('unfinished-password');
    await page.getByRole('link',{name:'Create an account'}).click(); await settled(page,'/signup');
    await page.getByLabel('Full name').fill('A Film Lover');
    await page.goBack(); await settled(page,'/login');
    await expect(page.getByLabel('Email or username')).toHaveValue('filmlover');
    await expect(page.locator('[data-route-path="/login"]:not([hidden])').getByLabel('Password',{exact:true})).toHaveValue('unfinished-password');
    await page.locator('[data-route-path="/login"]:not([hidden])').getByRole('button',{name:'Back to landing page'}).click(); await settled(page,'/');
    await page.goForward(); await settled(page,'/login');
});

test('Back during a cold route preparation leaves the original screen and scroll intact', async ({page}) => {
    let release!: () => void;
    const loaded = new Promise<void>(resolve => {release=resolve;});
    await page.route('**/fluid-destination.tsx*', async route => {await loaded; await route.continue();});
    await setup(page); await remember(page);
    // Content links push, while root-tab selection intentionally replaces.
    await page.getByRole('button',{name:'Explore Popular',exact:true}).click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','preparing');
    await page.goBack(); release(); await restored(page);
});

test('calendar title navigation removes its sentinel, and reopening keeps loaded releases during refresh', async ({page}) => {
    await page.route('**/services/releaseCalendarService.ts*', route => route.fulfill({contentType:'application/javascript',body:`
        let reads = 0;
        export const getUpcomingReleases = () => ++reads > 1 ? new Promise(() => {}) : Promise.resolve([
            {id:'42',mediaType:'movie',title:'Future film',releaseDate:'2026-12-10',poster:'/filmee-mark.svg',rating:8}
        ]);
    `}));
    await setup(page); await remember(page);
    const key = await page.evaluate(() => history.state.key);
    await page.getByRole('button',{name:'Open calendar',exact:true}).click();
    await page.getByRole('button',{name:/Open Future film/}).click(); await settled(page,'/movie/42');
    await page.goBack(); await restored(page);
    expect(await page.evaluate(() => ({key:history.state.key,sentinel:history.state.__filmeeModalLayer}))).toEqual({key,sentinel:undefined});
    await page.getByRole('button',{name:'Open calendar',exact:true}).click();
    await expect(page.getByRole('button',{name:/Open Future film/})).toBeVisible();
    await page.getByRole('button',{name:'Close release calendar'}).click();
    await expect(page.getByRole('dialog',{name:'Release calendar'})).toHaveCount(0); await restored(page);
});

test('reduced motion keeps detail navigation and exact tab memory', async ({page}) => {
    await page.emulateMedia({reducedMotion:'reduce'});
    await setup(page); await remember(page);
    await page.getByRole('button',{name:'Search films'}).click(); await settled(page,'/search');
    await page.goBack(); await restored(page);
});

test('a hidden route closes its portaled dropdown while keeping the chosen language', async ({page}) => {
    await setup(page); await remember(page);
    await page.getByRole('button',{name:'Popular',exact:true}).click(); await settled(page,'/popular');
    await page.getByRole('button',{name:'Movies language',exact:true}).click();
    await page.getByRole('menuitem',{name:'Hindi',exact:true}).click();
    await page.getByRole('button',{name:'Movies language: Hindi'}).click();
    await expect(page.getByRole('menu')).toBeVisible();
    // Closing the native menu can round scroll by one CSS pixel at a fractional
    // mobile device scale. Still verify DOM and all retained state below.
    await page.getByRole('button',{name:'Home',exact:true}).click(); await restored(page, 1);
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.getByRole('button',{name:'Popular',exact:true}).click(); await settled(page,'/popular');
    await expect(page.getByRole('button',{name:'Movies language: Hindi'})).toBeVisible();
    await expect(page.getByRole('menu')).toHaveCount(0);
});
