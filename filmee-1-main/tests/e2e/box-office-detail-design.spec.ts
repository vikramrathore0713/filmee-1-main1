import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import {boxOfficeFixture,mockBoxOfficeFixture} from './helpers/box-office-fixture';

async function film(page: Page, title: string, language = 'Tamil') {
    await page.goto('/tests/e2e/fixtures/box-office.html');
    await page.clock.install({ time: new Date('2026-10-11T16:30:00Z') });
    await page.getByRole('button', { name: 'Box Office', exact: true }).click();
    await page.getByRole('combobox', { name: 'Box Office language' }).selectOption(language);
    await page.getByRole('searchbox', { name: 'Search 2026 films' }).fill(title);
    await page.locator('[data-route-path="/box-office"]').getByRole('link').filter({ has: page.getByRole('heading', { name: title, exact: true }) }).click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    return page.locator(`[data-route-path="${new URL(page.url()).pathname}"]`);
}

test.beforeEach(async ({ page }) => {
    await mockBoxOfficeFixture(page);
    await page.route('https://**/*', route => route.abort());
    // The source's existing TMDB artwork, used only in the isolated fixture.
    await page.route('https://image.tmdb.org/t/p/w342/upwdEyhhYZ7pT2hD535fr2MGfpx.jpg', route => route.fulfill({ contentType: 'image/jpeg', path: fileURLToPath(new URL('../fixtures/box-office/jailer-poster.jpg', import.meta.url)) }));
});

for (const width of [320, 375, 390, 430, 1440]) {
    for (const theme of ['dark', 'light']) {
        test(`advance detail follows the reference hierarchy at ${width}px in ${theme}`, async ({ page }, info) => {
            await page.setViewportSize({ width, height: 852 });
            const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
            const detail = await film(page, 'Jailer 2');
            await page.evaluate(theme => { document.documentElement.classList.remove('light', 'dark'); document.documentElement.classList.add(theme); document.documentElement.style.colorScheme = theme; }, theme);
            const hero = detail.getByRole('region', { name: 'Advance booking summary' });
            await expect(hero).toContainText('₹9.25 cr'); await expect(hero).toContainText('4,98,429');
            const headline = hero.locator('[data-box-office-headline]');
            const controls = detail.getByRole('region', { name: 'Explore bookings' });
            const headlineBox = (await headline.boundingBox())!, controlsBox = (await controls.boundingBox())!;
            expect(headlineBox.y + headlineBox.height).toBeLessThan(controlsBox.y);
            expect(headlineBox.y + headlineBox.height).toBeLessThan(450);
            expect(await headline.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(36);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
            await expect(detail.getByRole('checkbox')).toHaveCount(0);
            for (const control of await controls.locator('select').all()) expect(await control.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
            await page.screenshot({ path: info.outputPath(`advance-hero-${theme}-${width}.png`) });
            const cities = detail.locator('[data-report-section="city"]');
            await cities.scrollIntoViewIfNeeded();
            await expect(cities.getByRole('searchbox')).toHaveCount(0);
            await expect(cities.locator('li')).toHaveCount(4);
            const first = cities.locator('li').first();
            expect((await first.boundingBox())!.height).toBeLessThan(125);
            await expect(first.getByRole('progressbar')).toHaveAttribute('value', /\d/);
            await page.screenshot({ path: info.outputPath(`advance-cities-${theme}-${width}.png`) });
            await first.locator('summary').click();
            await expect(first.getByText('Sold-out shows', { exact: true })).toBeVisible();
            await expect(first.getByText('Occupancy', { exact: true })).toBeVisible();
            await cities.getByRole('button', { name: 'View all cities' }).click();
            await cities.getByRole('searchbox').fill('Bengaluru');
            await expect(cities.locator('li')).toHaveCount(1);
            await expect(cities.getByRole('heading', { name: 'Bengaluru', exact: true })).toBeVisible();
            expect(errors).toEqual([]);
        });
    }
}

test('advanced filters use an accessible bottom sheet and retain values after closing', async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const detail = await film(page, 'Jailer 2');
    const trigger = detail.getByRole('button', { name: /^Filters/ });
    await trigger.click();
    const sheet = page.getByRole('dialog', { name: 'Booking filters' });
    const panel = page.locator('.bo-options-sheet');
    await expect(sheet.getByRole('heading', { name: 'Booking filters' })).toBeVisible();
    await expect.poll(async () => { const box = (await panel.boundingBox())!; return Math.abs(box.y + box.height - 844); }).toBeLessThan(2);
    await sheet.getByRole('checkbox').check();
    await page.screenshot({ path: info.outputPath('booking-filters-390.png') });
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(trigger).toHaveAttribute('data-active', 'true');
    await trigger.click();
    await expect(sheet.getByRole('checkbox')).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('long titles and large figures fit at compact widths with reduced motion', async ({ page, request }, info) => {
    const body = await boxOfficeFixture('Tamil','sacnilk-advance-Jailer_2_2025');
    const movie = body.movies[0];
    movie.source.filmeeTitle = 'A Very Long Movie Title: The Final Chapter of an Extraordinary Journey';
    movie.advanceReport.languageTotals.find((row: { language: string }) => row.language === 'tamil').gross.value = 123456.789;
    await page.route('**/api/box-office*movie=*', route => route.fulfill({ json: body }));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [320, 430]) {
        await page.setViewportSize({ width, height: 852 });
        const detail = await film(page, 'Jailer 2');
        const hero = detail.getByRole('region', { name: 'Advance booking summary' });
        await expect(hero.getByRole('heading')).toHaveText(movie.source.filmeeTitle);
        await expect(hero).toContainText('₹1,23,456.789 cr');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        for (const element of await hero.locator('.bo-movie-title, .bo-headline, dd').all()) {
            expect(await element.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
        }
        await page.screenshot({ path: info.outputPath(`long-title-${width}.png`) });
        await detail.getByRole('button', { name: 'Filters', exact: true }).click();
        const sheet = page.getByRole('dialog', { name: 'Booking filters' });
        await expect(sheet.getByRole('checkbox')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(sheet).toHaveCount(0);
    }
});

for (const theme of ['dark', 'light']) {
    test(`released film uses matching cards and preserves daily data in ${theme}`, async ({ page }, info) => {
        await page.setViewportSize({ width: 393, height: 852 });
        const detail = await film(page, 'Drishyam: The Conclusion', 'Hindi');
        await page.evaluate(theme => { document.documentElement.classList.remove('light', 'dark'); document.documentElement.classList.add(theme); document.documentElement.style.colorScheme = theme; }, theme);
        const hero = detail.getByRole('region', { name: 'Collection summary' });
        await expect(hero).toContainText('₹366.5 cr');
        await expect(hero).toContainText('₹232.5 cr');
        const latest = detail.locator('[aria-label="Latest reported daily collection"]');
        await expect(latest).toContainText('₹15.5 cr'); await expect(latest).toContainText('Day 6');
        await expect(latest).toContainText('Latest reported');
        await expect(detail.getByRole('table')).toBeVisible();
        await page.screenshot({ path: info.outputPath(`released-hero-${theme}.png`) });
        await detail.getByRole('button', { name: 'View all days (6)' }).click();
        await expect(detail.getByRole('row')).toHaveCount(7);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
}

test.describe('collection fetch time in a browser outside India', () => {
    test.use({ timezoneId: 'America/New_York' });
    for (const width of [320, 393]) {
        for (const theme of ['dark', 'light']) {
            test(`${theme} ${width}px: worldwide fetch and source timestamp stay distinct`, async ({ page }, info) => {
                const body = await boxOfficeFixture('Hindi', 'sacnilk-drishyam-conclusion-2026');
                const movie = body.movies[0];
                movie.source.sourceUpdatedAt = '2026-10-02T00:00:00Z';
                movie.source.lastSuccessfulFetch = '2026-10-13T13:00:00Z';
                movie.lastCheckedAt = '2026-10-14T10:00:00Z';
                for (const record of movie.records) record.importedAt = record.scope === 'daily' ? '2026-10-13T15:00:00Z' : '2026-10-12T13:31:41Z';
                await page.route('**/api/box-office*movie=*', route => route.fulfill({ json: body }));
                await page.setViewportSize({ width, height: 852 });
                const detail = await film(page, 'Drishyam: The Conclusion', 'Hindi');
                await page.clock.setFixedTime(new Date('2026-10-14T12:00:00Z'));
                await page.evaluate(theme => { document.documentElement.classList.remove('light', 'dark'); document.documentElement.classList.add(theme); }, theme);
                const hero = detail.getByRole('region', { name: 'Collection summary' });
                await expect(hero).toContainText(/Filmee fetched 12 Oct.*7:01\s*pm IST/i);
                await expect(hero).not.toContainText(/Updated|1 Oct|13 Oct|14 Oct/);
                await expect(hero).toContainText('₹366.5 cr');
                await expect(detail.locator('[aria-label="Latest reported daily collection"]')).toContainText('₹15.5 cr');
                await detail.locator('summary').filter({ hasText: 'Data freshness' }).click();
                await expect(detail.getByText(/Source timestamp 2 Oct.*5:30\s*am IST/i)).toBeVisible();
                await expect(detail.getByText('Fetched shows when Filmee retrieved the worldwide total. It does not mean the source published new figures at that time.')).toBeVisible();
                expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
                await hero.screenshot({ path: info.outputPath(`collection-fetched-${theme}-${width}.png`) });
            });
        }
    }
});
