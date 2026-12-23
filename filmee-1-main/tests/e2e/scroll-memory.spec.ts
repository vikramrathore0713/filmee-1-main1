import { expect, test } from '@playwright/test';

async function readAt(page: import('@playwright/test').Page, top: number) {
    await page.evaluate(top => {
        window.dispatchEvent(new WheelEvent('wheel'));
        window.scrollTo({top, behavior: 'instant'});
    }, top);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(top);
    // A programmatic scroll changes scrollY before WebKit delivers its scroll
    // event. Let the real restoration listener save this bookmark before POP.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    // Author resolution is unrelated to scroll/history and must not initialize
    // a real Firebase project in this controlled share-sheet fixture.
    await page.route('**/services/reviewShareAuthor.ts*', route => route.fulfill({
        contentType: 'application/javascript',
        body: 'export const resolveReviewShareAuthor = async review => review;',
    }));
    // Importing the real analytics client would initialize Firebase Auth
    // before this offline fixture can mount the review share sheet.
    await page.route('**/utils/performanceMetrics.ts*', route => route.fulfill({
        contentType: 'application/javascript',
        body: 'export const trackReviewImage = () => {};',
    }));
    // Scroll/history checks render real share images with deterministic local
    // artwork rather than depending on a live movie catalogue response.
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { posters: [], backdrops: [] } }));
    for (const [kind, width, height] of [['poster', 200, 300], ['backdrop', 1600, 900]] as const) {
        await page.route(`**/scroll-qa/${kind}.svg`, route => route.fulfill({
            contentType: 'image/svg+xml',
            body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#304365"/></svg>`,
        }));
    }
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
    const entry = await page.evaluate(() => ({href: location.href, key: history.state?.key, index: history.state?.idx}));
    expect(before).toBeGreaterThan(1000);
    await test.step('prepare and share the tenth review image', async () => {
        await share.click();
        await expect(page.getByRole('heading', { name: 'Share this review' })).toBeVisible();
        const action = page.getByRole('button', { name: 'Share image', exact: true });
        await expect(action).toBeEnabled();
        await action.click();
        await expect(page.locator('html')).toHaveAttribute('data-native-share-completed', 'true');
    });
    await test.step('close the sheet and restore the feed and its history entry', async () => {
        await page.getByRole('button', { name: 'Close share options' }).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
        // Let the asynchronous sentinel POP finish before opening a second layer.
        await expect.poll(() => page.evaluate(() => window.history.state?.__filmeeModalLayer ?? null)).toBeNull();
        await expect.poll(() => page.evaluate(() => ({href: location.href, key: history.state?.key, index: history.state?.idx}))).toEqual(entry);
    });
    await test.step('traverse Back from the same-document modal sentinel', async () => {
        await share.click();
        await expect(page.getByRole('heading', { name: 'Share this review' })).toBeVisible();
        await expect.poll(() => page.evaluate(() => window.history.state?.__filmeeModalLayer ?? null)).not.toBeNull();
        // This sentinel changes state, not the URL or document. Traverse real
        // browser history and wait for its observable result rather than a
        // driver navigation/load event that this operation need not produce.
        await page.evaluate(() => window.history.back());
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
        await expect.poll(() => page.evaluate(() => window.history.state?.__filmeeModalLayer ?? null)).toBeNull();
        await expect.poll(() => page.evaluate(() => ({href: location.href, key: history.state?.key, index: history.state?.idx}))).toEqual(entry);
    });
});

test('primary tabs and browser history restore their own positions after delayed feed loading', async ({ page }) => {
    await readAt(page, 2160);
    await page.getByRole('button', { name: 'Popular tab' }).click();
    await expect(page.getByRole('heading', { name: 'Popular films' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await readAt(page, 1250);
    await page.getByRole('button', { name: 'Home tab' }).click();
    await expect(page.locator('[data-feed-ready]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(2160);
    await readAt(page, 2600);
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
    // WebKit image encoding can approach the 30s suite default on a busy CI
    // runner. Keep the interaction assertions strict while allowing the real
    // canvas and native-share path enough time to finish.
    test.setTimeout(60_000);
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
