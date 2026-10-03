import { expect, test } from '@playwright/test';

const actor = { id: 35742, name: 'Shah Rukh Khan', media_type: 'person', profile_path: '/srk.jpg', known_for_department: 'Acting', popularity: 3 };
const king = { id: 1145110, title: 'King', media_type: 'movie', poster_path: '/king.jpg', release_date: '2026-12-24', vote_average: 0, vote_count: 0 };

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.request().resourceType() === 'image'
        ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="#24212d"/></svg>' }) : route.abort());
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
        export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const mockDb = {currentUser: null, getMe: async () => null};` }));
    await page.route('**/api/tmdb?**', async route => {
        const params = new URL(route.request().url()).searchParams;
        const endpoint = params.get('endpoint');
        const query = params.get('query') || '';
        if (endpoint === '/search/person') return route.fulfill({ json: { results: query === actor.name ? [actor] : [] } });
        if (endpoint === '/person/35742/combined_credits') return route.fulfill({ json: { cast: [king], crew: [] } });
        if (query === actor.name) return route.fulfill({ json: { total_pages: 1, results: [
            { id: 4203772, name: 'Shahrukh Khan', media_type: 'person', popularity: 0.2 },
            { id: 305090, title: 'A Date with Shahrukh Khan', media_type: 'movie' }, actor,
        ] } });
        if (query.toLowerCase() === 'king') return route.fulfill({ json: { total_pages: 5, results: params.get('page') === '3' ? [king] : params.get('page') === '2' ? [{ ...king, id: 3, release_date: '2003-09-15' }] : [
            { id: 153312, name: 'Tulsa King', media_type: 'tv', poster_path: '/tv.jpg', popularity: 100, vote_average: 8 },
        ] } });
        return route.fulfill({ json: { total_pages: 1, results: [] } });
    });
});

test('actor aliases show the correct compact person card first, with filters and working navigation', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/search.html?q=Shahrukh%20khan');
    const results = page.locator('[data-detail-path]');
    await expect(results.first()).toHaveAccessibleName('Open Shah Rukh Khan profile');
    const bounds = await results.first().boundingBox();
    expect(bounds!.height).toBeLessThan(140);
    await page.getByRole('button', { name: 'People', exact: true }).click();
    await expect(results).toHaveCount(2);
    await expect(page.getByText('0/5', { exact: true })).toHaveCount(0);
    await results.first().click();
    await expect(page.getByRole('heading', { name: '/person/35742' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to results' }).click();
    await expect(page.getByRole('button', { name: 'People', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(results.first()).toHaveAccessibleName('Open Shah Rukh Khan profile');
});

for (const query of ['King movie srk', 'King shahrukh khan', 'SRK King']) {
    test(`${query} finds the verified film, shows its actor, and opens the right movie`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/search.html?q=${encodeURIComponent(query)}`);
        const result = page.locator('[data-detail-path]').first();
        await expect(result).toHaveAccessibleName('Open King details');
        await expect(result).toContainText('With Shah Rukh Khan');
        await expect(result).not.toContainText('0/5');
        await result.click();
        await expect(page.getByRole('heading', { name: '/movie/1145110' })).toBeVisible();
    });
}

test('plain King promotes the exact upcoming title from page three and keeps it when returning', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/tests/e2e/fixtures/search.html?q=KING');
    const results = page.locator('[data-detail-path]');
    await expect(results.first()).toHaveAttribute('data-detail-path', '/movie/1145110');
    await page.getByRole('button', { name: 'Movies', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Open Tulsa King details' })).toHaveCount(0);
    await expect(results).toHaveCount(2);
    const size = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: innerWidth }));
    expect(size.content).toBeLessThanOrEqual(size.viewport + 1);
    await page.screenshot({ path: test.info().outputPath('search-king-mobile.png'), fullPage: true });
    await results.first().click();
    await page.getByRole('button', { name: 'Back to results' }).click();
    await expect(results.first()).toHaveAttribute('data-detail-path', '/movie/1145110');
    await expect(page.getByRole('button', { name: 'Movies', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Finding closer matches…')).toHaveCount(0);
});
