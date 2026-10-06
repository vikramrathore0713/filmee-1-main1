import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { posters: [], backdrops: [] } }));
    await page.route('**/share-qa/poster.svg', route => route.fulfill({ contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#304365"/></svg>' }));
    await page.route('**/share-qa/avatar.svg', route => route.fulfill({ contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#cb8052"/></svg>' }));
    await page.goto('/tests/e2e/fixtures/review-share.html');
});

for (const format of ['story', 'square', 'landscape'] as const) {
    test(`${format} PNG has the poster header, native verdict, actual avatar and complete review`, async ({ page }, testInfo) => {
        const result = await page.evaluate(async format => {
            const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
            const review = {
                id: 'download-qa', movieId: 'download-qa', movieTitle: 'The Last Horizon', movieYear: 2026,
                moviePoster: '/share-qa/poster.svg', userAvatar: '/share-qa/avatar.svg',
                userId: 'qa', userDisplayName: 'Alex Morgan', userUsername: 'alexmorgan', rating: 4,
                text: 'A remarkable adventure with a human heart. Every quiet pause feels earned, and the final scene gives everything that came before it a new meaning.',
                createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
            };
            const records: { text: string; color: string; font: string; x: number; top: number; bottom: number; right: number }[] = [];
            const images: { x: number; y: number; width: number; height: number }[] = [];
            const originalImage = CanvasRenderingContext2D.prototype.drawImage;
            CanvasRenderingContext2D.prototype.drawImage = function(...args: any[]) {
                const box = args.length === 9 ? args.slice(5) : args.slice(1);
                images.push({ x: box[0], y: box[1], width: box[2], height: box[3] });
                return originalImage.apply(this, args as any);
            };
            const original = CanvasRenderingContext2D.prototype.fillText;
            CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...args) {
                const metrics = this.measureText(text);
                records.push({ text, x, color: String(this.fillStyle), font: this.font,
                    top: y - metrics.actualBoundingBoxAscent, bottom: y + metrics.actualBoundingBoxDescent,
                    right: x + metrics.width });
                return original.call(this, text, x, y, ...args);
            };
            let blob: Blob;
            try { blob = await createReviewShareImage({ review, format, url: location.origin }); }
            finally { CanvasRenderingContext2D.prototype.fillText = original; CanvasRenderingContext2D.prototype.drawImage = originalImage; }
            const url = URL.createObjectURL(blob);
            try {
                const image = new Image(); image.src = url; await image.decode();
                const canvas = document.createElement('canvas');
                canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
                const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0);
                const width = canvas.width, height = canvas.height;
                const [posterBox, avatarBox] = images;
                const authorTop = avatarBox.y;
                const verdictText = records.filter(record => record.font.startsWith('900 ') && /Manrope/.test(record.font));
                const verdictCenter = (Math.min(...verdictText.map(record => record.top)) + Math.max(...verdictText.map(record => record.bottom))) / 2;
                const pixel = (x: number, y: number) => [...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3);
                return { width, height, records, review,
                    background: pixel(2, 2), poster: pixel(posterBox.x + posterBox.width / 2, posterBox.y + posterBox.height / 2),
                    avatar: pixel(avatarBox.x + avatarBox.width / 2, avatarBox.y + avatarBox.height / 2),
                    verdictRail: pixel(verdictText[0].x - 14, verdictCenter),
                    verdictRight: pixel(records.find(record => record.font.startsWith('450 ') && !record.text.startsWith('Movie'))!.x - 10 * width / 1080, records.find(record => record.font.startsWith('450 ') && !record.text.startsWith('Movie'))!.bottom),
                    verdictText,
                    image: canvas.toDataURL('image/png'), authorTop };
            } finally { URL.revokeObjectURL(url); }
        }, format);
        expect([result.width, result.height]).toEqual(format === 'story' ? [1080, 1920] : format === 'square' ? [1080, 1080] : [1600, 900]);
        expect(result.background).toEqual([9, 9, 11]);
        expect(result.poster).toEqual([48, 67, 101]);
        expect(result.avatar).toEqual([203, 128, 82]);
        const text = result.records.filter(record => record.font.startsWith('450 ') && record.text !== 'Reviewed recently' && !record.text.startsWith('Movie •'));
        expect(text.map(record => record.text).join('').replace(/\s/g, '')).toBe(result.review.text.replace(/\s/g, ''));
        const metadata = result.records.find(record => record.text === 'Movie • 2026')!;
        const title = result.records.filter(record => record.font.startsWith('800 ') && record.x === metadata.x && record.text !== 'FILMEE');
        expect(title.map(record => record.text).join(' ')).toBe(result.review.movieTitle);
        expect(result.verdictText.map(record => record.text).join('')).toBe('THIS IS CINEMA');
        expect(result.verdictText.every(record => record.color === '#f3efe8')).toBe(true);
        expect(result.verdictRail).toEqual([34, 211, 238]);
        expect(result.verdictRight).toEqual([17, 16, 20]);
        expect(result.records.some(record => record.text === '@alexmorgan')).toBe(true);
        expect(result.records.some(record => record.text === 'Movie • 2026')).toBe(true);
        expect(text.every(record => /Manrope/.test(record.font) && record.top > result.authorTop)).toBe(true);
        for (const record of result.records) {
            expect(record.x, record.text).toBeGreaterThanOrEqual(0);
            expect(record.right, record.text).toBeLessThanOrEqual(result.width);
            expect(record.top, record.text).toBeGreaterThanOrEqual(0);
            expect(record.bottom, record.text).toBeLessThanOrEqual(result.height);
        }
        await writeFile(testInfo.outputPath(`reference-review-${format}.png`), Buffer.from(result.image.split(',')[1], 'base64'));
    });
}

test('share sheet starts with the 9:16 download and preserves format selection', async ({ page }) => {
    await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Story' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('region', { name: 'Story share card preview' }).locator('img')).toBeVisible();
    await page.getByRole('radio', { name: 'Square' }).click();
    await expect(page.getByRole('radio', { name: 'Square' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('region', { name: 'Square share card preview' }).locator('img')).toBeVisible();
});

test('a broken profile photo falls back without blocking the PNG download', async ({ page }) => {
    await page.route('**/share-qa/broken-avatar.png', route => route.fulfill({ contentType: 'image/png', body: 'invalid image' }));
    const result = await page.evaluate(async () => {
        const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
        const blob = await createReviewShareImage({ format: 'story', url: location.origin, review: {
            id: 'qa', movieId: 'qa', movieTitle: 'A film', moviePoster: '', userAvatar: '/share-qa/broken-avatar.png',
            userId: 'qa', userDisplayName: 'Alex', userUsername: 'alex', rating: 4, text: 'Every frame earns its place.',
            createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
        } });
        return { type: blob.type, size: blob.size };
    });
    expect(result.type).toBe('image/png');
    expect(result.size).toBeGreaterThan(1000);
});
