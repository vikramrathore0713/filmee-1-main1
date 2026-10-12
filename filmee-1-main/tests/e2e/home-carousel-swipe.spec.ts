import { expect, test, type Page } from '@playwright/test';
import { animationFrames, carouselTouch, swipeFilm } from './helpers/carousel-gesture';

const fixture = '/tests/e2e/fixtures/home-now-compact.html?scroll';
const active = (page: Page) => page.locator('.filmstrip-slide[aria-hidden="false"]');
async function settled(page: Page, title?: string) {
    if (title) await expect(active(page)).toHaveAttribute('aria-label', `Open ${title}`);
    await expect.poll(async () => {
        const card = await active(page).boundingBox();
        const viewport = await page.locator('.filmstrip-carousel').boundingBox();
        return card && viewport ? Math.abs(card.x - viewport.x) : Infinity;
    }).toBeLessThan(1);
    await expect(page.getByRole('heading', { name: 'Film detail' })).toHaveCount(0);
}

test('finger tracking has no React commits or geometry reads in continuous movement', async ({ page, browserName }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(fixture + '&stableArtwork');
    const touch = await carouselTouch(page, browserName);
    const box = (await page.locator('.filmstrip-carousel').boundingBox())!;
    const x = box.x + box.width * 0.8, y = box.y + box.height / 2;
    await touch.send('touchStart', x, y);
    await animationFrames(page, 3);
    await page.evaluate(() => {
        const metrics = (window as any).__carouselMetrics;
        metrics.commits = 0;
        metrics.geometryReads = 0;
        const measure = Element.prototype.getBoundingClientRect;
        Element.prototype.getBoundingClientRect = function () { metrics.geometryReads++; return measure.call(this); };
        for (const name of ['offsetWidth', 'offsetHeight', 'offsetLeft', 'offsetTop']) {
            const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)!;
            Object.defineProperty(HTMLElement.prototype, name, { ...original, get() { metrics.geometryReads++; return original.get!.call(this); } });
        }
    });
    for (let step = 1; step <= 32; step++) {
        await touch.send('touchMove', x - box.width * 0.3 * step / 32, y);
        await animationFrames(page);
    }
    await animationFrames(page, 4);
    const metrics = await page.evaluate(() => ({ ...(window as any).__carouselMetrics }));
    expect(metrics.commits).toBe(0);
    expect(metrics.geometryReads).toBe(0);
    const card = await active(page).boundingBox();
    expect(card!.x).toBeCloseTo(box.x - box.width * 0.3, 0);
    await info.attach('continuous-drag-metrics', { body: JSON.stringify({ ...metrics, moves: 32, browserName }), contentType: 'application/json' });
    await touch.send('touchEnd', x - box.width * 0.3, y);
    await settled(page);
});

test('seamless wrapping works both ways without duplicated cards or accidental navigation', async ({ page, browserName }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(fixture);
    await expect(page.locator('.filmstrip-slide')).toHaveCount(6);
    await swipeFilm(page, browserName, 'right');
    await settled(page, 'Other Mommy');
    await swipeFilm(page, browserName, 'left');
    await settled(page, 'Drishyam: The Conclusion');
    await swipeFilm(page, browserName, 'left');
    await settled(page, 'Jenny');
    await swipeFilm(page, browserName, 'right');
    await settled(page, 'Drishyam: The Conclusion');
    await expect(page.locator('.filmstrip-carousel')).toHaveAttribute('data-autoplay', 'paused');
});

test('slow partial drags return to the same card instead of advancing at a fixed pixel threshold', async ({ page, browserName }) => {
    await page.goto(fixture);
    const touch = await carouselTouch(page, browserName);
    const box = (await page.locator('.filmstrip-carousel').boundingBox())!;
    const x = box.x + box.width * 0.8, y = box.y + box.height / 2;
    await touch.send('touchStart', x, y);
    for (let step = 1; step <= 16; step++) {
        await touch.send('touchMove', x - 60 * step / 16, y);
        await animationFrames(page, 2);
    }
    await animationFrames(page, 16);
    await touch.send('touchEnd', x - 60, y);
    await settled(page, 'Drishyam: The Conclusion');
});

test('reversing direction inside a gesture follows the finger and settles without double snapping', async ({ page, browserName }) => {
    await page.goto(fixture);
    const touch = await carouselTouch(page, browserName);
    const box = (await page.locator('.filmstrip-carousel').boundingBox())!;
    const x = box.x + box.width * 0.8, y = box.y + box.height / 2;
    await touch.send('touchStart', x, y);
    for (const delta of [20, 50, 90, 130, 90, 50, 20]) {
        await touch.send('touchMove', x - delta, y);
        await animationFrames(page, 3);
    }
    await animationFrames(page, 16);
    await touch.send('touchEnd', x - 20, y);
    await settled(page, 'Drishyam: The Conclusion');
    await swipeFilm(page, browserName, 'right');
    await settled(page, 'Other Mommy');
});

for (const standalone of [false, true]) {
    test(`rapid interrupted and alternating gestures stay tappable (${standalone ? 'standalone flag' : 'browser flag'})`, async ({ page, browserName }) => {
        await page.addInitScript(value => Object.defineProperty(navigator, 'standalone', { value, configurable: true }), standalone);
        await page.goto(fixture);
        for (let index = 0; index < 16; index++) await swipeFilm(page, browserName, index % 2 ? 'right' : 'left', 3);
        await settled(page);
        await expect(page.locator('.filmstrip-carousel')).toHaveAttribute('data-autoplay', 'paused');
        await active(page).click();
        await expect(page.getByRole('heading', { name: 'Film detail' })).toBeVisible();
    });
}

test('artwork loading or failing during a drag cannot change dimensions or strand the next gesture', async ({ page, browserName }) => {
    let resolve!: () => void;
    const ready = new Promise<void>(done => { resolve = done; });
    await page.route(url => url.pathname === '/delayed-carousel-poster.svg', async route => {
        await ready;
        await route.fulfill({ status: 404, body: '' });
    });
    await page.goto(fixture + '&failArtwork&poster=/delayed-carousel-poster.svg', { waitUntil: 'domcontentloaded' });
    const viewport = page.locator('.filmstrip-carousel');
    const before = await viewport.boundingBox();
    const touch = await carouselTouch(page, browserName);
    const poster = (await page.locator('.filmstrip-slide').first().locator('.filmstrip-poster').boundingBox())!;
    const x = poster.x + poster.width / 2, y = poster.y + poster.height / 2;
    await touch.send('touchStart', x, y);
    await touch.send('touchMove', x + before!.width * 0.3, y);
    resolve();
    await expect(page.locator('.filmstrip-slide').first().locator('.filmstrip-poster svg')).toBeAttached();
    await touch.send('touchMove', x + before!.width * 0.6, y);
    await touch.send('touchEnd', x + before!.width * 0.6, y);
    await settled(page, 'Other Mommy');
    expect(await viewport.boundingBox()).toEqual(before);
    await swipeFilm(page, browserName, 'left');
    await settled(page, 'Drishyam: The Conclusion');
});

test('live review metadata preserves the selected film and scroll position', async ({ page, browserName }) => {
    await page.goto(fixture);
    await swipeFilm(page, browserName, 'left');
    await settled(page, 'Jenny');
    const position = await page.locator('.filmstrip-track').getAttribute('style');
    await page.evaluate(() => (window as any).__refreshTrending());
    await expect(page.locator('.filmstrip-slide').first()).toContainText('4 Filmee reviews');
    await settled(page, 'Jenny');
    expect(await page.locator('.filmstrip-track').getAttribute('style')).toBe(position);
    await page.evaluate(() => (window as any).__setTrendingLoading(true));
    await expect(page.getByRole('status', { name: 'Loading trending movies' })).toHaveCount(0);
    await settled(page, 'Jenny');
    await page.evaluate(() => (window as any).__setTrendingLoading(false));
    await settled(page, 'Jenny');
    expect(await page.locator('.filmstrip-track').getAttribute('style')).toBe(position);
});

test('autoplay advances idle cards and never overrides a user selection or resumes after a gesture', async ({ page, browserName }) => {
    await page.clock.install();
    await page.goto(fixture);
    await expect(page.locator('.filmstrip-carousel')).toHaveAttribute('data-autoplay', 'running');
    await page.clock.runFor(5000);
    await settled(page, 'Jenny');
    await swipeFilm(page, browserName, 'left');
    await settled(page, 'An extraordinarily long film title that spans many words');
    await page.clock.fastForward(20000);
    await expect(page.locator('.filmstrip-carousel')).toHaveAttribute('data-autoplay', 'paused');
    await settled(page, 'An extraordinarily long film title that spans many words');
});

test('reduced motion disables autoplay and keyboard paging has no animated intermediate position', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(fixture);
    await active(page).focus();
    await page.keyboard.press('ArrowRight');
    await settled(page, 'Jenny');
    await expect(page.locator('.filmstrip-carousel')).toHaveAttribute('data-autoplay', 'paused');
    await expect(active(page)).toBeFocused();
});

test('vertical touch over the strip scrolls the feed without changing the movie', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Native touch scrolling uses Chromium CDP; physical iOS needs device access.');
    await page.goto(fixture);
    const touch = await carouselTouch(page, browserName);
    const box = (await page.locator('.filmstrip-carousel').boundingBox())!;
    const x = box.x + box.width * 0.5, y = box.y + box.height * 0.8;
    await touch.send('touchStart', x, y);
    for (const delta of [15, 30, 50, 80]) {
        await touch.send('touchMove', x + 2, y - delta);
        await animationFrames(page);
    }
    await touch.send('touchEnd', x + 2, y - 80);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(20);
    await expect(active(page)).toHaveAttribute('aria-label', 'Open Drishyam: The Conclusion');
    await expect(page.getByRole('heading', { name: 'Film detail' })).toHaveCount(0);
});

test('actual Home carousel owns its gesture instead of triggering the app navigation swipe', async ({ page, browserName }) => {
    const account = { id: 'carousel-member', username: 'filmfan', displayName: 'Film fan', isProfileSetup: true, lastHomeOpenedAt: new Date().toISOString(), profileImageUrl: '/filmee-mark.svg' };
    await page.addInitScript(() => localStorage.setItem('filmee:pwa-install-help-acknowledged:carousel-member', 'true'));
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { results: [], total_pages: 1 } }));
    await page.route('**/utils/pwaInstallEnvironment.ts*', route => route.fulfill({ contentType: 'application/javascript', body: 'export const getInstallIssue = () => null;' }));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `const account = ${JSON.stringify(account)}; export const authSessionService = { getCachedUser: () => account, subscribe: callback => { callback(account); return () => {}; } };` }));
    await page.route('**/services/trendingMovieService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `const films = [{ id: '42', title: 'Home first film', year: 2026, poster: '/filmee-mark.svg', rating: 8 }, { id: '43', title: 'Home second film', year: 2026, poster: '/filmee-mark.svg', rating: 7 }]; export const readTrendingMoviesCache = () => films; export const fetchTrendingMovies = async () => films;` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `export const DEFAULT_AVATAR = '/filmee-mark.svg'; export const TMDB_API = '/api/tmdb'; export const TMDB_IMAGE_BASE = '/images'; export const TMDB_BACKDROP_BASE = '/images'; const account = ${JSON.stringify(account)}; export const mockDb = { currentUser: account, getMe: async () => account, updateUser: async () => {}, getUserMovies: async () => [], subscribeToUnreadNotificationCount: (_id, callback) => { callback(0); return () => {}; }, subscribeToDialogs: callback => { callback([]); return () => {}; }, subscribeToReviews: callback => { callback([]); return () => {}; }, getBadgeEligibleReviewCounts: async () => ({}) };` }));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/tests/e2e/fixtures/home-review-share.html');
    // Match the app's document-level artwork press feedback as well as Layout's real swipe owner.
    await page.evaluate(async () => {
        const { installPosterPressFeedback } = await import('/utils/posterPressFeedback.ts');
        installPosterPressFeedback(document);
    });
    await expect(page.getByRole('button', { name: 'Open Home first film' })).toBeVisible();
    await swipeFilm(page, browserName, 'left');
    await expect(page.getByRole('button', { name: 'Open Home second film' })).toBeVisible();
    await expect(page).toHaveURL(/\/home$/);
    await swipeFilm(page, browserName, 'right');
    await expect(page.getByRole('button', { name: 'Open Home first film' })).toBeVisible();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('heading', { name: 'From your community' })).toBeVisible();
});
