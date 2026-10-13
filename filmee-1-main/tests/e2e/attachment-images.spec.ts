import { expect, test } from '@playwright/test';

for (const variant of ['home', 'default']) {
    test(`${variant} attachments preserve full 4:3, portrait, square, and wide images`, async ({ page }, testInfo) => {
        for (const [width, height] of [[1200, 900], [900, 1200], [1000, 1000], [1600, 900]]) {
            await page.goto(`/tests/e2e/fixtures/attachment-images.html?variant=${variant}&width=${width}&height=${height}`);
            const image = page.getByRole('img', { name: 'Post content' });
            await image.scrollIntoViewIfNeeded();
            await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
            await expect(image).toHaveCSS('object-fit', 'contain');
            const bounds = await image.boundingBox();
            expect(bounds!.width / bounds!.height).toBeCloseTo(width / height, 2);
            const frame = await image.locator('..').boundingBox();
            expect(frame!.height).toBeCloseTo(bounds!.height, 0);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
            if (width === 1200) await image.screenshot({ path: testInfo.outputPath(`${variant}-full-four-by-three.png`) });
        }
    });
}
