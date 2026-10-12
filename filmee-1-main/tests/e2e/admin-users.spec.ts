import { expect, test } from '@playwright/test';

test('users remain searchable when reports are denied, including on narrow screens', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/admin-users.html');
    await expect(page.getByText('fixture@example.invalid', { exact: true })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Find a user' }).fill('@MOVEDTOHOGWORTS');
    await expect(page.getByText('fixture@example.invalid', { exact: true })).toBeVisible();
    await expect(page.getByText('other@example.invalid', { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.getByRole('button', { name: 'Reported Content' }).click();
    await expect(page.getByRole('alert')).toContainText('Could not load reports');
    await expect(page.getByText('No pending reports.')).toHaveCount(0);
    await page.getByRole('button', { name: 'All Users' }).click();
    await expect(page.getByRole('searchbox', { name: 'Find a user' })).toHaveValue('@MOVEDTOHOGWORTS');
    await expect(page.getByText('fixture@example.invalid', { exact: true })).toBeVisible();
});

test('users lookup recovers through retry without a page reload', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/admin-users.html?usersFail');
    await expect(page.getByRole('alert')).toContainText('Could not load users');
    await page.getByRole('button', { name: 'Retry loading users' }).click();
    await expect(page.getByText('fixture@example.invalid', { exact: true })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
});
