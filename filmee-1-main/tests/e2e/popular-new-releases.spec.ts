import { expect, test } from "@playwright/test";

test.use({ timezoneId: "America/New_York" });

for (const width of [360, 393, 1440]) {
  test(`New releases shows today's Indian and Hollywood movies first and fits ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 852 });
    await page.clock.setFixedTime(new Date("2026-10-02T16:00:00Z"));
    const requests: URLSearchParams[] = [];
    await page.route("https://**/*", (route) => route.request().resourceType() === "image"
      ? route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="#24212d"/></svg>' })
      : route.abort());
    await page.route("**/api/tmdb?**", async (route) => {
      const params = new URL(route.request().url()).searchParams;
      requests.push(params);
      const day = params.get("primary_release_date.gte");
      const indian = params.get("with_origin_country") === "IN";
      const results = day && day === params.get("primary_release_date.lte") ? [{
        id: Number(day.replaceAll("-", "")) * 10 + (indian ? 1 : 2),
        title: `${indian ? "Indian" : "Hollywood"} ${day}`,
        poster_path: "/release.jpg", release_date: day, vote_average: 0,
      }, {
        id: 999, title: "Future release", poster_path: "/future.jpg", release_date: "2026-10-03",
      }] : params.get("endpoint") === "/trending/all/week" ? [{
        id: 101, media_type: "tv", name: "Trending Series", poster_path: "/series.jpg", vote_average: 8,
      }] : [];
      await route.fulfill({ json: { results } });
    });
    await page.goto("/tests/e2e/fixtures/popular.html", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("article")).toHaveCount(30);
    const modes = page.getByRole("group", { name: "Browse popular" });
    await expect(modes.locator('.popular-mode')).toHaveText(["New releases", "Trending", "Upcoming"]);
    await expect(modes.getByRole("button", { name: "New releases", exact: true })).toHaveAttribute("aria-pressed", "true");
    for (const button of await modes.locator('.popular-mode').all()) {
      await expect(button).toBeVisible();
      const bounds = (await button.boundingBox())!;
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    }
    await expect(page.getByText("Last 2 weeks")).toBeVisible();
    await expect(page.getByRole("article").first()).toContainText("Indian 2026-10-02");
    await expect(page.getByRole("article").nth(1)).toContainText("Hollywood 2026-10-02");
    await expect(page.getByRole("button", { name: "Series", exact: true })).toHaveCount(0);
    await expect(page.getByText("Future release", { exact: true })).toHaveCount(0);
    await expect(page.getByText("0%", { exact: true })).toHaveCount(0);
    const dates = await page.locator("time").evaluateAll((elements) => elements.map((element) => element.getAttribute("datetime")!));
    expect(dates).toEqual([...dates].sort().reverse());
    expect(dates[0]).toBe("2026-10-02");
    expect(dates.at(-1)).toBe("2026-09-18");
    expect(requests).toHaveLength(30);
    expect(requests.every((params) => ["IN", "US"].includes(params.get("with_origin_country")!))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: test.info().outputPath(`new-releases-${width}.png`) });
    await modes.getByRole("button", { name: "Trending", exact: true }).click();
    await expect(page.getByText("Trending Series", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Series", exact: true }).click();
    await modes.getByRole("button", { name: "New releases", exact: true }).click();
    await expect(page.getByRole("article")).toHaveCount(30);
    await modes.getByRole("button", { name: "Trending", exact: true }).click();
    await expect(page.getByRole("button", { name: "Series", exact: true })).toHaveAttribute("aria-pressed", "true");
    await modes.getByRole("button", { name: "New releases", exact: true }).click();
    await page.getByRole("button", { name: "Open Indian 2026-10-02, movie details", exact: true }).click();
    await expect(page.getByLabel("Current route")).toHaveText("/movie/202610021");
  });
}

test("New releases recovers with Retry after an outage", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-10-02T16:00:00Z"));
  let offline = true;
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/api/tmdb?**", async (route) => {
    if (offline) return route.fulfill({ status: 503, json: { error: "offline" } });
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: { results: params.get("primary_release_date.gte") === "2026-10-02" ? [{
      id: 1, title: "Recovered release", poster_path: "/release.jpg", release_date: "2026-10-02",
    }] : [] } });
  });
  await page.goto("/tests/e2e/fixtures/popular.html", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("New releases could not be loaded right now.")).toBeVisible();
  offline = false;
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByText("Recovered release", { exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
