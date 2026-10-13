import { expect, test, type Page } from '@playwright/test';

const movie = (id: string, title: string, amount = 42) => ({
    source: { id, sourceName: 'Test fixture', sourceMovieId: id, canonicalUrl: '', verifiedTitle: title,
        releaseYear: 2026, releaseDate: '2026-10-01', filmeeMovieId: null, tmdbId: null, posterPath: null,
        lastSuccessfulFetch: '2026-10-01T10:00:00Z', sourceUpdatedAt: null },
    records: ['worldwide_gross', 'india_net'].map(metric => ({ id: `${id}-${metric}`, movieId: id,
        metric, scope: 'cumulative', language: 'all', amount, currency: 'INR', unit: 'crore' })),
    lastCheckedAt: '2026-10-01T10:00:00Z', stale: false, storage: 'fixture',
});
const hindi = { movies: [movie('opening-hindi', 'Saved Hindi Film')] };
const tamil = { movies: [movie('opening-tamil', 'Tamil Film')] };
const telugu = { movies: [movie('opening-telugu', 'Telugu Film')] };
const list = (page: Page) => page.locator('[data-route-path="/box-office"]');
const heading = (page: Page, name: string) => list(page).getByRole('heading', { name, exact: true });
const loading = (page: Page) => list(page).getByRole('status', { name: 'Loading box office' });
function gate() { let release!: () => void; const promise = new Promise<void>(resolve => { release = resolve; }); return { promise, release }; }
async function open(page: Page) {
    await page.getByRole('button', { name: 'Box Office', exact: true }).click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
}

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({ contentType: 'application/javascript',
        body: `export const useAuth = () => ({user: {id: 'opening-reader'}, loading: false});` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript',
        body: `export const DEFAULT_AVATAR = '/filmee-mark.svg'; export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
            export const mockDb = {getMe: async () => null, getUserMovies: async () => [], subscribeToUnreadNotificationCount: () => () => {}};` }));
    // Reload the same controlled app shell at its client-routed URL.
    const shell = await (await page.request.get('/tests/e2e/fixtures/box-office.html')).text();
    await page.route('**/box-office', route => route.request().isNavigationRequest()
        ? route.fulfill({ contentType: 'text/html', body: shell.replace('src="./box-office.tsx"', 'src="/tests/e2e/fixtures/box-office.tsx"') })
        : route.continue());
    await page.goto('/tests/e2e/fixtures/box-office.html');
});

for (const theme of ['dark', 'light']) {
    test(`${theme} cold opening keeps filters fixed and shows visible cards during a slow response`, async ({ page }, info) => {
        const response = gate();
        await page.route('**/api/box-office?**', async route => { await response.promise; await route.fulfill({ json: hindi }); });
        await open(page);
        await page.evaluate(theme => { document.documentElement.classList.remove('light', 'dark'); document.documentElement.classList.add(theme); }, theme);
        const select = list(page).getByRole('combobox', { name: 'Box Office language' });
        const search = list(page).getByRole('searchbox', { name: 'Search 2026 films' });
        await expect(loading(page)).toBeVisible();
        const before = { select: (await select.boundingBox())!, search: (await search.boundingBox())! };
        const header = (await list(page).getByRole('heading', { name: 'Indian Box Office' }).boundingBox())!;
        expect(before.select.y - (header.y + header.height)).toBeLessThan(75);
        const colors = await loading(page).locator('.bg-muted').first().evaluate(element => ({
            placeholder: getComputedStyle(element).backgroundColor,
            background: getComputedStyle(element.closest('main')!).backgroundColor,
        }));
        expect(colors.placeholder).not.toBe('rgba(0, 0, 0, 0)'); expect(colors.placeholder).not.toBe(colors.background);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: `/tmp/box-office-opening-${theme}-${info.project.name}.png` });
        response.release(); await expect(heading(page, 'Saved Hindi Film')).toBeVisible();
        await expect(loading(page)).toHaveCount(0);
        expect(Math.abs((await select.boundingBox())!.y - before.select.y)).toBeLessThan(1);
        expect(Math.abs((await search.boundingBox())!.y - before.search.y)).toBeLessThan(1);
    });
}

test('browser reload paints saved figures while a refresh is held, then updates totals', async ({ page }) => {
    await page.route('**/api/box-office?**', route => route.fulfill({ json: hindi }));
    await open(page); await expect(heading(page, 'Saved Hindi Film')).toBeVisible();
    await expect.poll(() => page.evaluate(() => Boolean(localStorage.getItem('filmee_box_office_v1:Hindi')))).toBe(true);
    const response = gate(); await page.unroute('**/api/box-office?**');
    await page.route('**/api/box-office?**', async route => { await response.promise; await route.fulfill({ json: { movies: [movie('opening-hindi', 'Saved Hindi Film', 47)] } }); });
    await page.reload(); await open(page); await expect(heading(page, 'Saved Hindi Film')).toBeVisible();
    await expect(loading(page)).toHaveCount(0); await expect(list(page).getByText('₹42 cr', { exact: true }).first()).toBeVisible();
    response.release(); await expect(list(page).getByText('₹47 cr', { exact: true }).first()).toBeVisible();
});

test('offline return keeps figures and recovers automatically without a retry click', async ({ page }) => {
    let fail = false;let failures=0;let successes=0;
    await page.route('**/api/box-office?**', route => {if(fail)failures++;else successes++;return route.fulfill(fail ? { status: 503, json: { error: 'Unavailable' } } : { json: hindi });});
    await open(page); await expect(heading(page, 'Saved Hindi Film')).toBeVisible();
    fail = true; await page.reload(); await open(page);
    await expect(heading(page, 'Saved Hindi Film')).toBeVisible();await expect.poll(()=>failures).toBeGreaterThan(0);
    await expect(list(page).getByRole('heading', { name: 'Collections unavailable' })).toHaveCount(0);
    const before=successes;fail = false;await expect.poll(()=>successes).toBeGreaterThan(before);
    await expect(list(page).getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0);
    await expect(heading(page, 'Saved Hindi Film')).toBeVisible();
});

test('a successful empty response clears saved films so they cannot reappear on reload', async ({ page }) => {
    let empty = false; let pending: ReturnType<typeof gate> | undefined;
    await page.route('**/api/box-office?**', async route => {
        if (pending) await pending.promise;
        await route.fulfill({ json: empty ? { movies: [] } : hindi });
    });
    await open(page); await expect(heading(page, 'Saved Hindi Film')).toBeVisible();
    empty = true; await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(list(page).getByRole('heading', { name: 'Collections unavailable' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('filmee_box_office_v1:Hindi'))).toBeNull();
    pending = gate(); await page.reload(); await open(page);
    await expect(loading(page)).toBeVisible(); await expect(heading(page, 'Saved Hindi Film')).toHaveCount(0);
    pending.release(); await expect(list(page).getByRole('heading', { name: 'Collections unavailable' })).toBeVisible();
});

test('rapid language changes never display another language or a late cancelled result', async ({ page }) => {
    const delayed = gate();
    await page.route('**/api/box-office?**', async route => {
        const language = new URL(route.request().url()).searchParams.get('language');
        if (language === 'Tamil') { await delayed.promise; await route.fulfill({ json: tamil }).catch(() => {}); }
        else await route.fulfill({ json: language === 'Telugu' ? telugu : hindi });
    });
    await open(page); await expect(heading(page, 'Saved Hindi Film')).toBeVisible();
    const select = list(page).getByRole('combobox', { name: 'Box Office language' });
    await select.selectOption('Tamil'); await expect(loading(page)).toBeVisible(); await expect(heading(page, 'Saved Hindi Film')).toHaveCount(0);
    await select.selectOption('Telugu'); await expect(heading(page, 'Telugu Film')).toBeVisible();
    delayed.release(); await expect(select).toHaveValue('Telugu'); await expect(heading(page, 'Tamil Film')).toHaveCount(0);
    await expect(heading(page, 'Telugu Film')).toBeVisible();
});

test('foreground resume refreshes in place and reopening retains the catalogue', async ({ page }) => {
    let requests = 0; let pending: ReturnType<typeof gate> | undefined;
    await page.route('**/api/box-office?**', async route => { requests++; if (pending) await pending.promise; await route.fulfill({ json: hindi }); });
    await open(page); await expect(heading(page, 'Saved Hindi Film')).toBeVisible();
    const before = requests; pending = gate();
    await page.evaluate(() => { window.dispatchEvent(new Event('pageshow')); window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); });
    await expect.poll(() => requests).toBe(before + 1);
    await expect(heading(page, 'Saved Hindi Film')).toBeVisible(); await expect(loading(page)).toHaveCount(0);
    pending.release(); pending = undefined;
    await list(page).getByRole('button', { name: 'Go back', exact: true }).click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    pending = gate(); await open(page); await expect(heading(page, 'Saved Hindi Film')).toBeVisible(); await expect(loading(page)).toHaveCount(0);
    pending.release();
});

test('reduced motion and unavailable browser storage still give a visible first load and retry', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { Storage.prototype.getItem = () => { throw new Error('Denied'); }; Storage.prototype.setItem = () => { throw new Error('Denied'); }; });
    const response = gate(); let fail = true;
    await page.route('**/api/box-office?**', async route => { await response.promise; await route.fulfill(fail ? { status: 503, json: { error: 'Unavailable' } } : { json: hindi }); });
    await open(page); await expect(loading(page)).toBeVisible();
    expect(await loading(page).locator('.bg-muted').first().evaluate(element => getComputedStyle(element).animationName)).toBe('none');
    response.release(); await expect(list(page).getByRole('heading', { name: 'Collections unavailable' })).toBeVisible();
    fail = false; await list(page).getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(heading(page, 'Saved Hindi Film')).toBeVisible();
});
