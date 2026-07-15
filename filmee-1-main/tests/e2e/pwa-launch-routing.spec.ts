import { expect, test } from "@playwright/test";

test.describe("installed PWA launch routing", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.clear();
      sessionStorage.clear();
      Object.defineProperty(navigator, "standalone", {
        configurable: true,
        get: () => true,
      });
    });
  });

  test("a signed-out standalone launch keeps the landing page accessible", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Movies are better together." })).toBeVisible();

    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: /Sign in(?: to Filmee)?\./ })).toBeVisible();

    await page.getByRole("button", { name: "Back to landing page" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Movies are better together." })).toBeVisible();
  });

  test("a legacy standalone /home launch falls back to landing when signed out", async ({ page }) => {
    await page.goto("/home", { waitUntil: "domcontentloaded" });

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Movies are better together." })).toBeVisible();
  });
});
