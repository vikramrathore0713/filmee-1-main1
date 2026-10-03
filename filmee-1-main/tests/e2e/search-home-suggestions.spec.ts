import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { configurable: true, value: true }));
    await page.route('https://**/*', route => route.abort());
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        const user = {id: 'search-member', username: 'filmfan', displayName: 'Film fan', isProfileSetup: true, lastHomeOpenedAt: new Date().toISOString()};
        export const authSessionService = {getCachedUser: () => user, subscribe: callback => {callback(user); return () => {};}};` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
        export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
        const user = {id: 'search-member', username: 'filmfan', displayName: 'Film fan', isProfileSetup: true, lastHomeOpenedAt: new Date().toISOString()};
        export const mockDb = {currentUser: user, getMe: async () => user, updateUser: async () => {}, getUserMovies: async () => [],
            subscribeToDialogs: callback => {callback([]); return () => {};}, subscribeToReviews: callback => {callback([]); return () => {};},
            subscribeToUnreadNotificationCount: (_id, callback) => {callback(0); return () => {};},
            getBadgeEligibleReviewCounts: async () => ({}), getMovieInterestCounts: async () => ({}), searchUsers: async () => []};` }));
    await page.route('**/api/tmdb?**', route => {
        const params = new URL(route.request().url()).searchParams;
        const actor = {id: 35742, name: 'Shah Rukh Khan', media_type: 'person', profile_path: '/srk.jpg', known_for_department: 'Acting'};
        const king = {id: 1145110, title: 'King', media_type: 'movie', release_date: '2026-12-24', poster_path: '/king.jpg'};
        if (params.get('endpoint') === '/search/person') return route.fulfill({json: {results: [actor]}});
        if (params.get('endpoint') === '/person/35742/combined_credits') return route.fulfill({json: {cast: [king], crew: []}});
        return route.fulfill({json: {total_pages: 1, results: params.get('query') === actor.name ? [actor] : []}});
    });
    await page.goto('/tests/e2e/fixtures/home-review-share.html');
    await page.getByRole('button', {name: 'Search titles or people'}).click();
});

test('Home suggests the correct actor without needing an at sign', async ({ page }) => {
    await page.getByRole('combobox').fill('Shahrukh khan');
    await expect(page.getByRole('option').first()).toContainText('Shah Rukh Khan');
    await expect(page.getByRole('option')).toHaveCount(1);
});

test('Home suggests the verified King movie first for an actor-and-title query', async ({ page }) => {
    await page.getByRole('combobox').fill('King movie srk');
    await expect(page.getByRole('option').first()).toContainText('King');
    await expect(page.getByRole('option').first()).toContainText('With Shah Rukh Khan');
});
