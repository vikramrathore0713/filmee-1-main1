import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/mockDb.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
        export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
        const account = { id: 'tag-member', username: 'filmfan', displayName: 'Film fan', isProfileSetup: true };
        export const mockDb = { currentUser: account, getMe: async () => account };`,
    }));
    await page.route('**/api/tmdb*', route => {
        const params = new URL(route.request().url()).searchParams;
        const pageNumber = params.get('page');
        if (params.get('query') === 'Faraway') {
            return route.fulfill({ json: {
                page: Number(pageNumber), total_pages: 4,
                results: pageNumber === '4'
                    ? [{ id: 999, title: 'Faraway', media_type: 'movie', release_date: '2027-01-01' }]
                    : Array.from({ length: 20 }, (_, index) => ({
                        id: Number(pageNumber) * 100 + index, title: `Faraway Adventure ${pageNumber}-${index}`,
                        media_type: 'movie', release_date: '2020-01-01',
                    })),
            } });
        }
        const results = pageNumber === '1'
            ? [
                { id: 153312, name: 'Tulsa King', media_type: 'tv', first_air_date: '2022-11-13', popularity: 100 },
                { id: 420818, title: 'The Lion King', media_type: 'movie', release_date: '2019-07-12', popularity: 80 },
            ]
            : pageNumber === '2'
                ? [{ id: 3499, title: 'King', media_type: 'movie', release_date: '2003-09-15', popularity: 6 }]
                : [{ id: 1145110, title: 'King', media_type: 'movie', release_date: '2026-12-24', popularity: 3 }];
        return route.fulfill({ json: { page: Number(pageNumber), total_pages: 3, results } });
    });
    await page.goto('/tests/e2e/fixtures/dialog-tag-search.html');
});

test('Dialog title tagging finds upcoming exact matches from later search pages', async ({ page }) => {
    const textbox = page.getByRole('textbox', { name: 'Post text' });
    await textbox.fill('@King');

    const upcoming = page.getByRole('button', { name: /King Movie · 2026/ });
    await expect(upcoming).toBeVisible();
    const matches = page.locator('[data-title-search-results] button');
    await expect(matches.first()).toHaveAccessibleName(/King Movie · 2026/);
    await expect(matches).toHaveCount(4);
    await upcoming.click();

    await expect(textbox).toHaveValue('King (2026) ');
    await expect(page.getByLabel('Tagged titles')).toContainText('King (2026)');
});

test('scrolling the tag picker can reach titles beyond its initial search pages', async ({ page }) => {
    const textbox = page.getByRole('textbox', { name: 'Post text' });
    await textbox.fill('@Faraway');
    const list = page.locator('[data-title-search-results]');
    await expect(list.locator('button').first()).toContainText('Faraway Adventure');
    // The initial pages contain sixty related titles. Continue through the
    // picker itself to find the exact title on page four.
    await list.evaluate(element => { element.scrollTop = element.scrollHeight; });
    const exactTitle = page.getByRole('button', { name: /Faraway Movie · 2027$/ });
    await expect(exactTitle).toBeVisible();
    await exactTitle.click();
    await expect(textbox).toHaveValue('Faraway (2027) ');
});
