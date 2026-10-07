import { expect, test, type Locator, type Page } from '@playwright/test';

const account = {
    id: 'scroll-trace-member', username: 'filmfan', displayName: 'Film fan',
    isProfileSetup: true, profileImageUrl: '/filmee-mark.svg', lastHomeOpenedAt: '2026-10-01T00:00:00.000Z',
};

async function readingMomentumSettled(layer: Locator) {
    let lastTop = -1;
    let stableSamples = 0;
    await expect.poll(async () => {
        const top = await layer.locator('.review-route-scroll').evaluate(node => node.scrollTop);
        stableSamples = top === lastTop ? stableSamples + 1 : 0;
        lastTop = top;
        return stableSamples;
    }, { intervals: [100] }).toBeGreaterThanOrEqual(3);
}

async function observeReviewReturns(page: Page) {
    await page.evaluate(() => {
        const checks = (window as any).__reviewReturnChecks = {
            documentToken: crypto.randomUUID(), backCalls: [] as number[], popstates: 0, pagehides: 0,
            touches: [] as { type: string; prevented: boolean }[],
        };
        // Test-only observation, independent of the removed application panel.
        const go = history.go;
        history.go = function (delta?: number) {
            checks.backCalls.push(delta ?? 0);
            return Reflect.apply(go, this, [delta]);
        };
        window.addEventListener('popstate', () => checks.popstates++);
        window.addEventListener('pagehide', () => checks.pagehides++);
        for (const type of ['touchstart', 'touchmove', 'touchend']) window.addEventListener(type, event => {
            checks.touches.push({ type, prevented: event.defaultPrevented });
        }, { passive: true });
    });
}

async function loadApp(page: Page, debug: boolean, standalone = false, signedOut = false) {
    await page.setViewportSize({ width: 440, height: 956 });
    await page.addInitScript(({ standalone, userId, signedOut }) => {
        (window as any).__signedIn = !signedOut;
        Object.defineProperty(navigator, 'platform', { configurable: true, value: 'iPhone' });
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone });
        localStorage.setItem(`filmee:pwa-install-help-acknowledged:${userId}`, 'true');
        (window as any).__originalScrollTo = window.scrollTo;
    }, { standalone, userId: account.id, signedOut });
    // Exercise the complete app/router with local account/feed providers only.
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { results: [], total_pages: 1 } }));
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `const account = ${JSON.stringify(account)};
        export const authSessionService = { getCachedUser: () => window.__signedIn ? account : null, subscribe: callback => {
            window.__authUpdate = user => { window.__signedIn = Boolean(user); callback(user); };
            callback(window.__signedIn ? account : null); return () => {};
        } };`,
    }));
    await page.route('**/mockDb.ts*', route => route.fulfill({
        contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
        const account = ${JSON.stringify(account)};
        window.__feedReads = { me: 0, reviews: 0, dialogs: 0, primaryReview: 0, comments: 0 };
        let reviews = Array.from({ length: 30 }, (_, index) => ({
            id: 'trace-review-' + (index + 1), userId: account.id, userDisplayName: account.displayName,
            userUsername: account.username, userAvatar: account.profileImageUrl,
            movieId: String(index + 1), movieTitle: 'Film ' + (index + 1), movieYear: 2026,
            moviePoster: '/filmee-mark.svg', text: 'Review number ' + (index + 1)
                + (index === 3 ? '\\n\\nA thoughtful story about finding the way home.'.repeat(90) : ''), rating: 4,
            createdAt: new Date(Date.parse('2026-10-01T00:00:00Z') - index * 60000).toISOString(),
            likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
        }));
        const listeners = new Set();
        window.__updateFeed = () => {
            reviews = reviews.map(review => ({ ...review, likes: review.likes + 1 }));
            listeners.forEach(callback => callback(reviews));
        };
        export const mockDb = {
            get currentUser() { return window.__signedIn ? account : null; },
            getMe: async () => { window.__feedReads.me++; return window.__signedIn ? account : null; }, updateUser: async () => {},
            login: async () => { window.__authUpdate(account); },
            getUserMovies: async () => [], subscribeToNotifications: (_id, callback) => { callback(0); return () => {}; },
            subscribeToUnreadNotificationCount: () => () => {},
            subscribeToDialogs: callback => {
                window.__feedReads.dialogs++; const timer = setTimeout(() => callback([]), 40);
                return () => clearTimeout(timer);
            },
            subscribeToReviews: callback => {
                window.__feedReads.reviews++; listeners.add(callback);
                const timer = setTimeout(() => callback(reviews), 40);
                return () => { clearTimeout(timer); listeners.delete(callback); };
            },
            getOlderFeedPage: async () => ({ dialogs: [], reviews: [], hasMoreDialogs: false, hasMoreReviews: false }),
            getBadgeEligibleReviewCounts: async () => ({ filmfan: 30 }),
            getReview: async id => { window.__feedReads.primaryReview++; return reviews.find(review => review.id === id); },
            getDialog: async () => null,
            getComments: () => { window.__feedReads.comments++; return new Promise(resolve => { window.__commentsLoaded = () => resolve([]); }); },
            getUserStats: async () => ({ reviewsCount: 30 }), getUserByUsername: async () => account,
        };`,
    }));
    await page.goto(debug ? '/?scrollDebug=1' : '/home');
    if (signedOut) return;
    await expect(page).toHaveURL(/\/home(?:\?|$)/);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.home-now-loading')).toHaveCount(0);
    await expect(page.locator('[data-feed-card]')).toHaveCount(20);
}

test('browser Back through a legacy duplicate Home retains the expanded review position', async ({ page }) => {
    await loadApp(page, true);
    // Older releases created this entry by tapping the Home wordmark. Retain
    // coverage of that existing history after the wordmark becomes a no-op.
    await page.evaluate(() => {
        history.pushState({ ...history.state, key: 'legacy-duplicate-home', idx: history.state.idx + 1 }, '', '/home');
        window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    });
    await expect.poll(() => page.evaluate(() => (window as any).__FILMEE_SCROLL_DEBUG__.snapshot().reactRoute?.key)).toBe('legacy-duplicate-home');
    const post = page.getByRole('article').filter({ hasText: 'Review number 4' });
    await post.getByRole('button', { name: 'Show more', exact: true }).click();
    await page.waitForTimeout(200);
    await page.evaluate(() => {
        window.scrollTo({ top: 2000, behavior: 'instant' });
        (window as any).__historyHomeNode = document.querySelector('.filmee-home');
        (window as any).__FILMEE_SCROLL_DEBUG__.mark('before browser Back on duplicate Home');
    });
    await page.waitForTimeout(350);
    await page.goBack();
    await expect(page).toHaveURL(/\/home(?:\?|$)/);
    await page.waitForTimeout(550);
    expect(await page.evaluate(() => scrollY)).toBe(2000);
    expect(await page.evaluate(() => (window as any).__historyHomeNode === document.querySelector('.filmee-home'))).toBe(true);
    await expect(post.getByRole('button', { name: 'Show less', exact: true })).toHaveAttribute('aria-expanded', 'true');
    const reset = await page.evaluate(() => {
        const entries = (window as any).__FILMEE_SCROLL_DEBUG__.entries;
        const start = entries.findLastIndex((entry: any) => entry.event === 'USER_MARK');
        return entries.slice(start).filter((entry: any) => entry.event === 'WINDOW_SCROLL_API' || entry.event === 'POSITION_DROP');
    });
    expect(reset).toEqual([]);
});

async function signIn(page: Page) {
    await loadApp(page, true, false, true);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', '/login');
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await page.getByLabel('Email or username').fill('filmfan');
    await page.getByLabel('Password', { exact: true }).fill('local-test-only');
    await page.locator('form').getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/home(?:\?|$)/);
    await expect(page.locator('[data-feed-card]')).toHaveCount(20);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.home-now-loading')).toHaveCount(0);
}

test('browser Back after real sign-in keeps the Home shell and reading position', async ({ page }) => {
    await signIn(page);
    const post = page.getByRole('article').filter({ hasText: 'Review number 4' });
    await post.getByRole('button', { name: 'Show more', exact: true }).click();
    await page.waitForTimeout(200);
    await page.evaluate(() => {
        window.scrollTo({ top: 2000, behavior: 'instant' });
        (window as any).__historyHomeNode = document.querySelector('.filmee-home');
        (window as any).__FILMEE_SCROLL_DEBUG__.mark('before browser Back through signed-in landing');
    });
    await page.waitForTimeout(350);
    await page.goBack();
    await expect(page).toHaveURL(/\/home(?:\?|$)/);
    await page.waitForTimeout(550);
    expect(await page.evaluate(() => scrollY)).toBe(2000);
    expect(await page.evaluate(() => (window as any).__historyHomeNode === document.querySelector('.filmee-home'))).toBe(true);
    await expect(post.getByRole('button', { name: 'Show less', exact: true })).toHaveAttribute('aria-expanded', 'true');
});

test('repeated browser Back from a full-screen review cannot remount Home through old sign-in history', async ({ page, isMobile }) => {
    await signIn(page);
    const post = page.getByRole('article').filter({ hasText: 'Review number 4' });
    await post.getByRole('button', { name: 'Show more', exact: true }).click();
    await page.waitForTimeout(200);
    await page.evaluate(() => {
        scrollTo({ top: 2000, behavior: 'instant' });
        const win = window as any;
        win.__historyHomeNode = document.querySelector('.filmee-home');
        win.__historyFeedNode = document.querySelector('.home-stream');
        win.__historyScroller = document.scrollingElement;
        win.__historyReads = { ...win.__feedReads };
        win.__historyBootId = win.__FILMEE_SCROLL_DEBUG__.bootId;
    });
    await page.waitForTimeout(350);
    if (isMobile) await page.touchscreen.tap(120, 400);
    else await page.mouse.click(120, 400);
    await expect(page.locator('[data-review-route-layer]')).toHaveAttribute('data-phase', 'open');
    await page.evaluate(() => (window as any).__FILMEE_SCROLL_DEBUG__.mark('before repeated browser Back from review'));
    // A second browser traversal while the review is closing exercises old
    // landing entries without manufacturing a touch-to-popstate relationship.
    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(/\/home(?:\?|$)/);
    await expect(page.locator('[data-review-route-layer]')).toHaveCount(0);
    await page.waitForTimeout(550);
    expect(await page.evaluate(() => {
        const win = window as any;
        return { top: scrollY, home: win.__historyHomeNode === document.querySelector('.filmee-home'),
            feed: win.__historyFeedNode === document.querySelector('.home-stream'), scroller: win.__historyScroller === document.scrollingElement,
            boot: win.__historyBootId === win.__FILMEE_SCROLL_DEBUG__.bootId,
            reviews: win.__feedReads.reviews === win.__historyReads.reviews, dialogs: win.__feedReads.dialogs === win.__historyReads.dialogs };
    })).toEqual({ top: 2000, home: true, feed: true, scroller: true, boot: true, reviews: true, dialogs: true });
    await expect(post.getByRole('button', { name: 'Show less', exact: true })).toHaveAttribute('aria-expanded', 'true');
});

test('active Home logo and tab are no-ops with stable history and scroll', async ({ page }) => {
    await loadApp(page, true);
    // A synthetic accessible click keeps the logo on the sticky header from
    // scrolling the page into view as Playwright's off-screen click can do.
    await page.evaluate(() => scrollTo({ top: 2000, behavior: 'instant' }));
    await page.waitForTimeout(350);
    const before = await page.evaluate(() => ({ key: history.state.key, idx: history.state.idx, length: history.length }));
    for (let count = 0; count < 3; count++) {
        await page.getByRole('button', { name: 'Go to Filmee home', exact: true }).evaluate(node => (node as HTMLButtonElement).click());
        await page.getByRole('button', { name: 'Home', exact: true }).click();
    }
    expect(await page.evaluate(() => ({ key: history.state.key, idx: history.state.idx, length: history.length }))).toEqual(before);
    expect(await page.evaluate(() => scrollY)).toBe(2000);
});

test('notification intents retain the router key/index and consumed Back does not reopen a review', async ({ page }) => {
    await loadApp(page, true);
    const origin = await page.evaluate(() => ({ idx: history.state.idx, key: history.state.key }));
    await page.evaluate(() => {
        const state = { ...history.state, idx: history.state.idx + 1, key: 'notification-home-entry',
            usr: { openPostId: 'trace-review-4', openPostType: 'review', retainedMetadata: 'preserve-this' } };
        history.pushState(state, '', '/home');
        window.dispatchEvent(new PopStateEvent('popstate', { state }));
    });
    await expect(page.locator('[data-review-route-layer]')).toHaveAttribute('data-phase', 'open');
    await page.goBack();
    await expect(page).toHaveURL(/\/home(?:\?|$)/);
    await expect(page.locator('[data-review-route-layer]')).toHaveCount(0);
    expect(await page.evaluate(() => history.state)).toMatchObject({ key: 'notification-home-entry', idx: origin.idx + 1, usr: { retainedMetadata: 'preserve-this' } });
    expect(await page.evaluate(() => history.state.usr.openPostId)).toBeUndefined();
    await page.waitForTimeout(550);
    await expect(page.locator('[data-review-route-layer]')).toHaveCount(0);
    await page.goBack();
    expect(await page.evaluate(() => history.state.key)).toBe(origin.key);
});

test.afterEach(async ({ page }, testInfo) => {
    if (page.isClosed()) return;
    const trace = await page.evaluate(() => {
        const debug = (window as any).__FILMEE_SCROLL_DEBUG__;
        return debug ? { entries: debug.entries, state: debug.state, current: debug.snapshot() } : null;
    });
    if (trace) await testInfo.attach('scroll-events.json', { body: JSON.stringify(trace, null, 2), contentType: 'application/json' });
});

test('scroll diagnostics are inactive for ordinary app visits', async ({ page }) => {
    await loadApp(page, false);
    await expect(page.getByRole('button', { name: 'Download scroll diagnostic trace' })).toHaveCount(0);
    expect(await page.evaluate(() => ({
        trace: (window as any).__FILMEE_SCROLL_DEBUG__, wrapped: window.scrollTo !== (window as any).__originalScrollTo,
        markedNodes: document.querySelectorAll('[data-scroll-debug-id]').length,
    }))).toEqual({ trace: undefined, wrapped: false, markedNodes: 0 });
});

test('history diagnostics distinguish an actual document reload from same-document Back', async ({ page }) => {
    await loadApp(page, true);
    const bootId = await page.evaluate(() => (window as any).__FILMEE_SCROLL_DEBUG__.bootId);
    await page.reload();
    await expect(page.locator('[data-feed-card]')).toHaveCount(20);
    const after = await page.evaluate(() => {
        const debug = (window as any).__FILMEE_SCROLL_DEBUG__;
        return { bootId: debug.bootId,
            previous: debug.entries.find((entry: any) => entry.event === 'PREVIOUS_DOCUMENT')?.trace,
            start: debug.entries.find((entry: any) => entry.event === 'DOCUMENT_START')?.detail };
    });
    expect(after.bootId).not.toBe(bootId);
    expect(after.start.navigationType).toBe('reload');
    expect(after.previous.some((entry: any) => entry.event === 'PAGE_HIDE' && entry.bootId === bootId)).toBe(true);
});

for (const standalone of [false, true]) {
    test(`trace the complete ${standalone ? 'PWA' : 'browser'} review return across gestures and background updates`, async ({ page, isMobile, browserName }, testInfo) => {
        test.skip(!isMobile || browserName !== 'chromium', 'Real touch input uses the Chromium protocol.');
        test.setTimeout(45_000);
        await loadApp(page, true, standalone);
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        const post = page.getByRole('article').filter({ hasText: 'Review number 4' });
        await post.getByRole('button', { name: 'Show more', exact: true }).tap();
        await expect(post.getByRole('button', { name: 'Show less', exact: true })).toHaveAttribute('aria-expanded', 'true');
        await page.waitForTimeout(200);
        await page.evaluate(() => window.scrollTo({ top: 2000, behavior: 'instant' }));
        await page.waitForTimeout(350);
        const before = await page.evaluate(() => {
            const win = window as any;
            win.__homeNode = document.querySelector('.filmee-home');
            win.__feedNode = document.querySelector('.home-stream');
            win.__scrollNode = document.scrollingElement;
            return { top: scrollY, key: history.state.key, reads: { ...win.__feedReads }, snapshot: win.__FILMEE_SCROLL_DEBUG__.snapshot() };
        });
        expect(before.top).toBe(2000);
        const input = await page.context().newCDPSession(page);
        const points = (x: number, y: number) => [{ x, y, id: 1, force: 1, radiusX: 20, radiusY: 16 }];
        for (const returnMode of ['fast swipe', 'slow swipe', 'back button']) {
            await page.evaluate(label => (window as any).__FILMEE_SCROLL_DEBUG__.mark(label), returnMode);
            await page.touchscreen.tap(120, 400);
            const layer = page.locator('[data-review-route-layer]');
            await expect(layer).toHaveAttribute('data-phase', 'open');
            for (const movements of [
                [[150, 650], [168, 634], [210, 500], [252, 350]],
                [[180, 650], [182, 490], [183, 330]],
                [[180, 650], [182, 624], [360, 470]],
            ]) {
                await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(...movements[0] as [number, number]) });
                for (const [x, y] of movements.slice(1)) await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(x, y) });
                await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
                await expect(layer).toHaveAttribute('data-phase', 'open');
            }
            await page.evaluate(account => {
                (window as any).__updateFeed();
                (window as any).__commentsLoaded?.();
                // A background profile update retains the same account identity.
                (window as any).__authUpdate({ ...account, displayName: 'Film fan updated' });
            }, account);
            await page.setViewportSize({ width: 440, height: 830 });
            await page.setViewportSize({ width: 440, height: 956 });
            await expect(layer).toHaveAttribute('data-phase', 'open');
            // A tap during native momentum can only stop scrolling, without a
            // click. Finish the reading gesture before testing modal controls.
            await readingMomentumSettled(layer);
            if (returnMode === 'back button') {
                await layer.getByRole('button', { name: 'Share this review', exact: true }).tap();
                await page.getByRole('button', { name: 'Close share options', exact: true }).tap();
                await expect(page.getByRole('dialog', { name: 'Share review', exact: true })).toHaveCount(0);
                await expect.poll(() => page.evaluate(() => history.state?.__filmeeModalLayer)).toBeUndefined();
                await layer.getByRole('button', { name: /^Reply\. \d+ comments$/ }).tap();
                await page.getByRole('textbox', { name: 'Reply text', exact: true }).fill('An unsent reading note.');
                await page.getByRole('button', { name: 'Close reply composer', exact: true }).tap();
                await expect.poll(() => page.evaluate(() => history.state?.__filmeeModalLayer)).toBeUndefined();
                await expect(layer).toHaveAttribute('data-phase', 'open');
            }
            // Let native reading momentum finish before starting a new Back gesture.
            if (returnMode === 'back button') await readingMomentumSettled(layer);
            if (returnMode === 'back button') {
                await layer.getByRole('button', { name: 'Go back', exact: true }).tap();
            } else {
                await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(150, 560) });
                await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(230, 564) });
                if (returnMode === 'slow swipe') await page.waitForTimeout(130);
                await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(425, 574) });
                await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            }
            await expect(layer).toHaveCount(0);
            await page.waitForTimeout(550);
            const after = await page.evaluate(() => {
                const win = window as any;
                return { top: scrollY, key: history.state.key,
                    sameHome: win.__homeNode === document.querySelector('.filmee-home'),
                    sameFeed: win.__feedNode === document.querySelector('.home-stream'),
                    sameScroller: win.__scrollNode === document.scrollingElement,
                };
            });
            expect(after).toEqual({ top: before.top, key: before.key, sameHome: true, sameFeed: true, sameScroller: true });
            await expect(post.getByRole('button', { name: 'Show less', exact: true })).toHaveAttribute('aria-expanded', 'true');
        }
        const trace = await page.evaluate(() => ({
            entries: (window as any).__FILMEE_SCROLL_DEBUG__.entries, state: (window as any).__FILMEE_SCROLL_DEBUG__.state,
            current: (window as any).__FILMEE_SCROLL_DEBUG__.snapshot(),
        }));
        const events = trace.entries as any[];
        expect(events.filter(event => event.event === 'POSITION_DROP')).toHaveLength(0);
        expect(events.some(event => event.event === 'REVIEW_CLOSE_REQUEST')).toBe(true);
        expect(events.some(event => event.event === 'HOME_SNAPSHOT' && event.detail.source === 'reviews')).toBe(true);
        expect(events.filter(event => event.event === 'SCROLLER_UNMOUNTED' && /Home|Feed|document/.test(event.detail.role))).toHaveLength(0);
        expect(errors).toEqual([]);
        const downloaded = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Download scroll diagnostic trace' }).tap();
        const download = await downloaded;
        expect(download.suggestedFilename()).toBe('filmee-scroll-trace.json');
        await download.saveAs(testInfo.outputPath('filmee-scroll-trace.json'));
    });
}

test('FILMEE Back and browser Back retain the same document and expanded feed', async ({ page, isMobile }) => {
    await loadApp(page, false);
    await observeReviewReturns(page);
    const post = page.getByRole('article').filter({ hasText: 'Review number 4' });
    await post.getByRole('button', { name: 'Show more', exact: true }).click();
    await page.evaluate(() => window.scrollTo({ top: 2000, behavior: 'instant' }));
    const documentToken = await page.evaluate(() => (window as any).__reviewReturnChecks.documentToken);
    for (const mode of ['appBack', 'browserBack'] as const) {
        const before = await page.evaluate(() => (window as any).__reviewReturnChecks);
        if (isMobile) await page.touchscreen.tap(120, 400);
        else await page.mouse.click(120, 400);
        const layer = page.locator('[data-review-route-layer]');
        await expect(layer).toHaveAttribute('data-phase', 'open');
        if (mode === 'appBack') await layer.getByRole('button', { name: 'Go back', exact: true }).click();
        else await page.goBack();
        await expect(layer).toHaveCount(0);
        await expect(post.getByRole('button', { name: 'Show less', exact: true })).toBeVisible();
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(2000);
        const after = await page.evaluate(() => (window as any).__reviewReturnChecks);
        expect(after.documentToken).toBe(documentToken);
        expect(after.popstates - before.popstates).toBe(1);
        expect(after.backCalls.slice(before.backCalls.length)).toEqual(mode === 'appBack' ? [-1] : []);
        expect(after.pagehides).toBe(0);
    }
});

test('ordinary review Back reveals the original Home frame without an exit or scroll write', async ({page}, info) => {
    await loadApp(page, false);
    const post = page.getByRole('article').filter({hasText:'Review number 4'});
    await post.getByRole('button',{name:'Show more',exact:true}).click();
    await page.evaluate(() => document.fonts.ready);
    // Finish the user's expansion before establishing the frame they leave.
    await page.waitForTimeout(350);
    for (const mode of ['appBack','browserBack','keyboardBack'] as const) {
        await page.evaluate(() => {
            window.dispatchEvent(new WheelEvent('wheel'));
            scrollTo({top:2000,behavior:'instant'});
        });
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(2000);
        await page.evaluate(() => {
            const win = window as any;
            const home = document.querySelector('.filmee-home')!;
            const feed = document.querySelector('.home-stream')!;
            const cards = Array.from(feed.querySelectorAll('[data-feed-card]'));
            const images = Array.from(feed.querySelectorAll('img'));
            const rect = (node:Element) => {const b=node.getBoundingClientRect();return {top:b.top,left:b.left,width:b.width,height:b.height};};
            const frame = () => ({scroll:scrollY,home:home===document.querySelector('.filmee-home'),feed:feed===document.querySelector('.home-stream'),header:rect(home.querySelector('header')!),nav:rect(document.querySelector('nav[aria-label="Primary navigation"]')!),height:document.documentElement.scrollHeight,cards:cards.map(rect),images:images.map(node=>({same:node.isConnected,src:(node as HTMLImageElement).currentSrc,...rect(node)})),reads:{...win.__feedReads}});
            win.__backFrame = frame();win.__backFrames=[];win.__backWrites=[];win.__watchBack=false;
            const original = win.__originalScrollTo;
            window.scrollTo = function(...args:any[]) {if(win.__watchBack)win.__backWrites.push(args);return Reflect.apply(original,window,args);};
            win.__backSampler?.();
            let raf=0;
            const sample=()=>{
                if(win.__watchBack)win.__backFrames.push({phase:document.querySelector('[data-review-route-layer]')?.getAttribute('data-phase'),frame:frame()});
                raf=requestAnimationFrame(sample);
            };
            raf=requestAnimationFrame(sample);win.__backSampler=()=>cancelAnimationFrame(raf);
        });
        // Opening the exact card must not cause Playwright to scroll it into view.
        await post.getByText('Review number 4',{exact:false}).first().evaluate(node => (node as HTMLElement).click());
        const layer=page.locator('[data-review-route-layer]');
        await expect(layer).toHaveAttribute('data-phase','open');
        await page.evaluate(()=>{
            const win=window as any;win.__backReads={...win.__feedReads};win.__watchBack=true;
        });
        if(mode==='appBack')await layer.getByRole('button',{name:'Go back',exact:true}).evaluate(node=>(node as HTMLElement).click());
        else if(mode==='browserBack')await page.goBack();
        else await page.keyboard.press('Escape');
        await expect(layer).toHaveCount(0);
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const result=await page.evaluate(()=>{
            const win=window as any;win.__watchBack=false;win.__backSampler();
            return {before:win.__backFrame,reads:win.__backReads,frames:win.__backFrames,writes:win.__backWrites};
        });
        await info.attach(`${mode}-feed-frames.json`,{body:JSON.stringify(result,null,2),contentType:'application/json'});
        expect(result.frames.some((sample:any)=>sample.phase==='closing')).toBe(false);
        const exposed=result.frames.filter((sample:any)=>!sample.phase);
        expect(exposed.length).toBeGreaterThan(0);
        for(const sample of exposed)expect(sample.frame).toEqual({...result.before,reads:result.reads});
        expect(result.writes).toEqual([]);
        await expect(post.getByRole('button',{name:'Show less',exact:true})).toBeVisible();
    }
});

test('an interior app swipe requests one Back and preserves feed memory', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium');
    await loadApp(page, false);
    const post = page.getByRole('article').filter({ hasText: 'Review number 4' });
    await post.getByRole('button', { name: 'Show more', exact: true }).click();
    await page.evaluate(() => window.scrollTo({ top: 2000, behavior: 'instant' }));
    await observeReviewReturns(page);
    const documentToken = await page.evaluate(() => (window as any).__reviewReturnChecks.documentToken);
    await page.touchscreen.tap(120, 400);
    const layer = page.locator('[data-review-route-layer]');
    await expect(layer).toHaveAttribute('data-phase', 'open');
    const input = await page.context().newCDPSession(page);
    const point = (x: number, y: number) => [{ x, y, id: 1, force: 1, radiusX: 20, radiusY: 16 }];
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(150, 550) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(230, 554) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(425, 558) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(layer).toHaveCount(0);
    expect(await page.evaluate(() => scrollY)).toBe(2000);
    const after = await page.evaluate(() => (window as any).__reviewReturnChecks);
    expect(after.documentToken).toBe(documentToken);
    expect(after.backCalls).toEqual([-1]);
    expect(after.popstates).toBe(1);
    expect(after.pagehides).toBe(0);
});

for (const environment of [
    { name: 'iPhone browser', standalone: false, apple: true, nativeEdge: true },
    { name: 'iPhone installed PWA', standalone: true, apple: true, nativeEdge: false },
    { name: 'Android browser', standalone: false, apple: false, nativeEdge: false },
]) {
    test(`review edge swipes are blocked in ${environment.name} without reloading`, async ({ page, isMobile, browserName }, testInfo) => {
        test.skip(!isMobile || browserName !== 'chromium');
        if (environment.apple) await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', {
            configurable: true,
            value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.2 Mobile/15E148 Safari/604.1',
        }));
        await loadApp(page, false, environment.standalone);
        const post = page.getByRole('article').filter({ hasText: 'Review number 4' });
        await post.getByRole('button', { name: 'Show more', exact: true }).click();
        await page.evaluate(() => {
            window.scrollTo({ top: 2000, behavior: 'instant' });
            (window as any).__edgeFeed = document.querySelector('[data-feed-card]');
        });
        await observeReviewReturns(page);
        const documentToken = await page.evaluate(() => (window as any).__reviewReturnChecks.documentToken);
        await page.touchscreen.tap(120, 400);
        const layer = page.locator('[data-review-route-layer]');
        await expect(layer).toHaveAttribute('data-phase', 'open');
        // Chromium with the observed iPhone identity verifies our handler's
        // policy and Chrome's edge traversal, not Safari's physical gesture.
        await page.evaluate(() => { (window as any).__reviewReturnChecks.touches = []; });
        const input = await page.context().newCDPSession(page);
        const point = (x: number, y: number) => [{ x, y, id: 1, force: 1, radiusX: 20, radiusY: 16 }];
        await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(4, 550) });
        await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(90, 554) });
        await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(400, 558) });
        await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

        const edge = await page.evaluate(() => (window as any).__reviewReturnChecks);
        await testInfo.attach('edge-touch-result.json', { body: JSON.stringify({ environment, edge }, null, 2), contentType: 'application/json' });
        expect(edge.backCalls).toEqual([]);
        expect(edge.touches.filter((event: any) => event.type === 'touchmove')).not.toHaveLength(0);
        expect(edge.touches.filter((event: any) => event.type === 'touchmove').every((event: any) => event.prevented)).toBe(true);
        await expect(layer).toHaveAttribute('data-phase', 'open');
        await expect(page).toHaveURL(/\/review\//);
        const after = await page.evaluate(() => ({ checks: (window as any).__reviewReturnChecks,
            sameFeed: (window as any).__edgeFeed === document.querySelector('[data-feed-card]') }));
        expect(after.checks.documentToken).toBe(documentToken);
        expect(after.sameFeed).toBe(true);
        expect(after.checks.popstates).toBe(0);
        expect(after.checks.pagehides).toBe(0);
        await layer.getByRole('button', { name: 'Go back' }).click();
        await expect(layer).toHaveCount(0);
        await expect(post.getByRole('button', { name: 'Show less', exact: true })).toBeVisible();
        await expect.poll(() => page.evaluate(() => scrollY)).toBe(2000);
        await testInfo.attach('edge-gesture-ownership.json', { body: JSON.stringify({ environment, edge, after }, null, 2), contentType: 'application/json' });
    });
}
