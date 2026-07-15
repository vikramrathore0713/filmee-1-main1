import { expect, test } from "@playwright/test";

test.describe("public responsive experience", () => {
  test("landing content fits and the poster rail advances", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Movies are better together." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Create account" })).toBeVisible();

    const rail = page.locator('[aria-describedby="landing-poster-instructions"]');
    await expect(rail).toBeVisible();
    const initial = await rail.evaluate((element) => element.scrollLeft);
    await page.waitForTimeout(1_200);
    const advanced = await rail.evaluate((element) => element.scrollLeft);
    expect(advanced).toBeGreaterThan(initial + 5);

    const overflow = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.documentWidth).toBeLessThanOrEqual(overflow.viewportWidth + 1);
  });

  test("authentication controls remain mobile keyboard safe", async ({ page }) => {
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    const identifier = page.getByLabel("Email or username");
    const password = page.getByLabel("Password", { exact: true });
    await expect(identifier).toBeVisible();
    await expect(password).toBeVisible();
    expect(await identifier.evaluate((element) => getComputedStyle(element).fontSize)).toBe("16px");
    expect(await password.evaluate((element) => getComputedStyle(element).fontSize)).toBe("16px");

    await page.goto("/signup", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Create your account." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
  });

  test("a landing poster opens public details in Filmee's dark default", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const rail = page.locator('[aria-describedby="landing-poster-instructions"]');
    await expect(rail).toHaveAttribute("aria-busy", "false", { timeout: 8_000 });
    await rail.getByRole("button", { name: /^Open / }).first().click();

    await expect(page).toHaveURL(/\/movie\/\d+/);
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator("html")).not.toHaveClass(/light/);
  });
});

test.describe("reduced motion", () => {
  test("poster rail remains manually usable without autoplay", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const rail = page.locator('[aria-describedby="landing-poster-instructions"]');
    await expect(rail).toBeVisible();
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
    await expect(rail).toHaveAttribute("aria-busy", "false", { timeout: 8_000 });
    const initial = await rail.evaluate((element) => element.scrollLeft);
    await page.waitForTimeout(800);
    const after = await rail.evaluate((element) => element.scrollLeft);
    expect(Math.abs(after - initial)).toBeLessThan(2);

    await rail.press("ArrowRight");
    await expect.poll(() => rail.evaluate((element) => element.scrollLeft)).toBeGreaterThan(after);
  });
});
