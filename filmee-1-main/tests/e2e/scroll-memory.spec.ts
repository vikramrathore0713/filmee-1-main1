import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {
            document.documentElement.setAttribute('data-native-share-completed', 'true');
        } });
    });
    await page.goto('/tests/e2e/fixtures/scroll-memory.html');
    await expect(page.locator('[data-feed-ready]')).toBeVisible();
});

test('closing and browser Back on a tenth-review modal retain the underlying feed position', async ({ page }) => {
    const share = page.getByRole('button', { name: 'Share review 10', exact: true });
    await share.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(1000);
    await share.click();
    await expect(page.getByRole('heading', { name: 'Share this review' })).toBeVisible();
    await page.getByRole('button', { name: 'Share image', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-native-share-completed', 'true');
    await page.getByRole('button', { name: 'Close share options' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
    // Let the asynchronous sentinel POP finish before opening a second layer.
    await expect.poll(() => page.evaluate(() => window.history.state?.__filmeeModalLayer ?? null)).toBeNull();
    await share.click();
    await expect(page.getByRole('heading', { name: 'Share this review' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
});

test('primary tabs and browser history restore their own positions after delayed feed loading', async ({ page }) => {
    await page.evaluate(() => window.scrollTo({ top: 2160, behavior: 'instant' }));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(2160);
    await page.getByRole('button', { name: 'Popular tab' }).click();
    await expect(page.getByRole('heading', { name: 'Popular films' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await page.evaluate(() => window.scrollTo({ top: 1250, behavior: 'instant' }));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1250);
    await page.getByRole('button', { name: 'Home tab' }).click();
    await expect(page.locator('[data-feed-ready]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(2160);
    await page.evaluate(() => window.scrollTo({ top: 2600, behavior: 'instant' }));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(2600);
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Popular films' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1250);
    await page.goBack();
    await expect(page.locator('[data-feed-ready]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(2160);
    await page.goForward();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1250);
    await page.goForward();
    await expect(page.locator('[data-feed-ready]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(2600);
});

test('iPhone save-image then X preserves the fifteenth review after dialog cleanup', async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'platform', { configurable: true, value: 'iPhone' });
        Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' });
        Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 });
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    });
    await page.goto('/tests/e2e/fixtures/scroll-memory.html');
    const share = page.getByRole('button', { name: 'Share review 15', exact: true });
    await share.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(2500);
    await share.click();
    await page.getByRole('button', { name: 'Save review image', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-native-share-completed', 'true');
    await page.getByRole('button', { name: 'Close share options' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
});
