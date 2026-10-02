import { expect, test, type Page } from '@playwright/test';

const reviewArtwork = process.env.FILMEE_REVIEW_ARTWORK === '1';

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

const titles = [
  ['Dune: Part Two', '/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg', 'movie', '2024'],
  ['Interstellar', '/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg', 'movie', '2014'],
  ['The Dark Knight', '/qJ2tW6WMUDux911r6m7haRef0WH.jpg', 'movie', '2008'],
  ['Oppenheimer', '/ptpr0kGAckfQkJeJIt8st5dglvd.jpg', 'movie', '2023'],
  ['Breaking Bad', '/3xnWaLQjelJDDF7LT1WBo6f4BRe.jpg', 'tv', '2008'],
  ['Everything Everywhere All at Once', '/w3LxiVYdWWRvEVdn5RYq6jIqkb1.jpg', 'movie', '2022'],
  ['The Grand Budapest Hotel', '/eWdyYQreja6JGCzqHWXpWHDrrPo.jpg', 'movie', '2014'],
  ['Whiplash', '/7fn624j5lj3xTme2SgiLCeuedmO.jpg', 'movie', '2014'],
  ['Parasite', '/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg', 'movie', '2019'],
  ['Severance', '/lFf6LLrQjYldcZItzOkGm2QfO6B.jpg', 'tv', '2022'],
  ['Inception', '/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg', 'movie', '2010'],
  ['The Shawshank Redemption', '/9cqNxx0GxF0bflZmeSMuL5tnGzr.jpg', 'movie', '1994'],
  ['Arrival', '/x2FJsf1ElAgr63Y3PNPtJrcmpoe.jpg', 'movie', '2016'],
  ['The Bear', '/sHFlbKS3WLqMnp9t2ghADIJFnuQ.jpg', 'tv', '2022'],
  ['Past Lives', '/k3waqVXSnvCZWfJYNtdamTgTtTA.jpg', 'movie', '2023'],
  ['The Last of Us', '/uKvVjHNqB5VmOrdxqAt2F7J78ED.jpg', 'tv', '2023'],
  ['Dune', '/d5NXSklXo0qyIYkgV94XAgMIckC.jpg', 'movie', '2021'],
  ['Shōgun', '/7O4iVfOMQmdCSxhOg1WnzG1AgYT.jpg', 'tv', '2024'],
];

async function openChart(page: Page) {
  await page.route('https://image.tmdb.org/**', async route => {
    if (reviewArtwork) {
      // Use Node's configured CA trust during visual inspection behind a proxy.
      try {
        const response = await route.fetch({ timeout: 8_000 });
        if (!route.request().failure()) await route.fulfill({ response });
      } catch (error) {
        // Changing a filter can remove an image before its response arrives.
        if (!route.request().failure() && !String(error).includes('Route is already handled')) throw error;
      }
    } else {
      await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="#24212d"/></svg>' });
    }
  });
  await page.route('**/api/tmdb?**', route => {
    const params = new URL(route.request().url()).searchParams;
    const results = params.get('endpoint') === '/trending/all/week' ? titles.map(([title, poster, type, year], index) => ({
      id: 100 + index, media_type: type, title, name: title, poster_path: poster,
      release_date: `${year}-06-01`, first_air_date: `${year}-06-01`, vote_average: 8.8 - index * 0.1,
    })) : [];
    return route.fulfill({ json: { results } });
  });
  await page.goto('/tests/e2e/fixtures/popular.html', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Trending', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(titles.length);
  if (reviewArtwork) {
    await expect.poll(() => page.locator('.popular-poster img').evaluateAll(images => images.slice(0, 4).every(image => (
      (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0
    )))).toBe(true);
  }
}

for (const width of [360, 393, 430]) {
  test(`Popular has compact touch targets and an intact navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 852 });
    await openChart(page);
    await expect(page.getByRole('searchbox')).toHaveCount(0);
    await page.getByRole('button', { name: 'Search popular titles', exact: true }).click();
    const search = page.getByRole('searchbox', { name: 'Search popular titles' });
    await expect(search).toBeFocused();
    expect(await search.evaluate(element => getComputedStyle(element).fontSize)).toBe('16px');
    const filters = page.getByRole('group', { name: 'Filter popular titles' });
    for (const button of await filters.getByRole('button').all()) {
      const bounds = (await button.boundingBox())!;
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      expect(bounds.width).toBeGreaterThanOrEqual(44);
    }
    const nav = page.getByRole('navigation', { name: 'Primary navigation' });
    await expect(nav.getByRole('button', { name: 'Popular', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('button')).toHaveText(['Home', 'Popular', 'Create', 'Notifications', 'Profile']);
    const navBefore = await nav.evaluate(element => element.innerHTML);

    await search.fill('dune');
    await expect(page.getByRole('article')).toHaveCount(2);
    await expect(page.getByText('2 titles', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(search).toBeFocused();
    await expect(page.getByRole('article')).toHaveCount(titles.length);
    await search.blur();

    await filters.getByRole('button', { name: 'Series', exact: true }).click();
    await expect(filters.getByRole('button', { name: 'Series', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('article')).toHaveCount(5);
    await filters.getByRole('button', { name: 'All', exact: true }).click();
    await page.getByRole('article').last().scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    const sticky = await search.boundingBox();
    expect(sticky!.y).toBeGreaterThanOrEqual(56);
    expect(sticky!.y).toBeLessThan(65);
    expect(await nav.evaluate(element => element.innerHTML)).toBe(navBefore);
    const lastPoster = await page.getByRole('article').last().boundingBox();
    const navBounds = await nav.boundingBox();
    expect(lastPoster!.y + lastPoster!.height).toBeLessThanOrEqual(navBounds!.y + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    // A filter selected deep in the chart should start its results at the top.
    await filters.getByRole('button', { name: 'Movies', exact: true }).click();
    await expect(page.getByRole('article').first()).toBeInViewport({ ratio: 1 });
    await filters.getByRole('button', { name: 'All', exact: true }).click();
    await page.getByRole('article').last().scrollIntoViewIfNeeded();
    await search.fill('the');
    await expect(page.getByRole('article').first()).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Clear search' }).click();
    await search.blur();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    if (reviewArtwork) {
      await expect.poll(() => page.locator('.popular-poster img').evaluateAll(images => images.slice(0, 4).every(image => (
        (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0
      )))).toBe(true);
    }
    await page.screenshot({ path: test.info().outputPath(`popular-search-${width}.png`) });
    await page.getByRole('button', { name: 'Close popular search' }).click();
    await expect(page.getByRole('searchbox')).toHaveCount(0);
    const columns = await page.locator('.popular-grid').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length);
    expect(columns).toBe(2);
    expect(await nav.evaluate(element => element.innerHTML)).toBe(navBefore);
    await page.screenshot({ path: test.info().outputPath(`popular-${width}.png`) });
  });
}

test('posters have restrained press feedback and open the exact detail route', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await openChart(page);
  const poster = page.getByRole('button', { name: 'Open Dune: Part Two, movie details', exact: true });
  const bounds = (await poster.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await expect.poll(() => poster.evaluate(element => getComputedStyle(element).transform)).not.toBe('none');
  const scale = await poster.evaluate(element => new DOMMatrix(getComputedStyle(element).transform).a);
  expect(scale).toBeGreaterThan(0.96);
  expect(scale).toBeLessThan(1);
  await page.screenshot({ path: test.info().outputPath('popular-pressed.png') });
  await page.mouse.up();
  await expect(page.getByLabel('Current route')).toHaveText('/movie/100');
});

test('touch filters and posters work with reduced motion', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'A touchscreen is required for this check.');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openChart(page);
  await page.getByRole('button', { name: 'Series', exact: true }).tap();
  await expect(page.getByRole('article')).toHaveCount(5);
  await page.getByRole('button', { name: 'Open Breaking Bad, series details' }).tap();
  await expect(page.getByLabel('Current route')).toHaveText('/tv/104');
});
