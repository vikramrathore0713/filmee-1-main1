import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
        // Safari can shrink the visual viewport while leaving its layout viewport tall.
        const viewport = new EventTarget();
        let height = innerHeight;
        let offsetTop = 0;
        Object.defineProperties(viewport, { height: { get: () => height }, offsetTop: { get: () => offsetTop } });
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
        export const TMDB_BACKDROP_BASE = '';
        export const mockDb = { getMe: async () => ({ id: 'writer', username: 'writer', displayName: 'Writer', profileImageUrl: '/filmee-mark.svg' }) };
    ` }));
    await page.route('**/services/tmdbService.ts*', route => route.fulfill({ contentType: 'application/javascript', body: 'export const fetchTMDB = async () => ({});' }));
});

for (const mode of ['page', 'dialog']) {
    test(`${mode} keeps long review typing and a middle-text edit above the keyboard`, async ({ page }) => {
        test.setTimeout(60_000);
        await page.goto(`/tests/e2e/fixtures/review-keyboard.html?${mode}`);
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
                return rect.focused && rect.top >= top + 10 && rect.bottom <= height + top - 10;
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
