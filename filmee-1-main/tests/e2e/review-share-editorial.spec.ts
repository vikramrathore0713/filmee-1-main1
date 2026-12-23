import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { posters: [], backdrops: [] } }));
});

for (const format of ['square', 'portrait', 'landscape'] as const) test(`${format} draws only the supplied text, native ticket and brand, within the content bounds`, async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/review-share.html');
    const results = await page.evaluate(async format => {
        const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
        const cases = [
            { title: 'The Crossing', color: '#fff900', rating: 3.5, text: '“What a ride!” 👩🏽‍🚀\nदूसरी बार भी शानदार।\n\nਦਿਲ ਨੂੰ ਛੂਹ ਗਈ।' },
            { title: 'The Incredibly Strange Story of the City That Came Back to Life After Midnight', color: '#030303', rating: 5,
                text: 'I kept thinking about the quiet pauses and the final scene. '.repeat(5) + 'Fin.' },
            { title: 'A New Day', color: '#19894f', rating: 2, text: 'Yes!' },
        ];
        const results = [];
        for (const item of cases) {
            const c = document.createElement('canvas');
            c.width = 300;
            c.height = 450;
            const ctx = c.getContext('2d')!;
            ctx.fillStyle = item.color;
            ctx.fillRect(0, 0, 300, 450);
            const review = {
                movieTitle: item.title, moviePoster: c.toDataURL(), movieYear: 2026, mediaType: 'tv',
                rating: item.rating, ratingMode: item.rating === 2 ? 'reaction' : 'stars',
                userDisplayName: 'Sam', userUsername: '@sam', userAvatar: c.toDataURL(), text: item.text,
            };
            const marks: string[] = [];
            const text: string[] = [];
            const bounds: number[][] = [];
            const original = CanvasRenderingContext2D.prototype.fillText;
            CanvasRenderingContext2D.prototype.fillText = function(value, x, y) {
                if (this.canvas.width === 1080 || this.canvas.width === 2400) {
                    if (this.font.startsWith('900 ') || String(this.fillStyle) === '[object CanvasGradient]') marks.push(value);
                    else {
                        const m = this.measureText(value);
                        text.push(value);
                        bounds.push([x, y - m.actualBoundingBoxAscent, x + m.actualBoundingBoxRight, y + m.actualBoundingBoxDescent]);
                    }
                }
                return original.call(this, value, x, y);
            };
            try {
                const plans = new Map();
                const blob = await createReviewShareImage({ format, url: '', review, plans });
                const { poster } = plans.values().next().value;
                results.push({ ...item, poster, rendered: text.join(''), marks: marks.join(''), bounds, type: blob.type });
            } finally {
                CanvasRenderingContext2D.prototype.fillText = original;
            }
        }
        return results;
    }, format);
    for (const result of results) {
        expect(result.type).toBe('image/png');
        const compact = (text: string) => text.replace(/\s/g, '');
        expect(compact(result.rendered)).toBe(compact(result.title + 'TV Series • 2026@sam' + result.text));
        expect(result.marks).toBe(result.rating === 2 ? 'FILMEEONE-TIME WATCH' : 'FILMEE');
        let previous = 0;
        for (const [left, top, right, bottom] of result.bounds) {
            if (format === 'portrait' && left === result.poster.x) expect(top).toBeGreaterThan(result.poster.y + result.poster.height + 8);
            else expect(left).toBeGreaterThanOrEqual(428);
            expect(top).toBeGreaterThanOrEqual(previous);
            expect(right).toBeLessThanOrEqual(format === 'landscape' ? 1248 : 1050);
            expect(bottom).toBeLessThanOrEqual(format === 'square' ? 1048 : format === 'portrait' ? 1286 : 928);
            previous = bottom;
        }
    }
});

test('an oversized review disables every export and explains link sharing', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/review-share.html?long');
    await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Copy the review link');
    await expect(page.getByRole('button', { name: 'Save review image' })).toBeDisabled();
    await expect(page.locator('[role="radio"]:disabled')).toHaveCount(4);
});

for (const [label, height] of [['Portrait', 1350], ['Landscape', 1800]] as const)
test(`standalone ${label} waits for artwork, reuses the exact preview for native share and repeated downloads`, async ({ page }, info) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { value: true });
        Object.defineProperty(navigator, 'canShare', { value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: async ({ files }: ShareData) => {
            (window as any).sharedFile = files![0];
        } });
    });
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let count = 0;
    await page.route('**/api/tmdb?image=*', async route => {
        count++;
        await gate;
        await route.fulfill({ path: 'tests/fixtures/box-office/jailer-poster.jpg', contentType: 'image/jpeg' });
    });
    await page.goto('/tests/e2e/fixtures/review-share.html?artwork');
    await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
    await expect(page.getByRole('radio')).toHaveCount(4);
    const option = page.getByRole('radio', { name: new RegExp('^' + label) });
    await option.click();
    const save = page.getByRole('button', { name: 'Save review image' });
    await expect(save).toBeDisabled();
    await expect.poll(() => count).toBeGreaterThan(0);
    const start = await page.evaluate(() => performance.now());
    release();
    const preview = page.getByRole('region', { name: label + ' share card preview' }).locator('img');
    await expect(preview).toBeVisible();
    const size = await preview.evaluate(async (img: HTMLImageElement) => {
        await img.decode();
        return [img.naturalWidth, img.naturalHeight, img.width, innerWidth, performance.now()];
    });
    expect(size.slice(0, 2)).toEqual([label === 'Portrait' ? 1080 : 2400, height]);
    expect(size[2]).toBeLessThan(size[3]);
    await page.getByRole('button', { name: 'Share image', exact: true }).click();
    const expected = await preview.evaluate(async (img: HTMLImageElement) => {
        const blob = await (await fetch(img.src)).blob();
        const data = new Uint8Array(await blob.arrayBuffer());
        const shared = new Uint8Array(await (window as any).sharedFile.arrayBuffer());
        if (data.length !== shared.length || !data.every((byte, i) => shared[i] === byte)) throw Error('Shared file differs');
        Object.defineProperty(navigator, 'share', { value: undefined });
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
    });
    await page.getByRole('radio', { name: /^Square/ }).click();
    await expect(page.getByRole('region', { name: /^Square/ }).locator('img')).toBeVisible();
    const before = count;
    const cached = await option.evaluate(async (el, height) => {
        const start = performance.now();
        (el as HTMLElement).click();
        await new Promise<void>(resolve => {
            const check = () => {
                const img = document.querySelector<HTMLImageElement>('.review-share-preview img');
                if (img?.naturalHeight === height) resolve();
                else requestAnimationFrame(check);
            };
            check();
        });
        return performance.now() - start;
    }, height);
    console.log(info.project.name, label, 'preview ms (after artwork released / cached)', Math.round(size[4] - start), Math.round(cached));
    for (let i = 0; i < 2; i++) {
        const next = page.waitForEvent('download');
        await save.click();
        const bytes = await readFile((await (await next).path())!);
        expect([...createHash('sha256').update(bytes).digest()]).toEqual(expected);
    }
    expect(count).toBe(before);
});

test('a failed poster fetch blocks incomplete exports and can be retried at high resolution', async ({ page }) => {
    let available = false;
    const sizes: string[] = [];
    await page.route('**/api/tmdb?image=*', route => {
        const query = new URL(route.request().url()).searchParams;
        if (!available) return route.fulfill({ status: 503, body: '' });
        sizes.push(query.get('size')!);
        return route.fulfill({ path: 'tests/fixtures/box-office/jailer-poster.jpg', contentType: 'image/jpeg' });
    });
    await page.goto('/tests/e2e/fixtures/review-share.html?artwork');
    await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
    await page.getByRole('radio', { name: /^Portrait/ }).click();
    await expect(page.getByRole('alert')).toContainText('Movie artwork');
    const save = page.getByRole('button', { name: 'Save review image' });
    await expect(save).toBeDisabled();
    available = true;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(save).toBeEnabled();
    expect(sizes).toEqual(['w780']);
});
