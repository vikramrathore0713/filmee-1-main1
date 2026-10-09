import { expect, test, type Page } from "@playwright/test";

test.use({ locale: "en-US", reducedMotion: "reduce" });

async function openLanding(page: Page, standalone: boolean) {
  await page.addInitScript((installed) => {
    localStorage.clear();
    sessionStorage.clear();
    Object.defineProperty(navigator, "standalone", { configurable: true, value: installed });
    // Stable catalogue data; exercise the real page without external accounts or APIs.
    const artwork = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="%236552ac"/></svg>';
    const backdrop = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="%234d4569"/></svg>';
    const cache = JSON.stringify({
      cachedAt: new Date().toISOString(),
      movies: Array.from({ length: 6 }, (_, index) => ({
        id: index + 1, title: `Layout film ${index + 1}`, poster: artwork,
        backdrop, releaseDate: "2026-10-01", status: "recent",
      })),
    });
    localStorage.setItem("filmee:current-movie-showcase:v2:last-good:US", cache);
  }, standalone);
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/tmdb") return route.fulfill({ json: { results: [] } });
    if (url.hostname !== "127.0.0.1") return route.abort();
    return route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "Create account", exact: true })).toBeEnabled();
  await expect(page.getByRole("contentinfo", { name: "Legal information" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function measureLanding(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector<HTMLElement>("[data-landing-main]")!;
    const shell = document.querySelector<HTMLElement>("[data-landing-shell]")!;
    const footer = document.querySelector<HTMLElement>(".public-entry-footer")!;
    const content = footer.querySelector<HTMLElement>(".public-entry-footer__content")!;
    const lastContentBottom = Math.max(...Array.from(main.children)
      .filter((element) => element.getBoundingClientRect().height > 0)
      .map((element) => element.getBoundingClientRect().bottom));
    return {
      gap: footer.getBoundingClientRect().top - lastContentBottom,
      controlGap: content.getBoundingClientRect().top - lastContentBottom,
      safeAreaBelow: footer.getBoundingClientRect().bottom - content.getBoundingClientRect().bottom,
      shellBottom: shell.getBoundingClientRect().bottom,
      footerTop: footer.getBoundingClientRect().top,
      shellClientHeight: shell.clientHeight,
      shellScrollHeight: shell.scrollHeight,
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      documentHeight: document.documentElement.scrollHeight,
      footerBottom: footer.getBoundingClientRect().bottom,
    };
  });
}

for (const standalone of [false, true]) {
  for (const viewport of [
    { width: 320, height: 568, top: 20, bottom: 0 },
    { width: 375, height: 667, top: 20, bottom: 0 },
    { width: 375, height: 812, top: 50, bottom: 34 },
    { width: 390, height: 844, top: 59, bottom: 34 },
    { width: 393, height: 852, top: 59, bottom: 34 },
    { width: 430, height: 932, top: 59, bottom: 34 },
    { width: 568, height: 320, top: 0, bottom: 0 },
    { width: 844, height: 390, top: 0, bottom: 21, left: 44, right: 44 },
    { width: 1440, height: 900, top: 0, bottom: 0 },
  ]) {
    test(`${standalone ? "standalone" : "browser"} full landing fits one screen at ${viewport.width}x${viewport.height}`, async ({ page, browserName }) => {
      // Chromium emulates the actual CSS env() insets. Headless WebKit has no
      // iPhone hardware insets, so reserve their combined height from its canvas.
      const reservedHeight = standalone && browserName === "webkit" ? viewport.top + viewport.bottom : 0;
      await page.setViewportSize({ width: viewport.width, height: viewport.height - reservedHeight });
      if (standalone && browserName === "chromium") {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {
          top: viewport.top, bottom: viewport.bottom,
          left: "left" in viewport ? viewport.left : 0,
          right: "right" in viewport ? viewport.right : 0,
        } });
      }
      await openLanding(page, standalone);
      for (const height of [viewport.height, viewport.height + 120]) {
        await page.setViewportSize({ width: viewport.width, height: height - reservedHeight });
        await expect.poll(async () => (await measureLanding(page)).gap).toBeGreaterThanOrEqual(24);
        const metrics = await measureLanding(page);
        const shelf = page.locator("[data-landing-secondary]");
        if (viewport.width < 1024) {
          await expect(shelf).toBeVisible();
          const posters = shelf.locator("img");
          await expect(posters).toHaveCount(2);
          for (const poster of await posters.all()) {
            const box = await poster.boundingBox();
            expect(box!.width / box!.height).toBeCloseTo(16 / 9, 2);
            await expect.poll(() => poster.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(1600);
          }
        }
        expect(metrics.gap).toBeLessThanOrEqual(32);
        expect(metrics.documentHeight).toBeLessThanOrEqual(metrics.viewportHeight + 1);
        expect(metrics.footerBottom).toBeLessThanOrEqual(metrics.viewportHeight + 1);
        if (standalone && viewport.width < 1024 && viewport.width < height - reservedHeight) {
          await expect.poll(async () => (await measureLanding(page)).footerBottom)
            .toBeCloseTo(metrics.viewportHeight, 0);
        }
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        expect(metrics.controlGap).toBeGreaterThanOrEqual(24);
        expect(metrics.controlGap).toBeLessThanOrEqual(32);
        expect(metrics.footerTop - metrics.shellBottom).toBeCloseTo(0, 0);
        expect(metrics.shellScrollHeight).toBeLessThanOrEqual(metrics.shellClientHeight + 1);
        expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewportWidth + 1);
      }
    });
  }

  test(`${standalone ? "standalone" : "browser"} extremely short windows retain accessible legal links`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 360 });
    await openLanding(page, standalone);
    await page.getByRole("button", { name: "Terms of Service", exact: true }).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Terms of Service", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Terms of Service", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Close terms of service", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Terms of Service", exact: true })).toHaveCount(0);
  });
}

test("home-indicator safe area stays below legal links without increasing the image gap", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "CDP safe-area emulation requires Chromium; WebKit covers both document modes separately.");
  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 59, bottom: 34, left: 0, right: 0 } });
  await openLanding(page, true);
  const metrics = await measureLanding(page);
  expect(metrics.safeAreaBelow).toBeCloseTo(34, 0);
  expect(metrics.gap).toBeGreaterThanOrEqual(24);
  expect(metrics.controlGap).toBeLessThanOrEqual(32);
});

test("standalone artwork follows screen resizing and orientation without retaining excess height", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await openLanding(page, true);
  for (const viewport of [
    { width: 430, height: 932 }, { width: 375, height: 812 },
    { width: 320, height: 568 }, { width: 844, height: 390 },
    { width: 393, height: 852 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(async () => (await measureLanding(page)).footerBottom)
      .toBeLessThanOrEqual(viewport.height + 1);
    if (viewport.width < viewport.height) {
      await expect.poll(async () => (await measureLanding(page)).footerBottom)
        .toBeCloseTo(viewport.height, 0);
      const poster = await page.locator('.landing-poster-card').first().boundingBox();
      expect(poster!.width / poster!.height).toBeCloseTo(2 / 3, 2);
    }
    expect((await measureLanding(page)).gap).toBeCloseTo(24, 0);
  }
});

test("standalone artwork fills the idle iOS canvas despite a stale browser-chrome shortfall", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.addInitScript(() => {
    if (window.visualViewport) Object.defineProperty(window.visualViewport, "height", {
      configurable: true, get: () => window.innerHeight - 80,
    });
  });
  await openLanding(page, true);
  await expect.poll(async () => (await measureLanding(page)).footerBottom).toBeCloseTo(852, 0);
  expect((await measureLanding(page)).gap).toBeCloseTo(24, 0);
});

test("standalone landing keeps its poster size after animated sign-in and signup round trips", async ({ page, browserName }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 393, height: 852 });
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34, left: 0, right: 0 } });
  }
  await openLanding(page, true);
  const viewport = page.locator('[data-app-route-viewport]');
  await expect(viewport).toHaveAttribute('data-transition', 'settled');
  await expect.poll(async () => (await measureLanding(page)).footerBottom).toBeCloseTo(852, 0);
  const initialHeight = await page.locator('.landing-poster-rail').evaluate(element => element.clientHeight);
  const canvasColors = await page.evaluate(() => [
    document.body, document.querySelector<HTMLElement>('[data-landing-shell]')!,
    document.querySelector<HTMLElement>('.public-entry-footer')!,
  ].map(element => getComputedStyle(element).backgroundColor));
  expect(canvasColors).toEqual(['rgb(11, 10, 15)', 'rgb(11, 10, 15)', 'rgb(11, 10, 15)']);
  await expect(page.getByRole('button', { name: 'Privacy Policy', exact: true })).toHaveCSS('text-decoration-line', 'none');

  for (const action of ['Sign in', 'Create account', 'Sign in']) {
    await page.getByRole('button', { name: action, exact: true }).click();
    await expect(page.getByRole('heading', { name: action === 'Sign in' ? 'Sign in to Filmee.' : 'Create your account.' })).toBeVisible();
    await expect(viewport).toHaveAttribute('data-transition', 'settled');
    const returningHeights = page.evaluate(async () => {
      const heights: number[] = [];
      const viewport = document.querySelector<HTMLElement>('[data-app-route-viewport]')!;
      const landing = document.querySelector<HTMLElement>('[data-route-path="/"]')!;
      while (viewport.dataset.activeRoute !== '/' || viewport.dataset.transition !== 'settled') {
        if (!landing.hidden) heights.push(landing.querySelector<HTMLElement>('.landing-poster-rail')!.clientHeight);
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      }
      return heights;
    });
    await page.getByRole('button', { name: 'Back to landing page', exact: true }).click();
    const heights = await returningHeights;
    expect(heights.length).toBeGreaterThan(0);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(initialHeight - 1);
    await expect(viewport).toHaveAttribute('data-transition', 'settled');
    await expect(page.getByRole('heading', { name: 'Movies are better together.' })).toBeVisible();
    await expect.poll(async () => (await measureLanding(page)).footerBottom).toBeCloseTo(852, 0);
    expect(await page.locator('.landing-poster-rail').evaluate(element => element.clientHeight)).toBeCloseTo(initialHeight, 0);
    expect((await measureLanding(page)).gap).toBeCloseTo(24, 0);
  }
});
