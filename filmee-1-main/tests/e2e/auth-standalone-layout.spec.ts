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
      await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeInViewport();
      await expect(page.getByRole('contentinfo', { name: 'Legal information' })).toContainText('Privacy Policy');
      await expect(page.getByRole('contentinfo', { name: 'Legal information' })).toContainText('Terms of Service');

      const measurements = await page.evaluate(() => {
        const hero = document.querySelector<HTMLElement>('.auth-login-hero')!;
        const content = document.querySelector<HTMLElement>('.auth-login-content');
        const footer = document.querySelector<HTMLElement>('.public-entry-footer');
        const credit = document.querySelector<HTMLElement>('.public-entry-footer__content');
        if (!content || !footer || !credit) throw new Error('Missing auth layout surfaces');
        const contentBox = content.getBoundingClientRect();
        const footerBox = footer.getBoundingClientRect();
        return {
          artworkGap: contentBox.top - hero.getBoundingClientRect().bottom,
          contentBottom: contentBox.bottom,
          footerTop: footerBox.top,
          footerBottom: footerBox.bottom,
          creditBottom: credit.getBoundingClientRect().bottom,
          viewportHeight: window.innerHeight,
          scrollHeight: document.documentElement.scrollHeight,
          bodyScrollHeight: document.body.scrollHeight,
          bodyClientHeight: document.body.clientHeight,
        };
      });

      expect(measurements.artworkGap).toBeLessThanOrEqual(0);
      expect(measurements.footerTop - measurements.contentBottom).toBeLessThan(100);
      expect(measurements.footerBottom).toBeLessThanOrEqual(measurements.viewportHeight + 2);
      expect(measurements.footerBottom - measurements.creditBottom).toBeCloseTo(16, 0);
      expect(measurements.scrollHeight).toBeLessThanOrEqual(measurements.viewportHeight + 2);
      expect(measurements.bodyScrollHeight).toBeLessThanOrEqual(measurements.bodyClientHeight + 2);
    });
  }

  test('taller standalone canvas keeps artwork and form placement stable', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Sign in to Filmee.' })).toBeVisible();
    const measure = () => page.evaluate(() => {
      const content = document.querySelector<HTMLElement>('.auth-login-content')!.getBoundingClientRect();
      const footer = document.querySelector<HTMLElement>('.public-entry-footer')!.getBoundingClientRect();
      return { contentTop: content.top, footerGap: footer.top - content.bottom };
    });
    const before = await measure();
    await page.setViewportSize({ width: 393, height: 972 });
    const after = await measure();
    expect(after.contentTop).toBeCloseTo(before.contentTop, 0);
    expect(after.footerGap).toBeLessThan(200);
  });

  test('home-indicator inset stays below legal links instead of separating the form and footer', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Safe-area emulation uses CDP.');
    await page.setViewportSize({ width: 393, height: 852 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34, left: 0, right: 0 } });
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Sign in to Filmee.' })).toBeVisible();
    const measurements = await page.evaluate(() => {
      const content = document.querySelector<HTMLElement>('.auth-login-content')!.getBoundingClientRect();
      const footer = document.querySelector<HTMLElement>('.public-entry-footer')!.getBoundingClientRect();
      const links = document.querySelector<HTMLElement>('.public-entry-footer__content')!.getBoundingClientRect();
      return { gap: links.top - content.bottom, bottomInset: footer.bottom - links.bottom };
    });
    expect(measurements.gap).toBeGreaterThanOrEqual(24);
    expect(measurements.gap).toBeLessThan(100);
    expect(measurements.bottomInset).toBeCloseTo(34, 0);
  });

  test('PWA controls fill the available width and SOCIAL CINEMA is centered beneath FILMEE', async ({ page }) => {
    for (const width of [320, 375, 393, 430, 590]) {
      await page.setViewportSize({ width, height: 853 });
      await page.goto('/login', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Sign in to Filmee.' })).toBeVisible();
      const layout = await page.evaluate(() => {
        const rect = (selector: string) => document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
        const content = rect('.auth-login-content');
        const identifier = rect('#login-identifier');
        const password = rect('#login-password');
        const button = rect('.auth-login-submit');
        const wordmark = rect('.auth-login-wordmark > span:first-child');
        const tagline = rect('.auth-login-tagline');
        const back = rect('.auth-login-back');
        const brand = rect('.auth-login-brand');
        const forgot = rect('.auth-login-forgot');
        return {
          gutters: [content.left, innerWidth - content.right],
          aligned: [identifier, password, button].every(box => Math.abs(box.left - content.left) < 1 && Math.abs(box.width - content.width) < 1),
          taglineOffset: Math.abs((wordmark.left + wordmark.width / 2) - (tagline.left + tagline.width / 2)),
          navGap: brand.left - back.right,
          touchHeights: [identifier.height, password.height, button.height, back.height, forgot.height],
          forgotBelowPassword: forgot.top >= password.bottom - 1,
          inputFontSize: parseFloat(getComputedStyle(document.querySelector('#login-password')!).fontSize),
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      expect(layout.gutters[0]).toBeCloseTo(layout.gutters[1], 0);
      expect(layout.gutters[0]).toBeGreaterThanOrEqual(24);
      expect(layout.gutters[0]).toBeLessThanOrEqual(28);
      expect(layout.aligned).toBe(true);
      expect(layout.taglineOffset).toBeLessThan(1);
      expect(layout.navGap).toBeGreaterThan(16);
      expect(layout.touchHeights.every(height => height >= 44)).toBe(true);
      expect(layout.forgotBelowPassword).toBe(true);
      expect(layout.inputFontSize).toBeGreaterThanOrEqual(16);
      expect(layout.overflow).toBeLessThanOrEqual(0);
    }
  });

  test('password visibility retains focus, keyboard validation works, and recovery and legal dialogs remain usable', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 853 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    const password = page.getByLabel('Password', { exact: true });
    await password.fill('local-visibility-check');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toBeFocused();
    await expect(password).toHaveAttribute('type', 'text');
    await expect(password).toHaveValue('local-visibility-check');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(password).toBeFocused();
    await expect(password).toHaveAttribute('type', 'password');
    await password.press('Enter');
    await expect(page.getByLabel('Email or username')).toBeFocused();
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await expect(page.getByRole('heading', { name: 'Reset your password.' })).toBeVisible();
    await expect(page.getByLabel('Email address')).toHaveAttribute('autocomplete', 'email');
    await page.getByRole('button', { name: 'Back to sign in', exact: true }).click();
    await expect(password).toHaveValue('local-visibility-check');
    for (const name of ['Privacy Policy', 'Terms of Service']) {
      await page.getByRole('button', { name, exact: true }).click();
      await expect(page.getByRole('dialog').getByRole('heading', { name, exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    await page.getByRole('link', { name: 'Create an account' }).click();
    await expect(page).toHaveURL(/\/signup$/);
    expect(errors).toEqual([]);
  });
});
