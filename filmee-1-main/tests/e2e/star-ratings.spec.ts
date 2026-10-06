import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
        (window as any).__haptics = [];
        Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (duration: number) => { (window as any).__haptics.push(duration); return true; } });
    });
    await page.route('https://**/*', route => route.abort());
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR = '/filmee-mark.svg';
        export const mockDb = {currentUser: null, getComments: async () => [], getUserStats: async () => ({reviewsCount: 0}), getUserByUsername: async () => null};
    ` }));
    await page.goto('/tests/e2e/fixtures/star-ratings.html');
});

test('each star detects its left and right half by touch or mouse', async ({ page, isMobile }) => {
    const slider = page.getByRole('slider', { name: 'Star rating' });
    const bounds = (await slider.boundingBox())!;
    const select = async (x: number) => isMobile ? page.touchscreen.tap(x, bounds.y + bounds.height / 2) : page.mouse.click(x, bounds.y + bounds.height / 2);
    for (let star = 0; star < 5; star++) {
        await select(bounds.x + bounds.width / 5 * (star + 0.25));
        await expect(slider).toHaveAttribute('aria-valuenow', String(star + 0.5));
        await select(bounds.x + bounds.width / 5 * (star + 0.75));
        await expect(slider).toHaveAttribute('aria-valuenow', String(star + 1));
    }
    expect(await page.evaluate(() => (window as any).__haptics)).toContain(5);
    await page.getByRole('radio', { name: 'Recommended: Easy to pass along.' }).locator('..').click();
    await expect(slider).toHaveAttribute('aria-valuenow', '0');
});

test('horizontal dragging raises and lowers the rating and clamps at both ends', async ({ page }) => {
    const slider = page.getByRole('slider', { name: 'Star rating' });
    const bounds = (await slider.boundingBox())!;
    const y = bounds.y + bounds.height / 2;
    await page.mouse.move(bounds.x + bounds.width * 0.05, y);
    await page.mouse.down();
    await expect(slider).toHaveAttribute('aria-valuenow', '0.5');
    await page.mouse.move(bounds.x + bounds.width * 0.85, y, { steps: 8 });
    await expect(slider).toHaveAttribute('aria-valuenow', '4.5');
    await expect(slider).toHaveCSS('color', 'rgb(34, 211, 238)');
    await page.mouse.move(bounds.x + bounds.width * 0.35, y, { steps: 6 });
    await expect(slider).toHaveAttribute('aria-valuenow', '2');
    await expect(slider).toHaveCSS('color', 'rgb(251, 113, 133)');
    await page.mouse.move(bounds.x - 20, y);
    await expect(slider).toHaveAttribute('aria-valuenow', '0.5');
    await page.mouse.move(bounds.x + bounds.width + 20, y);
    await expect(slider).toHaveAttribute('aria-valuenow', '5');
    await page.mouse.up();
    await expect(slider).toHaveAttribute('data-dragging', 'false');
    await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a real horizontal touch gesture selects stars without scrolling the page', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Native touch dragging uses Chromium device input.');
    const slider = page.getByRole('slider', { name: 'Star rating' });
    await slider.scrollIntoViewIfNeeded();
    const bounds = (await slider.boundingBox())!;
    const scroll = await page.evaluate(() => window.scrollY);
    const input = await page.context().newCDPSession(page);
    const touch = (fraction: number) => [{ x: bounds.x + bounds.width * fraction, y: bounds.y + bounds.height / 2, id: 1 }];
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch(0.05) });
    for (const fraction of [0.15, 0.25, 0.45, 0.65, 0.85]) {
        await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch(fraction) });
    }
    await expect(slider).toHaveAttribute('aria-valuenow', '4.5');
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch(0.25) });
    await expect(slider).toHaveAttribute('aria-valuenow', '1.5');
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(slider).toHaveAttribute('data-dragging', 'false');
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await input.detach();
});

test('posted Home, Profile and detail reviews show stars in place of text in both themes', async ({ page }, testInfo) => {
    for (const theme of ['dark', 'light']) {
        if (theme === 'light') await page.getByRole('button', { name: 'Switch theme' }).click();
        const slider = page.getByRole('slider', { name: 'Star rating' });
        await slider.focus();
        await page.keyboard.press('End');
        await page.keyboard.press('ArrowLeft');
        await page.getByRole('button', { name: 'Preview posted review' }).click();
        for (const region of ['Home review', 'Profile review', 'Full review']) {
            const content = page.getByRole('region', { name: region });
            const stars = content.getByRole('img', { name: '4.5 out of 5 stars' });
            await expect(stars).toBeVisible();
            await expect(stars.locator('.rating-star-cell')).toHaveCount(5);
            await expect(stars.locator('.rating-star-fill').last()).toHaveCSS('width', region === 'Full review' ? '11.5px' : '9px');
            await expect(content.getByText('This is cinema', { exact: true })).toHaveCount(0);
        }
        await slider.scrollIntoViewIfNeeded();
        await page.screenshot({ path: testInfo.outputPath(`star-composer-${theme}.png`) });
        await page.getByRole('region', { name: 'Home review' }).screenshot({ path: testInfo.outputPath(`star-home-${theme}.png`) });
    }
});

test('reduced motion removes fill animations and haptics', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const slider = page.getByRole('slider', { name: 'Star rating' });
    await slider.focus();
    await page.keyboard.press('End');
    expect(await slider.locator('.rating-star-fill').first().evaluate(element => parseFloat(getComputedStyle(element).transitionDuration))).toBeLessThanOrEqual(0.001);
    expect(await page.evaluate(() => (window as any).__haptics)).toEqual([]);
});

test('square, story and wide PNGs retain colored half-stars in the rating position', async ({ page }, testInfo) => {
    for (const [rating, color] of [[2.5, [251, 113, 133]], [3.5, [52, 211, 153]], [4.5, [34, 211, 238]]] as const) {
        for (const format of ['square', 'story', 'landscape']) {
            const result = await page.evaluate(async ({ rating, color, format }) => {
                let metadataY = 0;
                const fillText = CanvasRenderingContext2D.prototype.fillText;
                CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...args) {
                    if (text.startsWith('Movie •')) metadataY = y;
                    return fillText.call(this, text, x, y, ...args);
                };
                let url: string;
                try { url = await (window as any).__exportStars(rating, format); }
                finally { CanvasRenderingContext2D.prototype.fillText = fillText; }
                const image = new Image();
                image.src = url;
                await image.decode();
                const canvas = document.createElement('canvas');
                canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
                const context = canvas.getContext('2d')!;
                context.drawImage(image, 0, 0);
                const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
                const columns = new Set<number>();
                let top = canvas.height, bottom = 0;
                // Inspect the header rating, excluding the review panel's matching accent.
                const scale = canvas.width / 1080;
                const headerBottom = metadataY + 100 * scale;
                for (let y = Math.floor(metadataY + 16 * scale); y < headerBottom; y++) {
                    for (let x = 0; x < canvas.width; x++) {
                        const i = (y * canvas.width + x) * 4;
                        if (color.every((component, channel) => Math.abs(data[i + channel] - component) <= 3)) {
                            columns.add(x); top = Math.min(top, y); bottom = Math.max(bottom, y);
                        }
                    }
                }
                const segments: { start: number; end: number }[] = [];
                for (const x of [...columns].sort((a, b) => a - b)) {
                    const last = segments.at(-1);
                    if (last && x <= last.end + 1) last.end = x;
                    else segments.push({ start: x, end: x });
                }
                return { url, width: canvas.width, height: canvas.height, segments, top, bottom };
            }, { rating, color: [...color], format });
            expect(result.segments).toHaveLength(Math.ceil(rating));
            const widths = result.segments.map(segment => segment.end - segment.start + 1);
            expect(widths.at(-1)!).toBeLessThan(widths[0] * 0.7);
            expect(result.bottom).toBeLessThan(result.height * 0.42);
            expect(result.top).toBeGreaterThan(result.height * 0.035);
            expect([result.width, result.height]).toEqual(format === 'square' ? [1080, 1080] : format === 'story' ? [1080, 1920] : [1600, 900]);
            await writeFile(testInfo.outputPath(`stars-${rating}-${format}.png`), Buffer.from(result.url.split(',')[1], 'base64'));
        }
    }
});
