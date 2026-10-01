import { devices, expect, test } from '@playwright/test';

const authFixture = `
const currentUser = () => {
  const id = sessionStorage.getItem('install-help-test-user');
  return id ? { id } : null;
};
export const authSessionService = {
  getCachedUser: currentUser,
  subscribe(callback) {
    const update = () => callback(currentUser());
    window.addEventListener('install-help-test-auth-change', update);
    update();
    return () => window.removeEventListener('install-help-test-auth-change', update);
  },
};
`;

for (const [phone, device, stepsLabel] of [
    ['iPhone', devices['iPhone 13'], 'iPhone and iPad steps'],
    ['Android', devices['Pixel 5'], 'Android steps'],
] as const) {
    test.describe(`${phone} homepage install instructions`, () => {
        test.use({ userAgent: device.userAgent, viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });

        test('shows after login, stays until Got it, and remembers each account', async ({ page }) => {
            await page.route('**/services/authSessionService.ts', (route) => route.fulfill({
                contentType: 'application/javascript', body: authFixture,
            }));
            // Exercise the deployed site's eligible-install UI through the Vite fixture.
            await page.route('**/utils/pwaInstallEnvironment.ts', (route) => route.fulfill({
                contentType: 'application/javascript', body: 'export const getInstallIssue = () => null;',
            }));
            await page.goto('/tests/e2e/fixtures/install-help.html');
            const heading = page.getByRole('heading', { name: 'Add Filmee to your phone.' });
            await expect(page.getByRole('heading', { name: 'Test home' })).toBeVisible();
            await expect(heading).toHaveCount(0);
            await page.getByRole('button', { name: 'Sign in as A' }).click();
            await expect(heading).toBeVisible();
            const steps = page.getByRole('list', { name: stepsLabel });
            await expect(steps.getByRole('listitem')).toHaveCount(4);
            await expect(page.getByRole('button', { name: 'Close dialog' })).toHaveCount(0);
            await page.keyboard.press('Escape');
            await expect(heading).toBeVisible();

            const gotIt = page.getByRole('button', { name: 'Got it', exact: true });
            await expect(gotIt).toBeInViewport();
            const bounds = await gotIt.boundingBox();
            expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(640);
            await steps.getByRole('listitem').last().scrollIntoViewIfNeeded();
            await expect(gotIt).toBeInViewport();
            const width = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: innerWidth }));
            expect(width.content).toBeLessThanOrEqual(width.viewport + 1);

            await page.reload();
            await expect(heading).toBeVisible();
            await gotIt.click();
            await expect(heading).toHaveCount(0);
            await page.reload();
            await expect(page.getByRole('heading', { name: 'Test home' })).toBeVisible();
            await expect(heading).toHaveCount(0);
            await page.getByRole('button', { name: 'Sign out' }).click();
            await page.getByRole('button', { name: 'Sign in as A' }).click();
            await expect(heading).toHaveCount(0);

            await page.getByRole('button', { name: 'Sign in as B' }).click();
            await expect(heading).toBeVisible();
            await expect(steps).toBeVisible();
            await gotIt.click();
            await expect(heading).toHaveCount(0);
        });
    });
}
