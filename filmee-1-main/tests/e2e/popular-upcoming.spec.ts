import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("https://**/*", (route) => route.request().resourceType() === "image"
    ? route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="#24212d"/></svg>' })
    : route.abort());
  await page.route("**/api/tmdb?**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const upcoming = params.has("primary_release_date.gte") && params.get("primary_release_date.gte") !== params.get("primary_release_date.lte");
    const indian = params.get("with_origin_country") === "IN";
    const results = upcoming ? [{
      id: indian ? 303 : 304,
      title: indian ? "Indian Premiere" : "Worldwide Premiere",
      poster_path: "/upcoming.jpg",
      release_date: params.get(indian ? "primary_release_date.lte" : "primary_release_date.gte"),
      vote_average: 0,
    }] : params.get("endpoint") === "/trending/all/week" ? [
      { id: 101, media_type: "movie", title: "Popular Film", poster_path: "/film.jpg", vote_average: 8.7 },
      { id: 202, media_type: "tv", name: "Popular Series", poster_path: "/series.jpg", vote_average: 7.2 },
    ] : [];
    await route.fulfill({ json: { results } });
  });
});

for (const width of [360, 393, 1440]) {
  test(`Upcoming filters and release dates fit ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 852 });
    await page.goto("/tests/e2e/fixtures/popular.html", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Trending", exact: true }).click();
    await expect(page.getByText("Popular Film", { exact: true })).toBeVisible();
    const filters = page.getByRole("group", { name: "Filter popular titles" });
    for (const label of ["All", "Movies", "Series", "Upcoming"]) {
      const button = filters.getByRole("button", { name: label, exact: true });
      await expect(button).toBeVisible();
      const bounds = await button.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    }
    await filters.getByRole("button", { name: "Upcoming", exact: true }).click();
    await expect(page.getByText("Indian Premiere", { exact: true })).toBeVisible();
    await expect(page.getByText("Worldwide Premiere", { exact: true })).toBeVisible();
    await expect(page.getByText("Next 3 months")).toBeVisible();
    await expect(page.locator("time")).toHaveCount(2);
    const releaseDates = await page.locator("time").evaluateAll((elements) => elements.map((element) => element.getAttribute("datetime")!));
    expect(releaseDates).toEqual([...releaseDates].sort());
    await expect(page.getByRole("article").first()).toContainText("Worldwide Premiere");
    await expect(page.getByText("0%", { exact: true })).toHaveCount(0);
    const size = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
    expect(size.content).toBeLessThanOrEqual(size.viewport + 1);
    await page.screenshot({ path: test.info().outputPath(`upcoming-${width}.png`), fullPage: true });
    await filters.getByRole("button", { name: "Trending", exact: true }).click();
    await filters.getByRole("button", { name: "Series", exact: true }).click();
    await expect(page.getByText("Popular Series", { exact: true })).toBeVisible();
    await expect(page.getByText("Indian Premiere", { exact: true })).toHaveCount(0);
  });
}

test('Upcoming survives leaving and returning without a stuck skeleton or another request', async ({ page }) => {
  let upcomingRequests = 0;
  page.on('request', request => { if (request.url().includes('/api/tmdb?') && request.url().includes('primary_release_date.gte')) upcomingRequests++; });
  await page.goto('/tests/e2e/fixtures/popular.html', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Upcoming', exact: true }).click();
  await expect(page.getByText('Worldwide Premiere', { exact: true })).toBeVisible();
  const requests = upcomingRequests;
  for (let returnTrip = 0; returnTrip < 3; returnTrip++) {
    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await expect(page.getByText('Another page')).toBeVisible();
    await page.getByRole('button', { name: 'Popular', exact: true }).click();
    await expect(page.getByText('Worldwide Premiere', { exact: true })).toBeVisible();
    await expect(page.getByText('Loading titles…', { exact: true })).toHaveCount(0);
    await expect(page.locator('[data-testid="popular-skeleton"]')).toHaveCount(0);
  }
  expect(upcomingRequests).toBe(requests);
});
