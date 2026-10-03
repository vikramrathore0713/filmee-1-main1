import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.goto('/tests/e2e/fixtures/review-share.html');
});

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    test(`share review is centered inside safe areas at ${viewport.width}x${viewport.height}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.evaluate(() => {
            document.documentElement.style.setProperty('--safe-area-top', '59px');
            document.documentElement.style.setProperty('--safe-area-bottom', '34px');
            document.documentElement.style.setProperty('--safe-area-left', '34px');
            document.documentElement.style.setProperty('--safe-area-right', '34px');
        });
        await page.getByRole('button', { name: 'Share review 10', exact: true }).click();
        const sheet = page.locator('.review-share-sheet');
        const close = page.getByRole('button', { name: 'Close share options' });
        await expect(sheet).toBeVisible();
        await expect.poll(async () => {
            const bounds = await sheet.boundingBox();
            return Math.abs((bounds!.y + bounds!.height / 2) - ((59 + viewport.height - 34) / 2));
        }).toBeLessThan(2);
        const bounds = (await sheet.boundingBox())!;
        expect(bounds.y).toBeGreaterThanOrEqual(58);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height - 33);
        expect(bounds.x).toBeGreaterThanOrEqual(33);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width - 33);
        const closeBounds = (await close.boundingBox())!;
        expect(closeBounds.y).toBeGreaterThanOrEqual(59);
        expect(closeBounds.y + closeBounds.height).toBeLessThanOrEqual(viewport.height - 34);
        await page.screenshot({ path: `/tmp/filmee-review-share-${viewport.width}-${test.info().project.name}.png` });
        await page.getByRole('radio', { name: 'Story' }).click();
        await page.locator('.review-share-sheet > [data-modal-scroll]').evaluate(element => { element.scrollTop = element.scrollHeight; });
        await close.click();
        await expect(page.getByRole('dialog', { name: 'Share review' })).toHaveCount(0);
    });
}

for (const visualHeight of [420, 320]) {
test(`a ${visualHeight}px visual viewport keeps the close button and image actions reachable`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Share review 10', exact: true }).click();
    // Safari can report a shorter, offset visual viewport with browser chrome
    // or a keyboard while the layout viewport remains unchanged.
    await page.evaluate(height => {
        document.documentElement.style.setProperty('--visual-viewport-height', `${height}px`);
        document.documentElement.style.setProperty('--visual-viewport-offset-top', '100px');
    }, visualHeight);
    const sheet = page.locator('.review-share-sheet');
    await expect.poll(async () => (await sheet.boundingBox())!.height).toBeLessThanOrEqual(visualHeight - 32);
    const bounds = (await sheet.boundingBox())!;
    expect(bounds.y).toBeGreaterThanOrEqual(115);
    // The panel can reach its final height while its opening translation is
    // still running. Check the settled lower edge before using the controls.
    await expect.poll(async () => {
        const settled = (await sheet.boundingBox())!;
        return settled.y + settled.height;
    }).toBeLessThanOrEqual(100 + visualHeight - 15);
    await page.getByRole('button', { name: 'Copy review link' }).click();
    await page.getByRole('button', { name: 'Close share options' }).click();
    await expect(page.getByRole('dialog', { name: 'Share review' })).toHaveCount(0);
});
}

test('closing share options returns to the tenth review', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const trigger = page.getByRole('button', { name: 'Share review 10', exact: true });
    await trigger.scrollIntoViewIfNeeded();
    const previousScroll = await page.evaluate(() => window.scrollY);
    expect(previousScroll).toBeGreaterThan(2000);
    await trigger.click();
    await page.getByRole('button', { name: 'Close share options' }).click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(previousScroll, 0);
    // Cover delayed history.back() from the modal sentinel as well as cleanup.
    await expect(trigger).toBeFocused();
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.scrollY)).toBeCloseTo(previousScroll, 0);
});
