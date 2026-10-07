import { navigationSwipe } from './helpers/navigationSwipe';
import { expect, test, type Page } from '@playwright/test';

async function setup(page: Page, theme = 'dark', variant = 'home', postCount = 1, homeEntry = false, longReview = false, entry = '') {
    if (process.env.FILMEE_SCROLL_DIAGNOSTICS === '1') await page.addInitScript(() => sessionStorage.setItem('filmee:scroll-debug', '1'));
    await page.route('https://**/*', route => route.abort());
    await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({ contentType: 'application/javascript', body: `
        const user = {id: 'viewer', username: 'viewer', displayName: 'Viewer'};
        export const useAuth = () => ({user, loading: false});
        export const AuthProvider = ({children}) => children;
        export const AuthenticatedRoute = () => null;
    ` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_IMAGE_BASE = '';
        export const TMDB_BACKDROP_BASE = '';
        const user = {id: 'viewer', username: 'viewer', displayName: 'Viewer'};
        export const mockDb = {
            currentUser: user, getMe: async () => user, getUserMovies: async () => [],
            subscribeToUnreadNotificationCount: () => () => {},
            getReview: () => {window.__primaryReads = (window.__primaryReads || 0) + 1; return new Promise(() => {});},
            getComments: () => new Promise(() => {}),
            getUserStats: () => new Promise(() => {}),
            getUserByUsername: async () => null,
            toggleReviewLike: async () => {window.__likes = (window.__likes || 0) + 1;},
        };
    ` }));
    await page.goto(`/tests/e2e/fixtures/review-navigation.html?theme=${theme}&variant=${variant}&posts=${postCount}&home=${homeEntry ? 1 : 0}&long=${longReview ? 1 : 0}&entry=${encodeURIComponent(entry)}`);
    await expect(page.locator('[data-test-feed]')).toBeVisible();
    await page.getByRole('button', { name: 'Filter: Following' }).click();
    await page.getByRole('button', { name: 'Saved: no' }).click();
    await page.evaluate(() => {
        // Model a user scroll, retiring the initial route restoration guard.
        // Bare scrollTo during that guard is intentionally corrected by the app.
        window.dispatchEvent(new WheelEvent('wheel'));
        window.scrollTo({ top: 270, behavior: 'instant' });
        const win = window as any;
        win.__feed = document.querySelector('[data-test-feed]');
        win.__nav = document.querySelector('nav[aria-label="Primary navigation"]');
        win.__image = document.querySelector('[alt="Loaded film 0"]');
        win.__scroll = window.scrollY;
        win.__feedLeft = win.__feed.getBoundingClientRect().left;
        win.__headerTop = win.__feed.querySelector('header').getBoundingClientRect().top;
        win.__frames = [];
        const sample = (frameTime: number) => {
            const layer = document.querySelector('[data-review-route-layer]');
            const feed = win.__feed;
            const article = layer?.querySelector('.review-detail-article');
            // Sample a grid across the viewport every animation frame, including
            // the exposed seam. Each point must belong to retained feed/nav or review.
            const background = document.getElementById('main-content')!.getBoundingClientRect();
            const foreground = layer?.getBoundingClientRect();
            const nav = win.__nav.getBoundingClientRect();
            const continuous = [0.02, 0.25, 0.5, 0.75, 0.98].every(x => [0.05, 0.3, 0.6, 0.95].every(y => {
                const px = innerWidth * x, py = innerHeight * y;
                const covers = (rect: DOMRect | undefined) => rect && px >= rect.left && px <= rect.right && py >= rect.top && py <= rect.bottom;
                return covers(background) || covers(foreground) || covers(nav);
            }));
            win.__frames.push({time: frameTime, phase: layer?.getAttribute('data-phase'), continuous, feedConnected: feed.isConnected,
                dim: Number(getComputedStyle(document.querySelector('[data-review-depth]') || document.body).opacity),
                shadow: Number(getComputedStyle(document.querySelector('[data-review-shadow]') || document.body).opacity),
                detailReady: !layer || Boolean(article), articleOpacity: article ? getComputedStyle(article).opacity : '1',
                layerLeft: layer?.getBoundingClientRect().left, feedLeft: feed.getBoundingClientRect().left, baseFeedLeft: win.__feedLeft, headerTop: feed.querySelector('header').getBoundingClientRect().top, baseHeaderTop: win.__headerTop});
            requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
    });
}

test.afterEach(async ({page}, info) => {
    if (process.env.FILMEE_SCROLL_DIAGNOSTICS !== '1') return;
    const trace = await page.evaluate(() => {
        const debug = (window as any).__FILMEE_SCROLL_DEBUG__;
        return debug && {snapshot: debug.snapshot(), entries: debug.entries};
    });
    await info.attach('review-scroll-diagnostics.json', {body: JSON.stringify(trace ?? {}, null, 2), contentType:'application/json'});
});

test('fast inside-review swipe on an iPhone 16 Pro Max viewport returns to the fourth post', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Real touch input uses the Chromium protocol.');
    await page.setViewportSize({ width: 440, height: 956 });
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { configurable: true, value: true }));
    await setup(page, 'dark', 'home', 6, true);
    const text = page.locator('[data-feed-card]').nth(3).getByText('A quiet story with a final scene that stays with you.', { exact: false });
    await text.scrollIntoViewIfNeeded();
    const top = await page.evaluate(() => { (window as any).__scroll = scrollY; return scrollY; });
    const homeKey = await page.evaluate(() => history.state.key);
    await page.evaluate(() => {
        (window as any).__horizontalMoves = [];
        window.addEventListener('touchmove', event => {
            (window as any).__horizontalMoves.push({ cancelable: event.cancelable, prevented: event.defaultPrevented });
        });
    });
    const input = await page.context().newCDPSession(page);
    for (const speed of ['fast', 'slow', 'coalesced']) {
        await text.tap();
        const layer = page.locator('[data-review-route-layer]');
        await expect(layer).toHaveAttribute('data-phase', 'open');
        const points = (x: number, y: number) => [{ x, y, id: 1, force: 0.8, radiusX: 20, radiusY: 16 }];
        // Starts well inside the page, never in the old 22px edge strip.
        await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(150, 560) });
        if (speed !== 'coalesced') {
            await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(200, 566) });
            await expect(layer).toHaveAttribute('data-phase', 'dragging');
            if (speed === 'slow') await page.waitForTimeout(180);
        }
        await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(425, 585) });
        await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await checkRestored(page, top);
        expect(await page.evaluate(() => ({ path: location.pathname, key: history.state.key, idx: history.state.idx })))
            .toEqual({ path: '/home', key: homeKey, idx: 1 });
        await page.waitForTimeout(550);
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(top);
        await checkRestored(page, top);
    }
    expect(await page.evaluate(() => (window as any).__horizontalMoves.every((move: any) => move.cancelable && move.prevented))).toBe(true);
});

test('two Back callbacks before the history POP can only leave the review once', async ({ page }) => {
    await setup(page, 'dark', 'home', 1, true);
    await open(page);
    await page.evaluate(() => {
        const go = history.go.bind(history);
        (window as any).__reviewBackRequests = 0;
        history.go = delta => {
            if (delta === -1) (window as any).__reviewBackRequests++;
            go(delta);
        };
        const button = document.querySelector<HTMLButtonElement>('[data-review-route-layer] button[aria-label="Go back"]')!;
        button.click();
        button.click();
    });
    expect(await page.evaluate(() => (window as any).__reviewBackRequests)).toBe(1);
    await checkRestored(page);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => ({ path: location.pathname, idx: history.state.idx }))).toEqual({ path: '/home', idx: 1 });
    await expect(page.locator('[data-test-before-home]')).toHaveCount(0);
    // Forward restores this exact review entry; its next Back is a new action.
    await page.goForward();
    const layer = page.locator('[data-review-route-layer]');
    await expect(layer).toHaveAttribute('data-phase', 'open');
    await layer.getByRole('button', { name: 'Go back' }).click();
    await checkRestored(page);
    expect(await page.evaluate(() => (window as any).__reviewBackRequests)).toBe(2);
});

test('inside-review vertical reading and short cancelled swipes preserve their scroll and route', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Real touch input uses the Chromium protocol.');
    await page.setViewportSize({ width: 440, height: 956 });
    await setup(page, 'dark', 'home', 1, true, true);
    const layer = await open(page);
    const scroll = layer.locator('.review-route-scroll');
    const input = await page.context().newCDPSession(page);
    const points = (x: number, y: number) => [{ x, y, id: 1 }];
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(180, 650) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(182, 490) });
    await page.waitForTimeout(80);
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(183, 440) });
    await page.waitForTimeout(150);
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => scroll.evaluate(node => node.scrollTop)).toBeGreaterThan(50);
    await expect(layer).toHaveAttribute('data-phase', 'open');
    const reviewTop = await scroll.evaluate(node => node.scrollTop);
    const key = await page.evaluate(() => history.state.key);
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(150, 360) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(205, 363) });
    await expect(layer).toHaveAttribute('data-phase', 'dragging');
    await page.waitForTimeout(180);
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(layer).toHaveAttribute('data-phase', 'open');
    expect(await layer.evaluate(node => Math.abs(node.getBoundingClientRect().left))).toBeLessThan(1);
    expect(await scroll.evaluate(node => node.scrollTop)).toBe(reviewTop);
    expect(await page.evaluate(() => history.state.key)).toBe(key);
    expect(await page.evaluate(() => scrollY)).toBe(270);
    // A tap remains a tap; it does not enter the horizontal pan path.
    await layer.getByRole('button', { name: 'Go back' }).tap();
    await checkRestored(page);
});

test('fast vertical reading with an initially diagonal thumb movement never navigates', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Real touch input uses the Chromium protocol.');
    await page.setViewportSize({ width: 440, height: 956 });
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { configurable: true, value: true }));
    await setup(page, 'dark', 'home', 6, true, true);
    const card = page.locator('[data-feed-card]').nth(3);
    const text = card.getByText('A quiet story with a final scene that stays with you.', { exact: false });
    await text.scrollIntoViewIfNeeded();
    const homeTop = await page.evaluate(() => scrollY);
    await text.tap();
    const layer = page.locator('[data-review-route-layer]');
    await expect(layer).toHaveAttribute('data-phase', 'open');
    const reviewKey = await page.evaluate(() => history.state.key);
    await page.evaluate(() => {
        const win = window as any;
        win.__gestureLog = [];
        win.__readingReview = document.querySelector('.review-detail-article');
        const go = history.go.bind(history);
        history.go = delta => { win.__gestureLog.push({ type: 'history.go', delta }); go(delta); };
        const scrollTo = window.scrollTo.bind(window);
        window.scrollTo = ((...args: any[]) => {
            win.__gestureLog.push({ type: 'scrollTo', args, path: location.pathname });
            (scrollTo as any)(...args);
        }) as typeof window.scrollTo;
        let start = { x: 0, y: 0 };
        window.addEventListener('touchstart', event => {
            start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
            win.__gestureLog.push({ type: 'start', ...start, path: location.pathname, scroll: scrollY });
        });
        window.addEventListener('touchmove', event => {
            win.__gestureLog.push({ type: 'move', dx: event.touches[0].clientX - start.x,
                dy: event.touches[0].clientY - start.y, prevented: event.defaultPrevented,
                phase: document.querySelector('[data-review-route-layer]')?.getAttribute('data-phase') });
        });
        window.addEventListener('touchend', () => win.__gestureLog.push({ type: 'end', path: location.pathname, scroll: scrollY }));
    });
    const input = await page.context().newCDPSession(page);
    const points = (x: number, y: number) => [{ x, y, id: 1, force: 1, radiusX: 20, radiusY: 16 }];
    // The first small thumb movement is ambiguous, not a deliberate horizontal
    // swipe. Subsequent movement is a fast, predominantly vertical reading fling.
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(150, 600) });
    for (const [x, y] of [[168, 584], [210, 450], [252, 330]]) {
        await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(x, y) });
    }
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(450);
    const evidence = await page.evaluate(() => ({
        log: (window as any).__gestureLog, path: location.pathname, key: history.state.key, homeTop: scrollY,
        feedMounts: (window as any).__feedMounts, feedUnmounts: (window as any).__feedUnmounts,
        sameReview: (window as any).__readingReview === document.querySelector('.review-detail-article'),
    }));
    await test.info().attach('vertical-gesture.json', { body: JSON.stringify(evidence, null, 2), contentType: 'application/json' });
    expect(evidence.path, JSON.stringify(evidence)).toContain('/review/');
    expect(evidence.key).toBe(reviewKey);
    expect(evidence.homeTop).toBe(homeTop);
    expect(evidence.sameReview).toBe(true);
    expect(evidence.log.filter((event: any) => event.type === 'history.go')).toEqual([]);
    expect(evidence.log.filter((event: any) => event.type === 'move').every((event: any) => !event.prevented)).toBe(true);
    await expect(layer).toHaveAttribute('data-phase', 'open');
    await expect.poll(() => layer.locator('.review-route-scroll').evaluate(node => node.scrollTop)).toBeGreaterThan(50);
});

test('a coalesced move already owned by native scrolling can never become swipe-back', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch events require a mobile browser.');
    await setup(page, 'dark', 'home', 1, true, true);
    const layer = await open(page);
    const key = await page.evaluate(() => history.state.key);
    await layer.evaluate(node => {
        const send = (type: string, x: number, y: number, cancelable: boolean) => {
            const touch = new Touch({ identifier: 1, target: node, clientX: x, clientY: y });
            node.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable,
                touches: type === 'touchend' ? [] : [touch], changedTouches: [touch] }));
        };
        send('touchstart', 150, 600, false);
        // A browser-owned pan can deliver a non-cancelable first/coalesced move.
        // Retire it; later distance or velocity must never resurrect navigation.
        send('touchmove', 210, 595, false);
        send('touchmove', 390, 590, true);
        send('touchend', 390, 590, true);
    });
    await page.waitForTimeout(450);
    await expect(layer).toHaveAttribute('data-phase', 'open');
    expect(await page.evaluate(() => history.state.key)).toBe(key);
    expect(await page.evaluate(() => scrollY)).toBe(270);
});

test('native Back takeover during an inside swipe never commits a second Back', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Real touch input uses the Chromium protocol.');
    await setup(page, 'dark', 'home', 1, true);
    const layer = await open(page);
    await page.evaluate(() => {
        const go = history.go.bind(history);
        (window as any).__reviewBackRequests = 0;
        history.go = delta => { if (delta === -1) (window as any).__reviewBackRequests++; go(delta); };
    });
    const input = await page.context().newCDPSession(page);
    const points = (x: number) => [{ x, y: 360, id: 1 }];
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(140) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(300) });
    await expect(layer).toHaveAttribute('data-phase', 'dragging');
    // Model the browser committing its history entry before the gesture's
    // trailing touch-end reaches Filmee. Only that native traversal is allowed.
    await page.evaluate(() => history.back());
    await page.waitForURL(url => url.pathname === '/home');
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await checkRestored(page);
    expect(await page.evaluate(() => (window as any).__reviewBackRequests)).toBe(0);
    expect(await page.evaluate(() => history.state.idx)).toBe(1);
    await page.goForward();
    await expect(layer).toHaveAttribute('data-phase', 'open');
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(140) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(300) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await page.goBack();
    await checkRestored(page);
    expect(await page.evaluate(() => history.state.idx)).toBe(1);
});

async function open(page: Page) {
    await page.locator('[data-feed-card]').getByText('A quiet story with a final scene that stays with you.', { exact: false }).click();
    const layer = page.locator('[data-review-route-layer]');
    await expect(layer.getByRole('region', { name: 'The Last Horizon film summary' })).toBeVisible();
    await expect(layer.getByText('Avery Stone', { exact: true })).toBeVisible();
    await expect(layer.getByRole('img', { name: '4.5 out of 5 stars' })).toBeVisible();
    await expect.poll(() => layer.evaluate(node => Math.abs(node.getBoundingClientRect().left))).toBeLessThan(1);
    await expect(layer).toHaveAttribute('data-phase', 'open');
    return layer;
}

async function checkRestored(page: Page, top = 270) {
    await expect(page.locator('[data-review-route-layer]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Filter: For you' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Saved: yes' })).toBeVisible();
    expect(await page.evaluate(() => {
        const win = window as any;
        return {scroll: window.scrollY, expectedScroll: win.__scroll, mounts: win.__feedMounts,
            unmounts: win.__feedUnmounts || 0, sameFeed: win.__feed === document.querySelector('[data-test-feed]'),
            sameNav: win.__nav === document.querySelector('nav[aria-label="Primary navigation"]'),
            sameImage: win.__image === document.querySelector('[alt="Loaded film 0"]'), reads: win.__primaryReads || 0};
    })).toMatchObject({scroll: top, expectedScroll: top, mounts: 1, unmounts: 0, sameFeed: true, sameNav: true, sameImage: true});
}

test('standalone swipe Back keeps review four even when browser cleanup arrives after 300ms', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Actual touch input uses the Chromium protocol.');
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    });
    await setup(page, 'dark', 'home', 6);
    const fourth = page.locator('[data-feed-card]').nth(3);
    const text = fourth.getByText('A quiet story with a final scene that stays with you.', { exact: false });
    await text.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => { (window as any).__scroll = scrollY; return scrollY; });
    expect(before).toBeGreaterThan(500);
    const input = await page.context().newCDPSession(page);
    for (let index = 0; index < 3; index++) {
        await text.click();
        const layer = page.locator('[data-review-route-layer]');
        await expect(layer).toHaveAttribute('data-phase', 'open');
        const points = (x: number) => [{ x, y: 300, id: 1 }];
        await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(150) });
        await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(380) });
        await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await checkRestored(page, before);
        // OS history/viewport cleanup has no guaranteed relationship to our animation timer.
        // Reproduce its late reset after the old 300ms protection has expired.
        await page.waitForTimeout(550);
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(before);
        await checkRestored(page, before);
    }
});

test('a new vertical gesture releases the returned feed and active Home stays a no-op', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Actual touch input uses the Chromium protocol.');
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    });
    await setup(page, 'dark', 'home', 6, true);
    const text = page.locator('[data-feed-card]').nth(3).getByText('A quiet story with a final scene that stays with you.', { exact: false });
    await text.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    await text.click();
    const layer = page.locator('[data-review-route-layer]');
    await expect(layer).toHaveAttribute('data-phase', 'open');
    await layer.getByRole('button', { name: 'Go back' }).click();
    await expect(layer).toHaveCount(0);
    const input = await page.context().newCDPSession(page);
    const points = (y: number) => [{ x: 180, y, id: 1 }];
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(600) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(450) });
    await page.waitForTimeout(80);
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(400) });
    await page.waitForTimeout(120);
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 50);
    await page.waitForTimeout(550);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(before + 50);
    await text.click();
    await expect(layer).toHaveAttribute('data-phase', 'open');
    await layer.getByRole('button', { name: 'Go back' }).click();
    await expect(layer).toHaveCount(0);
    const returned = await page.evaluate(() => ({top: scrollY, key: history.state.key}));
    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await page.waitForTimeout(550);
    expect(await page.evaluate(() => ({top: scrollY, key: history.state.key}))).toEqual(returned);
    expect(await page.evaluate(() => (window as any).__feedMounts)).toBe(1);
});

for (const width of [360, 393, 430]) for (const theme of ['dark', 'light']) {
    test(`review open/back has continuous coverage and retains the exact feed (${theme}, ${width}px)`, async ({ page }) => {
        await page.setViewportSize({width, height: 852});
        await setup(page, theme);
        for (let index = 0; index < 3; index++) {
            const layer = await open(page);
            await layer.getByRole('button', { name: 'Go back' }).click();
            await checkRestored(page);
        }
        const frames = await page.evaluate(() => (window as any).__frames);
        await test.info().attach('frame-coverage.json', {body: JSON.stringify(frames, null, 2), contentType: 'application/json'});
        expect(frames.length).toBeGreaterThan(15);
        const badFrames = frames.filter((frame: any) => !frame.continuous || !frame.feedConnected || !frame.detailReady || frame.articleOpacity !== '1' || Math.abs(frame.headerTop - frame.baseHeaderTop) > 1);
        expect(badFrames.length, 'Every frame retains opaque review/feed coverage and the original sticky header position').toBe(0);
        expect(frames.some((frame: any) => frame.layerLeft > 2 && frame.layerLeft < 300 && Math.abs(frame.feedLeft - frame.baseFeedLeft) < 1)).toBe(true);
    });
}

test('browser Back/Forward and interrupted opening keep the original route alive', async ({ page }) => {
    await setup(page);
    await open(page);
    await page.goBack();
    await checkRestored(page);
    await page.goForward();
    await expect(page.locator('[data-review-route-layer]')).toBeVisible();
    await page.goBack();
    await checkRestored(page);
    await page.locator('[data-feed-card]').getByText('A quiet story with a final scene that stays with you.', { exact: false }).click();
    await expect(page).toHaveURL(/\/review\//);
    await page.goBack();
    await checkRestored(page);
});

test('reduced motion retains the same content without animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await setup(page);
    const layer = await open(page);
    await layer.getByRole('button', { name: 'Go back' }).click();
    await checkRestored(page);
});

test('late browser gesture scroll cleanup cannot overwrite the retained feed, but a new vertical scroll can', async ({page}) => {
    await setup(page);
    await open(page);
    await page.evaluate(() => {
        const check = () => {
            if (document.querySelector('[data-review-route-layer]')) {requestAnimationFrame(check); return;}
            // Model the browser restoring its own position after the POP paint.
            requestAnimationFrame(() => window.scrollTo({top: 0, behavior: 'instant'}));
        };
        requestAnimationFrame(check);
    });
    await page.goBack();
    await checkRestored(page);
    await page.waitForTimeout(350);
    await checkRestored(page);
    await open(page);
    await page.goBack();
    await checkRestored(page);
    await page.evaluate(() => {window.dispatchEvent(new WheelEvent('wheel')); window.scrollTo({top: 350,behavior:'instant'});});
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => scrollY)).toBe(350);
});

test('middle swipe directly controls both screens, cancels, then completes Back', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Real touch events use the Chromium input protocol.');
    await setup(page);
    const layer = await open(page);
    await layer.locator('.review-route-scroll').evaluate(node => { node.scrollTop = 180; });
    const reviewScroll = await layer.locator('.review-route-scroll').evaluate(node => node.scrollTop);
    expect(reviewScroll).toBeGreaterThan(0);
    const input = await page.context().newCDPSession(page);
    const width = page.viewportSize()!.width;
    const touch = (x: number) => [{ x, y: 300, id: 1 }];
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch(150) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch(210) });
    await expect.poll(() => layer.evaluate(node => node.getBoundingClientRect().left)).toBeGreaterThan(45);
    const feedLeft = await page.locator('[data-test-feed]').evaluate(node => node.getBoundingClientRect().left);
    expect(feedLeft).toBeCloseTo(0, 0);
    const remaining = 1 - 60 / width;
    expect(Number(await page.locator('[data-review-depth]').evaluate(node => getComputedStyle(node).opacity))).toBeCloseTo(remaining * 0.075, 2);
    expect(Number(await page.locator('[data-review-shadow]').evaluate(node => getComputedStyle(node).opacity))).toBeCloseTo(remaining, 2);
    expect(await layer.locator('.review-route-scroll').evaluate(node => node.scrollTop)).toBe(reviewScroll);
    // Slow, short drag cancels instead of changing history.
    await page.waitForTimeout(180);
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => layer.evaluate(node => Math.abs(node.getBoundingClientRect().left))).toBeLessThan(1);
    await expect(layer).toHaveAttribute('data-phase', 'open');
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch(150) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch(width * 0.95) });
    await page.screenshot({path: `/tmp/review-swipe-${test.info().project.name}.png`});
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await checkRestored(page);
});

for (const variant of ['home', 'default']) {
    test(`review text opens immediately while double-tap liking stays on artwork (${variant})`, async ({page}) => {
        await setup(page, 'dark', variant);
        const card = page.locator('[data-feed-card]');
        await card.getByRole('button',{name:'Open The Last Horizon',exact:true}).dblclick({delay:80});
        await expect(card.getByRole('button',{name:'Unlike. 13 likes'})).toBeVisible();
        await expect(page.locator('[data-review-route-layer]')).toHaveCount(0);
        await page.evaluate(() => scrollTo({top:270,behavior:'instant'}));
        await card.getByText('A quiet story with a final scene that stays with you.',{exact:false}).click();
        const layer = page.locator('[data-review-route-layer]');
        await expect(layer).toHaveAttribute('data-phase','open');
        await layer.getByRole('button',{name:'Go back'}).click();
        await checkRestored(page);
    });

    test(`review touch-down acknowledges the finger before navigation and releases into the push (${variant})`, async ({page, isMobile, browserName}) => {
        test.skip(!isMobile || browserName !== 'chromium', 'Actual touch-down/release uses the Chromium input protocol.');
        await setup(page, 'dark', variant);
        const card = page.locator('[data-feed-card]');
        const text = card.getByText('A quiet story with a final scene that stays with you.', {exact:false});
        await text.scrollIntoViewIfNeeded();
        const box = (await text.boundingBox())!;
        const input = await page.context().newCDPSession(page);
        const points = [{x: box.x + box.width / 2, y: box.y + 8, id: 1}];
        await page.evaluate(() => {
            (window as any).__vibrations = 0;
            navigator.vibrate = () => { (window as any).__vibrations++; return true; };
            (window as any).__pressScroll = scrollY;
        });
        await input.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:points});
        await expect(card).toHaveAttribute('data-review-pressed','true');
        await page.waitForTimeout(90);
        const pressed = await card.evaluate(node => ({scale: new DOMMatrixReadOnly(getComputedStyle(node).transform).a, tint: Number(getComputedStyle(node,'::after').opacity)}));
        expect(pressed.scale).toBeCloseTo(0.988,3);
        expect(pressed.tint).toBeCloseTo(0.025,3);
        await expect(page.locator('[data-review-route-layer]')).toHaveCount(0);
        await input.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
        const layer = page.locator('[data-review-route-layer]');
        await expect(layer.getByText('Avery Stone',{exact:true})).toBeVisible();
        await expect(layer).toHaveAttribute('data-phase','open');
        await expect(card).not.toHaveAttribute('data-review-pressed','true');
        expect(await page.evaluate(() => (window as any).__vibrations)).toBe(0);
        await layer.getByRole('button',{name:'Go back'}).click();
        await expect(layer).toHaveCount(0);
        expect(await page.evaluate(() => scrollY)).toBe(await page.evaluate(() => (window as any).__pressScroll));
    });
}

test('review push and Back use a restrained 14px compositor transition with a stationary feed', async ({page}) => {
    await page.setViewportSize({width:393,height:852});
    await setup(page);
    const layer = await open(page);
    await layer.getByRole('button',{name:'Go back'}).click();
    await checkRestored(page);
    const frames = await page.evaluate(() => (window as any).__frames);
    await test.info().attach('physical-motion-frames.json',{body:JSON.stringify(frames,null,2),contentType:'application/json'});
    const incoming = frames.filter((frame:any) => frame.phase === 'opening');
    const outgoing = frames.filter((frame:any) => frame.phase === 'closing');
    const settled = frames.find((frame:any) => frame.phase === 'open');
    const returned = frames.find((frame:any) => frame.time > outgoing[0]?.time && !frame.phase);
    expect(incoming.length).toBeGreaterThan(4);
    expect(outgoing.length).toBeGreaterThan(4);
    expect(incoming[0].layerLeft).toBeLessThanOrEqual(14.5);
    expect(incoming[0].layerLeft).toBeGreaterThan(0);
    for (const sequence of [incoming,outgoing]) {
        for (let index=0;index<sequence.length;index++) {
            const frame = sequence[index];
            expect(frame.layerLeft).toBeGreaterThanOrEqual(-0.5);
            expect(frame.layerLeft).toBeLessThanOrEqual(14.5);
            expect(frame.dim).toBeGreaterThanOrEqual(0);
            expect(frame.dim).toBeLessThanOrEqual(0.075);
            if (index>0) {
                const previous = sequence[index-1];
                expect((frame.layerLeft - previous.layerLeft) * (sequence === incoming ? -1 : 1)).toBeGreaterThanOrEqual(-0.5);
                if (frame.time - previous.time < 25) expect(Math.abs(frame.layerLeft - previous.layerLeft)).toBeLessThan(393 * 0.3);
            }
        }
        expect(sequence.some((frame:any) => frame.layerLeft > 0.1 && frame.layerLeft < 13.9)).toBe(true);
    }
    for (const duration of [settled.time - incoming[0].time, returned.time - outgoing[0].time]) {
        expect(duration).toBeGreaterThanOrEqual(150);
        expect(duration).toBeLessThan(320);
    }
});

test('scrolling cancels the card press and review action controls retain their behavior', async ({page,isMobile,browserName}) => {
    test.skip(!isMobile || browserName !== 'chromium','Actual scrolling uses the Chromium input protocol.');
    await setup(page);
    const card = page.locator('[data-feed-card]');
    const text = card.getByText('A quiet story with a final scene that stays with you.',{exact:false});
    await text.scrollIntoViewIfNeeded();
    const box = (await text.boundingBox())!;
    const input = await page.context().newCDPSession(page);
    const points = (y:number) => [{x:box.x+box.width/2,y,id:1}];
    await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(box.y+15)});
    await expect(card).toHaveAttribute('data-review-pressed','true');
    await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(box.y-45)});
    await expect(card).not.toHaveAttribute('data-review-pressed','true');
    await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect(page.locator('[data-review-route-layer]')).toHaveCount(0);
    await card.getByRole('button',{name:'Like. 12 likes'}).tap();
    await expect(card.getByRole('button',{name:'Unlike. 13 likes'})).toBeVisible();
    expect(await page.evaluate(() => (window as any).__likes)).toBe(1);
    await expect(page.locator('[data-review-route-layer]')).toHaveCount(0);
    await expect(card).not.toHaveAttribute('data-review-pressed','true');
});

test('cancelled and multi-touch swipes settle back; a short fast flick completes without overshoot', async ({page,isMobile,browserName}) => {
    test.skip(!isMobile || browserName !== 'chromium','Actual gesture velocity uses the Chromium input protocol.');
    await setup(page);
    const layer = await open(page);
    const input = await page.context().newCDPSession(page);
    const point = (x:number,id=1) => ({x,y:300,id});
    await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(150)]});
    await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(230)]});
    await expect(layer).toHaveAttribute('data-phase','dragging');
    await input.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    await expect(layer).toHaveAttribute('data-phase','open');
    expect(await layer.evaluate(node => Math.abs(node.getBoundingClientRect().left))).toBeLessThan(0.5);

    await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(150)]});
    await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(220)]});
    await expect(layer).toHaveAttribute('data-phase','dragging');
    await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(220),point(260,2)]});
    await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(221),point(261,2)]});
    await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect(layer).toHaveAttribute('data-phase','open');
    expect(await layer.evaluate(node => Math.abs(node.getBoundingClientRect().left))).toBeLessThan(0.5);

    await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(150)]});
    await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(225)]});
    await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await checkRestored(page);
    const frames = await page.evaluate(() => (window as any).__frames);
    const width = page.viewportSize()!.width;
    expect(frames.every((frame:any) => !frame.phase || frame.layerLeft >= -0.5 && frame.layerLeft <= width + 0.5)).toBe(true);
});

for (const origin of ['/home', '/popular', '/notifications', '/profile']) {
    test(`middle review Back returns to the same post on ${origin}, and left swipe reopens the exact review`, async ({ page, isMobile, browserName }) => {
        await setup(page, 'dark', 'home', 6, false, false, origin);
        const text = page.locator('[data-feed-card]').nth(3).getByText('A quiet story with a final scene that stays with you.', { exact: false });
        // Scrolling to the selected post is new reading intent, so retire the
        // fixture's initial restoration before positioning the fourth card.
        await page.evaluate(() => window.dispatchEvent(new WheelEvent('wheel')));
        await text.scrollIntoViewIfNeeded();
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        const before = await page.evaluate(() => ({ key: history.state.key, top: scrollY }));
        if (browserName === 'webkit') await text.evaluate(node => (node as HTMLElement).click());
        else if (isMobile) await text.tap();
        else await text.click();
        const layer = page.locator('[data-review-route-layer]');
        await expect(layer).toHaveAttribute('data-phase', 'open');
        const reviewKey = await page.evaluate(() => history.state.key);
        // The left quarter stays blocked even when the finger travels across the screen.
        for (const [start, delta] of [[0.01, 0.6], [0.2, 0.6]]) {
            expect(await navigationSwipe(page, start, delta)).toBe(true);
            await expect(layer).toHaveAttribute('data-phase', 'open');
            expect(await page.evaluate(() => history.state.key)).toBe(reviewKey);
        }
        for (const height of [0.08, 0.5, 0.9]) {
            await navigationSwipe(page, 0.5, 0.42, height);
            await expect(layer).toHaveCount(0);
            await expect.poll(() => page.evaluate(() => ({ path: location.pathname, key: history.state.key, top: scrollY })))
                .toEqual({ path: origin, key: before.key, top: before.top });
            expect(await page.evaluate(() => (window as any).__feed === document.querySelector('[data-test-feed]'))).toBe(true);
            await navigationSwipe(page, 0.95, -0.6, height);
            await expect(layer).toHaveAttribute('data-phase', 'open');
            expect(await page.evaluate(() => history.state.key)).toBe(reviewKey);
            await expect(layer.getByText('The Last Horizon', { exact: true })).toBeVisible();
        }
        await layer.getByRole('button', { name: 'Go back' }).click();
        await expect(layer).toHaveCount(0);
        expect(await page.evaluate(() => ({ mounts: (window as any).__feedMounts, reads: (window as any).__primaryReads || 0 })))
            .toEqual({ mounts: 1, reads: 1 });
        // Choosing another root tab ends this review's forward-swipe shortcut.
        await navigationSwipe(page, 0.5, 0.42);
        const tabs = ['/home', '/popular', '/notifications', '/profile'];
        const previousTab = tabs[(tabs.indexOf(origin) + tabs.length - 1) % tabs.length];
        await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', previousTab);
        await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
        await navigationSwipe(page, 0.5, -0.42);
        await expect(page).toHaveURL(new RegExp(`${origin}$`));
        await expect(layer).toHaveCount(0);
    });
}

test('a fresh tab drag after reopening a review starts at the finger instead of an old completed slide', async ({page}) => {
    await setup(page,'dark','home',1,true);
    const settled = async (path: string) => {
        await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route',path);
        await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition','settled');
    };
    await navigationSwipe(page,0.95,-0.6); await settled('/popular');
    await navigationSwipe(page,0.5,0.42); await settled('/home');
    const text = page.locator('[data-route-path="/home"] [data-feed-card]').getByText('A quiet story with a final scene that stays with you.',{exact:false});
    await text.evaluate(node => (node as HTMLElement).click());
    const layer = page.locator('[data-review-route-layer]');
    await expect(layer).toHaveAttribute('data-phase','open');
    await layer.getByRole('button',{name:'Go back'}).click(); await expect(layer).toHaveCount(0);
    await navigationSwipe(page,0.95,-0.6); await expect(layer).toHaveAttribute('data-phase','open');
    await layer.getByRole('button',{name:'Go back'}).click(); await expect(layer).toHaveCount(0);
    const originLeft = await page.locator('[data-route-path="/home"]').evaluate(node => node.getBoundingClientRect().left);
    const source = await page.evaluate(() => ({top:scrollY,key:history.state.key}));
    await page.evaluate(() => {
        const target = document.querySelector('[data-app-route-viewport]')!;
        for (const [type,x] of [['touchstart',0.5],['touchmove',0.7]] as const) {
            const point = {identifier:1,target,clientX:innerWidth*x,clientY:300};
            const event = new Event(type,{bubbles:true,cancelable:true});
            Object.defineProperties(event,{touches:{value:[point]},changedTouches:{value:[point]}});
            target.dispatchEvent(event);
        }
    });
    await expect.poll(() => page.locator('[data-route-path="/home"]').evaluate(node => node.getBoundingClientRect().left)).toBeCloseTo(originLeft + page.viewportSize()!.width*0.2,0);
    await page.evaluate(() => window.dispatchEvent(new Event('touchcancel')));
    await settled('/home');
    await expect.poll(() => page.evaluate(() => ({top:scrollY,key:history.state.key}))).toEqual(source);
});
