import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const sentence = 'A world worth getting lost in. Every performance feels sincere, and the final scene stays with me long after the credits. ';

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { posters: [], backdrops: [] } }));
    await page.goto('/tests/e2e/fixtures/review-share.html?long=1');
});

test('review panels have balanced padding and fit their text in every format', async ({ page }) => {
    const results = await page.evaluate(async () => {
        const { createReviewShareImages } = await import('/utils/reviewShareCard.ts');
        const results: { format: string; length: string; panel: { x: number; y: number; width: number; height: number }; size: number; width: number; height: number; textTop: number; textBottom: number; textLeft: number }[] = [];
        const review = { id: 'qa', movieId: 'qa', movieTitle: 'Digger', movieYear: 2026, userId: 'qa', userDisplayName: 'Film fan', userUsername: 'filmfan', rating: 3, createdAt: '', likes: 0, comments: 0, reposts: 0, text: '' };
        for (const format of ['square', 'story', 'landscape'] as const) for (const [length, text] of [['short', 'Great film.'], ['medium', 'Every quiet pause feels earned, every burst of colour purposeful. The performances make even the most improbable moments feel honest.']] as const) {
            let points: number[][] = [], panel = { x: 0, y: 0, width: 0, height: 0 }, size = 0, textTop = Infinity, textBottom = 0, textLeft = 0;
            const begin = CanvasRenderingContext2D.prototype.beginPath;
            const move = CanvasRenderingContext2D.prototype.moveTo;
            const arc = CanvasRenderingContext2D.prototype.arcTo;
            const stroke = CanvasRenderingContext2D.prototype.stroke;
            const fillText = CanvasRenderingContext2D.prototype.fillText;
            CanvasRenderingContext2D.prototype.beginPath = function() { points = []; return begin.call(this); };
            CanvasRenderingContext2D.prototype.moveTo = function(x, y) { points.push([x, y]); return move.call(this, x, y); };
            CanvasRenderingContext2D.prototype.arcTo = function(x1, y1, x2, y2, radius) { points.push([x1, y1], [x2, y2]); return arc.call(this, x1, y1, x2, y2, radius); };
            CanvasRenderingContext2D.prototype.stroke = function(...args: any[]) {
                if (this.strokeStyle === '#34d399') {
                    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
                    panel = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
                }
                return stroke.apply(this, args as any);
            };
            CanvasRenderingContext2D.prototype.fillText = function(value, x, y, ...args) {
                if (this.font.startsWith('450 ') && !value.startsWith('Movie')) {
                    size = Number(this.font.match(/([\d.]+)px/)![1]);
                    const metrics = this.measureText(value);
                    textTop = Math.min(textTop, y - metrics.actualBoundingBoxAscent);
                    textBottom = Math.max(textBottom, y + metrics.actualBoundingBoxDescent);
                    textLeft = x;
                }
                return fillText.call(this, value, x, y, ...args);
            };
            let blobs: Blob[];
            try { blobs = await createReviewShareImages({ review: { ...review, text }, format, url: location.origin }); }
            finally { Object.assign(CanvasRenderingContext2D.prototype, { beginPath: begin, moveTo: move, arcTo: arc, stroke, fillText }); }
            const bitmap = await createImageBitmap(blobs[0]);
            results.push({ format, length, panel, size, width: bitmap.width, height: bitmap.height, textTop, textBottom, textLeft });
            bitmap.close();
        }
        return results;
    });
    for (const result of results) {
        const scale = result.width / 1080;
        expect(result.textLeft - result.panel.x).toBeCloseTo(32 * scale, 4);
        const topPadding = result.textTop - result.panel.y;
        const bottomPadding = result.panel.y + result.panel.height - result.textBottom;
        expect(topPadding).toBeGreaterThanOrEqual(32 * scale);
        expect(bottomPadding).toBeGreaterThanOrEqual(24 * scale);
        expect(Math.abs(topPadding - bottomPadding)).toBeLessThan(12 * scale);
    }
    for (const short of results.filter(result => result.length === 'short')) {
        const medium = results.find(result => result.format === short.format && result.length === 'medium')!;
        expect(short.panel.width).toBeLessThan(medium.panel.width);
        expect(short.panel.height).toBeLessThan(medium.panel.height);
        expect(short.panel.height).toBeLessThan(180 * short.width / 1080);
        expect(short.panel.y + short.panel.height).toBeLessThan(short.height * 0.8);
        expect(short.size).toBeGreaterThanOrEqual(30 * short.width / 1080);
    }
});

test('long wide PNGs keep full ordered wording at a readable size in both themes', async ({ page }) => {
    const results = await page.evaluate(async sentence => {
        const { createReviewShareImages } = await import('/utils/reviewShareCard.ts');
        const results: { count: number; words: string; sizes: number[]; labels: string[]; dimensions: number[][]; background: number[] }[] = [];
        for (const theme of ['dark', 'light'] as const) {
            const words: string[] = [], sizes: number[] = [], labels: string[] = [];
            const original = CanvasRenderingContext2D.prototype.fillText;
            CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...args) {
                const size = Number(this.font.match(/([\d.]+)px/)![1]);
                const metrics = this.measureText(text);
                const left = this.textAlign === 'right' ? x - metrics.width : this.textAlign === 'center' ? x - metrics.width / 2 : x;
                if (left < 0 || left + metrics.width > this.canvas.width || y - metrics.actualBoundingBoxAscent < 0 || y + metrics.actualBoundingBoxDescent > this.canvas.height) throw Error(`Clipped ${text}`);
                if (this.font.startsWith('450 ') && !text.startsWith('Movie')) { words.push(text); sizes.push(size); }
                if (/^\d+ \/ \d+$/.test(text)) labels.push(text);
                return original.call(this, text, x, y, ...args);
            };
            let blobs: Blob[];
            try { blobs = await createReviewShareImages({ format: 'landscape', theme, url: location.origin, review: {
                id: 'qa', movieId: 'qa', movieTitle: 'Inception', movieYear: 2010, userId: 'qa', userDisplayName: 'Film fan', userUsername: 'filmfan', rating: 4,
                text: sentence.repeat(22), createdAt: '', likes: 0, comments: 0, reposts: 0,
            } }); } finally { CanvasRenderingContext2D.prototype.fillText = original; }
            const dimensions = await Promise.all(blobs.map(async blob => { const bitmap = await createImageBitmap(blob); const dimensions = [bitmap.width, bitmap.height]; bitmap.close(); return dimensions; }));
            const bitmap = await createImageBitmap(blobs[0]);
            const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); bitmap.close();
            results.push({ count: blobs.length, words: words.join('').replace(/\s/g, ''), sizes, labels, dimensions, background: [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3) });
        }
        return results;
    }, sentence);
    for (const [index, result] of results.entries()) {
        expect(result.count).toBeGreaterThan(1);
        expect(result.words).toBe(sentence.repeat(22).replace(/\s/g, ''));
        expect(result.sizes.every(size => size >= 30 * 1600 / 1080)).toBe(true);
        expect(result.labels).toEqual(Array.from({ length: result.count }, (_, index) => `${index + 1} / ${result.count}`));
        expect(result.dimensions.every(size => size[0] === 1600 && size[1] === 900)).toBe(true);
        expect(result.background).toEqual(index === 0 ? [9, 9, 11] : [247, 245, 241]);
    }
});

async function openWide(page: import('@playwright/test').Page) {
    await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
    await page.getByRole('radio', { name: 'Wide' }).click();
    await expect(page.getByText(/Image 1 of \d+/, { exact: true })).toBeVisible();
    return Number((await page.getByText(/Image 1 of \d+/, { exact: true }).textContent())!.match(/of (\d+)/)![1]);
}

test('browse wide pages, save every PNG in one ZIP, and save the selected image', async ({ page }, testInfo) => {
    const count = await openWide(page);
    const preview = page.getByRole('img', { name: 'Preview of the review image' });
    const first = await preview.getAttribute('src');
    await expect(page.getByRole('button', { name: 'Previous review image' })).toBeDisabled();
    await page.getByRole('button', { name: 'Next review image' }).click();
    await expect(page.getByText(`Image 2 of ${count}`, { exact: true })).toBeVisible();
    expect(await preview.getAttribute('src')).not.toBe(first);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save all review images' }).click();
    const archive = await download;
    expect(archive.suggestedFilename()).toBe('filmee-inception-landscape.zip');
    await archive.saveAs(testInfo.outputPath('wide-review-images.zip'));
    const bytes = await readFile((await archive.path())!);
    const names: string[] = [], dimensions: number[][] = [];
    let offset = 0;
    while (bytes.readUInt32LE(offset) === 0x04034b50) {
        const size = bytes.readUInt32LE(offset + 18), nameSize = bytes.readUInt16LE(offset + 26);
        names.push(bytes.subarray(offset + 30, offset + 30 + nameSize).toString('utf8'));
        const png = bytes.subarray(offset + 30 + nameSize, offset + 30 + nameSize + size);
        expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
        dimensions.push([png.readUInt32BE(16), png.readUInt32BE(20)]);
        offset += 30 + nameSize + size;
    }
    expect(names).toEqual(Array.from({ length: count }, (_, index) => `filmee-inception-landscape-${index + 1}.png`));
    expect(dimensions.every(size => size[0] === 1600 && size[1] === 900)).toBe(true);
    const previewHash = await preview.evaluate(async element => {
        const bytes = await (await fetch((element as HTMLImageElement).src)).arrayBuffer();
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    });
    const singleDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save this image', exact: true }).click();
    const savedImage = await singleDownload;
    expect(savedImage.suggestedFilename()).toBe('filmee-inception-landscape-2.png');
    expect(createHash('sha256').update(await readFile((await savedImage.path())!)).digest('hex')).toBe(previewHash);
    await expect(page.getByRole('status')).toHaveText('Review image saved');
    await page.getByRole('radio', { name: 'Story' }).click();
    await expect(page.getByText(/Image \d+ of \d+/, { exact: true })).toHaveCount(0);
    await page.getByRole('radio', { name: 'Wide' }).click();
    await expect(page.getByText(`Image 1 of ${count}`, { exact: true })).toBeVisible();
});

test('iPhone saving and sharing sends every wide PNG in order and handles cancellation', async ({ page }) => {
    const count = await openWide(page);
    await page.evaluate(() => {
        Object.defineProperty(navigator, 'platform', { configurable: true, value: 'iPhone' });
        Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'iPhone' });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: { files: File[] }) => {
            if ((window as any).__cancel) throw new DOMException('Cancelled', 'AbortError');
            (window as any).__files = await Promise.all(data.files.map(async file => {
                const image = await createImageBitmap(file); const size = [image.width, image.height]; image.close(); return { name: file.name, size };
            }));
        } });
    });
    await page.getByRole('button', { name: 'Save all review images' }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__files?.length)).toBe(count);
    const files = await page.evaluate(() => (window as any).__files);
    expect(files.map((file: any) => file.name)).toEqual(Array.from({ length: count }, (_, index) => `filmee-inception-landscape-${index + 1}.png`));
    expect(files.every((file: any) => file.size[0] === 1600 && file.size[1] === 900)).toBe(true);
    await page.evaluate(() => { (window as any).__cancel = true; (window as any).__files = null; });
    await page.getByRole('button', { name: 'Share images', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Share images', exact: true })).toBeEnabled();
    await expect(page.getByText(/cancelled/i)).toHaveCount(0);
    await page.evaluate(() => { (window as any).__cancel = false; });
    await page.getByRole('button', { name: 'Share images', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__files?.length)).toBe(count);
});
