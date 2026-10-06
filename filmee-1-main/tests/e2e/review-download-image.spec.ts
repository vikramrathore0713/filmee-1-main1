import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const text = "A great satire with heavy laughs connected to the horrors of natural disasters and calamity. I admire the fact that how smoothly it blends itself and knocks mockingly on the door of our reality. This movie is a symbolic warning to us audience. Love how each and every single thing is staged in this film. Cruise delivers a once in a lifetime performance in this one. Iñárritu always creates his worlds with so much passion and precision that you can't help but fall in love with it. It's so crazy and so fun and yet it's beautifully good. I heavily Dug It!";
const review = {
    id: 'download', movieId: 'fixture', movieTitle: 'Digger', movieYear: 2026,
    moviePoster: '/__download-poster.svg', userAvatar: '/__download-avatar.svg',
    userId: 'author', userDisplayName: 'DCinema', userUsername: 'DCinema',
    rating: 4, text, createdAt: '2026-10-01T00:00:00Z', likes: 0, comments: 0, reposts: 0,
};

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { posters: [], backdrops: [] } }));
    await page.route('**/__download-poster.svg', route => route.fulfill({ contentType: 'image/svg+xml', body:
        '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#25443c"/><circle cx="300" cy="240" r="100" fill="#ccaa82"/><path d="M120 700V380Q300 280 480 380V700Z" fill="#243137"/><text x="300" y="720" fill="#eee4c9" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="100">DIGGER</text></svg>' }));
    await page.route('**/__download-avatar.svg', route => route.fulfill({ contentType: 'image/svg+xml', body:
        '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#6c3540"/><circle cx="60" cy="48" r="28" fill="#edb483"/><path d="M15 120V90Q60 55 105 90V120Z" fill="#201a23"/></svg>' }));
    await page.goto('/tests/e2e/fixtures/review-share.html');
});

for (const format of ['square', 'story', 'landscape'] as const) {
    for (const ratingMode of ['reaction', 'stars'] as const) {
        test(`${format} ${ratingMode} image follows the reference in both themes`, async ({ page }, testInfo) => {
            for (const theme of ['light', 'dark'] as const) {
                const result = await page.evaluate(async ({ review, format, ratingMode, theme }) => {
                    const { createReviewShareImages } = await import('/utils/reviewShareCard.ts');
                    const words: { text: string; x: number; y: number; size: number; weight: string }[] = [];
                    const images: { x: number; y: number; width: number; height: number }[] = [];
                    const originalText = CanvasRenderingContext2D.prototype.fillText;
                    const strokes: string[] = [];
                    const originalStroke = CanvasRenderingContext2D.prototype.stroke;
                    CanvasRenderingContext2D.prototype.stroke = function(...args: any[]) { strokes.push(String(this.strokeStyle)); return originalStroke.apply(this, args as any); };
                    const originalImage = CanvasRenderingContext2D.prototype.drawImage;
                    CanvasRenderingContext2D.prototype.fillText = function(value, x, y, ...args) {
                        const size = Number(this.font.match(/([\d.]+)px/)?.[1]);
                        const metrics = this.measureText(value);
                        if (x < 0 || x + metrics.width > this.canvas.width || y - metrics.actualBoundingBoxAscent < 0 || y + metrics.actualBoundingBoxDescent > this.canvas.height) throw new Error(`Clipped text: ${value}`);
                        if (format === 'story' && (y - metrics.actualBoundingBoxAscent < 60 || y + metrics.actualBoundingBoxDescent > 1800)) throw new Error(`Unsafe Story text: ${value}`);
                        words.push({ text: value, x, y, size, weight: this.font.split(' ')[0] });
                        return originalText.call(this, value, x, y, ...args);
                    };
                    CanvasRenderingContext2D.prototype.drawImage = function(...args: any[]) {
                        const box = args.length === 9 ? args.slice(5) : args.slice(1);
                        images.push({ x: box[0], y: box[1], width: box[2], height: box[3] });
                        return originalImage.apply(this, args as any);
                    };
                    let blobs: Blob[];
                    try { blobs = await createReviewShareImages({ review: { ...review, ratingMode, rating: ratingMode === 'stars' ? 4.5 : 4 }, format, theme, url: location.origin }); }
                    finally { CanvasRenderingContext2D.prototype.fillText = originalText; CanvasRenderingContext2D.prototype.drawImage = originalImage; CanvasRenderingContext2D.prototype.stroke = originalStroke; }
                    const image = await createImageBitmap(blobs[0]);
                    const canvas = document.createElement('canvas');
                    canvas.width = image.width; canvas.height = image.height;
                    const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0);
                    const pixel = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data).slice(0, 3);
                    const firstLine = words.find(word => word.weight === '450' && !word.text.startsWith('Movie'))!;
                    return { words, images, strokes, width: canvas.width, height: canvas.height, background: pixel(0, 0),
                        panel: pixel(Math.round(firstLine.x - 10 * canvas.width / 1080), Math.round(firstLine.y)), dataUrl: canvas.toDataURL() };
                }, { review, format, ratingMode, theme });
                expect([result.width, result.height]).toEqual(format === 'square' ? [1080, 1080] : format === 'story' ? [1080, 1920] : [1600, 900]);
                expect(result.background).toEqual(theme === 'light' ? [247, 245, 241] : [9, 9, 11]);
                expect(result.panel).toEqual(theme === 'light' ? [255, 254, 253] : [17, 16, 20]);
                expect(result.strokes.at(-1)).toBe('#22d3ee');
                const body = result.words.filter(word => word.weight === '450' && word.text !== 'Reviewed recently' && !word.text.startsWith('Movie'));
                expect(body.map(word => word.text).join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
                expect(result.words.some(word => word.text === 'Digger')).toBe(true);
                expect(result.words.some(word => word.text === '@DCinema')).toBe(true);
                expect(result.words.some(word => word.text === 'Movie • 2026')).toBe(true);
                expect(result.words.some(word => word.text === 'FILMEE')).toBe(true);
                expect(result.words.some(word => word.text === '”')).toBe(false);
                expect(result.words.filter(word => word.weight === '900').map(word => word.text).join('')).toBe(ratingMode === 'reaction' ? 'THIS IS CINEMA'.repeat(result.images.length / 3) : '');
                expect(result.images.length % 3).toBe(0); // poster, avatar, mark on every image
                expect(result.images[0].width / result.images[0].height).toBeCloseTo(9 / 16, 5);
                expect(result.images[1].x).toBeGreaterThan(result.width * 0.7);
                expect(result.images[1].y).toBe(result.images[0].y);
                const handle = result.words.find(word => word.text === '@DCinema')!;
                expect(handle.x).toBeGreaterThan(result.images[1].x);
                expect(handle.y).toBeLessThan(result.images[1].y + result.images[1].height);
                if (format === 'landscape') expect(body.every(word => word.size >= 30 * result.width / 1080)).toBe(true);
                expect(body[0].x).toBeGreaterThan(result.images[0].x + result.images[0].width);
                expect(result.words.some(word => /reviewed recently/i.test(word.text))).toBe(false);
                expect(result.words.some(word => word.text === '“')).toBe(false);
                expect(result.images[2].x).toBe(result.images[0].x);
                expect(result.images[2].y).toBeGreaterThan(result.images[0].y + result.images[0].height);
                const logoGap = result.images[2].y - result.images[0].y - result.images[0].height;
                expect(logoGap).toBeGreaterThan(30 * result.width / 1080);
                expect(logoGap).toBeLessThanOrEqual(32 * result.width / 1080 + 0.01);
                expect(result.images[0].y).toBeLessThan(body[0].y);
                await writeFile(testInfo.outputPath(`${format}-${ratingMode}-${theme}.png`), Buffer.from(result.dataUrl.split(',')[1], 'base64'));
            }
        });
    }
}

test('long titles, handles, paragraphs and legacy missing artwork keep their complete wording', async ({ page }) => {
    await page.evaluate(async ({ review }) => {
        const { createReviewShareImages } = await import('/utils/reviewShareCard.ts');
        const long = { ...review, moviePoster: '', userAvatar: '', mediaType: 'tv',
            movieTitle: 'An Unexpected Journey Through the Mountains of Tomorrow '.repeat(5),
            userUsername: 'alexandra_victoria_montgomery'.repeat(4), text: (review.text + '\n\n').repeat(6) };
        for (const theme of ['light', 'dark'] as const) for (const format of ['square', 'story', 'landscape'] as const) {
            let pageIndex = 0;
            const words: { value: string; weight: string; x: number; y: number; bottom: number; page: number }[] = [];
            const originalBlob = HTMLCanvasElement.prototype.toBlob;
            HTMLCanvasElement.prototype.toBlob = function(...args) { const result = originalBlob.apply(this, args); pageIndex++; return result; };
            const original = CanvasRenderingContext2D.prototype.fillText;
            CanvasRenderingContext2D.prototype.fillText = function(value, x, y, ...args) {
                const metrics = this.measureText(value);
                if (x < 0 || x + metrics.width > this.canvas.width || y - metrics.actualBoundingBoxAscent < 0 || y + metrics.actualBoundingBoxDescent > this.canvas.height) throw new Error(`Clipped ${value}`);
                words.push({ value, weight: this.font.split(' ')[0], x, y, bottom: y + metrics.actualBoundingBoxDescent, page: pageIndex });
                return original.call(this, value, x, y, ...args);
            };
            try { await createReviewShareImages({ review: long, format, theme, url: location.origin }); }
            finally { CanvasRenderingContext2D.prototype.fillText = original; HTMLCanvasElement.prototype.toBlob = originalBlob; }
            const body = words.filter(word => word.weight === '450' && word.value !== 'Reviewed recently' && !word.value.startsWith('TV Series'));
            if (body.map(word => word.value).join('').replace(/\s/g, '') !== long.text.replace(/\s/g, '')) throw new Error('Review truncated');
            const metadata = words.find(word => word.value === 'TV Series • 2026')!;
            const title = words.filter(word => word.page === 0 && word.weight === '800' && word.value !== 'FILMEE' && word.x === metadata.x);
            if (title.map(word => word.value).join('').replace(/\s/g, '') !== long.movieTitle.replace(/\s/g, '')) throw new Error(`Title truncated in ${format}: ${JSON.stringify(title)}`);
            const handle = words.filter(word => word.page === 0 && word.weight === '800' && word.x > metadata.x && word.value !== 'FILMEE' && word.value !== '“');
            if (handle.map(word => word.value).join('') !== '@' + long.userUsername) throw new Error(`Handle truncated in ${format}: ${JSON.stringify(handle)}`);
            if (handle.at(-1)!.bottom >= body[0].y) throw new Error(`Header overlaps review in ${format}: ${JSON.stringify(handle)}; body ${JSON.stringify(body[0])}`);
            if (body.at(-1)!.bottom >= (format === 'story' ? 1800 : format === 'square' ? 1054 : 900 - 26 * 1600 / 1080)) throw new Error(`Review overflows panel in ${format}`);
        }
    }, { review });
});

for (const theme of ['light', 'dark']) test(`preview and saved image follow ${theme} mode`, async ({ page }) => {
    await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
    const preview = page.getByRole('img', { name: 'Preview of the review image' });
    await expect(preview).toBeVisible();
    await page.evaluate(theme => { document.documentElement.className = theme; }, theme);
    const readPreviewBackground = async () => preview.evaluate(async element => {
        const image = element as HTMLImageElement; await image.decode();
        const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
    });
    const expected = theme === 'light' ? [247, 245, 241] : [9, 9, 11];
    await expect.poll(readPreviewBackground).toEqual(expected);
    await page.evaluate(() => {
        Object.defineProperty(navigator, 'platform', { configurable: true, value: 'iPhone' });
        Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'iPhone' });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: async ({ files }: { files: File[] }) => {
            const image = await createImageBitmap(files[0]);
            const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0);
            (window as any).__savedPixel = Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
        } });
    });
    await page.getByRole('button', { name: 'Save review image', exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__savedPixel)).toEqual(expected);
});

test('the review outline uses each native rating accent without decorative quotation marks', async ({ page }) => {
    const colors = await page.evaluate(async review => {
        const { createReviewShareImages } = await import('/utils/reviewShareCard.ts');
        const results: { rating: number; mode: string; outline: string; quote: string }[] = [];
        for (const [mode, ratings] of [['reaction', [1, 2, 3, 4]], ['stars', [2.5, 3.5, 4.5]]] as const) {
            for (const rating of ratings) {
                let outline = '', quote = '';
                const stroke = CanvasRenderingContext2D.prototype.stroke;
                const fillText = CanvasRenderingContext2D.prototype.fillText;
                CanvasRenderingContext2D.prototype.stroke = function(...args: any[]) { outline = String(this.strokeStyle); return stroke.apply(this, args as any); };
                CanvasRenderingContext2D.prototype.fillText = function(value, x, y, ...args) { if (value === '“' || value === '”') quote = String(this.fillStyle); return fillText.call(this, value, x, y, ...args); };
                try { await createReviewShareImages({ review: { ...review, rating, ratingMode: mode }, format: 'square', url: location.origin }); }
                finally { CanvasRenderingContext2D.prototype.stroke = stroke; CanvasRenderingContext2D.prototype.fillText = fillText; }
                results.push({ rating, mode, outline, quote });
            }
        }
        return results;
    }, review);
    for (const result of colors) {
        const expected = result.mode === 'reaction'
            ? ({ 1: '#fb7185', 2: '#fbbf24', 3: '#34d399', 4: '#22d3ee' } as Record<number, string>)[result.rating]
            : result.rating <= 2.5 ? '#fb7185' : result.rating <= 4 ? '#34d399' : '#22d3ee';
        expect(result.outline).toBe(expected);
        expect(result.quote).toBe('');
    }
});
