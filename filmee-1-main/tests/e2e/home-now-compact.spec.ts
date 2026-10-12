import { expect, test } from '@playwright/test';

for (const theme of ['dark', 'light']) {
    test(`film strip fits narrow and wider ${theme} screens with the community feed nearby`, async ({ page }, testInfo) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        for (const width of [320, 393, 1440]) {
            await page.setViewportSize({ width, height: 852 });
            await page.goto(`/tests/e2e/fixtures/home-now-compact.html?theme=${theme}`);
            const carousel = page.getByRole('region', { name: 'Trending movies' });
            const slide = page.getByRole('button', { name: 'Open Drishyam: The Conclusion' });
            await expect(slide).toBeVisible();
            await expect(page.getByRole('button', { name: /^Open / })).toHaveCount(1);
            await expect(page.getByRole('heading', { name: 'FILMEE NOW', exact: true })).toHaveCount(0);
            expect((await carousel.boundingBox())!.height).toBe(width < 640 ? 88 : 96);
            // The reel has straight, open cuts instead of a rounded card frame.
            await expect(carousel).toHaveCSS('border-radius', '0px');
            await expect(carousel).toHaveCSS('border-left-width', '0px');
            await expect(carousel).toHaveCSS('border-right-width', '0px');
            await expect(carousel).not.toHaveCSS('backdrop-filter', 'none');
            await expect(slide.getByText('1/6')).toBeVisible();
            await expect(slide.getByLabel('Viewer score 100 percent')).toBeVisible();
            // Two perforated rails frame the poster and text, matching the old reel.
            const rails = slide.locator('span[aria-hidden="true"]').filter({ has: page.locator('span') });
            await expect(rails).toHaveCount(2);
            await expect(rails.first().locator('span')).toHaveCount(32);
            const stripBounds = (await carousel.boundingBox())!;
            const firstHole = (await rails.first().locator('span').first().boundingBox())!;
            const lastHole = (await rails.first().locator('span').last().boundingBox())!;
            expect(firstHole.x).toBeLessThan(stripBounds.x);
            expect(lastHole.x + lastHole.width).toBeGreaterThan(stripBounds.x + stripBounds.width);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            if (width < 640) {
                expect((await carousel.boundingBox())!.x).toBe(16);
                expect((await page.getByRole('heading', { name: 'From your community' }).boundingBox())!.y).toBeLessThan(180);
                await page.screenshot({ path: testInfo.outputPath(`filmstrip-${theme}-${width}.png`) });
            }
            await slide.focus();
            await page.keyboard.press('ArrowRight');
            const upcoming = page.getByRole('button', { name: 'Open Jenny' });
            await expect(upcoming).toBeVisible();
            await expect(upcoming).toContainText('Upcoming');
            await expect(upcoming.locator('time')).toHaveAttribute('datetime', '2026-10-04');
            await expect(upcoming).toContainText('1,000');
            await expect(upcoming).toContainText('Interested');
            await expect(upcoming).not.toContainText('%');
            await page.keyboard.press('ArrowRight');
            const longTitle = page.getByRole('button', { name: 'Open An extraordinarily long film title that spans many words' });
            await expect(longTitle).toBeVisible();
            await expect(longTitle.locator('span.truncate').first()).toHaveCSS('text-overflow', 'ellipsis');
            await expect(longTitle.locator('svg')).toBeVisible();
        }
    });
}

test('backdrops stay visible, prefer landscape artwork, and fall back to other aspect ratios', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const theme of ['dark', 'light']) {
        await page.goto(`/tests/e2e/fixtures/home-now-compact.html?theme=${theme}`);
        const carousel = page.getByRole('region', { name: 'Trending movies' });
        const background = carousel.locator('.filmstrip-slide[aria-hidden="false"] .filmstrip-backdrop');
        const image = () => background.locator('img');
        await expect(background).toHaveCount(1);
        await expect(background).toHaveCSS('opacity', theme === 'light' ? '0.4' : '0.6');
        await expect(background).toHaveCSS('pointer-events', 'none');
        await expect(image()).toHaveCSS('object-fit', 'cover');
        await expect.poll(() => image().evaluate(image => (image as HTMLImageElement).naturalWidth / (image as HTMLImageElement).naturalHeight)).toBeCloseTo(16 / 9, 3);
        await carousel.getByRole('button', { name: 'Open Drishyam: The Conclusion' }).focus();
        await page.keyboard.press('ArrowRight');
        // No landscape artwork: use the portrait without stretching it.
        await expect.poll(() => image().evaluate(image => (image as HTMLImageElement).naturalWidth / (image as HTMLImageElement).naturalHeight)).toBeCloseTo(2 / 3, 3);
        await page.keyboard.press('ArrowRight');
        await expect(background).toHaveCount(0);
        await page.keyboard.press('ArrowRight');
        // A broken landscape URL also recovers to the available poster.
        await expect.poll(() => image().evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(112);
        await page.keyboard.press('ArrowRight');
        await expect(background.locator('div.filmstrip-backdrop-image')).toBeAttached();
        await expect(background.locator('svg')).not.toBeVisible();
        await expect(carousel.getByRole('button', { name: 'Open Missing artwork' })).toBeVisible();
    }
});

test('film strip supports real touch swipes without opening the dragged film', async ({ page, browserName, isMobile }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Real touch input uses the Chromium protocol.');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/tests/e2e/fixtures/home-now-compact.html');
    const slide = page.getByRole('button', { name: 'Open Drishyam: The Conclusion' });
    const box = (await slide.boundingBox())!;
    const client = await page.context().newCDPSession(page);
    const y = box.y + box.height / 2;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width * 0.8, y }] });
    for (const fraction of [0.65, 0.5, 0.35, 0.2]) {
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.width * fraction, y }] });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByRole('button', { name: 'Open Jenny' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Film detail' })).toHaveCount(0);
});

test('film strip keeps keyboard detail navigation for films and television', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const [steps, name] of [[1, 'Jenny'], [3, 'New series']] as const) {
        await page.goto('/tests/e2e/fixtures/home-now-compact.html');
        await page.getByRole('button', { name: 'Open Drishyam: The Conclusion' }).focus();
        for (let index = 0; index < steps; index++) await page.keyboard.press('ArrowRight');
        const active = page.getByRole('button', { name: `Open ${name}` });
        await expect(active).toBeVisible();
        await active.focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('heading', { name: 'Film detail' })).toBeVisible();
    }
});

test('loading film strip preserves the feed position and respects reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/tests/e2e/fixtures/home-now-compact.html?theme=light&loading');
    const skeleton = page.getByRole('status', { name: 'Loading trending movies' });
    await expect(skeleton).toBeVisible();
    await expect(skeleton.locator('.animate-pulse')).toHaveCSS('animation-name', 'none');
    const before = (await page.getByRole('heading', { name: 'From your community' }).boundingBox())!.y;
    await page.getByRole('button', { name: 'Show titles' }).click();
    await expect(page.getByRole('region', { name: 'Trending movies' })).toHaveAttribute('data-autoplay', 'paused');
    expect((await page.getByRole('heading', { name: 'From your community' }).boundingBox())!.y).toBeCloseTo(before, 0);
});

test('film strip fits the complete Home feed in both themes', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('https://**/*', route => route.request().resourceType() === 'image'
        ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="96"><rect width="64" height="96" fill="#514060"/></svg>' })
        : route.abort());
    for (const theme of ['dark', 'light']) {
        await page.goto('/tests/e2e/fixtures/feed.html');
        await page.evaluate(theme => { document.documentElement.className = theme; }, theme);
        const carousel = page.getByRole('region', { name: 'Trending movies' });
        await expect(carousel).toBeVisible();
        expect((await carousel.boundingBox())!.height).toBe(88);
        expect((await page.getByRole('heading', { name: 'From your community' }).boundingBox())!.y).toBeLessThan(240);
        await expect(page.getByRole('article', { name: 'Review by Harry Ghai' })).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath(`home-feed-filmstrip-${theme}.png`) });
    }
});
