import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("https://**/*", (route) => route.request().resourceType() === "image"
    ? route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="#24212d"/></svg>' })
    : route.abort());
  await page.route("**/api/tmdb?**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const upcoming = params.has("primary_release_date.gte") && params.get("primary_release_date.gte") !== params.get("primary_release_date.lte");
    const results = upcoming ? [{
      id: 304,
      title: "Worldwide Premiere",
      poster_path: "/upcoming.jpg",
      release_date: params.get("primary_release_date.gte"),
      original_language: 'en',
      vote_average: 0,
    }, {
      id: 303,
      title: "Indian Premiere",
      poster_path: "/upcoming.jpg",
      release_date: params.get("primary_release_date.lte"),
      original_language: 'ta',
      vote_average: 0,
    }] : params.get("endpoint") === "/trending/all/week" ? [
      { id: 101, media_type: "movie", title: "Popular Film", poster_path: "/film.jpg", vote_average: 8.7 },
      { id: 202, media_type: "tv", name: "Popular Series", poster_path: "/series.jpg", vote_average: 7.2 },
    ] : [];
    await route.fulfill({ json: { results } });
  });
});

test('all pages remain searchable by language beyond the first forty cards', async ({ page }) => {
  await page.route('**/api/tmdb?**', async route => {
    const params = new URL(route.request().url()).searchParams;
    if (!params.has('primary_release_date.gte') || params.get('primary_release_date.gte') === params.get('primary_release_date.lte')) return route.fallback();
    const start = (Number(params.get('page')) - 1) * 20;
    const results = Array.from({ length: Math.min(20, 85 - start) }, (_, offset) => {
      const index = start + offset;
      return { id: 1000 + index, title: `Future film ${index + 1}`, poster_path: index === 84 ? null : '/upcoming.jpg',
        original_language: index < 80 ? 'en' : 'ml', release_date: params.get(index < 80 ? 'primary_release_date.gte' : 'primary_release_date.lte') };
    });
    await route.fulfill({ json: { results, total_pages: 5 } });
  });
  await page.goto('/tests/e2e/fixtures/popular.html', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Upcoming', exact: true }).click();
  await expect(page.getByText('85 titles', { exact: true })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(40);
  await page.getByRole('button', { name: 'Show more upcoming movies' }).click();
  await expect(page.getByRole('article')).toHaveCount(80);
  await page.getByRole('button', { name: 'Upcoming language', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Malayalam' }).click();
  await expect(page.getByRole('article')).toHaveCount(5);
  await expect(page.getByText('Future film 85', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Future film 85, movie details' }).locator('img')).toHaveCount(0);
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
    await expect(page.getByText("Next 6 months")).toBeVisible();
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
