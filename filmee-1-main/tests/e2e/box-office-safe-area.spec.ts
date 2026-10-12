import { expect, test, type Page } from '@playwright/test';

const cases = [
    { name: 'notched iPhone PWA', width: 390, height: 844, top: 59, bottom: 34, side: 0, font: 16, standalone: true },
    { name: 'compact iPhone PWA', width: 320, height: 740, top: 20, bottom: 0, side: 0, font: 16, standalone: true },
    { name: '375px iPhone PWA', width: 375, height: 812, top: 44, bottom: 34, side: 0, font: 16, standalone: true },
    { name: '430px iPhone PWA', width: 430, height: 932, top: 59, bottom: 34, side: 0, font: 16, standalone: true },
    { name: 'landscape PWA', width: 844, height: 390, top: 0, bottom: 21, side: 59, font: 16, standalone: true },
    { name: 'larger text PWA', width: 320, height: 740, top: 59, bottom: 34, side: 0, font: 24, standalone: true },
    { name: 'ordinary mobile browser', width: 390, height: 844, top: 0, bottom: 0, side: 0, font: 16, standalone: false },
];

async function settled(page: Page, path: string) {
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', path);
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
}

for (const layout of cases) {
    test(`${layout.name} keeps Box Office headers tappable and the final content above navigation`, async ({ page, isMobile }) => {
        test.skip(!isMobile, 'Phone safe-area regression.');
        test.setTimeout(60_000);
        await page.setViewportSize({ width: layout.width, height: layout.height });
        await page.addInitScript(standalone => {
            Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone });
        }, layout.standalone);
        await page.route('https://**/*', route => route.abort());
        // Authenticate the existing fixture shell without contacting account services.
        await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({
            contentType: 'application/javascript',
            body: `export const useAuth = () => ({user: {id: 'safe-area-reader'}, loading: false});`,
        }));
        await page.route('**/mockDb.ts*', route => route.fulfill({
            contentType: 'application/javascript',
            body: `export const DEFAULT_AVATAR = '/filmee-mark.svg';
                export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
                export const mockDb = {getMe: async () => null, getUserMovies: async () => []};`,
        }));
        await page.goto('/tests/e2e/fixtures/box-office.html');
        // Desktop browsers report zero env() insets. Inject device insets into the
        // same variables used by production to exercise iOS standalone geometry.
        await page.addStyleTag({ content: `:root { --safe-area-top: ${layout.top}px;
            --safe-area-bottom: ${layout.bottom}px; --safe-area-left: ${layout.side}px;
            --safe-area-right: ${layout.side}px; font-size: ${layout.font}px; }` });
        await expect(page.locator('.app-shell')).toHaveAttribute('data-standalone', String(layout.standalone));
        await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
        await page.getByRole('button', { name: 'Box Office', exact: true }).click();
        await settled(page, '/box-office');

        async function safeHeader(path: string) {
            const route = page.locator(`[data-route-path="${path}"]`);
            const back = route.getByRole('button', { name: 'Go back', exact: true });
            const title = route.getByRole('heading', { name: 'Indian Box Office', exact: true });
            const backBox = (await back.boundingBox())!;
            const titleBox = (await title.boundingBox())!;
            expect(backBox.y).toBeGreaterThanOrEqual(layout.top + layout.font);
            expect(titleBox.y).toBeGreaterThanOrEqual(layout.top + layout.font);
            expect(backBox.height).toBeGreaterThanOrEqual(44);
            expect(backBox.x).toBeGreaterThanOrEqual(layout.side + layout.font);
            expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(layout.width - layout.side - layout.font);
            expect(await back.evaluate(element => {
                const r = element.getBoundingClientRect();
                const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                return Boolean(hit && element.contains(hit));
            })).toBe(true);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        }

        await safeHeader('/box-office');
        // Safari zooms text entries smaller than 16px, which can pan the page
        // above the safe area. Cover both catalogue controls and the new report.
        const search = page.getByRole('searchbox', { name: 'Search 2026 films' });
        expect(await search.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
        expect(await page.getByRole('combobox', { name: 'Box Office language' }).evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
        for (const film of [
            { language: 'Hindi', title: 'Drishyam: The Conclusion' },
            { language: 'English', title: 'Spider-Man: Brand New Day' },
            { language: 'Tamil', title: 'Jailer 2' },
        ]) {
            await page.getByRole('combobox', { name: 'Box Office language' }).selectOption(film.language);
            await page.getByRole('searchbox', { name: 'Search 2026 films' }).fill(film.title);
            const card = page.getByRole('link').filter({ has: page.getByRole('heading', { name: film.title, exact: true }) });
            await card.click();
            const path = new URL(page.url()).pathname;
            await settled(page, path);
            await safeHeader(path);
            const route = page.locator(`[data-route-path="${path}"]`);
            await expect(route.getByRole('heading', { name: film.title, exact: true })).toBeVisible();
            if (film.title === 'Jailer 2') {
                const report = route.getByRole('region', { name: 'Detailed advance bookings' });
                await expect(report).toBeVisible();
                for (const control of await report.locator('select, input[type="search"]').all()) {
                    expect(await control.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
                }
                // Open every section: the longest view must still stay inside
                // side safe areas and scroll clear of the bottom navigation.
                for (const summary of await report.locator('details > summary').all()) {
                    if (!(await summary.evaluate(element => element.parentElement!.hasAttribute('open')))) await summary.click();
                }
                expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
                if (layout.name === 'notched iPhone PWA') {
                    await report.getByRole('button', { name: 'View all cities' }).click();
                    const citySearch = report.getByRole('searchbox', { name: 'Search reported cities' });
                    await citySearch.focus();
                    // Emulate a smaller keyboard viewport; this checks the
                    // flow layout, not Safari's physical keyboard/panning.
                    await page.setViewportSize({ width: layout.width, height: 460 });
                    await citySearch.scrollIntoViewIfNeeded();
                    await citySearch.fill('Chennai');
                    await expect(report.getByRole('heading', { name: 'Chennai', exact: true })).toBeVisible();
                    const fieldBox = (await citySearch.boundingBox())!;
                    expect(fieldBox.y).toBeGreaterThanOrEqual(0);
                    expect(fieldBox.y + fieldBox.height).toBeLessThanOrEqual(460);
                    await citySearch.evaluate(element => (element as HTMLElement).blur());
                    await page.setViewportSize({ width: layout.width, height: layout.height });
                    await expect(citySearch).toHaveValue('Chennai');
                    await page.mouse.wheel(0, -10000);
                    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
                    await safeHeader(path);
                }
            }
            if (layout.name === 'notched iPhone PWA') {
                await page.screenshot({ path: `/tmp/box-office-pwa-${film.language.toLowerCase()}.png` });
            }
            // Use scroll intent so the route's brief scroll-restoration guard
            // releases, then wait for the browser's smooth scroll to finish.
            await route.evaluate(async element => {
                await Promise.allSettled(element.getAnimations({ subtree: true }).map(animation => animation.finished));
                (document.activeElement as HTMLElement)?.blur();
            });
            await page.keyboard.press('End');
            await expect.poll(async () => {
                const footer = (await route.locator('footer').boundingBox())!;
                const navigation = (await page.getByRole('navigation', { name: 'Primary navigation' }).boundingBox())!;
                return footer.y + footer.height - navigation.y;
            }).toBeLessThanOrEqual(-layout.font);
            await page.mouse.wheel(0, -await page.evaluate(() => document.documentElement.scrollHeight));
            await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
            await route.getByRole('button', { name: 'Go back', exact: true }).click();
            await settled(page, '/box-office');
            // Back retains the list's reading position, including any scroll
            // needed to reach a card at larger text sizes.
            await page.mouse.wheel(0, -10000);
            await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
            await safeHeader('/box-office');
            await expect(page.getByRole('combobox', { name: 'Box Office language' })).toHaveValue(film.language);
        }
    });
}
