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

for (const format of ['story', 'square'] as const) {
    test(`${format} PNG has the poster header, native verdict, actual avatar and complete review`, async ({ page }, testInfo) => {
        const result = await page.evaluate(async format => {
            const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
            const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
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
                if (this.canvas.width > 500) {
                    const box = args.length === 9 ? args.slice(5) : args.slice(1);
                    images.push({ x: box[0], y: box[1], width: box[2], height: box[3] });
                }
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
                const plan = createLayoutPlan(ctx, review, format, 'This is cinema');
                const width = canvas.width, height = canvas.height;
                const posterBox = images.find(box => box.width >= 300 && box.width < canvas.width)!;
                const avatarBox = images.find(box => box.width === 60 && box.height === 60)!;
                const logo = images.find(box => box.width === (format === 'story' ? 54 : 64) && box.height === box.width)!;
                const authorTop = avatarBox.y;
                const verdictText = records.filter(record => record.font.startsWith('900 ') && /Manrope/.test(record.font));
                const verdictCenter = (Math.min(...verdictText.map(record => record.top)) + Math.max(...verdictText.map(record => record.bottom))) / 2;
                const pixel = (x: number, y: number) => [...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3);
                return { width, height, records, review, logo, posterTop: posterBox.y,
                    background: pixel(2, 2), poster: pixel(posterBox.x + posterBox.width / 2, posterBox.y + posterBox.height / 2),
                    avatar: pixel(avatarBox.x + avatarBox.width / 2, avatarBox.y + avatarBox.height / 2),
                    verdictRail: pixel(plan.ratingX + 24, verdictCenter),
                    verdictText,
                    image: canvas.toDataURL('image/png'), authorTop };
            } finally { URL.revokeObjectURL(url); }
        }, format);
        expect([result.width, result.height]).toEqual(format === 'story' ? [1080, 1920] : [1080, 1080]);
        if (format === 'story') {
            expect(Math.max(...result.background)).toBeGreaterThan(22);
            expect(result.background[2]).toBeGreaterThan(result.background[0]);
        } else expect(result.background[2]).toBeGreaterThan(result.background[0]);
        expect(result.poster).toEqual([48, 67, 101]);
        expect(result.avatar).toEqual([203, 128, 82]);
        const text = result.records.filter(record => record.font.startsWith('450 ') && record.text !== 'Reviewed recently' && !record.text.startsWith('Movie •'));
        expect(text.map(record => record.text).join('').replace(/\s/g, '')).toBe(result.review.text.replace(/\s/g, ''));
        const metadata = result.records.find(record => record.text === 'Movie • 2026')!;
        const title = result.records.filter(record => record.font.startsWith('800 ') && Number(record.font.match(/([\d.]+)px/)?.[1]) >= 44);
        expect(title.map(record => record.text).join(' ')).toBe(result.review.movieTitle);
        expect(result.verdictText.map(record => record.text).join('')).toBe('THIS IS CINEMA');
        expect(result.verdictText.every(record => record.color === '#f3efe8')).toBe(true);
        expect(result.verdictRail).toEqual([34, 211, 238]);
        expect(result.records.some(record => record.text === '@alexmorgan')).toBe(true);
        expect(result.records.some(record => record.text === 'Movie • 2026')).toBe(true);
        expect(result.logo.width).toBe(format === 'story' ? 54 : 64);
        expect(result.logo.y + result.logo.height).toBeLessThan(result.posterTop);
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

test('light app mode still exports Filmee near-black cards with readable native ink', async ({ page }) => {
    const result = await page.evaluate(async () => {
        const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
        const colors: { text: string; color: string }[] = [];
        const original = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...args) {
            colors.push({ text, color: String(this.fillStyle) });
            return original.call(this, text, x, y, ...args);
        };
        let blob: Blob;
        try {
            blob = await createReviewShareImage({ format: 'square', theme: 'light', url: location.origin, review: {
                id: 'light', movieId: 'light', movieTitle: 'A Film', moviePoster: '', movieYear: 2026,
                userId: 'qa', userDisplayName: 'Alex', userUsername: 'alex', rating: 3,
                text: 'A warm, memorable film with a beautiful ending.', createdAt: '', likes: 0,
                likedBy: [], comments: 0, reposts: 0, repostedBy: [],
            } });
        } finally { CanvasRenderingContext2D.prototype.fillText = original; }
        const bitmap = await createImageBitmap(blob);
        const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
        const context = canvas.getContext('2d')!; context.drawImage(bitmap, 0, 0); bitmap.close();
        return { background: [...context.getImageData(1, 1, 1, 1).data].slice(0, 3), colors };
    });
    expect(Math.max(...result.background)).toBeLessThan(60);
    expect(result.colors.some(record => record.text.startsWith('A warm') && record.color === '#f3efe8')).toBe(true);
    expect(result.colors.map(record => record.text).join('')).toContain('FILMEE');
});

test('share sheet automatically starts with the smallest fitting format and preserves manual selection', async ({ page }) => {
    await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Square' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('region', { name: 'Square share card preview' }).locator('img')).toBeVisible();
    await expect(page.getByText('Square was selected from the rendered review length.')).toBeVisible();
    await page.getByRole('radio', { name: 'Story' }).click();
    await expect(page.getByRole('radio', { name: 'Story' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('region', { name: 'Story share card preview' }).locator('img')).toBeVisible();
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

for (const [label, filename, dimensions] of [
    ['Portrait', 'portrait', [1080, 1350]],
    ['Landscape', 'landscape', [2400, 1800]],
] as const) {
    test(`${label} can be selected, previewed and downloaded at its native ratio`, async ({ page }) => {
        await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
        const choice = page.getByRole('radio', { name: label, exact: false });
        await expect(choice).toBeEnabled(); await choice.click();
        await expect(choice).toHaveAttribute('aria-checked', 'true');
        await expect(page.getByRole('region', { name: `${label} share card preview` }).locator('img')).toBeVisible();
        const download = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Save review image', exact: true }).click();
        const file = await download;
        expect(file.suggestedFilename()).toBe(`filmee-inception-${filename}.png`);
        const { readFile } = await import('node:fs/promises');
        const png = await readFile((await file.path())!);
        expect(png.subarray(1, 4).toString()).toBe('PNG');
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([...dimensions]);
    });
}
