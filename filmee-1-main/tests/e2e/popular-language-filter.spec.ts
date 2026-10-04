import { expect, test } from '@playwright/test';

for (const width of [320, 360, 393, 1440]) {
    test(`Popular language menus stay compact and filter each chart at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 852 });
        await page.clock.setFixedTime(new Date('2026-10-04T16:00:00Z'));
        await page.route('https://**/*', route => route.request().resourceType() === 'image'
            ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="#24212d"/></svg>' })
            : route.abort());
        const requests: URLSearchParams[] = [];
        await page.route('**/api/tmdb?**', async route => {
            const params = new URL(route.request().url()).searchParams;
            requests.push(params);
            const day = params.get('primary_release_date.gte');
            const indian = params.get('with_origin_country') === 'IN';
            const isNew = Boolean(day) && day === params.get('primary_release_date.lte');
            const results = isNew ? day === '2026-10-04' ? [{
                id: indian ? 11 : 12, title: indian ? 'Hindi release' : 'English release',
                original_language: indian ? 'hi' : 'en', release_date: day, poster_path: '/release.jpg',
            }] : [] : day ? [{
                id: indian ? 31 : 32, title: indian ? 'Tamil upcoming' : 'English upcoming',
                original_language: indian ? 'ta' : 'en', release_date: '2026-10-20', poster_path: '/upcoming.jpg',
            }] : params.get('endpoint') === '/trending/all/week' ? [{
                id: 21, media_type: 'movie', title: 'English trend', original_language: 'en', poster_path: '/movie.jpg',
            }, {
                id: 22, media_type: 'tv', name: 'Hindi trend', original_language: 'hi', poster_path: '/tv.jpg',
            }, {
                id: 23, media_type: 'movie', title: 'Unknown trend', poster_path: '/unknown.jpg',
            }] : [];
            await route.fulfill({ json: { results } });
        });
        await page.goto('/tests/e2e/fixtures/popular.html', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('article')).toHaveCount(2);
        for (const label of ['New releases', 'Trending', 'Upcoming']) {
            const tab = page.getByRole('button', { name: label, exact: true });
            const arrow = page.getByRole('button', { name: `${label} language`, exact: true });
            await expect(tab).toBeVisible();
            await expect(arrow).toBeVisible();
            const tabBox = (await tab.boundingBox())!;
            const arrowBox = (await arrow.boundingBox())!;
            expect(arrowBox.x).toBeGreaterThanOrEqual(tabBox.x + tabBox.width - 1);
            expect(arrowBox.x + arrowBox.width).toBeLessThanOrEqual(width);
            expect(arrowBox.height).toBeGreaterThanOrEqual(44);
        }
        await page.getByRole('button', { name: 'New releases language', exact: true }).click();
        await expect(page.getByRole('menuitem')).toHaveText(['All languages', 'English', 'Hindi']);
        const menuBox = (await page.getByRole('menu').boundingBox())!;
        expect(menuBox.x).toBeGreaterThanOrEqual(0);
        expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(width);
        await expect(page.getByRole('menu')).toHaveCSS('background-color', 'rgb(18, 17, 21)');
        await page.evaluate(() => document.documentElement.classList.add('light'));
        await expect(page.getByRole('menu')).toHaveCSS('background-color', 'rgb(250, 249, 252)');
        await expect(page.getByRole('menu')).toHaveCSS('color', 'rgb(27, 25, 32)');
        await page.screenshot({ path: test.info().outputPath(`language-menu-light-${width}.png`) });
        await page.evaluate(() => document.documentElement.classList.remove('light'));
        await page.screenshot({ path: test.info().outputPath(`language-menu-dark-${width}.png`) });
        await page.getByRole('menuitem', { name: 'Hindi', exact: true }).click();
        await expect(page.getByRole('article')).toHaveCount(1);
        await expect(page.getByText('Hindi release', { exact: true })).toBeVisible();
        const requestCount = requests.length;
        await page.getByRole('button', { name: 'New releases language: Hindi' }).click();
        await page.getByRole('menuitem', { name: 'All languages' }).click();
        await expect(page.getByRole('article')).toHaveCount(2);
        expect(requests).toHaveLength(requestCount);
        await page.getByRole('button', { name: 'Trending language', exact: true }).click();
        await expect(page.getByRole('menuitem', { name: 'Hindi', exact: true })).toBeVisible();
        await page.getByRole('menuitem', { name: 'Hindi', exact: true }).click();
        await expect(page.getByRole('article')).toHaveCount(1);
        await expect(page.getByText('Hindi trend', { exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Movies', exact: true }).click();
        await expect(page.getByRole('article')).toHaveCount(2);
        await expect(page.getByRole('button', { name: 'Trending language', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Upcoming language', exact: true }).click();
        await expect(page.getByRole('menuitem')).toHaveText(['All languages', 'English', 'Tamil']);
        await page.getByRole('menuitem', { name: 'Tamil', exact: true }).click();
        await expect(page.getByText('Tamil upcoming', { exact: true })).toBeVisible();
        await expect(page.getByRole('article')).toHaveCount(1);
        await page.getByRole('button', { name: 'New releases', exact: true }).click();
        await expect(page.getByRole('article')).toHaveCount(2);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await page.screenshot({ path: test.info().outputPath(`language-filter-${width}.png`) });
    });
}
