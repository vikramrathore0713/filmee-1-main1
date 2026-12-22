import { expect as baseExpect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const expect = baseExpect.configure({ timeout: 30_000 });

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', async route => {
        if (!new URL(route.request().url()).searchParams.has('image')) return route.fulfill({ json: { posters: [], backdrops: [] } });
        await new Promise(resolve => setTimeout(resolve, 180));
        return route.fulfill({ path: 'tests/fixtures/box-office/jailer-poster.jpg' });
    });
});

test('4:3 preview, repeated downloads and native share use the same PNG in standalone mode', async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { value: true });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', { value: async ({ files }: ShareData) => {
            (window as any).shared = files![0];
        } });
    });
    await page.goto('/tests/e2e/fixtures/review-share.html?artwork');
    await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
    const choice = page.getByRole('radio', { name: /^4:3 Landscape/ });
    const preview = page.getByRole('region', { name: '4:3 Landscape share card preview' });
    await choice.click();
    await expect(preview.locator('img')).toBeVisible();
    const dimensions = await preview.evaluate(el => [el.clientWidth, el.clientHeight, document.documentElement.scrollWidth, innerWidth]);
    expect(dimensions[0] / dimensions[1]).toBeCloseTo(4 / 3, 1);
    expect(dimensions[2]).toBeLessThanOrEqual(dimensions[3]);
    const bytes = await preview.locator('img').evaluate(async img => {
        const data = await (await fetch((img as HTMLImageElement).src)).arrayBuffer();
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
    });
    await page.getByRole('button', { name: 'Share image', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Review card shared');
    expect(await page.evaluate(async () => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
        await (window as any).shared.arrayBuffer()))))).toEqual(bytes);
    await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: () => false }));
    for (const name of ['Save review image', 'Share image']) {
        const pending = page.waitForEvent('download');
        await page.getByRole('button', { name, exact: true }).click();
        const download = await pending;
        const png = await readFile((await download.path())!);
        expect(download.suggestedFilename()).toBe('filmee-inception-landscape-4-3.png');
        expect(png.subarray(1, 4).toString()).toBe('PNG');
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([2400, 1800]);
        const { createHash } = await import('node:crypto');
        expect([...createHash('sha256').update(png).digest()]).toEqual(bytes);
    }
});

for (const [query, message] of [['?artwork&long', 'Try the Story format'], ['', 'Movie artwork couldn’t load']]) {
    test('blocks incomplete 4:3 exports with guidance: ' + message, async ({ page }) => {
        await page.goto('/tests/e2e/fixtures/review-share.html' + query);
        await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
        await page.getByRole('radio', { name: /^4:3 Landscape/ }).click();
        await expect(page.getByRole('alert')).toContainText(message);
        await expect(page.getByRole('button', { name: 'Save review image' })).toBeDisabled();
        await page.getByRole('radio', { name: /^Story/ }).click();
        await expect(page.getByRole('region', { name: 'Story share card preview' }).locator('img')).toBeVisible();
    });
}

test('4:3 keeps full multilingual copy, long titles and only the chosen rating', async ({ page }) => {
    await page.goto('/tests/e2e/fixtures/review-share.html');
    const results = await page.evaluate(async () => {
        const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
        const title = 'The Extraordinary and Completely Unexpected Journey Through the Mountains of Tomorrow';
        const paragraph = 'क्या शानदार एंट्री थी! 🔥\n\nਕਮਾਲ ਦੀ ਫ਼ਿਲਮ।';
        const cards = [];
        for (const [ratingMode, rating, color] of [['stars', 3.5, '#ffb110'], ['stars', 5, '#010102'], ['reaction', 2, '#36825f']] as const) {
            const poster = document.createElement('canvas');
            poster.width = 640; poster.height = 980;
            const c = poster.getContext('2d')!;
            c.fillStyle = color; c.fillRect(0, 0, 640, 980);
            const text = paragraph + '\n' + 'Every frame feels alive. '.repeat(rating === 5 ? 17 : 1).trim();
            const records: string[] = [];
            const original = CanvasRenderingContext2D.prototype.fillText;
            CanvasRenderingContext2D.prototype.fillText = function(value, x, y, ...args) {
                if (this.canvas.width === 2400) {
                    const m = this.measureText(value);
                    if (x + m.width > 2400 || y + m.actualBoundingBoxDescent > 1800) throw Error('Overflow');
                    records.push(value);
                }
                return original.call(this, value, x, y, ...args);
            };
            try {
                await createReviewShareImage({ format: 'landscape-4-3', url: location.href, review: {
                    movieTitle: title, moviePoster: poster.toDataURL(), movieYear: 2026, mediaType: 'tv',
                    userUsername: '@fan', userDisplayName: 'Fan', rating, ratingMode, text,
                } });
            } finally { CanvasRenderingContext2D.prototype.fillText = original; }
            cards.push({ ratingMode, records, title, text });
        }
        return cards;
    });
    for (const { ratingMode, records, title, text } of results) {
        const meta = records.indexOf('TV Series • 2026');
        expect(records.slice(6, meta).join(' ')).toBe(title);
        expect(records.slice(meta + 1, records.indexOf('@fan')).join('')).toBe(ratingMode === 'stars' ? 'F' : 'ONE-TIME WATCHF');
        expect(records.slice(records.indexOf('@fan') + 1).join(' ').trim()).toBe(text.replace(/\n/g, ' '));
    }
});
