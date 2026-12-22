import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { posters: [], backdrops: [] } }));
});

test('4:3 draws only the supplied text, native ticket and brand, within the right column', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/review-share.html');
    const results = await page.evaluate(async () => {
        const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
        const cases = [
            { title: 'The Crossing', color: '#fff900', rating: 3.5, text: '“What a ride!” 👩🏽‍🚀\nदूसरी बार भी शानदार।\n\nਦਿਲ ਨੂੰ ਛੂਹ ਗਈ।' },
            { title: 'The Incredibly Strange Story of the City That Came Back to Life After Midnight', color: '#030303', rating: 5,
                text: 'I kept thinking about the quiet pauses and the final scene. '.repeat(7) + 'Fin.' },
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
                if (this.canvas.width === 2400) {
                    if (this.getTransform().a !== 1 || y < 230) marks.push(value);
                    else {
                        const m = this.measureText(value);
                        text.push(value);
                        bounds.push([x, y - m.actualBoundingBoxAscent, x + m.actualBoundingBoxRight, y + m.actualBoundingBoxDescent]);
                    }
                }
                return original.call(this, value, x, y);
            };
            try {
                const blob = await createReviewShareImage({ format: 'landscape43', url: '', review });
                results.push({ ...item, rendered: text.join(''), marks: marks.join(''), bounds, type: blob.type });
            } finally {
                CanvasRenderingContext2D.prototype.fillText = original;
            }
        }
        return results;
    });
    for (const result of results) {
        expect(result.type).toBe('image/png');
        const compact = (text: string) => text.replace(/\s/g, '');
        expect(compact(result.rendered)).toBe(compact(result.title + 'TV Series • 2026@sam' + result.text));
        expect(result.marks).toBe(result.rating === 2 ? 'ONE-TIME WATCHFILMEE' : 'FILMEE');
        let previous = 0;
        for (const [left, top, right, bottom] of result.bounds) {
            expect(left).toBeGreaterThanOrEqual(930);
            expect(top).toBeGreaterThanOrEqual(previous);
            expect(right).toBeLessThanOrEqual(2320);
            expect(bottom).toBeLessThanOrEqual(1720);
            previous = bottom;
        }
    }
});

test('an oversized review offers Story without a partial export', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/review-share.html?long');
    await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
    await page.getByRole('radio', { name: /^4:3 Landscape/ }).click();
    await expect(page.getByRole('alert')).toContainText('Try Story');
    await expect(page.getByRole('button', { name: 'Save review image' })).toBeDisabled();
    await page.getByRole('radio', { name: /^Story/ }).click();
    await expect(page.getByRole('button', { name: 'Save review image' })).toBeEnabled();
});

test('standalone 4:3 waits for artwork, reuses the exact preview for native share and repeated downloads', async ({ page }, info) => {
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
    const option = page.getByRole('radio', { name: /^4:3 Landscape/ });
    await option.click();
    const save = page.getByRole('button', { name: 'Save review image' });
    await expect(save).toBeDisabled();
    await expect.poll(() => count).toBeGreaterThan(0);
    const start = await page.evaluate(() => performance.now());
    release();
    const preview = page.getByRole('region', { name: /^4:3 Landscape/ }).locator('img');
    await expect(preview).toBeVisible();
    const size = await preview.evaluate(async (img: HTMLImageElement) => {
        await img.decode();
        return [img.naturalWidth, img.naturalHeight, img.width, innerWidth, performance.now()];
    });
    expect(size.slice(0, 2)).toEqual([2400, 1800]);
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
    await page.getByRole('radio', { name: /^Portrait/ }).click();
    await expect(page.getByRole('region', { name: /^Portrait/ }).locator('img')).toBeVisible();
    const before = count;
    const cached = await option.evaluate(async el => {
        const start = performance.now();
        (el as HTMLElement).click();
        await new Promise<void>(resolve => {
            const check = () => {
                const img = document.querySelector<HTMLImageElement>('[aria-label^="4:3 Landscape share card"] img');
                if (img?.naturalWidth === 2400) resolve();
                else requestAnimationFrame(check);
            };
            check();
        });
        return performance.now() - start;
    });
    console.log(info.project.name, '4:3 preview ms (after artwork released / cached)', Math.round(size[4] - start), Math.round(cached));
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
    await page.getByRole('radio', { name: /^4:3 Landscape/ }).click();
    await expect(page.getByRole('alert')).toContainText('Movie artwork');
    const save = page.getByRole('button', { name: 'Save review image' });
    await expect(save).toBeDisabled();
    available = true;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(save).toBeEnabled();
    expect(sizes).toEqual(['w1280']);
});
