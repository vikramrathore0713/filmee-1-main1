import { navigationSwipe } from './helpers/navigationSwipe';
import { expect, test, type Page } from '@playwright/test';
import { mockNavigationBackend } from './helpers/navigation-backend';

async function setup(page: Page, publicFlow = false) {
    await mockNavigationBackend(page, !publicFlow);
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb**', route => route.fulfill({json: {results: []}}));
    // The shell warms actual app chunks; this fixture renders controlled route
    // contents instead, so keep unused prefetches independent of app services.
    for (const name of ['Home', 'FanInterest', 'BoxOffice']) await page.route(`**/pages/${name}.tsx*`, route => route.fulfill({
        contentType: 'application/javascript', body: 'export default function PrefetchedScreen() { return null; }',
    }));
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
    // Surface module/config startup errors immediately instead of timing out
    // while waiting for the router in a document that could never mount.
    const startupError = page.waitForEvent('pageerror').then(error => {throw error;});
    await Promise.race([
        page.goto(`/tests/e2e/fixtures/fluid-navigation.html${publicFlow ? '?entry=/' : ''}`)
            .then(() => page.waitForURL(publicFlow ? '**/' : '**/home')),
        startupError,
    ]);
}
async function settled(page: Page, path: string) {
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', path);
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await expect(page.locator(`[data-route-path="${path}"]:not([hidden])`)).toBeVisible();
}
async function remember(page: Page) {
    await page.getByRole('button', {name: 'Filter: Following'}).click();
    const draft = page.getByRole('textbox', {name: 'Post draft'});
    await draft.fill('My unfinished thoughts');
    // Finish editing before bookmarking the reading position. A focused input
    // scrolled offscreen can trigger mobile caret/viewport adjustment on blur.
    await page.evaluate(async () => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        await document.fonts.ready;
        await document.querySelector<HTMLImageElement>('[alt="Retained poster"]')!.decode();
    });
    await page.evaluate(() => {
        const win = window as any;
        win.__instance = document.querySelector('[data-test-feed]')?.getAttribute('data-test-instance');
        win.__feed = document.querySelector('[data-test-feed]');
        win.__image = document.querySelector('[alt="Retained poster"]');
        win.__nav = document.querySelector('nav[aria-label="Primary navigation"]');
        window.dispatchEvent(new WheelEvent('wheel'));
        window.scrollTo({top: 850, behavior: 'instant'});
    });
    // Establish the exact source bookmark after layout/focus cleanup and its
    // scroll event, rather than assuming scrollTo synchronously saved it.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    expect(await page.evaluate(() => ({scroll: scrollY, editing: document.activeElement instanceof HTMLInputElement})))
        .toEqual({scroll: 850, editing: false});
}
async function restored(page: Page, pixelTolerance = 0) {
    await settled(page, '/home');
    await expect.poll(() => page.evaluate(() => Math.abs(scrollY - 850))).toBeLessThanOrEqual(pixelTolerance);
    await expect(page.getByRole('textbox', {name:'Post draft'})).toHaveValue('My unfinished thoughts');
    expect(await page.evaluate(() => { const win = window as any; return {feed: win.__feed === document.querySelector('[data-test-feed]'), image: win.__image === document.querySelector('[alt="Retained poster"]'), nav: win.__nav === document.querySelector('nav[aria-label="Primary navigation"]'), instance: document.querySelector('[data-test-feed]')?.getAttribute('data-test-instance') === win.__instance}; })).toEqual({feed:true,image:true,nav:true,instance:true});
}

test('Home, interest and collections switch in one paint with retained scroll, state and history', async ({page}) => {
    await setup(page); await remember(page);
    const positions: Record<string, number> = {'/home': 850, '/filmee-interest': 620, '/box-office': 430};
    for (const [name, path] of [['FILMEE Interest screen', '/filmee-interest'], ['Collections screen', '/box-office']]) {
        await page.getByRole('button', {name, exact: true}).click(); await settled(page, path);
        const draft = page.getByRole('textbox', {name: `${path} draft`});
        await draft.fill(`Saved ${path}`);
        await page.evaluate(top => {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
            dispatchEvent(new WheelEvent('wheel')); scrollTo({top, behavior:'instant'});
        }, positions[path]);
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(positions[path]);
    }
    await page.getByRole('button', {name: 'Home screen', exact: true}).click(); await restored(page);
    await page.evaluate(expected => {
        const win = window as any;
        win.__rootFrames = []; win.__rootSampling = true;
        const shell = document.querySelector('.app-shell');
        const nav = document.querySelector('nav[aria-label="Primary navigation"]')!;
        const bounds = nav.getBoundingClientRect().toJSON();
        win.__rootNodes = Object.fromEntries(Array.from(document.querySelectorAll('[data-route-path]')).map(node => [node.getAttribute('data-route-path'), node]));
        const sample = () => {
            if (!win.__rootSampling) return;
            const viewport = document.querySelector<HTMLElement>('[data-app-route-viewport]')!;
            const path = viewport.dataset.activeRoute!;
            win.__rootFrames.push({path, phase: viewport.dataset.transition, scroll: scrollY, expectedScroll: expected[path],
                sameShell: shell === document.querySelector('.app-shell'), sameNav: nav === document.querySelector('nav[aria-label="Primary navigation"]'),
                navBounds: nav.getBoundingClientRect().toJSON(), expectedNavBounds: bounds,
                views: Array.from(viewport.querySelectorAll<HTMLElement>('[data-route-path]:not([hidden])')).map(node => ({
                    path: node.dataset.routePath, sameNode: win.__rootNodes[node.dataset.routePath!] === node,
                    position: getComputedStyle(node).position, transform: getComputedStyle(node).transform,
                    headerTop: node.querySelector('header')?.getBoundingClientRect().top,
                })),
            });
            requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
    }, positions);
    for (const [name, path] of [['FILMEE Interest screen', '/filmee-interest'], ['Collections screen', '/box-office'], ['FILMEE Interest screen', '/filmee-interest'], ['Home screen', '/home']]) {
        await page.getByRole('button', {name, exact: true}).click(); await settled(page, path);
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(positions[path]);
    }
    // The existing PUSH/POP behavior remains intact for header destinations.
    for (const path of ['/filmee-interest', '/box-office', '/filmee-interest', '/home']) {
        await page.goBack(); await settled(page, path);
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(positions[path]);
    }
    const frames = await page.evaluate(() => { (window as any).__rootSampling = false; return (window as any).__rootFrames; });
    await test.info().attach('root-screen-paints.json', {body: JSON.stringify(frames), contentType: 'application/json'});
    expect(frames.length).toBeGreaterThan(5);
    for (const frame of frames) {
        expect(frame.sameShell && frame.sameNav).toBe(true);
        expect(frame.navBounds).toEqual(frame.expectedNavBounds);
        expect(frame.phase).toBe('settled');
        expect(frame.scroll).toBe(frame.expectedScroll);
        expect(frame.views).toHaveLength(1);
        expect(frame.views[0]).toEqual({path: frame.path, sameNode: true, position: 'static', transform: 'none', headerTop: 0});
    }
    await page.goForward(); await settled(page, '/filmee-interest');
    await expect(page.getByRole('textbox', {name: '/filmee-interest draft'})).toHaveValue('Saved /filmee-interest');
    // Query tabs keep their own URL-based scroll policy and the same route DOM.
    for (const [name, path, queryTab] of [['FILMEE Interest screen', '/filmee-interest', 'filmee'], ['Collections screen', '/box-office', 'predictions']]) {
        await page.getByRole('button', {name, exact: true}).click(); await settled(page, path);
        await page.getByRole('button', {name: 'Change screen tab', exact: true}).click();
        await expect(page.locator('[data-test-screen-tab]').filter({visible: true})).toHaveText(queryTab);
        await settled(page, path);
        expect(await page.locator(`[data-route-path="${path}"]`).evaluate((node, path) => ({
            sameNode: (window as any).__rootNodes[path] === node, transform: getComputedStyle(node).transform,
        }), path)).toEqual({sameNode: true, transform: 'none'});
        await expect(page.getByRole('textbox', {name: `${path} draft`})).toHaveValue(`Saved ${path}`);
        await expect(page.locator('[data-route-path]:not([hidden])')).toHaveCount(1);
    }
});

test('a cold interest chunk keeps Home stable and can be cancelled without a stale destination flash', async ({page}) => {
    let release!: () => void;
    const prepared = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/root-screen-destination.tsx*', async route => { await prepared; await route.continue(); });
    await setup(page); await remember(page);
    await page.getByRole('button', {name: 'FILMEE Interest screen', exact: true}).click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'preparing');
    await expect(page.locator('[data-test-feed]')).toBeVisible();
    expect(await page.locator('[data-route-path="/home"]').evaluate(node => ({position: getComputedStyle(node).position, transform: getComputedStyle(node).transform, scroll: scrollY})))
        .toEqual({position: 'static', transform: 'none', scroll: 850});
    await expect(page.locator('.app-route-incoming')).toHaveCount(0);
    // Returning before the chunk resolves must discard that pending handoff.
    await page.getByRole('button', {name: 'Home', exact: true}).click(); await restored(page);
    release();
    await page.getByRole('button', {name: 'Collections screen', exact: true}).click(); await settled(page, '/box-office');
    await page.getByRole('button', {name: 'Home screen', exact: true}).click(); await restored(page);
    await expect(page.locator('[data-route-path="/filmee-interest"]')).toBeHidden();
});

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

test('detail middle Back controls motion, cancels, then retains the previous tab', async ({page,isMobile,browserName}) => {
    test.skip(!isMobile || browserName !== 'chromium','Touch input uses the Chromium protocol.');
    await setup(page);
    await page.getByRole('button',{name:'Popular',exact:true}).click(); await settled(page,'/popular');
    await page.getByRole('button',{name:'Tab: Movies'}).click();
    await page.getByRole('button',{name:'Open title details'}).click(); await settled(page,'/movie/42');
    const input = await page.context().newCDPSession(page);
    const move = (x:number) => [{x,y:300,id:1}];
    await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:move(150)});
    await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:move(210)});
    await expect.poll(() => page.locator('[data-route-path="/movie/42"]').evaluate(node => node.getBoundingClientRect().left)).toBeGreaterThan(40);
    await page.waitForTimeout(180);
    await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await settled(page,'/movie/42');
    await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:move(150)});
    await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:move(370)});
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
        export const RELEASE_CALENDAR_LANGUAGES = ['en'];
        export const getUpcomingReleases = () => ++reads > 1 ? new Promise(() => {}) : Promise.resolve([
            {id:'42',mediaType:'movie',title:'Future film',originalLanguage:'en',releaseDate:'2026-12-10',poster:'/filmee-mark.svg',rating:8}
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
    await page.getByRole('dialog',{name:'Release calendar'}).getByRole('button',{name:'Back to Home'}).click();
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

for (const height of [0.08, 0.5, 0.85]) {
    test(`middle swipes cycle all primary tabs in both directions at ${height} screen height, excluding Create`, async ({ page }) => {
        await setup(page); await remember(page);
        const length = await page.evaluate(() => history.length);
        for (const path of ['/popular', '/notifications', '/profile', '/home']) {
            expect(await navigationSwipe(page, 0.5, -0.42, height)).toBe(true);
            await settled(page, path);
            await expect(page.getByRole('button', { name: 'Create', exact: true })).toBeVisible();
            if (path === '/popular') await page.getByRole('button', { name: 'Tab: Movies' }).click();
        }
        await restored(page);
        for (const path of ['/profile', '/notifications', '/popular', '/home']) {
            await navigationSwipe(page, 0.5, 0.42, height);
            await settled(page, path);
            if (path === '/popular') await expect(page.getByRole('button', { name: 'Tab: Series' })).toBeVisible();
        }
        await restored(page);
        expect(await page.evaluate(() => history.length)).toBe(length);
    });
}

test('left exclusion and cancelled page swipes do not navigate or reset the feed', async ({ page }) => {
    await setup(page); await remember(page);
    const key = await page.evaluate(() => history.state.key);
    for (const [start, delta] of [[0.01, 0.6], [0.2, 0.6]]) {
        expect(await navigationSwipe(page, start, delta)).toBe(true);
        await restored(page);
        expect(await page.evaluate(() => history.state.key)).toBe(key);
    }
    await navigationSwipe(page, 0.5, -0.1, 0.5, true);
    await restored(page);
});

test('middle Back and Forward traverse nested details and preserve each page state', async ({ page }) => {
    await setup(page); await remember(page);
    await page.getByRole('button', { name: 'Open movie', exact: true }).click(); await settled(page, '/movie/42');
    await page.getByRole('textbox', { name: 'Movie state' }).fill('Movie bookmark');
    await page.getByRole('button', { name: 'Open person', exact: true }).click(); await settled(page, '/person/7');
    await page.getByRole('textbox', { name: 'Person state' }).fill('Person bookmark');
    await navigationSwipe(page, 0.5, 0.42); await settled(page, '/movie/42');
    await expect(page.getByRole('textbox', { name: 'Movie state' })).toHaveValue('Movie bookmark');
    await navigationSwipe(page, 0.5, 0.42); await restored(page);
    await navigationSwipe(page, 0.5, -0.42); await settled(page, '/movie/42');
    await expect(page.getByRole('textbox', { name: 'Movie state' })).toHaveValue('Movie bookmark');
    await navigationSwipe(page, 0.5, -0.42); await settled(page, '/person/7');
    await expect(page.getByRole('textbox', { name: 'Person state' })).toHaveValue('Person bookmark');
});

test('typing, horizontal rails and dialogs keep ownership of their gestures', async ({ page }) => {
    await setup(page);
    await settled(page, '/home');
    const swipeControl = async (selector: string) => page.evaluate(selector => {
        const target = document.querySelector(selector)!;
        const send = (type: string, x: number) => {
            const touch = { identifier: 1, target, clientX: x, clientY: 300 };
            const event = new Event(type, { bubbles: true, cancelable: true });
            Object.defineProperties(event, {
                touches: { value: type === 'touchend' ? [] : [touch] }, changedTouches: { value: [touch] },
            });
            target.dispatchEvent(event);
            return event.defaultPrevented;
        };
        send('touchstart', innerWidth * 0.5);
        const prevented = send('touchmove', innerWidth * 0.08);
        send('touchend', innerWidth * 0.08);
        return prevented;
    }, selector);
    expect(await swipeControl('input[aria-label="Post draft"]')).toBe(false);
    await settled(page, '/home');
    await page.evaluate(() => {
        const rail = document.createElement('div'); rail.id = 'native-rail';
        rail.style.cssText = 'width:100px;overflow-x:auto';
        rail.innerHTML = '<span style="display:block;width:1000px">Films</span>';
        document.querySelector('[data-test-feed]')!.append(rail);
    });
    expect(await swipeControl('#native-rail span')).toBe(false);
    await settled(page, '/home');
    await page.getByRole('button', { name: 'Open dialog', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Post conversation' }).getByText('Already available dialog text.')).toBeVisible();
    const key = await page.evaluate(() => history.state.key);
    await navigationSwipe(page, 0.5, -0.42);
    expect(await page.evaluate(() => history.state.key)).toBe(key);
    await expect(page.getByRole('dialog', { name: 'Post conversation' }).getByText('Already available dialog text.')).toBeVisible();
    await settled(page, '/home');
});

test('real right-side touch swipes cycle tabs while the left side stays inactive', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Real touch input uses the Chromium protocol.');
    await setup(page); await remember(page);
    const input = await page.context().newCDPSession(page);
    const width = page.viewportSize()!.width;
    const gesture = async (start: number, end: number) => {
        const points = (x: number) => [{ x, y: 300, id: 1 }];
        await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(start) });
        await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(end) });
        await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await page.evaluate(() => { (window as any).__documentToken = 'same-document'; });
    for (const path of ['/home', '/popular', '/notifications', '/profile']) {
        await settled(page, path);
        const key = await page.evaluate(() => history.state.key);
        await gesture(4, width * 0.8);
        await settled(page, path);
        expect(await page.evaluate(() => history.state.key)).toBe(key);
        await gesture(width - 4, width * 0.2);
    }
    await restored(page);
    await gesture(width * 0.5, width * 0.92);
    await settled(page, '/profile');
    expect(await page.evaluate(() => (window as any).__documentToken)).toBe('same-document');
});

test('a first-visit tab follows the finger from the right side, cancels cleanly and accepts a fast reverse flick', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Real touch input uses the Chromium protocol.');
    await setup(page); await remember(page);
    const input = await page.context().newCDPSession(page);
    const width = page.viewportSize()!.width;
    const points = (fraction: number) => [{x: width * fraction, y: 300, id: 1}];
    const sourceKey = await page.evaluate(() => history.state.key);
    await input.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: points(0.9)});
    await input.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: points(0.6)});
    await expect(page.locator('[data-test-popular]')).toBeVisible();
    await expect.poll(() => page.locator('[data-route-path="/home"]').evaluate(node => node.getBoundingClientRect().left)).toBeCloseTo(-width * 0.3, 0);
    expect(await page.locator('[data-route-path="/popular"]').evaluate(node => node.getBoundingClientRect().left)).toBeCloseTo(width * 0.7, 0);
    expect(await page.evaluate(() => history.state.key)).toBe(sourceKey);
    await input.send('Input.dispatchTouchEvent', {type: 'touchCancel', touchPoints: []});
    await restored(page);
    await navigationSwipe(page, 0.95, -0.6); await settled(page, '/popular');
    await input.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: points(0.78)});
    await input.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: points(0.97)});
    await input.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    await restored(page);
});

async function pageTouch(page: Page, type: string, x: number, target: 'page' | 'document' | 'window' = 'page') {
    await page.evaluate(({type, x, target}) => {
        const surface = document.querySelector('[data-app-route-viewport]')!;
        const recipient = target === 'document' ? document : target === 'window' ? window : surface;
        const point = {identifier: 1, target: surface, clientX: innerWidth * x, clientY: innerHeight * 0.5};
        const event = new Event(type, {bubbles: true, cancelable: true});
        Object.defineProperties(event, {touches: {value: /end|cancel/.test(type) ? [] : [point]}, changedTouches: {value: [point]}});
        recipient.dispatchEvent(event);
    }, {type, x, target});
}

for (const releaseTarget of ['document', 'window'] as const) {
    test(`swipe release retargeted to ${releaseTarget} settles completely and unlocks the next swipe`, async ({page}) => {
        await setup(page); await remember(page);
        await pageTouch(page, 'touchstart', 0.9);
        await pageTouch(page, 'touchmove', 0.45);
        await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'gesture');
        await pageTouch(page, 'touchend', 0.45, releaseTarget);
        await settled(page, '/popular');
        await navigationSwipe(page, 0.5, 0.42); await restored(page);
    });
}

test('a delayed first-visit chunk cannot leave a released swipe halfway or block the tab bar', async ({page}) => {
    let release!: () => void;
    const loading = new Promise<void>(resolve => {release = resolve;});
    await page.route('**/fluid-destination.tsx*', async route => {await loading; await route.continue();});
    try {
        await setup(page); await remember(page);
        await navigationSwipe(page, 0.95, -0.6);
        await settled(page, '/popular');
        await expect(page.getByRole('status').filter({hasText: 'Loading Filmee'})).toBeVisible();
        await navigationSwipe(page, 0.95, -0.6); await settled(page, '/notifications');
        await page.getByRole('button', {name:'Home', exact:true}).click(); await restored(page);
    } finally {release();}
});

test('the full tab bar remains above both pages during a swipe', async ({page}) => {
    await setup(page); await remember(page);
    const navigation = page.getByRole('navigation', {name: 'Primary navigation'});
    const before = await navigation.screenshot({animations:'disabled'});
    await pageTouch(page, 'touchstart', 0.9);
    await pageTouch(page, 'touchmove', 0.5);
    await expect(page.locator('[data-test-popular]')).toBeVisible();
    const profile = page.getByRole('button', {name:'Profile', exact:true});
    expect(await profile.evaluate(node => {
        const box = node.getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width/2, box.y + box.height/2)?.closest('nav') === document.querySelector('nav[aria-label="Primary navigation"]');
    })).toBe(true);
    const after = await navigation.screenshot({animations:'disabled'});
    const difference = await page.evaluate(async ([before, after]) => {
        const pixels = async (base64: string) => {
            const image = new Image(); image.src = `data:image/png;base64,${base64}`; await image.decode();
            const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
            const context = canvas.getContext('2d')!; context.drawImage(image,0,0);
            return context.getImageData(0,0,image.width,image.height).data;
        };
        const a = await pixels(before), b = await pixels(after);
        if (a.length !== b.length) return 1;
        let changed = 0;
        for (let i=0;i<a.length;i+=4) if ([0,1,2].some(c => Math.abs(a[i+c]-b[i+c])>12)) changed++;
        return changed / (a.length / 4);
    }, [before.toString('base64'), after.toString('base64')]);
    // Tolerate antialiasing differences, but reject a page painting over the bar.
    expect(difference).toBeLessThan(0.01);
    await pageTouch(page, 'touchcancel', 0.5); await restored(page);
});

test('reversing direction during one drag swaps the preview and never strands either page', async ({page}) => {
    await setup(page); await remember(page);
    await pageTouch(page, 'touchstart', 0.5);
    await pageTouch(page, 'touchmove', 0.28);
    await expect(page.locator('[data-test-popular]')).toBeVisible();
    await pageTouch(page, 'touchmove', 0.9);
    await expect(page.locator('[data-route-path="/profile"]')).toBeVisible();
    await pageTouch(page, 'touchend', 0.9);
    await settled(page, '/profile');
    await navigationSwipe(page, 0.95, -0.6); await restored(page);
});

test('a new finger during cancellation regrabs the page without resetting its position', async ({page}) => {
    await setup(page); await remember(page);
    const originLeft = await page.locator('[data-route-path="/home"]').evaluate(node => node.getBoundingClientRect().left);
    await pageTouch(page, 'touchstart', 0.9);
    await pageTouch(page, 'touchmove', 0.65);
    await expect.poll(() => page.locator('[data-route-path="/home"]').evaluate(node => node.getBoundingClientRect().left)).toBeCloseTo(originLeft - page.viewportSize()!.width * 0.25, 0);
    const before = await page.locator('[data-route-path="/home"]').evaluate(node => node.getBoundingClientRect().left);
    // Regrab before the cancellation can advance, regardless of runner speed.
    await page.evaluate(() => {
        const target = document.querySelector('[data-app-route-viewport]')!;
        for (const [type,x] of [['touchcancel',0.65],['touchstart',0.9]] as const) {
            const point = {identifier:1,target,clientX:innerWidth*x,clientY:innerHeight*0.5};
            const event = new Event(type,{bubbles:true,cancelable:true});
            Object.defineProperties(event,{touches:{value:type==='touchcancel'?[]:[point]},changedTouches:{value:[point]}});
            target.dispatchEvent(event);
        }
    });
    await pageTouch(page, 'touchmove', 0.7);
    await expect.poll(() => page.locator('[data-route-path="/home"]').evaluate(node => node.getBoundingClientRect().left)).toBeLessThan(before - page.viewportSize()!.width * 0.1);
    await pageTouch(page, 'touchmove', 0.3);
    await pageTouch(page, 'touchend', 0.3);
    await settled(page, '/popular');
    await navigationSwipe(page, 0.5, 0.42); await restored(page);
});

test('rapid consecutive swipes take over the previous settle and keep their destinations in order', async ({page}) => {
    await setup(page); await remember(page);
    for (const path of ['/popular','/notifications','/profile','/home']) {
        await navigationSwipe(page, 0.95, -0.6);
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        // Deliberately start the next gesture without waiting for its animation.
    }
    await restored(page);
    for (const path of ['/profile','/notifications','/popular','/home']) {
        await navigationSwipe(page, 0.5, 0.42);
        await expect(page).toHaveURL(new RegExp(`${path}$`));
    }
    await restored(page);
});

for (const interruption of ['touchcancel','pointercancel','blur','resize','pagehide','visibilitychange']) {
    test(`${interruption} retires a partial swipe, restores scroll and allows a fresh gesture`, async ({page}) => {
        await setup(page); await remember(page);
        await pageTouch(page, 'touchstart', 0.9);
        await pageTouch(page, 'touchmove', 0.65);
        await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','gesture');
        if (interruption === 'touchcancel') await pageTouch(page, 'touchcancel', 0.65, 'document');
        else await page.evaluate(interruption => {
            if (interruption === 'pointercancel') window.dispatchEvent(new PointerEvent('pointercancel', {pointerType:'touch'}));
            else if (interruption === 'visibilitychange') {
                Object.defineProperty(document,'hidden',{value:true,configurable:true});
                document.dispatchEvent(new Event('visibilitychange'));
                delete (document as any).hidden;
            } else window.dispatchEvent(new Event(interruption));
        }, interruption);
        await restored(page);
        expect(await page.evaluate(() => document.documentElement.style.overflow)).not.toBe('hidden');
        await navigationSwipe(page,0.95,-0.6); await settled(page,'/popular');
        await navigationSwipe(page,0.5,0.42); await restored(page);
    });
}

test('pointer release recovers a missing touchend, and a child cannot swallow the normal release', async ({page}) => {
    await setup(page); await remember(page);
    await pageTouch(page,'touchstart',0.9);
    await pageTouch(page,'touchmove',0.45);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup',{pointerType:'touch',clientX:innerWidth*0.45})));
    await settled(page,'/popular');
    await page.evaluate(() => document.querySelector('[data-app-route-viewport]')!.addEventListener('touchend', event => event.stopPropagation()));
    await navigationSwipe(page,0.5,0.42); await restored(page);
});

test('coalesced rapid swipe releases retain every intent while the router catches up', async ({page}) => {
    await setup(page); await remember(page);
    const length = await page.evaluate(() => history.length);
    await page.evaluate(() => {
        const surface = document.querySelector('[data-app-route-viewport]')!;
        for (let identifier=1;identifier<=4;identifier++) for (const [type, x] of [['touchstart',0.95],['touchmove',0.35],['touchend',0.35]] as const) {
            const point = {identifier,target:surface,clientX:innerWidth*x,clientY:300};
            const event = new Event(type,{bubbles:true,cancelable:true});
            Object.defineProperties(event,{touches:{value:type==='touchend'?[]:[point]},changedTouches:{value:[point]}});
            surface.dispatchEvent(event);
        }
    });
    await expect(page).toHaveURL(/\/home$/);
    await restored(page);
    expect(await page.evaluate(() => history.length)).toBe(length);
});

test('real touch swipes can immediately continue both ways without waiting for the previous animation', async ({page,isMobile,browserName}) => {
    test.skip(!isMobile || browserName!=='chromium','Actual touch input uses the Chromium protocol.');
    await setup(page); await remember(page);
    const input = await page.context().newCDPSession(page);
    const width = page.viewportSize()!.width;
    const touch = (x:number) => [{x:width*x,y:300,id:1}];
    for (const [start,end,paths] of [[0.95,0.35,['/popular','/notifications','/profile','/home']], [0.5,0.92,['/profile','/notifications','/popular','/home']]] as const) {
        for (const path of paths) {
            await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touch(start)});
            await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touch(end)});
            await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
            await expect(page).toHaveURL(new RegExp(`${path}$`));
        }
        await restored(page);
    }
});

test('the final coalesced release point chooses the correct direction', async ({page}) => {
    await setup(page); await remember(page);
    await pageTouch(page,'touchstart',0.5);
    await pageTouch(page,'touchmove',0.28);
    await expect(page.locator('[data-test-popular]')).toBeVisible();
    await pageTouch(page,'touchend',0.9);
    await settled(page,'/profile');
    await navigationSwipe(page,0.95,-0.6); await restored(page);
});

test('vertical reading can immediately take over a cancelled drag without a scroll lock', async ({page}) => {
    await setup(page); await remember(page);
    await pageTouch(page,'touchstart',0.9);
    await pageTouch(page,'touchmove',0.65);
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','gesture');
    await pageTouch(page,'touchcancel',0.65);
    await pageTouch(page,'touchstart',0.8);
    const prevented = await page.evaluate(() => {
        const target = document.querySelector('[data-app-route-viewport]')!;
        const point = {identifier:1,target,clientX:innerWidth*0.8,clientY:innerHeight*0.5-100};
        const event = new Event('touchmove',{bubbles:true,cancelable:true});
        Object.defineProperties(event,{touches:{value:[point]},changedTouches:{value:[point]}});
        target.dispatchEvent(event);
        return event.defaultPrevented;
    });
    expect(prevented).toBe(false);
    await pageTouch(page,'touchend',0.8);
    await restored(page);
    expect(await page.evaluate(() => document.documentElement.style.overflow)).not.toBe('hidden');
    await page.evaluate(() => scrollTo({top:1100,behavior:'instant'}));
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => scrollY)).toBe(1100);
    await navigationSwipe(page,0.95,-0.6); await settled(page,'/popular');
    await navigationSwipe(page,0.5,0.42); await settled(page,'/home');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(1100);
});
