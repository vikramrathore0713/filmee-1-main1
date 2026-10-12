import { expect, test } from '@playwright/test';

const now = new Date('2026-10-11T12:00:00Z');
const sourceUrl = 'https://in.bookmyshow.com/movies/mumbai/jailer-2/ET00518674';
const source = { eventId: 'ET00518674', title: 'Jailer 2', sourceUrl, publishedCount: '206K+', releaseDate: '2026-10-15', languages: ['Tamil', 'Telugu'], checkedAt: now.toISOString() };
async function prepare(page: any, releaseDate = '2026-10-15', initiallyInterested = false, count = initiallyInterested ? 7 : 45) {
    await page.clock.install({ time: now });
    await page.route('https://**/*', (route: any) => route.abort());
    await page.route('**/components/AuthProvider.tsx*', (route: any) => route.fulfill({ contentType: 'application/javascript', body: `export const useAuth = () => ({ user: { id: 'viewer', username: 'viewer' }, loading: false });` }));
    await page.route('**/mockDb.ts*', (route: any) => route.fulfill({ contentType: 'application/javascript', body: `
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const TMDB_API = '/api/tmdb';
export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
export const mockDb = {
    getUserMovieStatus: async () => null,
    getMovieReviews: async () => [],
    getMe: async () => null,
    getMovieInterestState: async () => ({ interested: ${initiallyInterested}, count: ${count} }),
    setMovieInterest: async (_movie, interested) => {
        window.__interestWrites = [...(window.__interestWrites || []), interested];
        return { interested, count: interested ? 46 : 45 };
    },
};` }));
    await page.route('**/services/experienceService.ts*', (route: any) => route.fulfill({ contentType: 'application/javascript', body: 'export const getWeeklyExperienceMovie = async () => null;' }));
    await page.route('**/api/tmdb?**', (route: any) => route.fulfill({ json: { id: 42, title: 'Jailer 2', release_date: releaseDate, genres: [], overview: 'An upcoming movie.', credits: { cast: [], crew: [] }, videos: { results: [] }, images: { backdrops: [], posters: [], logos: [] }, recommendations: { results: [] } } }));
    await page.route('**/api/box-office**', (route: any) => route.fulfill({ json: { sourceId: null } }));
}

for (const theme of ['dark', 'light']) {
    test(`${theme}: source rows sit below both action pills and keep separate counts`, async ({ page }, info) => {
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        await prepare(page);
        await page.route('**/api/bookmyshow-interests?**', route => route.fulfill({ json: { status: 'available', listings: [source, { ...source, eventId: 'ET00429213', title: 'Rajini: The Jailer 2', sourceUrl: sourceUrl.replace('jailer-2/ET00518674', 'rajini-the-jailer-2/ET00429213'), publishedCount: '145K+', languages: ['Hindi'] }] } }));
        await page.goto('/tests/e2e/fixtures/movie-interest.html');
        await page.evaluate(theme => document.documentElement.classList.toggle('dark', theme === 'dark'), theme);
        const card = page.getByRole('region', { name: 'BookMyShow interest' });
        await expect(card).toContainText('206K+ interested');
        await expect(card).toContainText('145K+ interested');
        await expect(card).not.toContainText('351K');
        const geometry = await card.evaluate(element => {
            const rect = element.getBoundingClientRect();
            const details = document.querySelector('#details')!.getBoundingClientRect();
            const filmee = document.querySelector('.movie-interest-button')!.getBoundingClientRect();
            const prediction = document.querySelector('.movie-prediction-button')!.getBoundingClientRect();
            return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, detailsTop: details.top, filmeeBottom: filmee.bottom, predictionBottom: prediction.bottom, width: window.innerWidth, scrollY: window.scrollY, overflow: document.documentElement.scrollWidth > window.innerWidth };
        });
        expect(geometry.left).toBeGreaterThanOrEqual(0);
        expect(geometry.right).toBeLessThanOrEqual(geometry.width);
        expect(geometry.scrollY).toBe(0);
        expect(geometry.top).toBeGreaterThan(geometry.filmeeBottom);
        expect(geometry.top).toBeGreaterThan(geometry.predictionBottom);
        expect(geometry.bottom).toBeLessThan(geometry.detailsTop);
        expect(geometry.overflow).toBe(false);
        await expect(card.getByRole('link').first()).toHaveAttribute('href', sourceUrl);
        await expect(card.getByRole('link').first()).toHaveAttribute('target', '_blank');
        await page.screenshot({ path: info.outputPath(`bookmyshow-${theme}.png`) });
        expect(errors).toEqual([]);
    });
}

for (const width of [320, 393, 430]) {
    for (const theme of ['dark', 'light']) {
        test(`${theme} ${width}px: reference interest stack is visible without scrolling`, async ({ page }, info) => {
            await page.setViewportSize({ width, height: 851 });
            await prepare(page, '2026-10-15', true);
            await page.route('**/api/bookmyshow-interests?**', route => route.fulfill({ json: { status: 'available', listings: [{ ...source, publishedCount: '156K+' }] } }));
            await page.goto('/tests/e2e/fixtures/movie-interest.html');
            await page.evaluate(theme => document.documentElement.classList.toggle('dark', theme === 'dark'), theme);
            const stack = page.locator('.movie-interest-actions');
            const interest = stack.getByRole('button', { name: /Remove interest/ });
            const bms = stack.getByRole('link', { name: /156K\+ interested on BookMyShow/ });
            const prediction = stack.getByRole('button', { name: 'Lock prediction' });
            await expect(interest).toHaveAttribute('aria-pressed', 'true');
            await expect(interest.locator('.movie-interest-label-selected')).toHaveText('Interested');
            await expect(interest.locator('.movie-interest-count')).toHaveText('· 7');
            await expect(bms).toBeInViewport({ ratio: 1 });
            await expect(prediction).toBeInViewport({ ratio: 1 });
            await expect(interest).toHaveCSS('border-radius', '999px');
            await expect(prediction).toHaveCSS('border-radius', '999px');
            await expect(bms).toHaveCSS('border-width', '0px');
            expect(await page.evaluate(() => ({ scroll: window.scrollY, overflow: document.documentElement.scrollWidth > window.innerWidth }))).toEqual({ scroll: 0, overflow: false });
            const first = await interest.boundingBox(), second = await bms.boundingBox(), third = await prediction.boundingBox();
            expect(first!.y).toBe(third!.y);
            expect(first!.height).toBe(third!.height);
            expect(first!.width).toBe(third!.width);
            expect(first!.x + first!.width).toBeLessThan(third!.x);
            expect(second!.y).toBeGreaterThan(first!.y + first!.height);
            expect(second!.width).toBe(first!.width + third!.width + 8);
            await stack.screenshot({ path: info.outputPath(`interest-stack-${theme}-${width}.png`) });
        });
    }
}
test('large Filmee counts stay inline inside a narrow pill with the exact count accessible', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 851 });
    await prepare(page, '2026-10-15', true, 12345);
    await page.route('**/api/bookmyshow-interests?**', route => route.fulfill({ json: { status: 'unavailable', listings: [] } }));
    await page.goto('/tests/e2e/fixtures/movie-interest.html');
    const button = page.getByRole('button', { name: /12,345 people are interested on Filmee/ });
    await expect(button.locator('.movie-interest-count')).toHaveText('· 12.3K');
    const geometry = await button.evaluate(element => ({ width: element.clientWidth, copyWidth: element.querySelector('.movie-interest-copy')!.getBoundingClientRect().width, overflow: document.documentElement.scrollWidth > window.innerWidth }));
    expect(geometry.copyWidth).toBeLessThanOrEqual(geometry.width - 16);
    expect(geometry.overflow).toBe(false);
});
test('an unavailable source does not block the movie page or its existing interest save and ticket', async ({ page }) => {
    await prepare(page);
    await page.route('**/api/bookmyshow-interests?**', route => route.fulfill({ status: 503, json: { error: 'Unavailable' } }));
    await page.goto('/tests/e2e/fixtures/movie-interest.html');
    await expect(page.getByRole('region', { name: 'BookMyShow interest' })).toHaveCount(0);
    const button = page.getByRole('button', { name: /Mark as interested.*45 people/i });
    await button.click();
    await expect(page.getByRole('button', { name: /Remove interest.*46 people/i })).toBeEnabled();
    await expect(page.locator('[data-interest-burst]')).toHaveCount(1);
    expect(await page.evaluate(() => (window as any).__interestWrites)).toEqual([true]);
});
test('released movies do not display or request BookMyShow interests', async ({ page }) => {
    await prepare(page, '2026-10-10');
    let requests = 0;
    await page.route('**/api/bookmyshow-interests?**', route => { requests++; return route.fulfill({ json: { status: 'available', listings: [source] } }); });
    await page.goto('/tests/e2e/fixtures/movie-interest.html');
    await expect(page.getByRole('heading', { name: 'Jailer 2', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'BookMyShow interest' })).toHaveCount(0);
    expect(requests).toBe(0);
});
test('safe endpoint diagnostics stay out of the movie page UI', async ({ page }) => {
    await prepare(page);
    await page.route('**/api/bookmyshow-interests?**', route => route.fulfill({ json: { status: 'unavailable', listings: [], reason: 'source_http_403' } }));
    await page.goto('/tests/e2e/fixtures/movie-interest.html');
    await expect(page.getByRole('region', { name: 'BookMyShow interest' })).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('source_http_403');
    await expect(page.getByRole('button', { name: /Mark as interested.*45 people/i })).toBeEnabled();
});
