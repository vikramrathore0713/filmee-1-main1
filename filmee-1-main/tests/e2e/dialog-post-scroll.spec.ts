import { expect, test, type CDPSession, type Page } from '@playwright/test';

const touchInputs = new WeakMap<Page, CDPSession>();

const account = {
    id: 'dialog-scroll-member', username: 'filmfan', displayName: 'Film fan',
    isProfileSetup: true, profileImageUrl: '/filmee-mark.svg', lastHomeOpenedAt: '2026-10-01T00:00:00Z',
};

test.beforeEach(async ({ page }) => {
    await page.addInitScript(userId => {
        Object.defineProperty(navigator, 'platform', { configurable: true, value: 'iPhone' });
        Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 });
        localStorage.setItem(`filmee:pwa-install-help-acknowledged:${userId}`, 'true');
    }, account.id);
    await page.route('https://**/*', route => route.abort());
    await page.route('https://image.tmdb.org/**', route => route.fulfill({ contentType: 'image/svg+xml', body:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#284a51"/><path d="M0 900L800 0L1600 900Z" fill="#c2906b"/></svg>' }));
    await page.route('**/api/tmdb*', route => {
        const endpoint = new URL(route.request().url()).searchParams.get('endpoint');
        const title = { id: 1145110, title: 'King', media_type: 'movie', release_date: '2026-12-24', poster_path: '/king-poster.jpg' };
        return route.fulfill({ json: endpoint === '/search/multi'
            ? { results: [{ ...title, backdrop_path: '/king-search-backdrop.jpg' }], total_pages: 1 }
            : endpoint === '/movie/1145110'
                ? { ...title, backdrop_path: null, images: { backdrops: [{ file_path: '/king-gallery-backdrop.jpg', width: 1600, height: 900, aspect_ratio: 16 / 9 }] } }
                : { results: [], total_pages: 1 } });
    });
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `const account = ${JSON.stringify(account)};
        export const authSessionService = { getCachedUser: () => account, subscribe: callback => { callback(account); return () => {}; } };`,
    }));
    await page.route('**/mockDb.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
        export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';
        const account = ${JSON.stringify(account)};
        const reviews = Array.from({ length: 25 }, (_, index) => ({
            id: 'dialog-scroll-review-' + index, userId: account.id, userDisplayName: account.displayName,
            userUsername: account.username, userAvatar: account.profileImageUrl,
            movieId: String(index + 1), movieTitle: 'Film ' + (index + 1), movieYear: 2026,
            moviePoster: '', text: 'Review number ' + (index + 1), rating: 4,
            createdAt: new Date(Date.now() - (index + 1) * 60000).toISOString(),
            likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
        }));
        let dialogs = [{ id: 'legacy-dialog', userId: account.id, user: account.displayName,
            username: account.username, userAvatar: account.profileImageUrl, text: 'Previously posted King dialog',
            createdAt: new Date(Date.now() - 30000).toISOString(), likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
            movieTags: [{ id: '1145110', title: 'King', tagName: 'king', media_type: 'movie', year: '2026', poster: 'https://image.tmdb.org/t/p/w500/king-poster.jpg' }],
        }];
        const dialogListeners = new Set();
        export const mockDb = {
            currentUser: account, getMe: async () => account, updateUser: async () => {},
            getUserMovies: async () => [], subscribeToNotifications: (_id, callback) => { callback(0); return () => {}; },
            subscribeToUnreadNotificationCount: () => () => {},
            subscribeToDialogs: callback => { dialogListeners.add(callback); callback(dialogs); return () => dialogListeners.delete(callback); },
            subscribeToReviews: callback => { callback(reviews); return () => {}; },
            getBadgeEligibleReviewCounts: async () => ({ filmfan: 25 }),
            createDialog: async (text, imageUrl, videoData, movieTags) => {
                window.__postedTags = movieTags;
                const dialog = { ...dialogs[0], id: 'posted-dialog', text, movieTags, createdAt: new Date().toISOString() };
                dialogs = [dialog, ...dialogs]; dialogListeners.forEach(callback => callback(dialogs)); return dialog;
            },
        };`,
    }));
    await page.goto('/tests/e2e/fixtures/dialog-post-scroll.html');
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await expect(page.locator('.home-now-loading')).toHaveCount(0);
    await page.evaluate(() => {
        (window as any).__touchChecks = [];
        for (const type of ['touchstart', 'touchmove']) window.addEventListener(type, event => {
            (window as any).__touchChecks.push({ type, prevented: event.defaultPrevented, target: (event.target as Element)?.tagName });
        }, { passive: true });
    });
});

async function expectUnlocked(page: Page) {
    await expect.poll(() => page.evaluate(async () => {
        const { isDocumentScrollLocked } = await import('/components/ui.tsx');
        const event = new TouchEvent('touchmove', { bubbles: true, cancelable: true });
        document.querySelector('.app-route-view:not([hidden])')!.dispatchEvent(event);
        return { locked: isDocumentScrollLocked(), overflow: document.documentElement.style.overflow,
            bodyPosition: document.body.style.position, touchPrevented: event.defaultPrevented };
    })).toEqual({ locked: false, overflow: '', bodyPosition: '', touchPrevented: false });
}

async function pan(page: Page, direction: 'down' | 'up', mobile: boolean) {
    // React's settled route state precedes the compositor's hit-test update.
    // Send native input after the new page has actually painted.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    // Flush the compositor paint as well as React's route state. CDP touch
    // injection can otherwise hit a retained page's stale compositor region.
    if (mobile) await page.screenshot();
    const before = await page.evaluate(() => scrollY);
    if (mobile) {
        let input = touchInputs.get(page);
        if (!input) { input = await page.context().newCDPSession(page); touchInputs.set(page, input); }
        const point = (y: number) => [{ x: 180, y, id: 1, force: 1, radiusX: 15, radiusY: 15 }];
        await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(450) });
        for (let step = 1; step <= 6; step++) {
            await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(450 + (direction === 'down' ? -1 : 1) * step * 40) });
            await page.waitForTimeout(30);
        }
        await page.waitForTimeout(120);
        await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
        await page.mouse.move(600, 450);
        await page.mouse.wheel(0, direction === 'down' ? 240 : -240);
    }
    try {
        await expect.poll(async () => (await page.evaluate(() => scrollY) - before) * (direction === 'down' ? 1 : -1)).toBeGreaterThan(20);
        // Finish the native gesture's momentum before issuing another gesture
        // or replacing its hit-test target with a different route.
        await page.evaluate(() => new Promise<void>(resolve => {
            let previous = scrollY, stable = 0;
            const settled = () => {
                stable = scrollY === previous ? stable + 1 : 0;
                previous = scrollY;
                if (stable >= 20) resolve(); else requestAnimationFrame(settled);
            };
            requestAnimationFrame(settled);
        }));
    } catch (error) {
        await test.info().attach('scroll-state', { contentType: 'application/json', body: JSON.stringify(await page.evaluate(() => {
            const target = document.elementFromPoint(180, 450);
            const ancestors = []; let node = target;
            while (node) { const style = getComputedStyle(node); ancestors.push({ tag: node.tagName, cls: node.className, inline: node.getAttribute('style'),
                overflow: style.overflow, touchAction: style.touchAction, inert: (node as HTMLElement).inert, height: node.clientHeight, scrollHeight: node.scrollHeight, top: node.scrollTop }); node = node.parentElement; }
            return { ancestors, touchChecks: (window as any).__touchChecks, scrollY, bodyStyle: document.body.getAttribute('style'), rootStyle: document.documentElement.getAttribute('style') };
        })) });
        throw error;
    }
}

test('posting a tagged Dialog releases scrolling across routes and uses its real backdrop', async ({ page, isMobile }) => {
    await pan(page, 'down', isMobile); await pan(page, 'up', isMobile);
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await page.getByRole('button', { name: 'Dialog', exact: true }).click();
    await page.getByRole('textbox', { name: 'Post text' }).fill('@King');
    await page.getByRole('button', { name: /King Movie · 2026/ }).click();
    await page.getByRole('textbox', { name: 'Post text' }).fill('King (2026) will be a blockbuster.');
    await page.getByRole('button', { name: 'Post dialog', exact: true }).click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await expectUnlocked(page);
    await pan(page, 'down', isMobile); await pan(page, 'up', isMobile);
    const popular = page.getByRole('button', { name: 'Popular', exact: true });
    if (isMobile) await popular.tap(); else await popular.click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await expectUnlocked(page);
    await pan(page, 'down', isMobile); await pan(page, 'up', isMobile);
    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await expectUnlocked(page);
    const art = page.getByRole('article').filter({ hasText: 'will be a blockbuster' }).locator('[data-home-artwork]');
    await expect(art.locator('..')).not.toContainText('watched this');
    await expect(art).toHaveAttribute('data-home-artwork', 'backdrop');
    await expect(art.locator(':scope > img')).toHaveAttribute('src', /king-search-backdrop/);
    expect(await art.locator(':scope > img').evaluate(node => getComputedStyle(node).filter)).toBe('none');
});

test('an existing poster-only tagged dialog can recover a landscape gallery backdrop', async ({ page }) => {
    const art = page.getByRole('article').filter({ hasText: 'Previously posted King dialog' }).locator('[data-home-artwork]');
    await expect(art).toHaveAttribute('data-home-artwork', 'backdrop');
    await expect(art.locator(':scope > img')).toHaveAttribute('src', /king-gallery-backdrop/);
    expect(await art.locator(':scope > img').evaluate(node => getComputedStyle(node).filter)).toBe('none');
});

test('ordinary tab navigation preserves native touch scrolling without opening a composer', async ({ page, isMobile }) => {
    await pan(page, 'down', isMobile); await pan(page, 'up', isMobile);
    const popular = page.getByRole('button', { name: 'Popular', exact: true });
    if (isMobile) await popular.tap(); else await popular.click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await expectUnlocked(page);
    await pan(page, 'down', isMobile);
});
