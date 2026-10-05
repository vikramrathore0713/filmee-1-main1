import { expect, test, type Page } from '@playwright/test';

const account = {
    id: 'scroll-trace-member', username: 'filmfan', displayName: 'Film fan',
    isProfileSetup: true, profileImageUrl: '/filmee-mark.svg', lastHomeOpenedAt: '2026-10-01T00:00:00.000Z',
};

async function loadApp(page: Page, debug: boolean, standalone = false) {
    await page.setViewportSize({ width: 440, height: 956 });
    await page.addInitScript(({ standalone, userId }) => {
        Object.defineProperty(navigator, 'platform', { configurable: true, value: 'iPhone' });
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone });
        localStorage.setItem(`filmee:pwa-install-help-acknowledged:${userId}`, 'true');
        (window as any).__originalScrollTo = window.scrollTo;
    }, { standalone, userId: account.id });
    // Exercise the complete app/router with local account/feed providers only.
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { results: [], total_pages: 1 } }));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `const account = ${JSON.stringify(account)};
        export const authSessionService = { getCachedUser: () => account, subscribe: callback => {
            window.__authUpdate = callback; callback(account); return () => {};
        } };`,
    }));
    await page.route('**/mockDb.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
        const account = ${JSON.stringify(account)};
        window.__feedReads = { me: 0, reviews: 0, dialogs: 0, primaryReview: 0, comments: 0 };
        let reviews = Array.from({ length: 30 }, (_, index) => ({
            id: 'trace-review-' + (index + 1), userId: account.id, userDisplayName: account.displayName,
            userUsername: account.username, userAvatar: account.profileImageUrl,
            movieId: String(index + 1), movieTitle: 'Film ' + (index + 1), movieYear: 2026,
            moviePoster: '/filmee-mark.svg', text: 'Review number ' + (index + 1)
                + (index === 3 ? '\\n\\nA thoughtful story about finding the way home.'.repeat(90) : ''), rating: 4,
            createdAt: new Date(Date.parse('2026-10-01T00:00:00Z') - index * 60000).toISOString(),
            likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
        }));
        const listeners = new Set();
        window.__updateFeed = () => {
            reviews = reviews.map(review => ({ ...review, likes: review.likes + 1 }));
            listeners.forEach(callback => callback(reviews));
        };
        export const mockDb = {
            currentUser: account, getMe: async () => { window.__feedReads.me++; return account; }, updateUser: async () => {},
            getUserMovies: async () => [], subscribeToNotifications: (_id, callback) => { callback(0); return () => {}; },
            subscribeToUnreadNotificationCount: () => () => {},
            subscribeToDialogs: callback => { window.__feedReads.dialogs++; callback([]); return () => {}; },
            subscribeToReviews: callback => {
                window.__feedReads.reviews++; listeners.add(callback); callback(reviews); return () => listeners.delete(callback);
            },
            getOlderFeedPage: async () => ({ dialogs: [], reviews: [], hasMoreDialogs: false, hasMoreReviews: false }),
            getBadgeEligibleReviewCounts: async () => ({ filmfan: 30 }),
            getReview: async id => { window.__feedReads.primaryReview++; return reviews.find(review => review.id === id); },
            getDialog: async () => null,
            getComments: () => { window.__feedReads.comments++; return new Promise(resolve => { window.__commentsLoaded = () => resolve([]); }); },
            getUserStats: async () => ({ reviewsCount: 30 }), getUserByUsername: async () => account,
        };`,
    }));
    await page.goto(debug ? '/?scrollDebug=1' : '/home');
    await expect(page).toHaveURL(/\/home(?:\?|$)/);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.home-now-loading')).toHaveCount(0);
    await expect(page.locator('[data-feed-card]')).toHaveCount(20);
}

test.afterEach(async ({ page }, testInfo) => {
    if (page.isClosed()) return;
    const trace = await page.evaluate(() => {
        const debug = (window as any).__FILMEE_SCROLL_DEBUG__;
        return debug ? { entries: debug.entries, state: debug.state, current: debug.snapshot() } : null;
    });
    if (trace) await testInfo.attach('scroll-events.json', { body: JSON.stringify(trace, null, 2), contentType: 'application/json' });
});

test('scroll diagnostics are inactive for ordinary app visits', async ({ page }) => {
    await loadApp(page, false);
    await expect(page.getByRole('button', { name: 'Download scroll diagnostic trace' })).toHaveCount(0);
    expect(await page.evaluate(() => ({
        trace: (window as any).__FILMEE_SCROLL_DEBUG__, wrapped: window.scrollTo !== (window as any).__originalScrollTo,
        markedNodes: document.querySelectorAll('[data-scroll-debug-id]').length,
    }))).toEqual({ trace: undefined, wrapped: false, markedNodes: 0 });
});

for (const standalone of [false, true]) {
    test(`trace the complete ${standalone ? 'PWA' : 'browser'} review return across gestures and background updates`, async ({ page, isMobile, browserName }, testInfo) => {
        test.skip(!isMobile || browserName !== 'chromium', 'Real touch input uses the Chromium protocol.');
        test.setTimeout(45_000);
        await loadApp(page, true, standalone);
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        const post = page.getByRole('article').filter({ hasText: 'Review number 4' });
        await post.getByRole('button', { name: 'Show more', exact: true }).tap();
        await expect(post.getByRole('button', { name: 'Show less', exact: true })).toHaveAttribute('aria-expanded', 'true');
        await page.waitForTimeout(200);
        await page.evaluate(() => window.scrollTo({ top: 2000, behavior: 'instant' }));
        await page.waitForTimeout(350);
        const before = await page.evaluate(() => {
            const win = window as any;
            win.__homeNode = document.querySelector('.filmee-home');
            win.__feedNode = document.querySelector('.home-stream');
            win.__scrollNode = document.scrollingElement;
            return { top: scrollY, key: history.state.key, reads: { ...win.__feedReads }, snapshot: win.__FILMEE_SCROLL_DEBUG__.snapshot() };
        });
        expect(before.top).toBe(2000);
        const input = await page.context().newCDPSession(page);
        const points = (x: number, y: number) => [{ x, y, id: 1, force: 1, radiusX: 20, radiusY: 16 }];
        for (const returnMode of ['fast swipe', 'slow swipe', 'back button']) {
            await page.evaluate(label => (window as any).__FILMEE_SCROLL_DEBUG__.mark(label), returnMode);
            await page.touchscreen.tap(120, 400);
            const layer = page.locator('[data-review-route-layer]');
            await expect(layer).toHaveAttribute('data-phase', 'open');
            for (const movements of [
                [[150, 650], [168, 634], [210, 500], [252, 350]],
                [[180, 650], [182, 490], [183, 330]],
                [[180, 650], [182, 624], [360, 470]],
            ]) {
                await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(...movements[0] as [number, number]) });
                for (const [x, y] of movements.slice(1)) await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(x, y) });
                await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
                await expect(layer).toHaveAttribute('data-phase', 'open');
            }
            await page.evaluate(account => {
                (window as any).__updateFeed();
                (window as any).__commentsLoaded?.();
                // A background profile update retains the same account identity.
                (window as any).__authUpdate({ ...account, displayName: 'Film fan updated' });
            }, account);
            await page.setViewportSize({ width: 440, height: 830 });
            await page.setViewportSize({ width: 440, height: 956 });
            await expect(layer).toHaveAttribute('data-phase', 'open');
            if (returnMode === 'back button') {
                await layer.getByRole('button', { name: 'Share this review', exact: true }).tap();
                await page.getByRole('button', { name: 'Close share options', exact: true }).tap();
                await expect(page.getByRole('dialog', { name: 'Share review', exact: true })).toHaveCount(0);
                await expect.poll(() => page.evaluate(() => history.state?.__filmeeModalLayer)).toBeUndefined();
                await layer.getByRole('button', { name: /^Reply\. \d+ comments$/ }).tap();
                await page.getByRole('textbox', { name: 'Reply text', exact: true }).fill('An unsent reading note.');
                await page.getByRole('button', { name: 'Close reply composer', exact: true }).tap();
                await expect.poll(() => page.evaluate(() => history.state?.__filmeeModalLayer)).toBeUndefined();
                await expect(layer).toHaveAttribute('data-phase', 'open');
            }
            // Let native reading momentum finish before starting a new Back gesture.
            let lastTop = -1;
            let stableSamples = 0;
            await expect.poll(async () => {
                const top = await layer.locator('.review-route-scroll').evaluate(node => node.scrollTop);
                stableSamples = top === lastTop ? stableSamples + 1 : 0;
                lastTop = top;
                return stableSamples;
            }, { intervals: [100] }).toBeGreaterThanOrEqual(3);
            if (returnMode === 'back button') {
                await layer.getByRole('button', { name: 'Go back', exact: true }).tap();
            } else {
                await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(150, 560) });
                await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(230, 564) });
                if (returnMode === 'slow swipe') await page.waitForTimeout(130);
                await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(425, 574) });
                await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            }
            await expect(layer).toHaveCount(0);
            await page.waitForTimeout(550);
            const after = await page.evaluate(() => {
                const win = window as any;
                return { top: scrollY, key: history.state.key,
                    sameHome: win.__homeNode === document.querySelector('.filmee-home'),
                    sameFeed: win.__feedNode === document.querySelector('.home-stream'),
                    sameScroller: win.__scrollNode === document.scrollingElement,
                };
            });
            expect(after).toEqual({ top: before.top, key: before.key, sameHome: true, sameFeed: true, sameScroller: true });
            await expect(post.getByRole('button', { name: 'Show less', exact: true })).toHaveAttribute('aria-expanded', 'true');
        }
        const trace = await page.evaluate(() => ({
            entries: (window as any).__FILMEE_SCROLL_DEBUG__.entries, state: (window as any).__FILMEE_SCROLL_DEBUG__.state,
            current: (window as any).__FILMEE_SCROLL_DEBUG__.snapshot(),
        }));
        const events = trace.entries as any[];
        expect(events.filter(event => event.event === 'POSITION_DROP')).toHaveLength(0);
        expect(events.some(event => event.event === 'REVIEW_CLOSE_REQUEST')).toBe(true);
        expect(events.some(event => event.event === 'HOME_SNAPSHOT' && event.detail.source === 'reviews')).toBe(true);
        expect(events.filter(event => event.event === 'SCROLLER_UNMOUNTED' && /Home|Feed|document/.test(event.detail.role))).toHaveLength(0);
        expect(errors).toEqual([]);
        const downloaded = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Download scroll diagnostic trace' }).tap();
        const download = await downloaded;
        expect(download.suggestedFilename()).toBe('filmee-scroll-trace.json');
        await download.saveAs(testInfo.outputPath('filmee-scroll-trace.json'));
    });
}
