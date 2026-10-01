import { expect, test } from '@playwright/test';

const account = {
    id: 'home-share-member', username: 'filmfan', displayName: 'Film fan',
    isProfileSetup: true, profileImageUrl: '/filmee-mark.svg', lastHomeOpenedAt: '2026-10-01T00:00:00.000Z',
};

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'platform', { configurable: true, value: 'iPhone' });
        Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' });
        Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 });
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {
            document.documentElement.setAttribute('data-image-saved', 'true');
        } });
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
        export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
        export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
        const account = ${JSON.stringify(account)};
        const reviews = Array.from({ length: 30 }, (_, index) => ({
            id: 'home-review-' + (index + 1), userId: account.id, userDisplayName: account.displayName,
            userUsername: account.username, userAvatar: account.profileImageUrl,
            movieId: String(index + 1), movieTitle: 'Film ' + (index + 1), movieYear: 2026,
            moviePoster: '', text: 'Review number ' + (index + 1), rating: 4,
            createdAt: new Date(Date.parse('2026-10-01T00:00:00Z') - index * 60000).toISOString(),
            likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
        }));
        export const mockDb = {
            currentUser: account, getMe: async () => account, updateUser: async () => {},
            getUserMovies: async () => [], subscribeToNotifications: (_id, callback) => { callback(0); return () => {}; },
            subscribeToDialogs: callback => { callback([]); return () => {}; },
            subscribeToReviews: callback => { callback(reviews); return () => {}; },
            getBadgeEligibleReviewCounts: async () => ({ filmfan: 30 }),
        };`,
    }));
    await page.goto('/tests/e2e/fixtures/home-review-share.html');
});

test('saving the fifteenth Home review and closing X stays on that post', async ({ page }) => {
    const post = page.getByRole('article').filter({ hasText: 'Review number 15' });
    await expect(post).toBeVisible();
    const share = post.getByRole('button', { name: 'Share review card', exact: true });
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.home-now-loading')).toHaveCount(0);
    await share.scrollIntoViewIfNeeded();
    // Clicking may scroll the button clear of the fixed bottom navigation.
    // Capture the member's position at the actual press, before the body lock.
    await share.evaluate(button => button.addEventListener('pointerdown', () => {
        document.documentElement.dataset.beforeShareScroll = String(window.scrollY);
        document.documentElement.dataset.beforeSharePost = String(button.closest('article')!.getBoundingClientRect().y);
    }, { once: true }));
    await share.click();
    const { before, postBefore } = await page.evaluate(() => ({
        before: Number(document.documentElement.dataset.beforeShareScroll),
        postBefore: Number(document.documentElement.dataset.beforeSharePost),
    }));
    expect(before).toBeGreaterThan(3000);
    await page.getByRole('button', { name: 'Save review image', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-image-saved', 'true');
    await page.getByRole('button', { name: 'Close share options', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Share review' })).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
    expect((await post.boundingBox())!.y).toBeCloseTo(postBefore, 0);
    expect(new URL(page.url()).pathname).toBe('/home');
});
