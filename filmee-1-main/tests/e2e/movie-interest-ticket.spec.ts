import { expect, test, type Page } from '@playwright/test';

interface TicketFrame { x: number; y: number; width: number; opacity: number; }
type FixtureWindow = Window & {
    __interestWrites: { interested: boolean; resolve: () => void; reject: (error: Error) => void }[];
    __ticketFrames: TicketFrame[];
};

async function openFixture(page: Page, initiallyInterested = false) {
    // This fixture controls initial reads and write acknowledgements below. Its
    // animation checks must not initialize Firebase or start live Firestore /
    // prediction polling, including on CI without Firebase environment values.
    await page.route('**/src/firebase.ts*', route => route.fulfill({
        contentType: 'application/javascript',
        body: `export const auth={authStateReady:async()=>{},currentUser:{uid:'viewer',getIdToken:async()=>'fixture-token'}};
export const db={},firebaseApp={},authPersistenceReady=Promise.resolve();export const loadAnalytics=async()=>null;`,
    }));
    await page.route('**/services/movieInterestSubscription.ts*', route => route.fulfill({
        contentType: 'application/javascript',
        body: 'export const subscribeMovieInterests=()=>()=>{};',
    }));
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
    getMovieInterestState: async () => ({ interested: ${initiallyInterested}, count: ${initiallyInterested ? 46 : 45} }),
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
    const startupErrors: string[] = [];
    const recordStartupError = (error: Error) => startupErrors.push(error.message);
    page.on('pageerror', recordStartupError);
    try {
        await page.goto('/tests/e2e/fixtures/movie-interest.html');
        await expect(page.getByRole('button', { name: initiallyInterested ? /Remove interest.*46 people/i : /Mark as interested.*45 people/i })).toBeEnabled();
    } catch (error) {
        if (startupErrors.length) throw new Error(`Movie interest fixture failed to start: ${startupErrors.join('; ')}`, { cause: error });
        throw error;
    } finally {
        page.off('pageerror', recordStartupError);
    }
}

async function confirm(page: Page, index: number) {
    await page.evaluate(index => (window as FixtureWindow).__interestWrites[index].resolve(), index);
}

async function expectCenteredCopy(page: Page, interested: boolean) {
    const centers = await page.locator('.movie-interest-button').evaluate((button, interested) => {
        const center = (rect: DOMRect) => rect.left + rect.width / 2;
        const copy = button.querySelector('.movie-interest-copy')!;
        return { button: center(button.getBoundingClientRect()), copy: center(copy.getBoundingClientRect()) };
    }, interested);
    expect(Math.abs(centers.copy - centers.button)).toBeLessThan(1);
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

async function advanceTicketFlight(page: Page, capturePop?: () => Promise<unknown>) {
    // Framer animates transforms on RAF but opacity with native WAAPI. Pause
    // and seek the actual native effect alongside the clock-controlled RAFs,
    // so a busy renderer cannot skip the pop or the opaque arrival plateau.
    const nativeAnimations = await page.locator('[data-interest-burst]').evaluateHandle(ticket => {
        const animations = ticket.getAnimations();
        animations.forEach(animation => { animation.pause(); animation.currentTime = 0; });
        return animations;
    });
    try {
        // Sample the 1.1-second flight through its final frame, before the
        // component's 1.6-second safety cleanup can hide a missing completion.
        for (let elapsed = 16; elapsed <= 1120; elapsed += 16) {
            await nativeAnimations.evaluate((animations, time) => {
                for (const animation of animations) {
                    if (animation.playState === 'idle') continue;
                    animation.currentTime = time;
                    if (time >= Number(animation.effect?.getTiming().duration)) animation.finish();
                }
            }, elapsed);
            await page.clock.runFor(16);
            // Both timelines are held here; screenshots cannot skip samples.
            if (elapsed === 176) await capturePop?.();
        }
    } finally {
        await nativeAnimations.dispose();
    }
}

test('confirmed interest pops a ticket into the actual Profile icon, disappears, and leaves navigation usable', async ({ page, browserName }, testInfo) => {
    await page.clock.install();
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
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    await trackTicketFrames(page);
    await confirm(page, 0);
    await page.clock.runFor(16);
    const ticket = page.locator('[data-interest-burst]');
    await expect(ticket).toHaveCount(1);
    await expect(ticket).toHaveAttribute('aria-hidden', 'true');
    await expect(ticket).toHaveCSS('pointer-events', 'none');
    await expect(ticket.locator('svg')).toHaveCSS('stroke', 'rgb(218, 198, 255)');
    await page.evaluate(() => window.dispatchEvent(new Event('scroll')));
    await expect(ticket).toHaveCount(1);
    await advanceTicketFlight(page, browserName !== 'webkit'
        ? () => page.screenshot({ path: testInfo.outputPath('interested-ticket-pop.png') })
        : undefined);
    await expect(ticket).toHaveCount(0);
    await page.clock.resume();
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

test('orbit fits the rounded border and wraps without a phase jump', async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openFixture(page);
    const button = page.locator('.movie-interest-button');
    await button.scrollIntoViewIfNeeded();
    await expect(button).toHaveAttribute('data-orbit-running', 'true');
    const geometry = await button.evaluate(element => {
        const rect = element.querySelector('rect')!;
        return { width: (element as HTMLElement).offsetWidth, height: (element as HTMLElement).offsetHeight,
            pathWidth: Number(rect.getAttribute('width')), radius: Number(rect.getAttribute('rx')),
            borderRadius: parseFloat(getComputedStyle(element).borderTopLeftRadius) };
    });
    expect(geometry.pathWidth).toBe(geometry.width - 3);
    expect(geometry.radius).toBe((geometry.height - 3) / 2);
    const wrap = await button.locator('g').evaluate(group => {
        const animation = group.getAnimations()[0];
        animation.pause();
        animation.currentTime = 4999;
        const before = parseFloat(getComputedStyle(group).strokeDashoffset);
        animation.currentTime = 5001;
        const after = parseFloat(getComputedStyle(group).strokeDashoffset);
        return { before, after };
    });
    expect(Math.abs(wrap.before - wrap.after + 100)).toBeLessThan(0.1);
    await page.screenshot({ path: testInfo.outputPath('interest-idle-orbit.png') });
});

test('press feedback responds before submission and keeps the orbit geometry stable', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openFixture(page);
    const button = page.locator('.movie-interest-button');
    await button.scrollIntoViewIfNeeded();
    const bounds = await button.boundingBox();
    const layoutWidth = await button.evaluate(element => (element as HTMLElement).offsetWidth);
    await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
    await page.mouse.down();
    await expect.poll(() => button.evaluate(element => new DOMMatrix(getComputedStyle(element).transform).a)).toBeCloseTo(0.97, 2);
    expect(await button.evaluate(element => (element as HTMLElement).offsetWidth)).toBe(layoutWidth);
    expect(await button.locator('rect').first().getAttribute('width')).toBe(String(layoutWidth - 3));
    expect(await page.evaluate(() => (window as FixtureWindow).__interestWrites?.length ?? 0)).toBe(0);
    await page.mouse.up();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => button.evaluate(element => new DOMMatrix(getComputedStyle(element).transform).a)).toBe(1);
    expect(await page.evaluate(() => (window as FixtureWindow).__interestWrites.length)).toBe(1);
});

test('activation continues the idle light, clips its pulse, and leaves a stable selected label', async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openFixture(page);
    const button = page.locator('.movie-interest-button');
    await button.scrollIntoViewIfNeeded();
    const before = await button.boundingBox();
    await expectCenteredCopy(page, false);
    await button.locator('g').evaluate(group => {
        const idle = group.getAnimations()[0]; idle.pause(); idle.currentTime = 1750;
    });
    await button.click();
    await expect(button).toHaveAttribute('data-interest-activating', 'true');
    const frames = await button.locator('g').evaluate(group => group.getAnimations()
        .find(animation => animation.effect!.getTiming().duration === 420)!.effect!.getKeyframes());
    expect(parseFloat(String(frames[0].strokeDashoffset))).toBeCloseTo(-35, 1);
    expect(parseFloat(String(frames.at(-1)!.strokeDashoffset))).toBeCloseTo(-135, 1);
    await expect(button).toHaveCSS('overflow', 'hidden');
    await expect(button.locator('.movie-interest-pulse')).toHaveCSS('pointer-events', 'none');
    // Freeze the pulse at its peak for a useful visual artifact, then resume it.
    await button.locator('.movie-interest-pulse').evaluate(pulse => {
        const animation = pulse.getAnimations()[0]; animation.pause(); animation.currentTime = 420;
    });
    await page.screenshot({ path: testInfo.outputPath('interest-activation-pulse.png') });
    await button.locator('.movie-interest-pulse').evaluate(pulse => pulse.getAnimations()[0].play());
    await confirm(page, 0);
    await expect(page.locator('[data-interest-burst]')).toHaveCount(1);
    await expect(button).not.toHaveAttribute('data-interest-activating');
    await expect(button.locator('.movie-interest-label-selected')).toHaveCSS('opacity', '1');
    await expect(button.locator('.movie-interest-label-selected')).toHaveText('Interested');
    await expect(button.locator('.movie-interest-count')).toHaveText('· 46');
    await expectCenteredCopy(page, true);
    await expect(button).toHaveAttribute('data-orbit-running', 'false');
    const after = await button.boundingBox();
    expect(after!.width).toBeCloseTo(before!.width, 1);
    expect(after!.height).toBeCloseTo(before!.height, 1);
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('interest-selected.png') });
    expect(await page.evaluate(() => (window as FixtureWindow).__interestWrites.length)).toBe(1);
});

test('rollback and removal cancel the pulse and resume idle without an extra ticket', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openFixture(page);
    const button = page.locator('.movie-interest-button');
    await button.click();
    await page.evaluate(() => (window as FixtureWindow).__interestWrites[0].reject(new Error('Fixture write denied')));
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(button).not.toHaveAttribute('data-interest-activating');
    await expect(button).toHaveAttribute('data-orbit-running', 'true');
    await button.click();
    await expect(button).toHaveAttribute('data-interest-activating', 'true');
    await button.click();
    await expect(button).not.toHaveAttribute('data-interest-activating');
    await expect(button).toHaveAttribute('data-orbit-running', 'true');
    await confirm(page, 1); // Superseded add cannot launch a ticket.
    await confirm(page, 2);
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    expect(await page.evaluate(() => (window as FixtureWindow).__interestWrites.map(write => write.interested))).toEqual([true, true, false]);
});

test('restored selection stays settled after refresh and removal restarts the orbit', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openFixture(page, true);
    const button = page.locator('.movie-interest-button');
    await expect(button).toHaveAttribute('data-orbit-running', 'false');
    await expect(button).not.toHaveAttribute('data-interest-activating');
    await page.reload();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(button).not.toHaveAttribute('data-interest-activating');
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
    await button.click();
    await expect(button).toHaveAttribute('data-orbit-running', 'true');
    await expect(button).not.toHaveAttribute('data-interest-activating');
    await confirm(page, 0);
    await expect(page.locator('[data-interest-burst]')).toHaveCount(0);
});

test('idle pauses offscreen and when the page is hidden, and reduced motion uses static feedback', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openFixture(page);
    const button = page.locator('.movie-interest-button');
    await button.scrollIntoViewIfNeeded();
    await expect(button).toHaveAttribute('data-orbit-running', 'true');
    await page.evaluate(() => { document.body.style.minHeight = '300vh'; window.scrollTo(0, document.body.scrollHeight); });
    await expect(button).toHaveAttribute('data-orbit-running', 'false');
    await button.scrollIntoViewIfNeeded();
    await expect(button).toHaveAttribute('data-orbit-running', 'true');
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await expect(button).toHaveAttribute('data-orbit-running', 'false');
    await page.evaluate(() => { delete (document as Partial<Document>).hidden; document.dispatchEvent(new Event('visibilitychange')); });
    await expect(button).toHaveAttribute('data-orbit-running', 'true');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(button).toHaveAttribute('data-orbit-running', 'false');
    await button.click();
    await expect(button).not.toHaveAttribute('data-interest-activating');
    await expect(button.locator('.movie-interest-orbit')).toHaveCSS('display', 'none');
    await expect(button.locator('.movie-interest-label-selected')).toHaveCSS('opacity', '1');
});
