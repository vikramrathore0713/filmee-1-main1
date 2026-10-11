import { expect, test, type Page } from '@playwright/test';

async function openReply(page: Page, theme = 'dark', standalone = true) {
    await page.addInitScript(standalone => {
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone });
        const viewport = new EventTarget();
        let height: number | undefined;
        let offsetTop = 0;
        Object.defineProperties(viewport, {
            height: { get: () => height ?? innerHeight - (standalone ? 54 : 0) },
            offsetTop: { get: () => offsetTop }, scale: { value: 1 },
        });
        Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
        (window as any).__setReplyViewport = (nextHeight: number, nextTop = 0) => {
            height = nextHeight; offsetTop = nextTop;
            viewport.dispatchEvent(new Event('resize'));
            viewport.dispatchEvent(new Event('scroll'));
        };
    }, standalone);
    await page.route('https://**/*', route => route.abort());
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_IMAGE_BASE = ''; export const TMDB_BACKDROP_BASE = '';
        const user = { id: 'writer', username: 'writer', displayName: 'Writer' };
        export const mockDb = { currentUser: user, getMe: async () => user,
            addComment: async (...args) => {
                window.__replySubmissions = [...(window.__replySubmissions || []), args];
                return {id: 'posted-reply', userId: 'writer', text: args[1], parentCommentId: args[2]};
            }};
    ` }));
    await page.goto(`/tests/e2e/fixtures/composer-viewport.html?mode=reply&theme=${theme}`);
    await page.getByRole('button', { name: 'Reply to comment 10', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Reply text' })).toBeFocused();
    await expect(page.getByRole('dialog', { name: 'Reply to Film fan' })).toHaveCount(1);
    await expect(page.locator('.conversation-composer-surface')).toBeVisible();
}

async function expectReplyCoverage(page: Page, bottom: number) {
    // Probe beyond the reported viewport, where the screenshots exposed the
    // feed. This catches transparent/short layers rather than only form sizing.
    await expect.poll(() => page.evaluate(bottom => {
        const surface = document.querySelector('.conversation-composer-surface')!;
        const colour = getComputedStyle(surface).backgroundColor;
        return [2, bottom - 2].every(y => {
            const hit = document.elementFromPoint(innerWidth / 2, y);
            const panel = hit?.closest('.conversation-composer-panel');
            const layer = hit?.closest('.conversation-composer-backdrop');
            return Boolean(panel && (hit?.closest('.conversation-composer-surface')
                || getComputedStyle(panel).backgroundColor === colour)
                || layer && getComputedStyle(layer).backgroundColor === colour);
        });
    }, bottom)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

async function expectWritingViewport(page: Page, height: number, top = 0) {
    await expect.poll(() => page.locator('.conversation-composer-surface').evaluate((element, values) => {
        const r = element.getBoundingClientRect();
        return Math.abs(r.top - values.top) < 1 && Math.abs(r.height - values.height) < 1;
    }, { height, top })).toBe(true);
    const close = page.getByRole('button', { name: 'Close reply composer' });
    expect(await close.evaluate(element => element.getBoundingClientRect().top)).toBeGreaterThanOrEqual(top + 59);
}

for (const theme of ['dark', 'light']) {
    test(`${theme} reply hides the feed beneath an under-reported keyboard viewport and after dismissal`, async ({ page, isMobile }, testInfo) => {
        test.skip(!isMobile, 'Phone fullscreen canvas regression.');
        const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
        await page.setViewportSize({ width: 390, height: 844 });
        await openReply(page, theme);
        await expectReplyCoverage(page, 844);
        await page.getByRole('textbox', { name: 'Reply text' }).fill('Keep this reply while the keyboard changes.');
        // The keyboard starts at 540px; Safari reports only 480px of content.
        // A separate test-only keyboard makes the exposed 60px strip visible.
        await page.evaluate(() => {
            (window as any).__setReplyViewport(480);
            const keyboard = document.createElement('div');
            keyboard.dataset.testKeyboard = '';
            keyboard.textContent = 'Simulated keyboard';
            Object.assign(keyboard.style, {position: 'fixed', inset: '540px 0 0', zIndex: '20000',
                background: '#a1a1aa', color: '#18181b', textAlign: 'center', padding: '40px', pointerEvents: 'none'});
            document.body.append(keyboard);
        });
        await expectWritingViewport(page, 480);
        await expectReplyCoverage(page, 540);
        await expect(page.getByRole('textbox', { name: 'Reply text' })).toBeFocused();
        await page.screenshot({ path: testInfo.outputPath(`reply-${theme}-keyboard.png`) });
        await page.evaluate(() => {
            document.querySelector('[data-test-keyboard]')?.remove();
            (window as any).__setReplyViewport(innerHeight - 54);
        });
        await expectReplyCoverage(page, 844);
        await expect(page.getByRole('textbox', { name: 'Reply text' })).toHaveValue('Keep this reply while the keyboard changes.');
        // The newly covered empty strip belongs to the reply, rather than an
        // outside-dismiss target or a tappable area of the background feed.
        await page.mouse.click(195, 828);
        await expect(page.getByRole('textbox', { name: 'Reply text' })).toHaveValue('Keep this reply while the keyboard changes.');
        await page.screenshot({ path: testInfo.outputPath(`reply-${theme}-closed-keyboard.png`) });
        expect(errors).toEqual([]);
    });
}

test('browser reply covers panned keyboard gaps, keeps the caret visible, and restores the feed and draft', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Phone keyboard/panning regression.');
    await page.setViewportSize({ width: 390, height: 844 });
    await openReply(page, 'dark', false);
    const before = await page.evaluate(() => -parseFloat(document.body.style.top));
    expect(before).toBeGreaterThan(100);
    await page.evaluate(() => (window as any).__setReplyViewport(335, 36));
    await expectWritingViewport(page, 335, 36);
    await expectReplyCoverage(page, 431);
    const textarea = page.getByRole('textbox', { name: 'Reply text' });
    await textarea.fill(Array.from({length: 14}, (_, index) => `Line ${index}: a scene worth discussing.`).join('\n'));
    await expect.poll(() => page.evaluate(() => {
        const caret = (window as any).__replyCaret();
        return caret.focused && caret.unobscured && caret.top >= 36 + 59 && caret.bottom <= 36 + 335 - 12;
    })).toBe(true);
    const draft = await textarea.inputValue();
    await page.getByRole('button', { name: 'Close reply composer' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.evaluate(() => (window as any).__setReplyViewport(innerHeight));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
    await page.getByRole('button', { name: 'Reply to comment 10', exact: true }).click();
    await expect(textarea).toHaveValue(draft);
    await expectReplyCoverage(page, 844);
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
});

test('reply canvas follows a phone rotation while the keyboard viewport remains smaller', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Landscape fullscreen reply regression.');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openReply(page);
    await page.getByRole('textbox', { name: 'Reply text' }).fill('Keep my reply through rotation.');
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => {
        const root = document.documentElement;
        root.style.setProperty('--safe-area-top', '0px');
        root.style.setProperty('--safe-area-left', '59px');
        root.style.setProperty('--safe-area-right', '59px');
        (window as any).__setReplyViewport(240, 14);
    });
    await expect.poll(() => page.locator('.conversation-composer-surface').evaluate(element => {
        const r = element.getBoundingClientRect();
        return r.top === 14 && r.height === 240 && r.width === 844;
    })).toBe(true);
    await expectReplyCoverage(page, 314);
    const close = (await page.getByRole('button', { name: 'Close reply composer' }).boundingBox())!;
    expect(close.x).toBeGreaterThanOrEqual(59);
    await expect(page.getByRole('textbox', { name: 'Reply text' })).toHaveValue('Keep my reply through rotation.');
    await page.screenshot({ path: test.info().outputPath('reply-landscape-keyboard.png') });
    await page.evaluate(() => (window as any).__setReplyViewport(innerHeight));
    await expectReplyCoverage(page, 390);
});

test('reply still submits once to the existing comment target', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Phone reply flow.');
    await openReply(page);
    await page.getByRole('textbox', { name: 'Reply text' }).fill('The same parent comment receives my reply.');
    await page.getByRole('button', { name: 'Reply', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__replySubmissions)).toEqual([
        ['viewport-post', 'The same parent comment receives my reply.', 'viewport-comment'],
    ]);
});

test('desktop replies retain their floating dialog and translucent backdrop', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Roomy desktop appearance regression.');
    await openReply(page, 'dark', false);
    const surface = page.locator('.conversation-composer-surface');
    const rect = (await surface.boundingBox())!;
    expect(rect.width).toBeLessThanOrEqual(672);
    expect(rect.height).toBeLessThan(900);
    expect(await surface.evaluate(element => parseFloat(getComputedStyle(element).borderTopLeftRadius))).toBeGreaterThanOrEqual(16);
    const alpha = await page.locator('.conversation-composer-backdrop').evaluate(element => {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d')!;
        context.fillStyle = getComputedStyle(element).backgroundColor;
        context.fillRect(0, 0, 1, 1);
        return context.getImageData(0, 0, 1, 1).data[3];
    });
    expect(alpha).toBeGreaterThan(0);
    expect(alpha).toBeLessThan(255);
});
