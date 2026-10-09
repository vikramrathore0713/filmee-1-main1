import { expect, test } from '@playwright/test';

const account = { id: 'home-tour-member', username: 'newfilmfan', displayName: 'New film fan', isProfileSetup: true, profileImageUrl: '/filmee-mark.svg' };

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { results: [], total_pages: 1 } }));
    await page.route('**/utils/pwaInstallEnvironment.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: 'export const getInstallIssue = () => null;',
    }));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `const account = ${JSON.stringify(account)};
        const current = () => ({ ...account, lastHomeOpenedAt: localStorage.getItem('home-tour-test-visit') || undefined });
        export const authSessionService = { getCachedUser: current, subscribe: callback => { callback(current()); return () => {}; } };`,
    }));
    await page.route('**/services/trendingMovieService.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
        const films = [{ id: '42', title: 'A new film', year: 2026, poster: '/filmee-mark.svg', rating: 8, media_type: 'movie' }];
        export const readTrendingMoviesCache = () => films;
        export const fetchTrendingMovies = async () => films;`,
    }));
    await page.route('**/mockDb.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_API = '/api/tmdb';
        export const TMDB_IMAGE_BASE = '/images';
        export const TMDB_BACKDROP_BASE = '/images';
        const account = ${JSON.stringify(account)};
        export const mockDb = {
            currentUser: account, getMe: async () => account,
            updateUser: async (_id, patch) => { if (patch.lastHomeOpenedAt) localStorage.setItem('home-tour-test-visit', patch.lastHomeOpenedAt); },
            getUserMovies: async () => [],
            subscribeToUnreadNotificationCount: (_id, callback) => { callback(0); return () => {}; },
            subscribeToDialogs: callback => { callback([]); return () => {}; },
            subscribeToReviews: callback => { callback([]); return () => {}; },
            getBadgeEligibleReviewCounts: async () => ({}),
        };`,
    }));
    await page.goto('/tests/e2e/fixtures/home-review-share.html');
});

test('connects Create and Box Office then shows installation as the final tutorial step', async ({ page }, testInfo) => {
    const next = page.getByRole('button', { name: 'Next', exact: true });
    await expect(page.getByRole('heading', { name: 'Search films, series, and people' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Install Filmee' })).toHaveCount(0);
    await next.click();
    await next.click();
    await expect(page.getByRole('heading', { name: 'Start with a Dialog or Review' })).toBeVisible();
    const create = (await page.locator('nav [data-home-tour-anchor="compose"]').boundingBox())!;
    const card = (await page.locator('[data-home-tour-card]').boundingBox())!;
    const pointer = (await page.locator('[data-home-tour-pointer]').boundingBox())!;
    const spotlight = (await page.locator('[data-home-tour-spotlight="compose"]').boundingBox())!;
    expect(spotlight.x).toBeCloseTo(create.x - 6, 0);
    expect(spotlight.y).toBeCloseTo(create.y - 6, 0);
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
        expect(card.x - create.x - create.width).toBeCloseTo(18, 0);
        expect(pointer.y + pointer.height / 2).toBeCloseTo(create.y + create.height / 2, 0);
    } else {
        expect(create.y - card.y - card.height).toBeCloseTo(18, 0);
        expect(pointer.x + pointer.width / 2).toBeCloseTo(create.x + create.width / 2, 0);
    }
    await page.screenshot({ path: testInfo.outputPath('onboarding-create.png') });

    await next.click();
    await expect(page.getByRole('heading', { name: 'Explore Box Office' })).toBeVisible();
    await expect(page.getByText(/Box Office icon to track film collections/)).toBeVisible();
    await expect(page.locator('[data-home-tour-spotlight="box-office"]')).toBeInViewport();
    await next.click();
    await next.click();
    await expect(page.locator('[data-home-tour-step="install"]')).toHaveCount(1);
    await expect(page.getByRole('heading', { name: 'Add Filmee to your home screen' })).toBeVisible();
    await expect(page.getByText('6 of 6')).toBeInViewport();
    await expect(page.getByRole('figure', { name: 'Installation preview' })).toBeVisible();
    const android = await page.evaluate(() => /Android/.test(navigator.userAgent));
    await expect(page.getByRole('list', { name: android ? 'Android steps' : 'iPhone and iPad steps' })).toBeVisible();
    await page.getByRole('button', { name: 'iPhone / iPad', exact: true }).click();
    await expect(page.getByRole('list', { name: 'iPhone and iPad steps' })).toContainText('Open as Web App');
    await page.screenshot({ path: testInfo.outputPath('onboarding-install-iphone.png') });
    await page.getByRole('button', { name: 'Android', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Android steps' })).toContainText('Install app');
    await page.screenshot({ path: testInfo.outputPath('onboarding-install-android.png') });
    await expect(page.getByRole('button', { name: 'Not now', exact: true })).toBeInViewport();
    await page.getByRole('button', { name: 'Not now', exact: true }).click();
    await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Install Filmee' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
    await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Install Filmee' })).toHaveCount(0);
});

test('lets a new member finish the tutorial before receiving automatic returning-user install help', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Search films, series, and people' })).toBeVisible();
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('button', { name: 'Skip app tour', exact: true }).click();
    await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Install Filmee' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
    await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
    const mobile = await page.evaluate(() => /iPhone|iPad|iPod|Android/.test(navigator.userAgent));
    await expect(page.getByRole('dialog', { name: 'Install Filmee' })).toHaveCount(mobile ? 1 : 0);
});

test('keeps the icon-only Box Office beside search on a narrow phone and respects reduced motion', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole('button', { name: 'Skip app tour' }).click();
    const boxOffice = page.getByRole('button', { name: 'Box Office', exact: true });
    const search = page.getByRole('button', { name: 'Search titles or people' });
    await expect(boxOffice).toHaveCount(1);
    await expect(page.locator('header')).toContainText('FILMEE');
    await expect(boxOffice).toHaveText('');
    expect(await boxOffice.evaluate(element => element.closest('header') !== null)).toBe(true);
    const boxOfficeBounds = (await boxOffice.boundingBox())!;
    const searchBounds = (await search.boundingBox())!;
    expect(boxOfficeBounds.width).toBeGreaterThanOrEqual(44);
    expect(boxOfficeBounds.height).toBeGreaterThanOrEqual(44);
    expect(searchBounds.x - boxOfficeBounds.x - boxOfficeBounds.width).toBeCloseTo(8, 0);
    expect(boxOfficeBounds.y).toBeCloseTo(searchBounds.y, 0);
    expect(await boxOffice.evaluate(element => getComputedStyle(element).color)).toBe(await search.evaluate(element => getComputedStyle(element).color));
    expect(await boxOffice.evaluate(element => getComputedStyle(element, '::before').animationName)).toBe('none');
    await page.screenshot({ path: testInfo.outputPath('home-header-box-office.png') });

    await search.click();
    await expect(page.getByRole('combobox')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.getByRole('button', { name: 'Close search' }).click();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await boxOffice.evaluate(element => getComputedStyle(element, '::before').animationName)).toBe('none');
    await boxOffice.click();
    await expect(page).toHaveURL(/\/box-office$/);
});


test('keeps the final install guide scrollable and its optional dismissal visible on a short phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Not now', exact: true })).toBeInViewport();
    await page.getByRole('button', { name: 'iPhone / iPad', exact: true }).click();
    const last = page.getByRole('list', { name: 'iPhone and iPad steps' }).locator('li').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await expect(last).toContainText('Open as Web App');
    await expect(page.getByRole('button', { name: 'Not now', exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.getByRole('button', { name: 'Not now', exact: true }).click();
    await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
});


test('keeps install instructions in the final tutorial step even when launched as an installed app', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { configurable: true, value: true }));
    await page.evaluate(() => localStorage.removeItem('home-tour-test-visit'));
    await page.reload();
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Add Filmee to your home screen' })).toBeVisible();
    await expect(page.getByRole('list', { name: /steps/ })).toBeVisible();
    await expect(page.getByText(/You’re using the app already/)).toBeVisible();
    await page.getByRole('button', { name: 'Start exploring', exact: true }).click();
    await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
});

test('offers the native install action when the browser makes it available', async ({ page }) => {
    await page.evaluate(() => {
        const event = new Event('beforeinstallprompt', { cancelable: true });
        Object.assign(event, {
            prompt: async () => { (window as any).__installCalls = ((window as any).__installCalls || 0) + 1; },
            userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
        });
        window.dispatchEvent(event);
    });
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('button', { name: 'Install Filmee', exact: true }).click();
    expect(await page.evaluate(() => (window as any).__installCalls)).toBe(1);
    await expect(page.getByText(/You’re using the app already/)).toBeVisible();
    await page.getByRole('button', { name: 'Start exploring', exact: true }).click();
    await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
});

for (const phone of [
    { name: 'notched portrait PWA', width: 393, height: 852, insets: { top: 59, bottom: 34, left: 0, right: 0 }, fontSize: 16 },
    { name: 'short phone with larger text', width: 360, height: 640, insets: { top: 59, bottom: 34, left: 0, right: 0 }, fontSize: 20 },
    { name: 'notched landscape PWA', width: 852, height: 393, insets: { top: 0, bottom: 21, left: 59, right: 59 }, fontSize: 16 },
]) {
    test(`bounds the install tutorial and keeps dismissal fixed on ${phone.name}`, async ({ page, browserName }, testInfo) => {
        test.skip(browserName !== 'chromium', 'Actual CSS safe-area emulation requires CDP.');
        await page.setViewportSize({ width: phone.width, height: phone.height });
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: phone.insets });
        await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { configurable: true, value: true }));
        await page.evaluate(() => localStorage.removeItem('home-tour-test-visit'));
        await page.reload();
        await page.addStyleTag({ content: `:root { font-size: ${phone.fontSize}px; }` });
        for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Next', exact: true }).click();
        const card = page.locator('[data-home-tour-card]');
        const close = page.getByRole('button', { name: 'Skip app tour', exact: true });
        const later = page.getByRole('button', { name: 'Not now', exact: true });
        const start = page.getByRole('button', { name: 'Start exploring', exact: true });
        await expect(close).toBeInViewport({ ratio: 1 });
        await expect(later).toBeInViewport({ ratio: 1 });
        await expect(start).toBeInViewport({ ratio: 1 });
        const bounds = (await card.boundingBox())!;
        expect(bounds.y).toBeGreaterThan(phone.insets.top + 12);
        expect(bounds.y + bounds.height).toBeLessThan(phone.height - phone.insets.bottom - 12);
        expect(bounds.x).toBeGreaterThanOrEqual(phone.insets.left + 12);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(phone.width - phone.insets.right - 12);
        expect(bounds.height).toBeLessThanOrEqual(600.5);
        await page.screenshot({ path: testInfo.outputPath('install-safe-area-start.png') });
        const closeBefore = (await close.boundingBox())!;
        const laterBefore = (await later.boundingBox())!;
        const content = page.locator('[data-home-tour-content]');
        expect(await content.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
        const last = page.getByRole('list', { name: /steps/ }).locator('li').last();
        await last.scrollIntoViewIfNeeded();
        await expect(last).toBeInViewport();
        expect((await close.boundingBox())!.y).toBeCloseTo(closeBefore.y, 0);
        expect((await later.boundingBox())!.y).toBeCloseTo(laterBefore.y, 0);
        await expect(close).toBeInViewport({ ratio: 1 });
        await expect(start).toBeInViewport({ ratio: 1 });
        expect(await card.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
        await page.screenshot({ path: testInfo.outputPath('install-safe-area-scrolled.png') });
        await close.click();
        await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
    });
}

test('repositions the install guide when the visible viewport shrinks and shifts', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.evaluate(() => {
        Object.defineProperties(window.visualViewport!, {
            height: { configurable: true, value: 430 },
            offsetTop: { configurable: true, value: 30 },
        });
        window.visualViewport!.dispatchEvent(new Event('resize'));
    });
    await expect.poll(async () => {
        const bounds = (await page.locator('[data-home-tour-card]').boundingBox())!;
        return bounds.y >= 42 && bounds.y + bounds.height <= 448;
    }).toBe(true);
    const close = (await page.getByRole('button', { name: 'Skip app tour', exact: true }).boundingBox())!;
    const later = (await page.getByRole('button', { name: 'Not now', exact: true }).boundingBox())!;
    expect(close.y).toBeGreaterThan(30);
    expect(later.y + later.height).toBeLessThan(460);
    await page.getByRole('button', { name: 'Not now', exact: true }).click();
    await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
});
