import { expect, test, type Locator, type Page } from '@playwright/test';

const posterPlaceholder = '<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513"><rect width="342" height="513" fill="#24212d"/></svg>';

async function openFixture(page: Page, path = '/experience') {
    await page.addInitScript(() => {
        const NativeDate = Date;
        class FixedDate extends NativeDate {
            constructor(...args: ConstructorParameters<typeof Date>) {
                super(...(args.length ? args : [2026, 9, 2, 12, 0, 0]));
            }
            static now() { return new NativeDate(2026, 9, 2, 12, 0, 0).getTime(); }
        }
        Object.defineProperty(window, 'Date', { value: FixedDate });
    });
    await page.route('https://image.tmdb.org/**', route => route.fulfill({ contentType: 'image/svg+xml', body: posterPlaceholder }));
    await page.route('**/api/tmdb?**', route => {
        const endpoint = new URL(route.request().url()).searchParams.get('endpoint') || '';
        const isTv = endpoint.startsWith('/tv/');
        const id = Number(endpoint.split('/')[2]);
        return route.fulfill({ json: {
            id,
            title: isTv ? undefined : id === 1395215 ? 'Sigma' : 'Unlisted Film',
            name: isTv ? 'Series with same ID' : undefined,
            release_date: isTv ? undefined : '2026-10-02',
            first_air_date: isTv ? '2026-10-02' : undefined,
            vote_average: 7,
            overview: 'A film to test consistent presentation details.',
            genres: [],
            credits: { cast: [], crew: [] },
            videos: { results: [] },
            images: { backdrops: [], posters: [], logos: [] },
            recommendations: { results: [] },
        } });
    });
    await page.goto(`/tests/e2e/fixtures/movie-experience.html?path=${encodeURIComponent(path)}`, { waitUntil: 'domcontentloaded' });
}

async function technicalRows(scope: Locator) {
    return scope.locator('dl > div').evaluateAll(rows => rows.map(row => ({
        label: row.querySelector('dt')?.textContent,
        value: row.querySelector('dd')?.textContent,
    })));
}

test('movie details Experience renders the same complete verified data as the weekly guide', async ({ page }) => {
    await openFixture(page);
    await page.getByRole('button', { name: 'View presentation details for Sigma' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Sigma', exact: true })).toBeVisible();
    const guideRows = await technicalRows(dialog);
    const guideSource = await dialog.getByText(/Verified 2026-10-02/).textContent();
    await dialog.getByRole('button', { name: 'Close presentation details' }).click();

    await page.getByRole('link', { name: 'Movie details: Sigma' }).click();
    await page.getByRole('button', { name: 'Experience', exact: true }).click();
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: 'Sigma', exact: true })).toBeVisible();
    expect(await technicalRows(main)).toEqual(guideRows);
    expect(await main.getByText(/Verified 2026-10-02/).textContent()).toEqual(guideSource);
    await expect(main.getByText('Dolby Atmos', { exact: true })).toBeVisible();
    await expect(main.getByText('P1 1h 09m 04s • P2 1h 17m 53s')).toBeVisible();
    await expect(main.getByRole('heading', { name: 'Presentation details unavailable' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.screenshot({ path: test.info().outputPath('movie-experience-details.png'), fullPage: true });
});

test('movie action stays hidden on an unlisted movie and on a series sharing a listed ID', async ({ page }) => {
    await openFixture(page, '/movie/1395215');
    await expect(page.getByRole('button', { name: 'Experience', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Unlisted movie' }).click();
    await expect(page.getByRole('heading', { name: 'Unlisted Film', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Experience', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: 'Series with same ID' }).click();
    await expect(page.getByRole('heading', { name: 'Series with same ID', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Experience', exact: true })).toHaveCount(0);
});

test('a directly opened unlisted movie Experience route stays honest', async ({ page }) => {
    await openFixture(page, '/movie/999999/experience');
    await expect(page.getByRole('heading', { name: 'Presentation details unavailable' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Browse this week’s Experience' })).toBeVisible();
    await expect(page.getByText('Dolby Atmos', { exact: true })).toHaveCount(0);
});
