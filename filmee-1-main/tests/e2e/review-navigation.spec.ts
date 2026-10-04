import { expect, test, type Page } from '@playwright/test';

async function setup(page: Page, theme = 'dark') {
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
        };
    ` }));
    await page.goto(`/tests/e2e/fixtures/review-navigation.html?theme=${theme}`);
    await expect(page.locator('[data-test-feed]')).toBeVisible();
    await page.getByRole('button', { name: 'Filter: Following' }).click();
    await page.getByRole('button', { name: 'Saved: no' }).click();
    await page.evaluate(() => {
        window.scrollTo({ top: 270, behavior: 'instant' });
        const win = window as any;
        win.__feed = document.querySelector('[data-test-feed]');
        win.__nav = document.querySelector('nav[aria-label="Primary navigation"]');
        win.__image = document.querySelector('[alt="Loaded film 0"]');
        win.__scroll = window.scrollY;
        win.__feedLeft = win.__feed.getBoundingClientRect().left;
        win.__headerTop = win.__feed.querySelector('header').getBoundingClientRect().top;
        win.__frames = [];
        const sample = () => {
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
            win.__frames.push({continuous, feedConnected: feed.isConnected,
                detailReady: !layer || Boolean(article), articleOpacity: article ? getComputedStyle(article).opacity : '1',
                layerLeft: layer?.getBoundingClientRect().left, feedLeft: feed.getBoundingClientRect().left, baseFeedLeft: win.__feedLeft, headerTop: feed.querySelector('header').getBoundingClientRect().top, baseHeaderTop: win.__headerTop});
            requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
    });
}

async function open(page: Page) {
    await page.locator('[data-feed-card]').getByText('A quiet story with a final scene that stays with you.', { exact: false }).click();
    const layer = page.locator('[data-review-route-layer]');
    await expect(layer.getByRole('region', { name: 'The Last Horizon film summary' })).toBeVisible();
    await expect(layer.getByText('Avery Stone', { exact: true })).toBeVisible();
    await expect(layer.getByRole('img', { name: '4.5 out of 5 stars' })).toBeVisible();
    await expect.poll(() => layer.evaluate(node => Math.abs(node.getBoundingClientRect().left))).toBeLessThan(1);
    return layer;
}

async function checkRestored(page: Page) {
    await expect(page.locator('[data-review-route-layer]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Filter: For you' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Saved: yes' })).toBeVisible();
    expect(await page.evaluate(() => {
        const win = window as any;
        return {scroll: window.scrollY, expectedScroll: win.__scroll, mounts: win.__feedMounts,
            unmounts: win.__feedUnmounts || 0, sameFeed: win.__feed === document.querySelector('[data-test-feed]'),
            sameNav: win.__nav === document.querySelector('nav[aria-label="Primary navigation"]'),
            sameImage: win.__image === document.querySelector('[alt="Loaded film 0"]'), reads: win.__primaryReads || 0};
    })).toMatchObject({scroll: 270, expectedScroll: 270, mounts: 1, unmounts: 0, sameFeed: true, sameNav: true, sameImage: true, reads: 0});
}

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
        expect(frames.some((frame: any) => frame.layerLeft > 2 && frame.layerLeft < 300 && frame.feedLeft < frame.baseFeedLeft - 2)).toBe(true);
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

test('edge swipe directly controls both screens, cancels, then completes Back', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Real touch events use the Chromium input protocol.');
    await setup(page);
    const layer = await open(page);
    await layer.locator('.review-route-scroll').evaluate(node => { node.scrollTop = 180; });
    const reviewScroll = await layer.locator('.review-route-scroll').evaluate(node => node.scrollTop);
    expect(reviewScroll).toBeGreaterThan(0);
    const input = await page.context().newCDPSession(page);
    const width = page.viewportSize()!.width;
    const touch = (x: number) => [{ x, y: 300, id: 1 }];
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch(10) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch(70) });
    await expect.poll(() => layer.evaluate(node => node.getBoundingClientRect().left)).toBeGreaterThan(45);
    const feedLeft = await page.locator('[data-test-feed]').evaluate(node => node.getBoundingClientRect().left);
    expect(feedLeft).toBeCloseTo(-0.24 * (width - 60), 0);
    expect(await layer.locator('.review-route-scroll').evaluate(node => node.scrollTop)).toBe(reviewScroll);
    // Slow, short drag cancels instead of changing history.
    await page.waitForTimeout(180);
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => layer.evaluate(node => Math.abs(node.getBoundingClientRect().left))).toBeLessThan(1);
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch(10) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch(width * 0.5) });
    await page.screenshot({path: `/tmp/review-swipe-${test.info().project.name}.png`});
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await checkRestored(page);
});
