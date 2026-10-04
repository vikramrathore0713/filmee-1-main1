import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Standalone phone composer regression.');
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
        const viewport = new EventTarget();
        let height: number | undefined;
        let offsetTop = 0;
        Object.defineProperties(viewport, {
            height: { get: () => height ?? innerHeight - 54 },
            offsetTop: { get: () => offsetTop }, scale: { value: 1 },
        });
        Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
        (window as any).__setViewport = (nextHeight: number, nextTop = 0) => {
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
        const user = { id: 'writer', username: 'writer', displayName: 'Writer' };
        export const mockDb = { currentUser: user, getMe: async () => user };
    ` }));
});

for (const mode of ['choice', 'compose-review', 'review-page']) {
    test(`${mode} fills the PWA bottom edge and preserves keyboard contraction`, async ({ page }) => {
        await page.goto(`/tests/e2e/fixtures/composer-viewport.html?mode=${mode}`);
        const surface = page.locator(mode === 'review-page' ? '#root main' : '.conversation-composer-surface');
        await expect(surface).toBeVisible();
        const canvas = mode === 'review-page' ? page.locator('#root main').locator('..') : surface;
        await expect.poll(() => canvas.evaluate(element => {
            const rect = element.getBoundingClientRect();
            return Math.abs(rect.bottom - innerHeight) < 1 && Math.abs(rect.top) < 1;
        })).toBe(true);
        await expect.poll(() => page.evaluate(() => {
            const hit = document.elementFromPoint(innerWidth / 2, innerHeight - 2);
            return Boolean(hit?.closest('.conversation-composer-surface') || hit?.closest('#root main'));
        })).toBe(true);
        if (mode === 'choice') {
            const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
            expect(await cancel.evaluate(element => element.getBoundingClientRect().top)).toBeGreaterThanOrEqual(59);
        } else {
            const textarea = page.getByRole('textbox', { name: 'Review text' });
            await textarea.focus();
            await page.evaluate(() => (window as any).__setViewport(335, 36));
            await expect.poll(() => canvas.evaluate(element => {
                const rect = element.getBoundingClientRect();
                return Math.abs(rect.top - 36) < 1 && Math.abs(rect.bottom - 371) < 1;
            })).toBe(true);
            await textarea.fill('My review stays here.');
            await page.evaluate(() => (window as any).__setViewport(innerHeight - 54));
            await expect.poll(() => canvas.evaluate(element => Math.abs(element.getBoundingClientRect().bottom - innerHeight) < 1)).toBe(true);
            await expect(textarea).toHaveValue('My review stays here.');
        }
        await page.screenshot({ path: `/tmp/composer-viewport-${mode}-${test.info().project.name}.png` });
    });
}
