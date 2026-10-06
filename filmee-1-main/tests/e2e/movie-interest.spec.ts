import { expect, test } from '@playwright/test';

test('interest can be added, removed, and added again while server confirmation is pending', async ({ page }) => {
    await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({
        contentType: 'application/javascript',
        body: `export const useAuth = () => ({ user: { id: 'viewer', username: 'viewer' }, loading: false });`,
    }));
    await page.route('**/mockDb.ts*', route => route.fulfill({
        contentType: 'application/javascript',
        body: `
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const TMDB_API = '/api/tmdb';
export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
export const mockDb = {
    getUserMovieStatus: async () => null,
    getMovieReviews: async () => [],
    getMe: async () => null,
    getMovieInterestState: async () => ({ interested: false, count: 45 }),
    setMovieInterest: (_movie, interested) => {
        window.__interestWrites = [...(window.__interestWrites || []), interested];
        return new Promise(() => {});
    },
};`,
    }));
    await page.route('**/services/experienceService.ts*', route => route.fulfill({
        contentType: 'application/javascript',
        body: 'export const getWeeklyExperienceMovie = async () => null;',
    }));
    await page.route('**/api/tmdb?**', route => route.fulfill({ json: {
        id: 42, title: 'Future Film', release_date: '2999-10-15', genres: [],
        overview: 'An upcoming movie.', credits: { cast: [], crew: [] },
        videos: { results: [] }, images: { backdrops: [], posters: [], logos: [] },
        recommendations: { results: [] },
    } }));
    await page.goto('/tests/e2e/fixtures/movie-interest.html');

    const add = page.getByRole('button', { name: /Mark as interested.*45 people/i });
    await add.click();
    const remove = page.getByRole('button', { name: /Remove interest.*46 people/i });
    await expect(remove).toBeEnabled();
    await expect(remove.locator('.lucide-loader-circle')).toHaveCount(0);
    await remove.click();
    await expect(add).toBeEnabled();
    await expect(add.locator('.lucide-loader-circle')).toHaveCount(0);
    await add.click();
    await expect(remove).toBeEnabled();
    expect(await page.evaluate(() => (window as unknown as { __interestWrites: boolean[] }).__interestWrites)).toEqual([true, false, true]);
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
});
