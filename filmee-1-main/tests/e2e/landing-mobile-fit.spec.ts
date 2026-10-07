import { expect, test } from "@playwright/test";

test.describe.configure({ timeout: 90_000 });

const phoneViewports = [
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

for (const viewport of phoneViewports) {
  test(`landing and legal footer fit ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/", { waitUntil: "commit", timeout: 60_000 });
    await expect(page.getByRole("heading", { name: "Movies are better together." })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator(".public-entry-footer")).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);

    const metrics = await page.evaluate(() => {
      const shell = document.querySelector<HTMLElement>("[data-landing-shell]");
      const footer = document.querySelector<HTMLElement>(".public-entry-footer");
      return {
        documentClientHeight: document.documentElement.clientHeight,
        documentHeight: document.documentElement.scrollHeight,
        documentWidth: document.documentElement.scrollWidth,
        footerBottom: footer?.getBoundingClientRect().bottom ?? null,
        footerTop: footer?.getBoundingClientRect().top ?? null,
        footerHeight: footer?.getBoundingClientRect().height ?? null,
        shellBottom: shell?.getBoundingClientRect().bottom ?? null,
        shellClientHeight: shell?.clientHeight ?? null,
        shellHeight: shell?.getBoundingClientRect().height ?? null,
        shellScrollHeight: shell?.scrollHeight ?? null,
        viewportHeight: window.innerHeight,
        viewportWidth: window.innerWidth,
      };
    });

    console.info("landing-mobile-fit", viewport, metrics);
    expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewportWidth + 1);
    expect(metrics.documentHeight).toBeLessThanOrEqual(metrics.documentClientHeight + 1);
    expect(metrics.footerBottom).not.toBeNull();
    expect(metrics.footerTop! - metrics.shellBottom!).toBeLessThanOrEqual(1);
    expect(metrics.footerBottom!).toBeLessThanOrEqual(metrics.viewportHeight + 1);
    expect(metrics.shellClientHeight).not.toBeNull();
    expect(metrics.shellScrollHeight).not.toBeNull();
    expect(metrics.shellScrollHeight!).toBeLessThanOrEqual(metrics.shellClientHeight! + 1);
  });
}
