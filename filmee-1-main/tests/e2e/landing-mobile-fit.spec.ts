import { expect, test, type Page } from "@playwright/test";

test.use({ locale: "en-US", reducedMotion: "reduce" });

async function openLanding(page: Page, standalone: boolean) {
  await page.addInitScript((installed) => {
    localStorage.clear();
    sessionStorage.clear();
    Object.defineProperty(navigator, "standalone", { configurable: true, value: installed });
    // Stable catalogue data; exercise the real page without external accounts or APIs.
    const artwork = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="%236552ac"/></svg>';
    const cache = JSON.stringify({
      cachedAt: new Date().toISOString(),
      movies: Array.from({ length: 6 }, (_, index) => ({
        id: index + 1, title: `Layout film ${index + 1}`, poster: artwork,
        backdrop: artwork, releaseDate: "2026-10-01", status: "recent",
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
    };
  });
}

for (const standalone of [false, true]) {
  for (const viewport of [
    { width: 375, height: 667 },
    { width: 375, height: 812 },
    { width: 390, height: 844 },
    { width: 430, height: 932 },
    { width: 844, height: 390 },
    { width: 1440, height: 900 },
  ]) {
    test(`${standalone ? "standalone" : "browser"} footer follows content at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openLanding(page, standalone);
      for (const height of [viewport.height, viewport.height + 120]) {
        await page.setViewportSize({ ...viewport, height });
        await expect.poll(async () => (await measureLanding(page)).gap).toBeGreaterThanOrEqual(24);
        const metrics = await measureLanding(page);
        const shelf = page.locator("[data-landing-secondary]");
        if (await shelf.isVisible()) {
          const posters = shelf.locator("img");
          await expect(posters).toHaveCount(2);
          for (const poster of await posters.all()) {
            const box = await poster.boundingBox();
            expect(box!.width / box!.height).toBeCloseTo(9 / 16, 2);
          }
        }
        expect(metrics.gap).toBeLessThanOrEqual(32);
        expect(metrics.controlGap).toBeGreaterThanOrEqual(24);
        expect(metrics.controlGap).toBeLessThanOrEqual(32);
        expect(metrics.footerTop - metrics.shellBottom).toBeCloseTo(0, 0);
        expect(metrics.shellScrollHeight).toBeLessThanOrEqual(metrics.shellClientHeight + 1);
        expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewportWidth + 1);
      }
    });
  }

  test(`${standalone ? "standalone" : "browser"} short screens scroll naturally to legal links`, async ({ page }) => {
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
