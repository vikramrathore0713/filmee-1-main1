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

test('connects the Create and Experience instructions and hands off to real install guidance', async ({ page }, testInfo) => {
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
    await expect(page.getByRole('heading', { name: 'Find the best way to watch' })).toBeVisible();
    await expect(page.getByText(/best screen and sound format.*before booking/)).toBeVisible();
    await expect(page.locator('[data-home-tour-spotlight="experience"]')).toBeInViewport();
    await next.click();
    await next.click();
    await expect(page.getByRole('heading', { name: 'Add Filmee to your home screen' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Install Filmee' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Add Filmee', exact: true }).click();
    await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Install Filmee' })).toHaveCount(1);
    await expect(page.getByRole('heading', { name: 'Add Filmee to your phone.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Got it', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Got it', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Install Filmee' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
    await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Install Filmee' })).toHaveCount(0);
});

test('lets a new member finish the tutorial before receiving automatic returning-user install help', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Search films, series, and people' })).toBeVisible();
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('button', { name: 'Later', exact: true }).click();
    await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Install Filmee' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
    await expect(page.locator('[data-home-tour-step]')).toHaveCount(0);
    const mobile = await page.evaluate(() => /iPhone|iPad|iPod|Android/.test(navigator.userAgent));
    await expect(page.getByRole('dialog', { name: 'Install Filmee' })).toHaveCount(mobile ? 1 : 0);
});

test('keeps the icon-only Experience beside search on a narrow phone and respects reduced motion', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByRole('button', { name: 'Skip app tour' }).click();
    const experience = page.getByRole('button', { name: 'Open this week’s theatrical Experience guide' });
    const search = page.getByRole('button', { name: 'Search titles or people' });
    await expect(experience).toHaveCount(1);
    await expect(page.locator('header')).toContainText('FILMEE');
    await expect(experience).toHaveText('');
    expect(await experience.evaluate(element => element.closest('header') !== null)).toBe(true);
    const experienceBounds = (await experience.boundingBox())!;
    const searchBounds = (await search.boundingBox())!;
    expect(experienceBounds.width).toBeGreaterThanOrEqual(44);
    expect(experienceBounds.height).toBeGreaterThanOrEqual(44);
    expect(searchBounds.x - experienceBounds.x - experienceBounds.width).toBeCloseTo(8, 0);
    expect(experienceBounds.y).toBeCloseTo(searchBounds.y, 0);
    expect(await experience.evaluate(element => getComputedStyle(element).color)).toBe(await search.evaluate(element => getComputedStyle(element).color));
    expect(await experience.evaluate(element => getComputedStyle(element, '::before').animationName)).toBe('none');
    await page.screenshot({ path: testInfo.outputPath('home-header-experience.png') });

    await search.click();
    await expect(page.getByRole('combobox')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.getByRole('button', { name: 'Close search' }).click();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await experience.evaluate(element => getComputedStyle(element, '::before').animationName)).toBe('none');
    await experience.click();
    await expect(page).toHaveURL(/\/experience$/);
});
