import { expect, test } from '@playwright/test';

test.describe('standalone sign-in viewport', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.clear();
      sessionStorage.clear();
      Object.defineProperty(navigator, 'standalone', {
        configurable: true,
        get: () => true,
      });
    });
  });

  for (const viewport of [
    { name: 'modern iPhone', width: 390, height: 844 },
    { name: 'large iPhone', width: 430, height: 932 },
    { name: 'short iPhone', width: 375, height: 667 },
  ]) {
    test(`${viewport.name} keeps form and the legal controls in the first viewport`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/login', { waitUntil: 'domcontentloaded' });

      await expect(page.getByRole('heading', { name: 'Sign in to Filmee.' })).toBeVisible();
      await expect(page.getByRole('contentinfo', { name: 'Legal information' })).toContainText('Privacy Policy');
      await expect(page.getByRole('contentinfo', { name: 'Legal information' })).toContainText('Terms of Service');

      const measurements = await page.evaluate(() => {
        const card = document.querySelector<HTMLElement>('.auth-login-card');
        const footer = document.querySelector<HTMLElement>('.public-entry-footer');
        const credit = document.querySelector<HTMLElement>('.public-entry-footer__content');
        if (!card || !footer || !credit) throw new Error('Missing auth layout surfaces');
        const cardBox = card.getBoundingClientRect();
        const footerBox = footer.getBoundingClientRect();
        return {
          cardBottom: cardBox.bottom,
          footerTop: footerBox.top,
          footerBottom: footerBox.bottom,
          creditBottom: credit.getBoundingClientRect().bottom,
          viewportHeight: window.innerHeight,
          scrollHeight: document.documentElement.scrollHeight,
          bodyScrollHeight: document.body.scrollHeight,
          bodyClientHeight: document.body.clientHeight,
        };
      });

      expect(measurements.footerTop - measurements.cardBottom).toBeLessThan(100);
      expect(measurements.footerBottom).toBeLessThanOrEqual(measurements.viewportHeight + 2);
      expect(measurements.footerBottom - measurements.creditBottom).toBeLessThanOrEqual(2);
      expect(measurements.scrollHeight).toBeLessThanOrEqual(measurements.viewportHeight + 2);
      expect(measurements.bodyScrollHeight).toBeLessThanOrEqual(measurements.bodyClientHeight + 2);
    });
  }
});
