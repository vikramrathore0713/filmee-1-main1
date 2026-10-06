import { expect, test, type Page } from '@playwright/test';

interface TicketFrame { x: number; y: number; width: number; opacity: number; }
type FixtureWindow = Window & {
    __interestWrites: { interested: boolean; resolve: () => void; reject: (error: Error) => void }[];
    __ticketFrames: TicketFrame[];
};

async function openFixture(page: Page) {
    await page.route('**/components/AuthProvider.tsx*', route => route.fulfill({
        contentType: 'application/javascript',
        body: `export const useAuth = () => ({ user: { id: 'viewer', username: 'viewer' }, loading: false });`,
    }));
    await page.route('**/mockDb.ts*', route => route.fulfill({
        contentType: 'application/javascript',
        body: `
export const DEFAULT_AVATAR = '/filmee-mark.svg';
export const TMDB_API = '/api/tmdb';
export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
export const mockDb = {
    getUserMovieStatus: async () => null,
    getMovieReviews: async () => [],
    getMe: async () => null,
    getMovieInterestState: async () => ({ interested: false, count: 45 }),
    setMovieInterest: (_movie, interested) => new Promise((resolve, reject) => {
        window.__interestWrites = [...(window.__interestWrites || []), { interested, resolve, reject }];
    }),
};`,
    }));
    await page.route('**/services/experienceService.ts*', route => route.fulfill({
        contentType: 'application/javascript',
        body: 'export const getWeeklyExperienceMovie = async () => null;',
    }));
    await page.route('**/api/tmdb?**', route => route.fulfill({ json: {
        id: 42, title: 'Future Film', release_date: '2999-10-15', genres: [],
        overview: 'An upcoming movie.', credits: { cast: [], crew: [] },
        videos: { results: [] }, images: { backdrops: [], posters: [], logos: [] },
        recommendations: { results: [] },
    } }));
    await page.goto('/tests/e2e/fixtures/movie-interest.html');
    await expect(page.getByRole('button', { name: /Mark as interested.*45 people/i })).toBeEnabled();
}

async function confirm(page: Page, index: number) {
    await page.evaluate(index => (window as FixtureWindow).__interestWrites[index].resolve(), index);
}

async function trackTicketFrames(page: Page) {
    await page.evaluate(() => {
        const fixture = window as FixtureWindow;
        fixture.__ticketFrames = [];
        // Include the entire mounted animation, even if acknowledgement/render
        // begins late while other browser/build checks are using the machine.
        const until = performance.now() + 5000;
        let appeared = false;
        const sample = () => {
            const ticket = document.querySelector('[data-interest-burst]');
            const rect = ticket?.getBoundingClientRect();
            if (rect && ticket) {
                appeared = true;
                fixture.__ticketFrames.push({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2,
                    width: rect.width, opacity: Number(getComputedStyle(ticket).opacity) });
            } else if (appeared) return;
            if (performance.now() < until) requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
    });
}

test('confirmed interest pops a ticket into the actual Profile icon, disappears, and leaves navigation usable', async ({ page, browserName }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await openFixture(page);
    const add = page.getByRole('button', { name: /Mark as interested.*45 people/i });
    await add.click();
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    const source = await page.locator('.movie-interest-button').boundingBox();
    const destination = await page.locator('[data-profile-interest-target]').boundingBox();
    expect(source).not.toBeNull();
    expect(destination).not.toBeNull();
    await trackTicketFrames(page);
    await confirm(page, 0);
    const ticket = page.locator('[data-interest-burst]');
    await expect(ticket).toHaveCount(1);
    await expect(ticket).toHaveAttribute('aria-hidden', 'true');
    await expect(ticket).toHaveCSS('pointer-events', 'none');
    await expect(ticket.locator('svg')).toHaveCSS('stroke', 'rgb(218, 198, 255)');
    await page.evaluate(() => window.dispatchEvent(new Event('scroll')));
    await expect(ticket).toHaveCount(1);
    // Chromium supplies visual artifacts. A synchronous WebKit screenshot can
    // stall rendering through most of this brief flight, disrupting its samples.
    if (browserName !== 'webkit') {
        await page.waitForTimeout(170);
        await page.screenshot({ path: testInfo.outputPath('interested-ticket-pop.png') });
    }
    await expect(ticket).toHaveCount(0);
    const frames = await page.evaluate(() => (window as FixtureWindow).__ticketFrames);
    expect(frames.length).toBeGreaterThan(2);
    const first = frames[0];
    expect(Math.hypot(first.x - (source!.x + source!.width / 2), first.y - (source!.y + source!.height / 2))).toBeLessThan(20);
    const last = frames.at(-1)!;
    expect(Math.hypot(last.x - (destination!.x + destination!.width / 2), last.y - (destination!.y + destination!.height / 2))).toBeLessThan(45);
    const peakWidth = Math.max(...frames.map(frame => frame.width));
    expect(peakWidth).toBeGreaterThan(50);
    // Completion can remove the element between sampled frames. Verify an
    // observed shrink plus removal, without depending on a final tiny frame.
    expect(last.width).toBeLessThan(peakWidth * 0.8);
    const arrivalFrames = frames.filter(frame => Math.hypot(
        frame.x - (destination!.x + destination!.width / 2),
        frame.y - (destination!.y + destination!.height / 2),
    ) < 10);
    expect(Math.max(0, ...arrivalFrames.map(frame => frame.opacity))).toBeGreaterThanOrEqual(0.9);
    expect(arrivalFrames.some(frame => frame.opacity >= 0.9 && frame.width >= 35)).toBe(true);
    await page.getByRole('button', { name: 'Profile', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your profile' })).toBeVisible();
    expect(errors).toEqual([]);
});

test('reduced motion fades a stationary ticket and cleans it up', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openFixture(page);
    await page.getByRole('button', { name: /Mark as interested.*45 people/i }).click();
    await trackTicketFrames(page);
    await confirm(page, 0);
    await expect(page.locator('[data-interest-burst]')).toHaveCount(1);
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    const frames = await page.evaluate(() => (window as FixtureWindow).__ticketFrames);
    expect(frames.length).toBeGreaterThan(1);
    expect(Math.max(...frames.map(frame => frame.x)) - Math.min(...frames.map(frame => frame.x))).toBeLessThan(1);
    expect(Math.max(...frames.map(frame => frame.y)) - Math.min(...frames.map(frame => frame.y))).toBeLessThan(1);
    expect(Math.max(...frames.map(frame => frame.width)) - Math.min(...frames.map(frame => frame.width))).toBeLessThan(1);
});

test('removal and navigating away cancel a ticket, and old confirmations cannot recreate it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openFixture(page);
    await page.getByRole('button', { name: /Mark as interested.*45 people/i }).click();
    await confirm(page, 0);
    await expect(page.locator('[data-interest-burst]')).toHaveCount(1);
    await page.getByRole('button', { name: /Remove interest.*46 people/i }).click();
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    await confirm(page, 1);
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    await page.getByRole('button', { name: /Mark as interested.*45 people/i }).click();
    await page.getByRole('button', { name: 'Profile', exact: true }).click();
    await confirm(page, 2);
    await expect(page.getByRole('heading', { name: 'Your profile' })).toBeVisible();
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
});

test('failed writes and absent visible Profile targets produce no ticket', async ({ page }) => {
    await openFixture(page);
    await page.getByRole('button', { name: /Mark as interested.*45 people/i }).click();
    await page.evaluate(() => (window as FixtureWindow).__interestWrites[0].reject(new Error('Fixture write denied')));
    await expect(page.getByText('That interest could not be saved. Please try again.')).toBeVisible();
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    await page.locator('[data-profile-interest-target]').evaluate(element => element.removeAttribute('data-profile-interest-target'));
    await page.getByRole('button', { name: /Mark as interested.*45 people/i }).click();
    await confirm(page, 1);
    await expect(page.getByText('Added to your interests')).toBeVisible();
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
});
