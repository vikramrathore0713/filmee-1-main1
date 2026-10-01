import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    // Keep component verification independent of image CDNs and Firebase.
    await page.route('https://**/*', route => route.request().resourceType() === 'image'
        ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="96"><rect width="64" height="96" fill="#24212d"/></svg>' })
        : route.abort());
});

for (const width of [360, 375, 390, 393, 430]) {
    test(`feed content and touch targets fit ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 852 });
        await page.goto('/tests/e2e/fixtures/feed.html', { waitUntil: 'domcontentloaded' });
        const post = page.getByRole('article', { name: 'Review by Harry Ghai' });
        await expect(post).toBeVisible();
        const body = post.locator('.feed-review-text');
        const metrics = await body.evaluate(element => ({
            rect: element.getBoundingClientRect().toJSON(),
            fontSize: parseFloat(getComputedStyle(element).fontSize),
            lineHeight: parseFloat(getComputedStyle(element).lineHeight),
            viewport: document.documentElement.clientWidth,
            documentWidth: document.documentElement.scrollWidth,
        }));
        expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewport + 1);
        expect(metrics.rect.left).toBeCloseTo(12 + 44 + 6, 0);
        expect(metrics.rect.right).toBeCloseTo(metrics.viewport - 12, 0);
        expect(metrics.fontSize).toBe(16);
        expect(metrics.lineHeight / metrics.fontSize).toBeGreaterThanOrEqual(1.4);

        for (const button of await post.locator('.feed-actions button').all()) {
            const rect = await button.boundingBox();
            expect(rect!.height).toBeGreaterThanOrEqual(44);
            expect(rect!.width).toBeGreaterThanOrEqual(44);
        }
        const longPost = page.getByRole('article', { name: 'Review by An exceptionally long cinephile display name' });
        await longPost.scrollIntoViewIfNeeded();
        await expect(longPost.getByRole('heading', { name: 'Everything Everywhere All at Once' })).toBeVisible();
        const longTitle = await longPost.locator('.feed-movie-title').boundingBox();
        expect(longTitle!.height).toBeGreaterThan(30);
        expect(longTitle!.width).toBeLessThan(width - 24 - 64);
        await expect(longPost.getByRole('button', { name: 'Show more' })).toBeVisible();
        const collapsed = await longPost.locator('.feed-expandable > span').boundingBox();
        expect(collapsed!.height).toBeLessThanOrEqual(24 * 6 + 1);
        await page.screenshot({ path: test.info().outputPath(`feed-${width}.png`), fullPage: true });
    });
}

test('expansion, likes, replies, and context taps remain independent', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/tests/e2e/fixtures/feed.html', { waitUntil: 'domcontentloaded' });
    const post = page.getByRole('article', { name: 'Review by Harry Ghai' });
    await post.getByRole('button', { name: 'Like. 38 likes' }).click();
    await expect(post.getByRole('button', { name: 'Unlike. 39 likes' })).toHaveAttribute('aria-pressed', 'true');
    await post.getByRole('button', { name: 'Reply. 12 replies' }).click();
    await expect(page.locator('#fixture-status')).toHaveText('Reply to Harry Ghai');
    await post.getByRole('heading', { name: 'Avengers: Endgame' }).click();
    await expect(page.locator('#fixture-status')).toHaveText('Movie: Avengers: Endgame');
    await post.getByText('@iamharryghai').click();
    await expect(page.locator('#fixture-status')).toHaveText('Profile: iamharryghai');
    await post.locator('.feed-review-text').click();
    await expect(page.locator('#fixture-status')).toHaveText('Discussion: sample-endgame');

    const longPost = page.getByRole('article', { name: 'Review by An exceptionally long cinephile display name' });
    await longPost.getByRole('button', { name: 'Show more' }).click();
    await expect(longPost.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(async () => (await longPost.locator('.feed-expandable > span').boundingBox())!.height).toBeGreaterThan(200);
    await expect(page.locator('#fixture-status')).toHaveText('Discussion: sample-endgame');
    await longPost.getByRole('button', { name: 'Show less' }).click();
    await expect.poll(async () => (await longPost.locator('.feed-expandable > span').boundingBox())!.height).toBeLessThanOrEqual(145);
});

test('posters and avatars reserve space even when images fail', async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.setViewportSize({ width: 375, height: 852 });
    await page.goto('/tests/e2e/fixtures/feed.html', { waitUntil: 'domcontentloaded' });
    const post = page.getByRole('article', { name: 'Review by Harry Ghai' });
    await expect(post).toBeVisible();
    const avatar = await post.locator('.feed-avatar').boundingBox();
    const poster = await post.locator('.feed-poster').boundingBox();
    expect(avatar!.width).toBe(40);
    expect(avatar!.height).toBe(40);
    expect(poster!.width).toBe(64);
    expect(poster!.height).toBe(96);
});

test('loading placeholders match the feed proportions', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/tests/e2e/fixtures/feed.html?loading', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('status', { name: 'Loading activity' })).toBeVisible();
    await expect(page.locator('.feed-skeleton')).toHaveCount(3);
    const poster = await page.locator('.feed-skeleton .feed-poster').first().boundingBox();
    expect(poster!.height).toBe(96);
    expect(poster!.width).toBe(64);
});

test('reviews and dialogs keep action columns aligned with close counters', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 852 });
    await page.goto('/tests/e2e/fixtures/feed.html', { waitUntil: 'domcontentloaded' });
    let reviewIconPositions: number[] = [];
    for (const name of ['Review by Harry Ghai', 'Dialog by Sam']) {
        const post = page.getByRole('article', { name });
        await post.scrollIntoViewIfNeeded();
        const actions = post.locator('.feed-actions button');
        await expect(actions).toHaveCount(4);
        const layout = await actions.evaluateAll(elements => elements.map(element => {
            const rect = element.getBoundingClientRect();
            const icon = element.querySelector('.feed-action-icon')!.getBoundingClientRect();
            const count = element.querySelector('.feed-action-count')?.getBoundingClientRect();
            return { left: rect.left, right: rect.right, iconLeft: icon.left, iconCountGap: count ? count.left - icon.right : null };
        }));
        const gaps = layout.slice(1).map((action, index) => action.left - layout[index].right);
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1);
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(8);
        const iconPositions = layout.map(action => action.iconLeft);
        if (name.startsWith('Review')) reviewIconPositions = iconPositions;
        else iconPositions.forEach((position, index) => expect(position).toBeCloseTo(reviewIconPositions[index], 0));
        layout.forEach(action => {
            if (action.iconCountGap !== null) expect(action.iconCountGap).toBeCloseTo(5, 0);
        });
    }
});
