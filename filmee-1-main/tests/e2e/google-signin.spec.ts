import { expect, test } from '@playwright/test';

// Exercise the actual auth pages and SDK loader. Google consent is controlled;
// no access token is issued and no live Firebase member is created or modified.
for (const route of ['login', 'signup']) {
  test(`${route} offers Google alongside the existing form and recovers from a cancelled popup`, async ({ page }) => {
    await page.route('https://accounts.google.com/gsi/client', response => response.fulfill({
      contentType: 'application/javascript',
      body: `
        window.__googleRequests = 0;
        window.google = { accounts: { oauth2: { initTokenClient(config) {
          window.__googleConfig = config;
          return { requestAccessToken(options) {
            window.__googleRequests++;
            window.__googlePrompt = options.prompt;
          }};
        }}}};
      `,
    }));
    await page.goto(`/${route}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as any).google));
    const button = page.getByRole('button', { name: 'Continue with Google' });
    await expect(button).toBeVisible();
    await expect(page.getByLabel(route === 'login' ? 'Email or username' : 'Email address', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
    await button.click();
    await expect(page.getByRole('button', { name: 'Connecting to Google…' })).toBeDisabled();
    expect(await page.evaluate(() => (window as any).__googleRequests)).toBe(1);
    expect(await page.evaluate(() => (window as any).__googlePrompt)).toBe('select_account');
    await page.evaluate(() => (window as any).__googleConfig.error_callback({ type: 'popup_closed' }));
    await expect(page.getByRole('alert')).toContainText('cancelled');
    await expect(button).toBeEnabled();
    await button.click();
    expect(await page.evaluate(() => (window as any).__googleRequests)).toBe(2);
    await page.evaluate(() => (window as any).__googleConfig.callback({ error: 'access_denied' }));
    await expect(page.getByRole('alert')).toContainText('cancelled');
    await expect(page).toHaveURL(new RegExp(`/${route}$`));
  });
}
