import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const list = (page: Page) => page.locator('[data-route-path="/box-office"]');
const card = (page: Page, title: string) => list(page).getByRole('link').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const longTitle = 'Doraemon the Movie: New Nobita and the Castle of the Undersea Devil';

test.beforeEach(async ({ page, request }) => {
    const seed = (await (await request.get('/api/box-office?language=Hindi&movie=sacnilk-advance-Jailer_2_2025')).json()).movies[0];
    // Reference figures are confined to the fixture. Production continues reading
    // the existing API, source artwork, language calculations and refresh hook.
    const hindi = seed.advanceReport.formats.find((row: any) => row.language === 'hindi');
    hindi.gross.value = .0577; hindi.tickets.value = 2610; hindi.shows = 349;
    const total = seed.advanceReport.languageTotals.find((row: any) => row.language === 'hindi');
    if (total) total.gross.value = .0577;
    const released = (id: string, title: string, releaseDate: string, amount: number) => ({
        source: { ...seed.source, id, verifiedTitle: title, filmeeTitle: title, releaseDate, advanceOnly: false, advanceBookingUrl: undefined, posterPath: null },
        records: ['worldwide_gross', 'india_net'].map(metric => ({ ...seed.records[0], id: `${id}-${metric}`, movieId: id, metric, scope: 'cumulative', language: 'all', amount })),
        lastCheckedAt: seed.lastCheckedAt, stale: false, storage: 'visual-fixture',
    });
    const movies = [seed, released('sacnilk-99001', 'Gondhal', '2026-10-09', .04), released('sacnilk-99002', longTitle, '2026-10-02', 15.78)];
    await page.route('https://**/*', route => route.abort());
    await page.route('https://image.tmdb.org/**', route => route.fulfill({ contentType: 'image/jpeg', path: fileURLToPath(new URL('../fixtures/box-office/jailer-poster.jpg', import.meta.url)) }));
    await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({ contentType: 'application/javascript', body: `export const useAuth = () => ({user: {id: 'catalogue-reader'}, loading: false});` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `export const DEFAULT_AVATAR = '/filmee-mark.svg'; export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = ''; export const mockDb = {getMe: async () => null, getUserMovies: async () => [], subscribeToUnreadNotificationCount: () => () => {}};` }));
    await page.route('**/api/box-office?**', route => {
        const id = new URL(route.request().url()).searchParams.get('movie');
        return route.fulfill({ json: { movies: id ? movies.filter(movie => movie.source.id === id) : movies } });
    });
    await page.goto('/tests/e2e/fixtures/box-office.html');
    await page.clock.install({ time: new Date('2026-10-11T16:30:00Z') });
});

async function open(page: Page) {
    await page.getByRole('button', { name: 'Box Office', exact: true }).click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await expect(card(page, 'Jailer 2')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.clock.runFor(600);
}

for (const width of [390, 430]) for (const theme of ['dark', 'light']) {
    test(`reference card hierarchy at ${width}px in ${theme}`, async ({ page }, info) => {
        await page.setViewportSize({ width, height: 844 }); await open(page);
        await page.evaluate(theme => { document.documentElement.classList.remove('light', 'dark'); document.documentElement.classList.add(theme); }, theme);
        const catalogue = list(page);
        const search = (await catalogue.getByRole('searchbox', { name: 'Search 2026 films' }).boundingBox())!;
        const language = (await catalogue.getByRole('combobox', { name: 'Box Office language' }).boundingBox())!;
        expect(Math.abs(search.y - language.y)).toBeLessThan(1); expect(search.width).toBeGreaterThan(language.width * 3);
        expect(language.height).toBeGreaterThanOrEqual(44);
        await expect(card(page, 'Jailer 2')).toContainText('15 Oct 2026 · Upcoming');
        await expect(card(page, 'Jailer 2')).toContainText('Advance booking · Hindi');
        await expect(card(page, 'Jailer 2')).toContainText('₹5.77 lakh');
        await expect(card(page, 'Jailer 2').locator('.bo-catalog-tickets')).toContainText('2,610');
        await expect(card(page, 'Gondhal')).toContainText('India net ₹0.04 cr');
        expect(await card(page, 'Gondhal').locator('.bo-catalog-tickets').count()).toBe(0);
        expect(await catalogue.getByRole('heading', { name: 'Indian Box Office' }).evaluate(el => getComputedStyle(el).fontFamily)).toContain('Manrope');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: info.outputPath(`catalogue-${theme}-${width}.png`) });
    });
}

test('390px card proportions follow the supplied 950px-wide reference cards', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 }); await open(page);
    const first = card(page, 'Jailer 2'), second = card(page, 'Gondhal');
    const bounds = (await first.boundingBox())!, poster = (await first.locator('.bo-catalog-poster').boundingBox())!;
    // Measured reference: card 950×537, poster 216×327, 30px inset and gap.
    // Normalize to the real card width instead of asserting implementation CSS.
    expect(Math.abs(poster.width - bounds.width * 216 / 950)).toBeLessThan(1.5);
    expect(Math.abs(poster.height - bounds.width * 327 / 950)).toBeLessThan(2);
    expect(Math.abs(poster.x - bounds.x - bounds.width * 30 / 950)).toBeLessThan(1.5);
    expect(Math.abs(bounds.height - bounds.width * 537 / 950)).toBeLessThan(3);
    expect(Math.abs((await second.boundingBox())!.height - bounds.width * 385 / 950)).toBeLessThan(3);
    const tokens = await first.evaluate(el => ({ radius: parseFloat(getComputedStyle(el).borderRadius), color: getComputedStyle(el).backgroundColor }));
    expect(Math.abs(tokens.radius - bounds.width * 48 / 950)).toBeLessThan(1.5); expect(tokens.color).toBe('rgb(28, 26, 30)');
});

test('long titles and larger text grow cards naturally at 320 and 375px', async ({ page }, info) => {
    for (const width of [320, 375]) {
        await page.setViewportSize({ width, height: 844 });
        if (width === 320) await open(page);
        const long = card(page, longTitle), short = card(page, 'Gondhal');
        expect((await long.boundingBox())!.height).toBeGreaterThan((await short.boundingBox())!.height + 30);
        expect(await long.locator('h2').evaluate(el => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: info.outputPath(`catalogue-long-title-${width}.png`) });
    }
    await page.setViewportSize({ width: 320, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addStyleTag({ content: ':root{font-size:24px}' });
    await list(page).getByRole('combobox', { name: 'Box Office language' }).selectOption('Malayalam');
    await expect(list(page).getByRole('combobox', { name: 'Box Office language' })).toHaveValue('Malayalam');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await card(page, longTitle).scrollIntoViewIfNeeded();
    expect(await card(page, longTitle).locator('h2').evaluate(el => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: info.outputPath('catalogue-larger-text-320.png') });
});

test('search, language selection, detail navigation and title back target keep working', async ({ page }) => {
    await open(page);
    const search = list(page).getByRole('searchbox', { name: 'Search 2026 films' });
    await search.fill('gondhal'); await expect(list(page).locator('[data-box-office-card]')).toHaveCount(1);
    await list(page).getByRole('combobox', { name: 'Box Office language' }).selectOption('Tamil'); await expect(search).toHaveValue('');
    await card(page, 'Jailer 2').click();
    await expect(page).toHaveURL(/movie-advance-Jailer_2_2025\?language=Tamil$/);
    const detail = page.locator('[data-route-path="/box-office/movie-advance-Jailer_2_2025"]');
    await expect(detail.getByRole('region', { name: 'Detailed advance bookings' })).toBeVisible();
    expect(await detail.getByRole('heading', { name: 'Indian Box Office' }).evaluate(el => getComputedStyle(el).fontFamily)).toContain('Manrope');
    await detail.getByRole('button', { name: 'Go back', exact: true }).click();
    await expect(list(page).getByRole('combobox', { name: 'Box Office language' })).toHaveValue('Tamil');
    await list(page).getByRole('button', { name: 'Go back', exact: true }).click();
    await expect(page).toHaveURL(/\/home$/);
});
