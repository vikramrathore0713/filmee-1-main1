import { expect, test } from '@playwright/test';

for (const theme of ['dark', 'light']) {
    test(`compact ${theme} cards fit narrow and wider screens without hiding titles or the feed`, async ({ page }, testInfo) => {
        for (const width of [320, 393, 1440]) {
            await page.setViewportSize({ width, height: 852 });
            await page.goto(`/tests/e2e/fixtures/home-now-compact.html?theme=${theme}`);
            const cards = page.locator('.home-now-card');
            await expect(cards).toHaveCount(6);
            const heading = page.getByRole('heading', { name: 'FILMEE NOW', exact: true });
            await expect(heading).toBeVisible();
            await expect(heading).toHaveCSS('font-size', '13.6px');
            await expect(heading).not.toHaveCSS('text-shadow', 'none');
            await expect(page.getByText('What the community is watching')).toHaveCount(0);
            const first = (await cards.first().boundingBox())!;
            expect(first.height).toBe(width < 640 ? 116 : 128);
            const poster = (await cards.first().locator('[data-film-poster]').boundingBox())!;
            expect(poster.width).toBe(width < 640 ? 56 : 64);
            expect(poster.height).toBeCloseTo(poster.width * 1.5, 0);
            const title = cards.first().locator('.home-now-card-title');
            await expect(title).toBeVisible();
            expect((await title.boundingBox())!.height).toBeLessThanOrEqual(42);
            await expect(title).toHaveCSS('color', 'rgb(255, 255, 255)');
            const cover = cards.first().locator('img.home-now-card-cover-image');
            await expect(cover).toHaveCSS('object-fit', 'cover');
            await expect.poll(() => cover.evaluate(image => (image as HTMLImageElement).naturalWidth / (image as HTMLImageElement).naturalHeight)).toBeCloseTo(16 / 9, 3);
            const coverFrame = (await cards.first().locator('.home-now-card-cover').boundingBox())!;
            expect(coverFrame.height).toBe(first.height - 2);
            expect(coverFrame.width).toBeCloseTo(first.width - 2, 3);
            expect(coverFrame.x).toBeCloseTo(first.x + 1, 3);
            expect(coverFrame.y).toBeCloseTo(first.y + 1, 3);
            await expect(cards.first().locator('.home-now-card-rank')).toHaveCSS('background-image', 'linear-gradient(rgb(255, 255, 255) 10%, rgb(195, 192, 203) 84%)');
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            if (width < 640) {
                expect((await cards.nth(1).boundingBox())!.x).toBeLessThan(width);
                expect((await page.getByRole('heading', { name: 'From your community' }).boundingBox())!.y).toBeLessThan(240);
                await page.screenshot({ path: testInfo.outputPath(`compact-${theme}-${width}.png`) });
            }
            await cards.nth(2).scrollIntoViewIfNeeded();
            expect((await cards.nth(2).locator('.home-now-card-title').boundingBox())!.height).toBeLessThanOrEqual(42);
            await expect(cards.nth(2).locator('[data-film-poster] svg')).toBeVisible();
            await expect(cards.nth(2).locator('.home-now-card-cover')).toHaveCount(0);
            await expect(cards.nth(2).locator('.home-now-card-title')).toHaveCSS('color', theme === 'light' ? 'rgb(27, 25, 32)' : 'rgb(244, 242, 248)');
            // Poster-only upcoming films fill the same full-card cover frame.
            await cards.nth(1).scrollIntoViewIfNeeded();
            const upcomingCover = cards.nth(1).locator('img.home-now-card-cover-image');
            await expect(upcomingCover).toHaveCSS('object-fit', 'cover');
            await expect.poll(() => upcomingCover.evaluate(image => (image as HTMLImageElement).naturalWidth / (image as HTMLImageElement).naturalHeight)).toBeCloseTo(2 / 3, 3);
            const upcomingCard = (await cards.nth(1).boundingBox())!;
            const upcomingFrame = (await cards.nth(1).locator('.home-now-card-cover').boundingBox())!;
            expect(upcomingFrame.width).toBeCloseTo(upcomingCard.width - 2, 3);
            expect(upcomingFrame.height).toBe(upcomingCard.height - 2);
            expect(upcomingFrame.x).toBeCloseTo(upcomingCard.x + 1, 3);
            // A broken landscape image falls back to the poster, then quietly
            // restores the contrast field if neither image can load.
            await cards.nth(3).scrollIntoViewIfNeeded();
            await expect.poll(() => cards.nth(3).locator('img.home-now-card-cover-image').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(112);
            await cards.nth(4).scrollIntoViewIfNeeded();
            await expect(cards.nth(4).locator('div.home-now-card-cover-image')).toHaveCSS('background-color', 'rgb(32, 29, 41)');
            await expect(cards.nth(4).locator('.home-now-card-cover svg')).not.toBeVisible();
        }
    });
}

test('carousel keeps genuine metadata, horizontal snapping and keyboard detail navigation', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/tests/e2e/fixtures/home-now-compact.html');
    const cards = page.locator('.home-now-card');
    await expect(cards.first()).toContainText('3 FILMEE reviews');
    await expect(cards.first()).toContainText('100%');
    await expect(cards.nth(1)).toContainText('4 Oct 2026');
    await expect(cards.nth(1)).toContainText('1,000 Interested');
    await expect(cards.nth(1)).not.toContainText('%');
    await expect(cards.nth(1).locator('.home-now-card-title')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(cards.nth(1).locator('.home-now-card-cover-scrim')).not.toHaveCSS('background-image', 'none');
    await cards.nth(5).scrollIntoViewIfNeeded();
    await expect(cards.nth(5).locator('.home-now-card-title')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(cards.nth(5).locator('img.home-now-card-cover-image')).toHaveCSS('object-fit', 'cover');
    const track = page.locator('.home-now-track');
    await track.evaluate(element => {
        const next = element.children[1] as HTMLElement;
        element.scrollTo({ left: next.offsetLeft - 20, behavior: 'instant' });
    });
    await expect.poll(async () => Math.round((await cards.nth(1).boundingBox())!.x)).toBe(20);
    await cards.nth(1).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Film detail' })).toBeVisible();
});

test('compact loading placeholder preserves the feed position and respects reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/tests/e2e/fixtures/home-now-compact.html?theme=light&loading');
    const skeleton = page.locator('.home-now-loading').first();
    await expect(skeleton).toBeVisible();
    await expect(skeleton).toHaveCSS('animation-name', 'none');
    await expect(skeleton.locator('.home-now-skeleton-poster')).toHaveCSS('background-color', 'rgb(236, 235, 240)');
    const before = (await page.getByRole('heading', { name: 'From your community' }).boundingBox())!.y;
    await page.getByRole('button', { name: 'Show titles' }).click();
    await expect(page.locator('.home-now-card').first()).toBeVisible();
    expect(await page.locator('.home-now-card-cover-image').first().evaluate(image => parseFloat(getComputedStyle(image).transitionDuration))).toBeLessThanOrEqual(0.001);
    expect((await page.getByRole('heading', { name: 'From your community' }).boundingBox())!.y).toBeCloseTo(before, 0);
});

test('compact cards fit the complete Home feed in both themes', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.route('https://**/*', route => route.request().resourceType() === 'image'
        ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="96"><rect width="64" height="96" fill="#514060"/></svg>' })
        : route.abort());
    for (const theme of ['dark', 'light']) {
        await page.goto('/tests/e2e/fixtures/feed.html');
        await page.evaluate(theme => { document.documentElement.className = theme; }, theme);
        const card = page.locator('.home-now-card').first();
        await expect(card).toBeVisible();
        expect((await card.boundingBox())!.height).toBe(116);
        expect((await page.getByRole('heading', { name: 'From your community' }).boundingBox())!.y).toBeLessThan(290);
        await expect(page.getByRole('article', { name: 'Review by Harry Ghai' })).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath(`home-feed-compact-${theme}.png`) });
    }
});
