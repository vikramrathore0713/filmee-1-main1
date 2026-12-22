import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.goto('/tests/e2e/fixtures/review-share.html');
});

for (const mime of ['image/jpeg', 'image/png', 'image/webp']) {
    for (const format of ['square', 'portrait', 'story', 'landscape'] as const) {
        test(`legacy ${mime} photo appears in the ${format} PNG`, async ({ page }) => {
            const result = await page.evaluate(async ({ mime, format }) => {
                const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
                const photo = document.createElement('canvas'); photo.width = photo.height = 32;
                const photoContext = photo.getContext('2d')!;
                photoContext.fillStyle = '#23aa5a'; photoContext.fillRect(0, 0, 32, 32);
                const draws: { x: number; y: number }[] = [];
                const draw = CanvasRenderingContext2D.prototype.drawImage;
                CanvasRenderingContext2D.prototype.drawImage = function(...args: any[]) {
                    if (this.canvas.width >= 1080 && args.length === 9 && args[7] === 60 && args[8] === 60) {
                        draws.push({ x: (args[5] + 30) * this.getTransform().a, y: (args[6] + 30) * this.getTransform().d });
                    }
                    return draw.apply(this, args as any);
                };
                let blob: Blob;
                try {
                    blob = await createReviewShareImage({ format, url: location.origin, review: {
                        id: 'legacy', movieId: 'legacy', movieTitle: 'Other Mommy', moviePoster: '',
                        userId: 'legacy-author', userUsername: 'zemo', userDisplayName: 'ZeMo',
                        userAvatar: photo.toDataURL(mime), text: 'A memorable film with a wonderful ending.',
                        rating: 2.75, ratingMode: 'stars', createdAt: '', likes: 0, likedBy: [], comments: 0,
                        reposts: 0, repostedBy: [],
                    } });
                } finally { CanvasRenderingContext2D.prototype.drawImage = draw; }
                const bitmap = await createImageBitmap(blob);
                const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
                const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); bitmap.close();
                const center = draws[0];
                return { type: blob.type, size: blob.size, avatarDraws: draws.length,
                    pixel: center ? [...ctx.getImageData(center.x, center.y, 1, 1).data].slice(0, 3) : null };
            }, { mime, format });
            expect(result.type).toBe('image/png');
            expect(result.size).toBeGreaterThan(1000);
            expect(result.avatarDraws).toBe(1);
            for (const [index, expected] of [35, 170, 90].entries()) {
                expect(Math.abs(result.pixel![index] - expected)).toBeLessThanOrEqual(3);
            }
        });
    }
}

for (const source of ['/api/media?id=17a94307-8f46-4f2d-bd67-530e33ae8dbe', 'https://firebasestorage.googleapis.com/v0/b/example/o/avatar.jpg?alt=media&token=photo']) {
    test(`hosted photo still exports: ${source.split('?')[0]}`, async ({ page }) => {
        await page.route(source.startsWith('/') ? `**${source}` : source, route => route.fulfill({
            contentType: 'image/svg+xml', headers: { 'Access-Control-Allow-Origin': '*' },
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#23aa5a"/></svg>',
        }));
        const avatarDraws = await page.evaluate(async source => {
            const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
            const original = CanvasRenderingContext2D.prototype.drawImage;
            let count = 0;
            CanvasRenderingContext2D.prototype.drawImage = function(...args: any[]) {
                if (this.canvas.width === 1080 && args[7] === 60 && args[8] === 60) count++;
                return original.apply(this, args as any);
            };
            try {
                await createReviewShareImage({ format: 'square', url: location.origin, review: {
                    id: 'hosted', movieId: 'hosted', movieTitle: 'A film', moviePoster: '', userAvatar: source,
                    userId: 'author', userUsername: 'author', userDisplayName: 'Author', text: 'A great film.',
                    rating: 4, createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
                } });
            } finally { CanvasRenderingContext2D.prototype.drawImage = original; }
            return count;
        }, source);
        expect(avatarDraws).toBe(1);
    });
}

test('invalid, oversized and non-image inline sources retain the safe fallback', async ({ page }) => {
    const results = await page.evaluate(async () => {
        const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
        const sources = ['data:text/html;base64,PGgxPmJhZDwvaDE+', 'data:image/jpeg;base64,broken!',
            'data:image/png;base64,YQ==', 'javascript:alert(1)',
            `data:image/png;base64,${'A'.repeat(Math.ceil(8 * 1024 * 1024 / 3) * 4 + 4)}`];
        const types: string[] = [];
        for (const userAvatar of sources) {
            const blob = await createReviewShareImage({ format: 'square', url: location.origin, review: {
                id: 'invalid', movieId: 'invalid', movieTitle: 'A film', moviePoster: '', userAvatar,
                userId: 'author', userUsername: 'author', userDisplayName: 'Author', text: 'A great film.',
                rating: 4, createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
            } });
            types.push(blob.type);
        }
        return types;
    });
    expect(results).toEqual(Array(5).fill('image/png'));
});
