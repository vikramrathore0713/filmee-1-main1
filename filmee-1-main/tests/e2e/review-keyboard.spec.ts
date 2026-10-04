import { expect, test, type Page } from '@playwright/test';

async function openEditor(page: Page) {
    await page.getByRole('button', { name: 'Write review' }).click();
    // The incoming page is visible during its push but deliberately inert.
    // Fill must wait for real user interaction, rather than inserting into an unfocused field.
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-active-route', new URL(page.url()).pathname);
    await expect(page.locator('[data-app-route-viewport]')).toHaveAttribute('data-transition', 'settled');
    await expect(page.getByRole('textbox', { name: 'Review text' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
        // Safari can shrink the visual viewport while leaving its layout viewport tall.
        const viewport = new EventTarget();
        let height: number | undefined;
        let offsetTop = 0;
        Object.defineProperties(viewport, { height: { get: () => height ?? innerHeight }, offsetTop: { get: () => offsetTop } });
        Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
        (window as any).__keyboard = (nextHeight: number, nextTop = 0) => {
            height = nextHeight; offsetTop = nextTop;
            viewport.dispatchEvent(new Event('resize'));
            viewport.dispatchEvent(new Event('scroll'));
        };
    });
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
        localStorage.setItem('cachedUser', JSON.stringify({ id: 'writer' }));
    });
    await page.route('https://**/*', route => route.abort());
    await page.route('**/services/authSessionService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        const user = {id: 'writer', username: 'writer', displayName: 'Writer'};
        export const authSessionService = {getCachedUser: () => user, subscribe: callback => {callback(user); return () => {};}};
    ` }));
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_BACKDROP_BASE = '';
        export const mockDb = { getMe: async () => ({ id: 'writer', username: 'writer', displayName: 'Writer', profileImageUrl: '/filmee-mark.svg' }), getUserMovies: async () => [], updateReview: async () => { window.__reviewUpdated = true; }, subscribeToUnreadNotificationCount: (_id, callback) => { callback(0); return () => {}; } };
    ` }));
    await page.route('**/services/tmdbService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: 'export const fetchTMDB = async () => ({}); export const prefetchMovieDetails = () => {};' }));
});

for (const mode of ['page', 'dialog']) {
    test(`${mode} keeps long review typing and a middle-text edit above the keyboard`, async ({ page }) => {
        test.setTimeout(60_000);
        await page.goto(`/tests/e2e/fixtures/review-keyboard.html?${mode}`);
        await openEditor(page);
        const textarea = page.getByRole('textbox', { name: 'Review text' });
        await expect(textarea).toBeVisible();
        await textarea.focus();
        await page.evaluate(() => (window as any).__keyboard(410, 24));
        // Type past the expanding field's maximum height without dismissing the keyboard.
        for (let i = 0; i < 22; i++) {
            await textarea.pressSequentially(`Line ${i}: A scene worth remembering.\n`, { delay: 1 });
        }
        const assertCaretVisible = async (height: number, top = 24) => {
            await expect.poll(async () => page.evaluate(({ height, top }) => {
                const rect = (window as any).__caretRect();
                return rect.focused && rect.unobscured && rect.top >= top + 10 && rect.bottom <= height + top - 10;
            }, { height, top })).toBe(true);
        };
        await assertCaretVisible(410);
        expect(await textarea.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
        await expect.poll(() => textarea.evaluate(element => element.scrollHeight - element.clientHeight - element.scrollTop)).toBeLessThanOrEqual(3);
        // Move the selection into existing text: preserve it and scroll the caret back up.
        await textarea.evaluate((element: HTMLTextAreaElement) => { element.setSelectionRange(18, 18); element.dispatchEvent(new Event('select', { bubbles: true })); });
        await textarea.pressSequentially('EDIT');
        await assertCaretVisible(410);
        expect(await textarea.evaluate((element: HTMLTextAreaElement) => element.selectionEnd)).toBe(22);
        await textarea.evaluate((element: HTMLTextAreaElement) => { element.setSelectionRange(element.value.length, element.value.length); element.dispatchEvent(new Event('select', { bubbles: true })); });
        await page.evaluate(() => (window as any).__keyboard(335, 36));
        await textarea.pressSequentially('Still visible');
        await assertCaretVisible(335, 36);
    });
}

for (const mode of ['page', 'dialog']) {
    test(`${mode} discards once, returns to the source, and removes the saved draft`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/review-keyboard.html?${mode}`);
        await openEditor(page);
        await page.getByRole('textbox', { name: 'Review text' }).fill('A draft I changed my mind about.');
        const close = page.getByRole('button', { name: mode === 'page' ? 'Cancel and go back' : 'Close review editor' });
        const editorHistoryLayer = mode === 'dialog' ? await page.evaluate(() => window.history.state?.__filmeeModalLayer) : null;
        await close.click();
        await page.getByRole('button', { name: 'Keep writing' }).click();
        await expect(page.getByRole('textbox', { name: 'Review text' })).toHaveValue('A draft I changed my mind about.');
        await expect.poll(() => page.evaluate(() => window.history.state?.__filmeeModalLayer ?? null))
            .toBe(editorHistoryLayer);
        await close.click();
        await page.getByRole('button', { name: 'Discard', exact: true }).click();
        await expect(page.getByRole('textbox', { name: 'Review text' })).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'The Last Horizon details' })).toBeVisible();
        await expect.poll(() => page.evaluate(() => window.history.state?.__filmeeModalLayer ?? null)).toBeNull();
        expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('filmee:draft')))).toEqual([]);
        await openEditor(page);
        await expect(page.getByRole('textbox', { name: 'Review text' })).toHaveValue('');
    });
}

for (const mode of ['page', 'dialog']) {
    test(`${mode} reveals the empty writing field as the keyboard opens without typing or manual scrolling`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/review-keyboard.html?${mode}`);
        await openEditor(page);
        if (mode === 'page') await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toHaveCount(0);
        const textarea = page.getByRole('textbox', { name: 'Review text' });
        await textarea.click();
        await page.evaluate(() => (window as any).__keyboard(335, 36));
        let focusMetrics: unknown;
        await expect.poll(async () => focusMetrics = await textarea.evaluate(element => {
            const caret = (window as any).__caretRect();
            const bounds = element.getBoundingClientRect();
            let scroll = element.parentElement!;
            while (!/(auto|scroll)/.test(getComputedStyle(scroll).overflowY)) scroll = scroll.parentElement!;
            const region = scroll.getBoundingClientRect();
            const top = Math.max(region.top + 10, 48);
            const bottom = Math.min(region.bottom - 10, 359);
            const fieldFits = bounds.height <= bottom - top;
            // Safari rounds scroll offsets while reporting fractional rectangles.
            return {
                visible: caret.focused && caret.unobscured && caret.top >= top - 1 && caret.bottom <= bottom + 1
                    && (!fieldFits || (bounds.top >= top - 1 && bounds.bottom <= bottom + 1)),
                caret, field: { top: bounds.top, bottom: bounds.bottom }, region: { top: region.top, bottom: region.bottom },
                viewportHeight: window.visualViewport?.height,
                cssHeight: document.documentElement.style.getPropertyValue('--visual-viewport-height'),
            };
        })).toMatchObject({ visible: true }).catch(error => { console.info('Initial focus geometry', focusMetrics); throw error; });
        await page.screenshot({ path: `/tmp/review-focus-${mode}-${test.info().project.name}.png` });
        // Closing the keyboard must keep the editor usable and its value intact.
        await textarea.fill('Still writing');
        await page.evaluate(() => (window as any).__keyboard(innerHeight));
        await expect(textarea).toHaveValue('Still writing');
    });
    test(`${mode} discards edits without changing the published review`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/review-keyboard.html?${mode}&edit`);
        await openEditor(page);
        await expect(page.getByRole('textbox', { name: 'Review text' })).toHaveValue('My published review.');
        await page.getByRole('textbox', { name: 'Review text' }).fill('An unsaved edit');
        await page.getByRole('button', { name: mode === 'page' ? 'Cancel and go back' : 'Close review editor' }).click();
        await page.getByRole('button', { name: 'Discard', exact: true }).click();
        await expect(page.getByRole('textbox', { name: 'Review text' })).toHaveCount(0);
        await expect.poll(() => page.evaluate(() => window.history.state?.__filmeeModalLayer ?? null)).toBeNull();
        expect(await page.evaluate(() => (window as any).__reviewUpdated)).toBeUndefined();
        await openEditor(page);
        await expect(page.getByRole('textbox', { name: 'Review text' })).toHaveValue('My published review.');
    });
}

test('directly opened review discards to Home without leaving Filmee', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/review-keyboard.html?page&direct');
    await page.getByRole('textbox', { name: 'Review text' }).fill('Direct link draft');
    await page.getByRole('button', { name: 'Cancel and go back' }).click();
    await page.getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Home feed' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.history.state?.__filmeeModalLayer ?? null)).toBeNull();
});

for (const mode of ['page', 'dialog']) {
    test(`${mode} browser Back dismisses only the discard confirmation and keeps writing`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/review-keyboard.html?${mode}`);
        await openEditor(page);
        await page.getByRole('textbox', { name: 'Review text' }).fill('Keep this draft after Back');
        const layer = await page.evaluate(() => window.history.state?.__filmeeModalLayer ?? null);
        await page.getByRole('button', { name: mode === 'page' ? 'Cancel and go back' : 'Close review editor' }).click();
        await expect(page.getByRole('button', { name: 'Discard', exact: true })).toBeVisible();
        await page.goBack();
        await expect(page.getByRole('button', { name: 'Discard', exact: true })).toHaveCount(0);
        await expect(page.getByRole('textbox', { name: 'Review text' })).toHaveValue('Keep this draft after Back');
        await expect.poll(() => page.evaluate(() => window.history.state?.__filmeeModalLayer ?? null)).toBe(layer);
    });
}
