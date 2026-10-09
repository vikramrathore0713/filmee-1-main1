import { expect, test, type Locator } from '@playwright/test';

test.beforeEach(async ({ page, isMobile }) => {
    test.skip(!isMobile, 'This regression covers standalone phone conversations.');
    test.setTimeout(60_000);
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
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
    await page.route('https://**/*', route => route.abort());
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const TMDB_IMAGE_BASE = '';
        export const TMDB_BACKDROP_BASE = '';
        const account = {id: 'reader', username: 'reader', displayName: 'Reader', profileImageUrl: '/filmee-mark.svg'};
        const comments = Array.from({length: 16}, (_, index) => ({id: 'reply-' + (index + 1), userId: 'reader',
            user: 'Reader', username: 'reader', userAvatar: '/filmee-mark.svg', text: 'Reply ' + (index + 1) + ': A scene worth discussing. '.repeat(6),
            createdAt: new Date(Date.parse('2026-10-03T00:00:00Z') + index * 60000).toISOString(), likes: 0, likedBy: []}));
        export const mockDb = {currentUser: account, getComments: async () => comments,
            subscribeToComments: (_id, callback) => { callback(comments); return () => {}; },
            subscribeToConversationPost: (_type, _id, callback) => { callback(null); return () => {}; },
            getUserStats: async () => ({reviewsCount: 0}), getUserByUsername: async () => account};
    ` }));
});

async function expectTappableBelowSafeArea(button: Locator, offset = 0) {
    await expect.poll(() => button.evaluate((element, offset) => {
        const rect = element.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return rect.top >= 59 + offset && rect.height >= 44 && Boolean(hit && element.contains(hit));
    }, offset)).toBe(true);
}

for (const mode of ['dialog', 'review']) {
    test(`${mode} keeps Back below the PWA status bar while long replies scroll and restores the feed`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/conversation-safe-area.html?${mode}`);
        const trigger = page.getByRole('button', { name: 'Open comments 10', exact: true });
        await trigger.scrollIntoViewIfNeeded();
        await trigger.evaluate(element => element.addEventListener('pointerdown', () => {
            document.documentElement.dataset.beforeConversationScroll = String(window.scrollY);
        }, { once: true }));
        await trigger.click();
        const before = await page.evaluate(() => Number(document.documentElement.dataset.beforeConversationScroll));
        expect(before).toBeGreaterThan(1000);
        const back = page.getByRole('button', { name: mode === 'dialog' ? 'Close post details' : 'Go back', exact: true });
        await expectTappableBelowSafeArea(back);
        const region = page.locator(mode === 'dialog' ? '.tweet-detail-scroll-region' : '.review-detail-scroll-region');
        await region.evaluate(element => element.scrollTop = element.scrollHeight);
        await expect(page.getByText('Reply 16:', { exact: false })).toBeVisible();
        await expectTappableBelowSafeArea(back);
        await page.screenshot({ path: `/tmp/conversation-${mode}-${test.info().project.name}.png` });
        await back.click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
        await expect.poll(() => page.evaluate(() => window.history.state?.__filmeeModalLayer ?? null)).toBeNull();
        await trigger.click();
        await expect(back).toBeVisible();
        await page.goBack();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, 0);
    });

    test(`${mode} keeps the nested reply close button and typing visible as the keyboard shrinks`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/conversation-safe-area.html?${mode}&light`);
        await page.getByRole('button', { name: 'Open comments 1', exact: true }).click();
        const conversation = page.locator(mode === 'dialog' ? '.tweet-detail-surface' : '.review-detail-surface');
        await conversation.getByRole('button', { name: mode === 'dialog' ? 'Post your reply' : 'Join the conversation', exact: true }).click();
        const textarea = page.getByRole('textbox', { name: 'Reply text' });
        await expect(textarea).toBeFocused();
        await page.evaluate(() => (window as any).__keyboard(335, 36));
        const close = page.getByRole('button', { name: 'Close reply composer', exact: true });
        await expectTappableBelowSafeArea(close, 36);
        for (let i = 0; i < 16; i++) {
            await textarea.pressSequentially(`Line ${i}: I loved this scene.`, { delay: 1 });
            await textarea.press('Enter');
        }
        await expect.poll(() => page.evaluate(() => {
            const rect = (window as any).__caretRect();
            return rect.focused && rect.unobscured && rect.top >= 36 + 59 && rect.bottom <= 36 + 335 - 12;
        })).toBe(true);
        await expectTappableBelowSafeArea(close, 36);
        await page.screenshot({ path: `/tmp/conversation-keyboard-${mode}-${test.info().project.name}.png` });
        const conversationLayer = await page.evaluate(() => window.history.state?.__filmeeModalLayer);
        await close.click();
        await expect(textarea).toHaveCount(0);
        await page.evaluate(() => (window as any).__keyboard(innerHeight));
        await expect.poll(() => page.evaluate(() => window.history.state?.__filmeeModalLayer)).not.toBe(conversationLayer);
        const back = page.getByRole('button', { name: mode === 'dialog' ? 'Close post details' : 'Go back', exact: true });
        await expectTappableBelowSafeArea(back);
        await back.click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect.poll(() => page.evaluate(() => window.history.state?.__filmeeModalLayer ?? null)).toBeNull();
    });
}
