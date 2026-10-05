import { expect, test } from '@playwright/test';

const account = {
    id: 'home-gesture-member', username: 'filmfan', displayName: 'Film fan',
    isProfileSetup: true, profileImageUrl: '/filmee-mark.svg', lastHomeOpenedAt: '2026-10-01T00:00:00.000Z',
};

test('fast review reading preserves the real Home feed, expansion, cached data and return position', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Real touch input uses the Chromium protocol.');
    await page.setViewportSize({ width: 440, height: 956 });
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'platform', { configurable: true, value: 'iPhone' });
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    });
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { results: [], total_pages: 1 } }));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `const account = ${JSON.stringify(account)};
        export const authSessionService = { getCachedUser: () => account, subscribe: callback => { callback(account); return () => {}; } };`,
    }));
    await page.route('**/mockDb.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
        const account = ${JSON.stringify(account)};
        window.__feedReads = { me: 0, reviews: 0, dialogs: 0, primaryReview: 0, comments: 0 };
        const reviews = Array.from({ length: 30 }, (_, index) => ({
            id: 'home-review-' + (index + 1), userId: account.id, userDisplayName: account.displayName,
            userUsername: account.username, userAvatar: account.profileImageUrl,
            movieId: String(index + 1), movieTitle: 'Film ' + (index + 1), movieYear: 2026,
            moviePoster: '/filmee-mark.svg', text: 'Review number ' + (index + 1)
                + (index === 3 ? '\\n\\nA thoughtful story about finding the way home.'.repeat(90) : ''), rating: 4,
            createdAt: new Date(Date.parse('2026-10-01T00:00:00Z') - index * 60000).toISOString(),
            likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
        }));
        export const mockDb = {
            currentUser: account, getMe: async () => { window.__feedReads.me++; return account; }, updateUser: async () => {},
            getUserMovies: async () => [], subscribeToNotifications: (_id, callback) => { callback(0); return () => {}; },
            subscribeToUnreadNotificationCount: () => () => {},
            subscribeToDialogs: callback => { window.__feedReads.dialogs++; callback([]); return () => {}; },
            subscribeToReviews: callback => { window.__feedReads.reviews++; callback(reviews); return () => {}; },
            getBadgeEligibleReviewCounts: async () => ({ filmfan: 30 }),
            getReview: () => { window.__feedReads.primaryReview++; return new Promise(() => {}); },
            getComments: () => { window.__feedReads.comments++; return new Promise(() => {}); },
            getUserStats: () => new Promise(() => {}),
        };`,
    }));
    await page.goto('/tests/e2e/fixtures/home-review-share.html');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.home-now-loading')).toHaveCount(0);
    const post = page.getByRole('article').filter({ hasText: 'Review number 4' });
    await post.getByRole('button', { name: 'Show more', exact: true }).tap();
    await expect(post.getByRole('button', { name: 'Show less', exact: true })).toHaveAttribute('aria-expanded', 'true');
    await page.waitForTimeout(200); // Let the existing text expansion finish before bookmarking.
    const text = post.locator('.feed-expandable > span');
    await text.evaluate(node => node.scrollIntoView({ block: 'start', behavior: 'instant' }));
    // Capture at actual touch-down; tap's visibility adjustment may scroll first.
    await text.evaluate(node => node.addEventListener('pointerdown', () => {
        const win = window as any;
        win.__homeBeforeReview = { top: scrollY, key: history.state.key, count: document.querySelectorAll('[data-feed-card]').length };
        win.__homeNode = document.querySelector('[data-route-path="/home"]');
        win.__postNode = node.closest('article');
        win.__homeImages = Array.from(win.__homeNode.querySelectorAll('img'));
    }, { once: true }));
    await page.evaluate(() => scrollTo({ top: 2000, behavior: 'instant' }));
    await page.touchscreen.tap(120, 400);
    const layer = page.locator('[data-review-route-layer]');
    await expect(layer).toHaveAttribute('data-phase', 'open');
    const before = await page.evaluate(() => ({
        home: (window as any).__homeBeforeReview, reads: { ...(window as any).__feedReads }, key: history.state.key,
    }));
    expect(before.home.top).toBe(2000);
    const input = await page.context().newCDPSession(page);
    const points = (x: number, y: number) => [{ x, y, id: 1, force: 1, radiusX: 20, radiusY: 16 }];
    for (const movements of [
        [[150, 600], [168, 584], [210, 450], [252, 330]], // Initial diagonal thumb jitter.
        [[180, 650], [182, 490], [183, 330]], // Fast straight vertical fling.
        [[180, 650], [182, 624], [360, 470]], // Vertical lock survives a later sideways turn.
    ]) {
        await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(...movements[0] as [number, number]) });
        for (const [x, y] of movements.slice(1)) {
            await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(x, y) });
        }
        await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await expect(layer).toHaveAttribute('data-phase', 'open');
        expect(await page.evaluate(() => history.state.key)).toBe(before.key);
        expect(await page.evaluate(() => scrollY)).toBe(before.home.top);
        expect(await page.evaluate(() => (window as any).__feedReads)).toEqual(before.reads);
    }
    await expect.poll(() => layer.locator('.review-route-scroll').evaluate(node => node.scrollTop)).toBeGreaterThan(100);
    // A genuine horizontal swipe still returns to the same mounted Home post.
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(150, 560) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(230, 564) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(425, 574) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(layer).toHaveCount(0);
    await page.waitForTimeout(550);
    expect(await page.evaluate(() => ({
        top: scrollY, key: history.state.key, count: document.querySelectorAll('[data-feed-card]').length,
    }))).toEqual(before.home);
    expect(await page.evaluate(() => {
        const win = window as any;
        return win.__homeNode === document.querySelector('[data-route-path="/home"]')
            && win.__postNode.isConnected && win.__homeImages.every((image: HTMLImageElement) => image.isConnected);
    })).toBe(true);
    await expect(post.getByRole('button', { name: 'Show less', exact: true })).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('button', { name: 'Home', exact: true }).tap();
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => scrollY)).toBe(before.home.top);
    expect(await page.evaluate(() => (window as any).__feedReads)).toEqual(before.reads);
});
