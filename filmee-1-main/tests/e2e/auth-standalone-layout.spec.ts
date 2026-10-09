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
        const hero = document.querySelector<HTMLElement>('.auth-login-hero')!;
        const card = document.querySelector<HTMLElement>('.auth-login-card');
        const footer = document.querySelector<HTMLElement>('.public-entry-footer');
        const credit = document.querySelector<HTMLElement>('.public-entry-footer__content');
        if (!card || !footer || !credit) throw new Error('Missing auth layout surfaces');
        const cardBox = card.getBoundingClientRect();
        const footerBox = footer.getBoundingClientRect();
        return {
          artworkGap: cardBox.top - hero.getBoundingClientRect().bottom,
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

      expect(measurements.artworkGap).toBeLessThanOrEqual(24);
      expect(measurements.footerTop - measurements.cardBottom).toBeLessThan(100);
      expect(measurements.footerBottom).toBeLessThanOrEqual(measurements.viewportHeight + 2);
      expect(measurements.footerBottom - measurements.creditBottom).toBeLessThanOrEqual(2);
      expect(measurements.scrollHeight).toBeLessThanOrEqual(measurements.viewportHeight + 2);
      expect(measurements.bodyScrollHeight).toBeLessThanOrEqual(measurements.bodyClientHeight + 2);
    });
  }

  test('taller standalone canvas does not add space between the artwork, form and legal links', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Sign in to Filmee.' })).toBeVisible();
    const measure = () => page.evaluate(() => {
      const card = document.querySelector<HTMLElement>('.auth-login-card')!.getBoundingClientRect();
      const footer = document.querySelector<HTMLElement>('.public-entry-footer')!.getBoundingClientRect();
      return { cardTop: card.top, footerGap: footer.top - card.bottom };
    });
    const before = await measure();
    await page.setViewportSize({ width: 393, height: 972 });
    const after = await measure();
    expect(after.cardTop).toBeCloseTo(before.cardTop, 0);
    expect(after.footerGap).toBeCloseTo(before.footerGap, 0);
  });

  test('home-indicator inset stays below legal links instead of separating the form and footer', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Safe-area emulation uses CDP.');
    await page.setViewportSize({ width: 393, height: 852 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34, left: 0, right: 0 } });
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Sign in to Filmee.' })).toBeVisible();
    const measurements = await page.evaluate(() => {
      const card = document.querySelector<HTMLElement>('.auth-login-card')!.getBoundingClientRect();
      const footer = document.querySelector<HTMLElement>('.public-entry-footer')!.getBoundingClientRect();
      const links = document.querySelector<HTMLElement>('.public-entry-footer__content')!.getBoundingClientRect();
      return { gap: footer.top - card.bottom, bottomInset: footer.bottom - links.bottom };
    });
    expect(measurements.gap).toBeCloseTo(8, 0);
    expect(measurements.bottomInset).toBeCloseTo(34, 0);
  });
});
