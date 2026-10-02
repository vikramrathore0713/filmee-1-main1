import { expect, test, type Page } from '@playwright/test';

const posterPlaceholder = '<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513"><rect width="342" height="513" fill="#24212d"/><path d="M40 430L144 300l56 66 38-44 64 108" fill="#3a3547"/></svg>';

async function openExperience(page: Page) {
  await page.addInitScript(() => {
    const NativeDate = Date;
    class FixedDate extends NativeDate {
      constructor(...args: ConstructorParameters<typeof Date>) {
        super(...(args.length ? args : [2026, 9, 2, 12, 0, 0]));
      }
      static now() { return new NativeDate(2026, 9, 2, 12, 0, 0).getTime(); }
    }
    Object.defineProperty(window, 'Date', { value: FixedDate });
  });
  await page.route('https://image.tmdb.org/**', route => route.fulfill({ contentType: 'image/svg+xml', body: posterPlaceholder }));
  await page.goto('/tests/e2e/fixtures/experience.html', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: /View presentation details/ })).toHaveCount(5);
}

test('weekly guide puts real movies in the first mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await openExperience(page);

  await expect(page.getByRole('heading', { name: 'This week in theaters' })).toBeVisible();
  await expect(page.getByText('OCT 2 — OCT 8')).toBeVisible();
  await expect(page.getByText('Verity', { exact: true })).toBeInViewport();
  await expect(page.getByText('Drishyam 3', { exact: true })).toBeInViewport();
  await expect(page.getByText('Dolby Atmos', { exact: true }).first()).toBeInViewport();
  await expect(page.getByText(/Theatrical presentation guide/i)).toHaveCount(0);
  await expect(page.getByText(/Cinephile Library/i)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
  await page.screenshot({ path: test.info().outputPath('experience-first-view.png'), fullPage: false });
});

test('card tap opens accurate details in a bottom sheet', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await openExperience(page);
  const sigma = page.getByRole('button', { name: 'View presentation details for Sigma' });
  const before = await sigma.boundingBox();
  await page.mouse.move(before!.x + before!.width / 2, before!.y + before!.height / 2);
  await page.mouse.down();
  await expect.poll(() => sigma.evaluate(element => getComputedStyle(element).transform)).not.toBe('none');
  await page.mouse.up();

  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Sigma', exact: true })).toBeVisible();
  await expect(sheet.getByText('Dolby 5.1 / Dolby 7.1 / Dolby 7.1 Atmos')).toBeVisible();
  await expect(sheet.getByText('P1 1h 09m 04s • P2 1h 17m 53s')).toBeVisible();
  await expect(sheet.getByText('Tamil')).toBeVisible();
  const panel = await page.getByTestId('presentation-sheet').boundingBox();
  expect(panel!.y + panel!.height).toBeGreaterThanOrEqual(851);
  await page.screenshot({ path: test.info().outputPath('experience-sheet.png'), fullPage: false });
});

test('the last weekly movie clears the fixed navigation', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await openExperience(page);
  const lastMovie = page.getByRole('button', { name: "View presentation details for Don't Trouble the Trouble" });
  await lastMovie.scrollIntoViewIfNeeded();
  const movieBounds = await lastMovie.boundingBox();
  const navBounds = await page.getByRole('navigation', { name: 'Primary navigation' }).boundingBox();
  expect(movieBounds!.y + movieBounds!.height).toBeLessThanOrEqual(navBounds!.y + 1);
});
