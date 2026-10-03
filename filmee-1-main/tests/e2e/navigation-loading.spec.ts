import { expect, test } from '@playwright/test';

test('poster intent warms details once and returning to the film reuses them', async ({ page }) => {
    let catalogueRequests = 0;
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({
        contentType: 'application/javascript',
        body: `export const useAuth = () => ({user: {id: 'viewer', username: 'viewer'}, loading: false});`,
    }));
    await page.route('**/mockDb.ts*', route => route.fulfill({
        contentType: 'application/javascript',
        body: `
export const TMDB_API = '/api/tmdb';
export const TMDB_IMAGE_BASE = '/images';
export const TMDB_BACKDROP_BASE = '/images';
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const mockDb = {
    getMe: async () => ({id: 'viewer', username: 'viewer'}),
    getUserMovies: async () => [],
    subscribeToUnreadNotificationCount: (_id, callback) => {callback(0); return () => {};},
    getUserMovieStatus: async () => null,
    getMovieInterestState: async () => ({interested: false, count: 0}),
    getMovieReviews: async () => [],
    getUserReviewForMovie: async () => null,
};`,
    }));
    await page.route('**/api/tmdb?**', async route => {
        catalogueRequests++;
        await route.fulfill({ json: {
            id: 42, title: 'A Warm Film', release_date: '2020-01-01', vote_average: 8,
            overview: 'A film for navigation checks.', genres: [],
            credits: { cast: [], crew: [] }, videos: { results: [] },
            images: { backdrops: [], logos: [], posters: [] }, recommendations: {results: []},
        } });
    });
    await page.goto('/tests/e2e/fixtures/navigation.html');
    const open = page.getByRole('button', {name: 'Open a film'});
    // Focusing a poster covers keyboard intent; pointer-down covers touch intent.
    await open.focus();
    await expect.poll(() => catalogueRequests).toBe(1);
    await open.click();
    await expect(page.getByRole('heading', {name: 'A Warm Film', exact: true})).toBeVisible();
    expect(catalogueRequests).toBe(1);
    expect(errors).toEqual([]);
    await page.getByRole('button', {name: 'Home', exact: true}).click();
    await page.getByRole('button', {name: 'Open a film'}).click();
    await expect(page.getByRole('heading', {name: 'A Warm Film', exact: true})).toBeVisible();
    expect(catalogueRequests).toBe(1);
});
