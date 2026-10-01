import { expect, test } from '@playwright/test';

async function approachEnd(page: import('@playwright/test').Page) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight - window.innerHeight - 700));
}

test('preloads before the last post, keeps the scroll position, and stops at the oldest post', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/infinite-feed.html');
    await expect(page.getByRole('article')).toHaveCount(20);
    await expect(page.locator('main')).toHaveAttribute('data-requests', '0');
    await approachEnd(page);
    await expect(page.getByRole('status', { name: 'Loading older activity' })).toBeVisible();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await expect(page.getByRole('article')).toHaveCount(40);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    // The new posts move the footer away, so it must not fetch another page yet.
    await expect(page.locator('main')).toHaveAttribute('data-requests', '1');
    await expect(page.getByRole('status')).toHaveCount(0);
    await approachEnd(page);
    await expect(page.getByRole('article')).toHaveCount(45);
    await page.getByText('You’ve reached the first post.').scrollIntoViewIfNeeded();
    await expect(page.getByText('You’ve reached the first post.')).toBeVisible();
    await expect(page.locator('main')).toHaveAttribute('data-requests', '2');
    await expect(page.getByRole('button', { name: 'Load more activity' })).toHaveCount(0);
});

test('a failed request waits for retry rather than repeatedly hitting the server', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/infinite-feed.html?error');
    await approachEnd(page);
    await expect(page.getByText('Couldn’t load older posts.')).toBeVisible();
    await expect(page.locator('main')).toHaveAttribute('data-requests', '1');
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('article')).toHaveCount(40);
    await expect(page.locator('main')).toHaveAttribute('data-requests', '2');
});
