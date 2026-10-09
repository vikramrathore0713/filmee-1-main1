import { expect, test, type Page, type CDPSession } from '@playwright/test';

async function touchStart(page: Page, client: CDPSession, fraction: number) {
    const box = (await page.getByRole('region', { name: 'Trending movies' }).boundingBox())!;
    const y = box.y + box.height / 2;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width * fraction, y }] });
    return { box, y };
}
async function swipe(page: Page, client: CDPSession, direction: 'left' | 'right') {
    const { box, y } = await touchStart(page, client, direction === 'left' ? 0.8 : 0.2);
    for (const fraction of direction === 'left' ? [0.65, 0.5, 0.35, 0.2] : [0.35, 0.5, 0.65, 0.8]) {
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.width * fraction, y }] });
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function tapFilm(page: Page, client: CDPSession, title: string) {
    const box = (await page.getByRole('button', { name: `Open ${title}` }).boundingBox())!;
    // Keep the native touch sequence in one protocol session, with a real
    // contact lifetime spanning two rendered frames.
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const trackX = (page: Page) => page.locator('.filmstrip-track').evaluate(element => new DOMMatrix(getComputedStyle(element).transform).m41);

test.beforeEach(async ({ isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Uses real mobile touch input through Chromium.');
});

test('filmstrip follows the finger in both directions and wraps one slide at its ends', async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/tests/e2e/fixtures/home-now-compact.html');
    const carousel = page.getByRole('region', { name: 'Trending movies' });
    const client = await page.context().newCDPSession(page);
    const start = await trackX(page);
    const { box, y } = await touchStart(page, client, 0.8);
    await expect(carousel).toHaveAttribute('data-autoplay', 'paused');
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.width * 0.5, y }] });
    await expect.poll(() => trackX(page)).toBeCloseTo(start - box.width * 0.3, 0);
    await page.screenshot({ path: testInfo.outputPath('filmstrip-finger-drag.png') });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByRole('button', { name: 'Open Jenny' })).toBeVisible();
    await expect.poll(() => trackX(page)).toBeCloseTo(-box.width * 2, 0);
    await swipe(page, client, 'right');
    await expect(page.getByRole('button', { name: 'Open Drishyam: The Conclusion' })).toBeVisible();
    await expect.poll(() => trackX(page)).toBeCloseTo(-box.width, 0);
    await swipe(page, client, 'right');
    await expect(page.getByRole('button', { name: 'Open Other Mommy' })).toBeVisible();
    await expect.poll(() => trackX(page)).toBeCloseTo(-box.width * 6, 0);
    await swipe(page, client, 'left');
    await expect(page.getByRole('button', { name: 'Open Drishyam: The Conclusion' })).toBeVisible();
    await expect.poll(() => trackX(page)).toBeCloseTo(-box.width, 0);
    await expect(page.getByRole('heading', { name: 'Film detail' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Open / })).toHaveCount(1);
    await expect(carousel).toHaveAttribute('data-autoplay', 'running');
    // Touch-generated mouse/focus events must not pause autoplay permanently.
    await expect(page.getByRole('button', { name: 'Open Jenny' })).toBeVisible({ timeout: 6000 });
});

test('rapid consecutive swipes through loop boundaries keep the active film tappable', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/tests/e2e/fixtures/home-now-compact.html');
    const client = await page.context().newCDPSession(page);
    // Do not wait for the 380ms snap animation: the next drag cancels it.
    await swipe(page, client, 'right');
    await swipe(page, client, 'right');
    await expect(page.getByRole('button', { name: 'Open Missing artwork' })).toBeVisible();
    await swipe(page, client, 'left');
    await swipe(page, client, 'left');
    await swipe(page, client, 'left');
    await expect(page.getByRole('button', { name: 'Open Jenny' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Trending movies' })).toHaveAttribute('data-autoplay', 'running');
    await expect(page.getByRole('button', { name: /^Open / })).toHaveCount(1);
    const width = (await page.getByRole('region', { name: 'Trending movies' }).boundingBox())!.width;
    await expect.poll(() => trackX(page)).toBeCloseTo(-width * 2, 0);
    await tapFilm(page, client, 'Jenny');
    await expect(page.getByRole('heading', { name: 'Film detail' })).toBeVisible();
});

test('short horizontal drags snap back; vertical drags scroll the page; taps still open films', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/tests/e2e/fixtures/home-now-compact.html?scroll');
    const client = await page.context().newCDPSession(page);
    const { box, y } = await touchStart(page, client, 0.8);
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.width * 0.8 - 24, y }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByRole('button', { name: 'Open Drishyam: The Conclusion' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Film detail' })).toHaveCount(0);
    await expect.poll(() => trackX(page)).toBeCloseTo(-box.width, 0);
    const x = box.x + box.width * 0.5;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: box.y + box.height - 8 }] });
    for (const delta of [20, 40, 60, 80]) {
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: box.y + box.height - 8 - delta }] });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(20);
    await expect(page.getByRole('heading', { name: 'Film detail' })).toHaveCount(0);
    // Stop the browser's touch momentum before returning to the strip.
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 10, y: 400 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await swipe(page, client, 'left');
    await expect(page.getByRole('button', { name: 'Open Jenny' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Trending movies' })).toHaveAttribute('data-autoplay', 'paused');
    const width = (await page.getByRole('region', { name: 'Trending movies' }).boundingBox())!.width;
    await expect.poll(() => trackX(page)).toBeCloseTo(-width * 2, 0);
    await tapFilm(page, client, 'Jenny');
    await expect(page.getByRole('heading', { name: 'Film detail' })).toBeVisible();
});

test('actual Home carousel owns its gesture instead of triggering the app navigation swipe', async ({ page }) => {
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
    const client = await page.context().newCDPSession(page);
    await swipe(page, client, 'left');
    await expect(page.getByRole('button', { name: 'Open Home second film' })).toBeVisible();
    await expect(page).toHaveURL(/\/home$/);
    await swipe(page, client, 'right');
    await expect(page.getByRole('button', { name: 'Open Home first film' })).toBeVisible();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('heading', { name: 'From your community' })).toBeVisible();
});
