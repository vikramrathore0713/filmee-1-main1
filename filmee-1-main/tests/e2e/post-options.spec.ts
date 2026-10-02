import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/post-options.html');
});

test('short card exposes all actions and pressing dots again closes without scrolling or navigation', async ({ page }) => {
    const trigger = page.getByTestId('short-post').getByRole('button', { name: 'More options' });
    const initialScroll = await page.evaluate(() => window.scrollY);
    await trigger.click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Report' })).toBeVisible();
    expect(await menu.evaluate((element) => element.parentElement === document.body)).toBe(true);
    const report = page.getByRole('menuitem', { name: 'Report' });
    expect(await report.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2));
    })).toBe(true);
    await trigger.click();
    await expect(menu).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(initialScroll);
    await expect(page.getByRole('status')).toHaveText('Selected 0; navigated 0');
});

test('near bottom bar menu opens above, stays reachable and action selects once', async ({ page }) => {
    const viewport = page.viewportSize()!;
    const trigger = page.getByTestId('tall-post').getByRole('button', { name: 'More options' });
    await trigger.evaluate((element, height) => window.scrollBy(0, element.getBoundingClientRect().bottom - (height - 96)), viewport.height);
    const beforeScroll = await page.evaluate(() => window.scrollY);
    await trigger.click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect.poll(async () => {
        const bounds = await menu.boundingBox();
        const nav = await page.getByRole('navigation').boundingBox();
        const button = await trigger.boundingBox();
        return Boolean(bounds && nav && button && bounds.y >= 72 && bounds.y + bounds.height < button.y && bounds.y + bounds.height <= nav.y - 7);
    }).toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBe(beforeScroll);
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole('status')).toHaveText('Selected 1; navigated 0');
    expect(await page.evaluate(() => window.scrollY)).toBe(beforeScroll);
});

test('resize repositions menu within short browser viewport and outside input dismisses it', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 640 });
    await page.getByTestId('short-post').getByRole('button', { name: 'More options' }).click();
    await page.setViewportSize({ width: 360, height: 460 });
    const menu = page.getByRole('menu');
    await expect.poll(async () => {
        const bounds = await menu.boundingBox();
        return Boolean(bounds && bounds.x >= 8 && bounds.x + bounds.width <= 352 && bounds.y >= 72 && bounds.y + bounds.height <= 372);
    }).toBe(true);
    await page.getByRole('banner').click();
    await expect(menu).toHaveCount(0);
});
