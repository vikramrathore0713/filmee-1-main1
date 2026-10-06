import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    // Exercise feed pagination in the installed app without an install prompt
    // making the feed inert on mobile browsers.
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    });
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { results: [], total_pages: 1 } }));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `const account = { id: sessionStorage.getItem('stall-feed') ? 'stalled-member' : 'endless-member', username: 'filmfan', displayName: 'Film fan', isProfileSetup: true, lastHomeOpenedAt: new Date().toISOString() };
        export const authSessionService = { getCachedUser: () => account, subscribe: callback => { callback(account); return () => {}; } };`,
    }));
    await page.route('**/mockDb.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
        export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
        const account = { id: sessionStorage.getItem('stall-feed') ? 'stalled-member' : 'endless-member', username: 'filmfan', displayName: 'Film fan', isProfileSetup: true, lastHomeOpenedAt: new Date().toISOString() };
        const reviews = Array.from({ length: 75 }, (_, index) => ({
            id: 'review-' + (index + 1), userId: account.id, userDisplayName: account.displayName,
            userUsername: account.username, userAvatar: DEFAULT_AVATAR,
            movieId: String(index + 1), movieTitle: 'Film ' + (index + 1), movieYear: 2026,
            moviePoster: '', text: 'Review number ' + (index + 1), rating: 4,
            createdAt: new Date(Date.parse('2026-10-02T00:00:00Z') - index * 60000).toISOString(),
            likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
        }));
        let requests = 0;
        export const mockDb = {
            currentUser: account, getMe: async () => account, updateUser: async () => {},
            getUserMovies: async () => [], subscribeToNotifications: (_id, callback) => { callback(0); return () => {}; },
            subscribeToDialogs: callback => { window.resumeDialogs = () => callback([], { cursor: null, hasMore: false }); if (!sessionStorage.getItem('stall-feed')) window.resumeDialogs(); return () => {}; },
            subscribeToReviews: callback => {
                const initial = reviews.slice(0, 30);
                window.resumeReviews = () => callback(initial, { cursor: { id: initial.at(-1).id, createdAt: initial.at(-1).createdAt }, hasMore: true });
                if (!sessionStorage.getItem('stall-feed')) window.resumeReviews();
                return () => {};
            },
            getBadgeEligibleReviewCounts: async () => ({ filmfan: 75 }),
            subscribeToUserDialogs: (_id, _username, callback) => { callback([]); return () => {}; }, getBadgeEligibleReviewCount: async () => 43,
            subscribeToUserReviews: (_id, callback) => { callback(reviews.slice(0, 43)); return () => {}; },
            subscribeToUserStats: (_username, _id, callback) => {
                callback({ dialogsCount: 0, reviewsCount: 43, watchedCount: 0, watchlistCount: 0, followersCount: 0, isPartial: false });
                return () => {};
            },
            subscribeToFollowers: (_id, callback) => { callback(0, [], true); return () => {}; },
            getUserMoviesByUserId: async () => [], subscribeToUserMovies: (_id, _status, callback) => { callback([]); return () => {}; }, getUserPredictions: async () => [],
            getOlderFeedPage: async (dialogCursor, cursor) => {
                requests += 1;
                document.documentElement.dataset.pageRequests = String(requests);
                if (document.documentElement.dataset.failNextPage === 'true') {
                    document.documentElement.dataset.failNextPage = 'false';
                    throw new Error('temporary offline failure');
                }
                await new Promise(resolve => setTimeout(resolve, 150));
                const offset = reviews.findIndex(review => review.id === cursor.id) + 1;
                const page = reviews.slice(offset, offset + 20);
                document.documentElement.dataset.pageCursors = (document.documentElement.dataset.pageCursors || '') + cursor.id + ',';
                return { dialogs: [], reviews: page, dialogCursor: null,
                    reviewCursor: page.length ? { id: page.at(-1).id, createdAt: page.at(-1).createdAt } : null,
                    hasMoreDialogs: false, hasMoreReviews: offset + page.length < reviews.length };
            },
        };`,
    }));
    await page.goto('/tests/e2e/fixtures/home-review-share.html');
    await expect(page.getByRole('article')).toHaveCount(20);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.home-now-loading')).toHaveCount(0);
});

test('Home automatically loads cached and remote batches through the final post', async ({ page }) => {
    const posts = page.getByRole('article');
    await expect(page.getByRole('button', { name: 'Load more activity' })).toHaveCount(0);
    expect(await page.locator('html').getAttribute('data-page-requests')).toBeNull();
    const twentieth = posts.filter({ hasText: 'Review number 20' });
    await twentieth.scrollIntoViewIfNeeded();
    const position = (await twentieth.boundingBox())!.y;
    await expect(posts).toHaveCount(30);
    expect((await twentieth.boundingBox())!.y).toBeCloseTo(position, 0);
    for (const count of [50, 70, 75]) {
        await posts.last().scrollIntoViewIfNeeded();
        await expect(posts).toHaveCount(count);
    }
    await expect(posts.last()).toContainText('Review number 75');
    await expect(page.locator('[data-activity-loader]')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-page-requests', '3');
    await expect(page.locator('html')).toHaveAttribute('data-page-cursors', 'review-30,review-50,review-70,');
    // Each displayed review has a distinct text, even across batch boundaries.
    const texts = await posts.allTextContents();
    expect(new Set(texts).size).toBe(75);
});

test('a failed older-page request keeps posts and waits for retry', async ({ page }) => {
    await page.evaluate(() => { document.documentElement.dataset.failNextPage = 'true'; });
    const posts = page.getByRole('article');
    await posts.last().scrollIntoViewIfNeeded();
    await expect(posts).toHaveCount(30);
    await posts.last().scrollIntoViewIfNeeded();
    const retry = page.getByRole('button', { name: 'Retry loading activity' });
    await expect(retry).toBeVisible();
    await expect(posts).toHaveCount(30);
    await page.waitForTimeout(300);
    await expect(page.locator('html')).toHaveAttribute('data-page-requests', '1');
    await retry.click();
    await expect(posts).toHaveCount(50);
    await expect(page.locator('html')).toHaveAttribute('data-page-requests', '2');
    await expect(retry).toHaveCount(0);
});

test('profile activity reveals its next batches automatically', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/profile.html');
    const posts = page.getByRole('article');
    await expect(posts).toHaveCount(20);
    await expect(page.getByRole('button', { name: 'Load more activity' })).toHaveCount(0);
    await posts.last().scrollIntoViewIfNeeded();
    await expect(posts).toHaveCount(40);
    await posts.last().scrollIntoViewIfNeeded();
    await expect(posts).toHaveCount(43);
    await expect(page.locator('[data-activity-loader]')).toHaveCount(0);
});


test('a stalled cold Home feed stops loading and recovers when snapshots finally arrive', async ({ page }) => {
    await page.evaluate(() => sessionStorage.setItem('stall-feed', 'true'));
    await page.clock.install();
    await page.goto('/tests/e2e/fixtures/home-review-share.html');
    await expect(page.getByRole('status', { name: 'Loading activity' })).toBeVisible();
    await page.clock.fastForward(12_000);
    await expect(page.getByText("We couldn't load your cinema feed.")).toBeVisible();
    await expect(page.getByRole('region', { name: 'From your community' }).getByRole('button', { name: 'Retry', exact: true })).toBeEnabled();
    await page.evaluate(() => {
        (window as unknown as { resumeDialogs: () => void; resumeReviews: () => void }).resumeDialogs();
        (window as unknown as { resumeReviews: () => void }).resumeReviews();
    });
    await expect(page.getByRole('article')).toHaveCount(20);
    await expect(page.getByText("We couldn't load your cinema feed.")).toHaveCount(0);
    await expect(page.getByRole('status', { name: 'Loading activity' })).toHaveCount(0);
});
