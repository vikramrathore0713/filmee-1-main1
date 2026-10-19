import { expect, test } from '@playwright/test';
import { mockNavigationBackend } from './helpers/navigation-backend';

test('poster intent warms details once, delayed artwork preserves geometry, and returning reuses details', async ({ page }) => {
    await mockNavigationBackend(page);
    let catalogueRequests = 0;
    let releaseArtwork!: () => void;
    const artworkReady = new Promise<void>(resolve => { releaseArtwork = resolve; });
    await page.route('**/images/**', async route => {
        await artworkReady;
        await route.fulfill({contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="#344155"/></svg>'});
    });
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
            poster_path: '/delayed-poster.svg', backdrop_path: '/delayed-backdrop.svg',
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
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    const measure = () => page.evaluate(() => {
        const poster = document.querySelector<HTMLImageElement>('img[alt="A Warm Film poster"]')!;
        const backdrop = document.querySelector<HTMLImageElement>('img[src="/images/delayed-backdrop.svg"]')!;
        const title = document.querySelector('h1')!;
        const nav = document.querySelector('nav[aria-label="Primary navigation"]')!;
        return {poster:poster.getBoundingClientRect().toJSON(), posterSlot:poster.parentElement!.getBoundingClientRect().toJSON(), backdrop:backdrop.getBoundingClientRect().toJSON(),
            title:title.getBoundingClientRect().toJSON(), nav:nav.getBoundingClientRect().toJSON(),
            height:document.documentElement.scrollHeight, scroll:scrollY};
    });
    const beforeArtwork = await measure();
    expect(beforeArtwork.posterSlot.height / beforeArtwork.posterSlot.width).toBeCloseTo(1.5, 2);
    expect(beforeArtwork.backdrop.height).toBeGreaterThan(400);
    releaseArtwork();
    await expect.poll(() => page.getByRole('img', {name:'A Warm Film poster'}).evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
    await expect.poll(() => page.locator('img[src="/images/delayed-backdrop.svg"]').evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
    const afterArtwork = await measure();
    expect(afterArtwork).toEqual(beforeArtwork);
    await test.info().attach('artwork-layout.json', {body:JSON.stringify({beforeArtwork, afterArtwork}), contentType:'application/json'});
    expect(catalogueRequests).toBe(1);
    expect(errors).toEqual([]);
    await page.getByRole('button', {name: 'Home', exact: true}).click();
    await page.getByRole('button', {name: 'Open a film'}).click();
    await expect(page.getByRole('heading', {name: 'A Warm Film', exact: true})).toBeVisible();
    expect(catalogueRequests).toBe(1);
});
