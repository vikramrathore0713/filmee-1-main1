import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-04T16:00:00Z'));
    await page.route('https://**/*', route => route.request().resourceType() === 'image'
        ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="#24212d"/></svg>' })
        : route.abort());
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const mockDb = { getMovieInterestCounts: async () => ({}) };
    ` }));
    await page.route('**/api/tmdb?**', route => {
        const params = new URL(route.request().url()).searchParams;
        const movie = params.get('endpoint') === '/discover/movie';
        if (params.get(movie ? 'primary_release_date.gte' : 'first_air_date.gte') === '2027-01-01') {
            return route.fulfill({ json: { total_pages: movie ? 5 : 1, results: movie && params.get('page') === '5' ? [
                { id: 301, title: 'December English film', original_language: 'en', release_date: '2027-12-31', poster_path: '/film.jpg' },
                { id: 302, title: 'December Hindi film', original_language: 'hi', release_date: '2027-12-31', poster_path: '/film.jpg' },
                { id: 303, title: 'December Tamil film', original_language: 'ta', release_date: '2027-12-31', poster_path: '/film.jpg' },
                { id: 304, title: 'December Telugu film', original_language: 'te', release_date: '2027-12-31', poster_path: '/film.jpg' },
                { id: 305, title: 'December Malayalam film', original_language: 'ml', release_date: '2027-12-31' },
                { id: 308, title: 'December Kannada film', original_language: 'kn', release_date: '2027-12-31' },
                { id: 309, title: 'December Punjabi film', original_language: 'pa', release_date: '2027-12-31' },
                { id: 310, title: 'Excluded French film', original_language: 'fr', release_date: '2027-12-31' },
                { id: 311, title: 'Excluded unknown film', release_date: '2027-12-31' },
                { id: 306, title: 'Outside 2027', original_language: 'en', release_date: '2028-01-01' },
                { id: 307, title: 'Invalid leap date', original_language: 'en', release_date: '2027-02-29' },
            ] : !movie ? [{ id: 401, name: 'January Punjabi series', original_language: 'pa', first_air_date: '2027-01-01', poster_path: '/tv.jpg' }] : [] } });
        }
        return route.fulfill({ json: { total_pages: 1, results: movie ? [
            { id: 101, title: 'English film', original_language: 'en', release_date: '2026-10-10', poster_path: '/film.jpg' },
            { id: 102, title: 'Hindi film', original_language: 'hi', release_date: '2026-11-11', poster_path: '/film.jpg' },
            { id: 103, title: 'Punjabi film', original_language: 'pa', release_date: '2026-10-12', poster_path: '/film.jpg' },
        ] : [
            { id: 201, name: 'Telugu series', original_language: 'te', first_air_date: '2026-10-20', poster_path: '/tv.jpg' },
            { id: 202, name: 'English series', original_language: 'en', first_air_date: '2026-11-20', poster_path: '/tv.jpg' },
        ] } });
    });
});

for (const width of [320, 360, 393, 1440]) {
    test(`calendar languages filter all, movies and series without clutter at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 852 });
        const requests: string[] = [];
        page.on('request', request => { if (request.url().includes('/api/tmdb?')) requests.push(request.url()); });
        await page.goto('/tests/e2e/fixtures/release-calendar.html');
        const calendar = page.getByRole('dialog', { name: 'Release calendar' });
        const rows = calendar.getByRole('button', { name: /^Open / });
        await expect(rows).toHaveCount(5);
        await expect(calendar.locator('[data-fullscreen="true"] > div')).toHaveCSS('transform', 'none');
        for (const [tab, label] of [['All', 'All releases'], ['Movies', 'Movies'], ['New series', 'New series']]) {
            const textBox = (await calendar.getByRole('button', { name: tab, exact: true }).boundingBox())!;
            const arrowBox = (await calendar.getByRole('button', { name: `${label} language`, exact: true }).boundingBox())!;
            expect(arrowBox.x).toBeGreaterThanOrEqual(textBox.x + textBox.width - 1);
            expect(arrowBox.height).toBeGreaterThanOrEqual(44);
            expect(arrowBox.x + arrowBox.width).toBeLessThanOrEqual(width);
        }
        await calendar.getByRole('button', { name: 'All releases language', exact: true }).click();
        await expect(page.getByRole('menuitem')).toHaveText(['All languages', 'English', 'Hindi', 'Punjabi', 'Telugu']);
        const menu = page.getByRole('menu');
        const box = (await menu.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        // The portal must be clickable above the full-screen dialog backdrop.
        expect(await menu.evaluate(element => {
            const rect = element.getBoundingClientRect();
            return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + 20));
        })).toBe(true);
        await expect(menu).toHaveCSS('background-color', 'rgb(18, 17, 21)');
        await page.screenshot({ path: test.info().outputPath(`calendar-language-dark-${width}.png`) });
        await page.evaluate(() => document.documentElement.className = 'light');
        await expect(menu).toHaveCSS('background-color', 'rgb(250, 249, 252)');
        await expect(menu).toHaveCSS('color', 'rgb(27, 25, 32)');
        await page.screenshot({ path: test.info().outputPath(`calendar-language-light-${width}.png`) });
        await page.getByRole('menuitem', { name: 'Hindi', exact: true }).click();
        await expect(page.getByRole('menu')).toHaveCount(0);
        await expect(rows).toHaveCount(1);
        await expect(calendar.getByText('Hindi film', { exact: true })).toBeVisible();
        await expect(calendar.getByText('1 release', { exact: true })).toBeVisible();
        await expect(calendar.getByRole('heading', { name: 'October 2026' })).toHaveCount(0);

        await calendar.getByRole('button', { name: 'Movies language', exact: true }).click();
        await expect(page.getByRole('menuitem')).toHaveText(['All languages', 'English', 'Hindi', 'Punjabi']);
        await page.getByRole('menuitem', { name: 'English', exact: true }).click();
        await expect(page.getByRole('menu')).toHaveCount(0);
        await expect(rows).toHaveCount(1);
        await expect(calendar.getByText('English film', { exact: true })).toBeVisible();

        await calendar.getByRole('button', { name: 'New series language', exact: true }).click();
        await expect(page.getByRole('menuitem')).toHaveText(['All languages', 'English', 'Telugu']);
        await page.getByRole('menuitem', { name: 'Telugu', exact: true }).click();
        await expect(page.getByRole('menu')).toHaveCount(0);
        await expect(rows).toHaveCount(1);
        await expect(calendar.getByText('Telugu series', { exact: true })).toBeVisible();
        await calendar.getByRole('button', { name: 'All', exact: true }).click();
        await expect(calendar.getByText('Hindi film', { exact: true })).toBeVisible();
        await calendar.getByRole('button', { name: 'All releases language: Hindi' }).click();
        await page.getByRole('menuitem', { name: 'All languages' }).click();
        await expect(page.getByRole('menu')).toHaveCount(0);
        await expect(rows).toHaveCount(5);
        expect(requests).toHaveLength(2);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await page.evaluate(() => document.documentElement.className = 'dark');
        await page.screenshot({ path: test.info().outputPath(`calendar-filtered-${width}.png`) });

        await calendar.getByRole('button', { name: /^Open Telugu series/ }).click();
        await expect(calendar).toHaveCount(0);
        await expect(page.getByLabel('Current route')).toHaveText('/tv/201');
    });
}

test('calendar language keyboard navigation and Escape preserve the calendar', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/release-calendar.html');
    const calendar = page.getByRole('dialog', { name: 'Release calendar' });
    await expect(calendar.getByText('Telugu series', { exact: true })).toBeVisible();
    const arrow = calendar.getByRole('button', { name: 'All releases language', exact: true });
    await arrow.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect(calendar.getByRole('button', { name: /^Open / })).toHaveCount(1);
    await expect(calendar.getByText('Telugu series', { exact: true })).toBeVisible();
    await calendar.getByRole('button', { name: 'All releases language: Telugu' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(calendar.getByRole('heading', { name: 'Release calendar' })).toBeVisible();
    await expect(calendar.getByRole('button', { name: 'All releases language: Telugu' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(calendar).toHaveCount(0);
});

for (const width of [320, 360, 393, 1440]) {
    test(`2027 calendar includes late-year language films beyond page four at ${width}px`, async ({ page }) => {
        await page.setViewportSize({width, height: 852});
        const requests: string[] = [];
        page.on('request', request => { if (request.url().includes('/api/tmdb?')) requests.push(request.url()); });
        await page.goto('/tests/e2e/fixtures/release-calendar.html');
        const calendar = page.getByRole('dialog', { name: 'Release calendar' });
        await expect(calendar.getByRole('button', { name: /^Open / })).toHaveCount(5);
        const period = calendar.getByRole('combobox', { name: 'Calendar period' });
        await expect(period).toHaveValue('upcoming');
        await period.selectOption('2027');
        await expect(calendar.getByRole('heading', { name: 'January 2027' })).toBeVisible();
        await expect(calendar.getByRole('heading', { name: 'December 2027' })).toBeVisible();
        await expect(calendar.getByRole('button', { name: /^Open / })).toHaveCount(8);
        await expect(calendar.getByText('Outside 2027', {exact: true})).toHaveCount(0);
        await expect(calendar.getByText('Invalid leap date', {exact: true})).toHaveCount(0);
        await expect(calendar.getByText('Excluded French film', {exact: true})).toHaveCount(0);
        await expect(calendar.getByText('Excluded unknown film', {exact: true})).toHaveCount(0);
        expect(requests.every(url => new URL(url).searchParams.get('with_original_language') === 'en|hi|ta|te|kn|ml|pa')).toBe(true);
        await calendar.getByRole('button', { name: 'Movies language', exact: true }).click();
        await expect(page.getByRole('menuitem')).toHaveText(['All languages', 'English', 'Hindi', 'Kannada', 'Malayalam', 'Punjabi', 'Tamil', 'Telugu']);
        await page.getByRole('menuitem', { name: 'Malayalam', exact: true }).click();
        await expect(calendar.getByRole('button', { name: /^Open / })).toHaveCount(1);
        await expect(calendar.getByText('December Malayalam film', {exact: true})).toBeVisible();
        expect(requests).toHaveLength(8);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        const periodBox = (await period.boundingBox())!;
        expect(periodBox.x).toBeGreaterThanOrEqual(0);
        expect(periodBox.x + periodBox.width).toBeLessThanOrEqual(width);
        await page.screenshot({path: test.info().outputPath(`calendar-2027-${width}.png`)});
        await period.selectOption('upcoming');
        await expect(calendar.getByText('English film', {exact: true})).toBeVisible();
        await expect(calendar.getByRole('button', { name: 'Movies language', exact: true })).toBeVisible();
        expect(requests).toHaveLength(8);
    });
}

test('Back to Home stays clear of the status bar and closes a filtered calendar', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/tests/e2e/fixtures/release-calendar.html');
    await page.addStyleTag({ content: ':root { --safe-area-top: 59px; }' });
    const calendar = page.getByRole('dialog', { name: 'Release calendar' });
    await calendar.getByRole('button', { name: 'Movies', exact: true }).click();
    const back = calendar.getByRole('button', { name: 'Back to Home' });
    await expect(back).toBeInViewport();
    const box = (await back.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(59);
    expect(box.x).toBeGreaterThanOrEqual(22);
    expect(box.x).toBeLessThan(40);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await back.click();
    await expect(calendar).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Open calendar' })).toBeVisible();
});
