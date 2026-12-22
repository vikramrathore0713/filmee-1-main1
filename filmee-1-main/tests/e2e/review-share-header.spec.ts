import { expect, test } from '@playwright/test';

const reported = [
    { movieTitle: 'Drishyam: The Conclusion', rating: 3, ratingMode: 'reaction' },
    { movieTitle: 'Don’t Trouble the Trouble', rating: 2, ratingMode: 'reaction' },
    { movieTitle: 'Lanterns', rating: 4, ratingMode: 'reaction' },
    { movieTitle: 'Bethlehem Kudumba Unit', rating: 4, ratingMode: 'reaction' },
    { movieTitle: 'Digger', rating: 2, ratingMode: 'stars' },
] as const;

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/__header/poster.svg', route => route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#ba4d20"/><circle cx="300" cy="300" r="160" fill="#ead5c1"/><text x="30" y="790" font-size="100" fill="white">POSTER</text></svg>',
    }));
    await page.goto('/tests/e2e/fixtures/review-share.html');
});

test('titles, metadata and both rating modes share their format’s alignment', async ({ page }) => {
    const cards = await page.evaluate(async reported => {
        const { createReviewShareImage, REVIEW_SHARE_FORMATS } = await import('/utils/reviewShareCard.ts');
        const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
        const { getReviewVerdictOption } = await import('/utils/reviewVerdict.ts');
        const results = [];
        for (const format of ['square', 'portrait', 'story', 'landscape'] as const) {
            for (const example of reported) {
                const review = {
                    ...example, id: 'header', movieId: 'header', movieYear: 2026,
                    moviePoster: '/__header/poster.svg', userId: 'reviewer',
                    userDisplayName: 'Reviewer', userUsername: 'reviewer', mediaType: 'movie' as const,
                    text: 'The performances give every scene a human center.',
                    createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
                };
                const words: { text: string; x: number; center: number; size: number }[] = [];
                const original = CanvasRenderingContext2D.prototype.fillText;
                CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...args) {
                    if (this.font.startsWith('800 ') || text === 'Movie • 2026') {
                        words.push({ text, x, center: x + this.measureText(text).width / 2,
                            size: Number(this.font.match(/([\d.]+)px/)?.[1]) });
                    }
                    return original.call(this, text, x, y, ...args);
                };
                let blob: Blob;
                try { blob = await createReviewShareImage({ review, format, url: location.origin }); }
                finally { CanvasRenderingContext2D.prototype.fillText = original; }
                const image = new Image(); image.src = URL.createObjectURL(blob); await image.decode();
                const canvas = document.createElement('canvas'); Object.assign(canvas, REVIEW_SHARE_FORMATS[format]);
                const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0); URL.revokeObjectURL(image.src);
                const label = example.ratingMode === 'stars' ? '' : getReviewVerdictOption(example.rating)!.label;
                const plan = createLayoutPlan(ctx, review, format, label);
                const center = plan.infoX + plan.infoWidth / 2;
                const titles = words.filter(word => word.size >= 44 && word.text !== 'Movie • 2026');
                const metadata = words.find(word => word.text === 'Movie • 2026')!;
                results.push({ format, source: example.movieTitle, titles, metadata, center, left: plan.infoX, ratingX: plan.ratingX,
                    ratingCenter: plan.ratingX + plan.ratingBox!.width / 2,
                    titleSize: plan.title.size, titleLines: plan.title.lines.length,
                    titleBottom: plan.titleTop + plan.title.height, metadataTop: plan.metadataTop,
                    ratingTop: plan.ratingTop, ratingBottom: plan.ratingTop + plan.ratingBox!.height,
                    divider: plan.dividerY, posterBottom: plan.poster.y + plan.poster.height });
            }
        }
        return results;
    }, reported);
    for (const card of cards) {
        expect(card.titles.map(line => line.text).join(' ')).toBe(card.source);
        if (card.format !== 'story') {
            for (const line of card.titles) expect(line.x).toBe(card.left);
            expect(card.metadata.x).toBe(card.left);
            expect(card.ratingX).toBe(card.left);
        } else {
            for (const line of card.titles) expect(line.center).toBeCloseTo(card.center, 3);
            expect(card.metadata.center).toBeCloseTo(card.center, 3);
            expect(card.ratingCenter).toBeCloseTo(card.center, 3);
        }
        expect(card.metadataTop).toBeGreaterThan(card.titleBottom);
        expect(card.ratingTop).toBeGreaterThan(card.metadataTop);
        expect(card.ratingBottom).toBeLessThan(card.divider);
        if (card.format !== 'story') expect(card.ratingBottom).toBeLessThan(card.posterBottom);
        if (card.format === 'square') {
            if (card.source === 'Lanterns' || card.source === 'Digger') {
                expect(card.titleLines).toBe(1);
                expect(card.titleSize).toBeGreaterThanOrEqual(58);
            } else {
                expect(card.titleLines).toBe(2);
                expect(card.titleSize).toBeGreaterThanOrEqual(44);
                expect(card.titleSize).toBeLessThanOrEqual(56);
            }
        }
    }
});

test('square uses a single uncropped poster and soft lighting without CSS filters', async ({ page }) => {
    const result = await page.evaluate(async () => {
        const { drawReviewShareLayout } = await import('/utils/reviewShareLayout.ts');
        const image = new Image(); image.src = '/__header/poster.svg'; await image.decode();
        const review = { id: 'header', movieId: 'header', movieTitle: 'Lanterns', movieYear: 2026,
            userId: 'qa', userDisplayName: 'Reviewer', userUsername: 'reviewer', rating: 4,
            text: 'Every detail serves the story.', createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [] };
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1080;
        const ctx = canvas.getContext('2d')!;
        Object.defineProperty(ctx, 'filter', { configurable: true, get: () => 'none', set: () => {} });
        const draws: number[][] = [];
        const original = ctx.drawImage.bind(ctx);
        ctx.drawImage = ((...args: any[]) => {
            if (args[0] === image) draws.push(args.slice(1)); original(...args as Parameters<typeof original>);
        }) as typeof ctx.drawImage;
        drawReviewShareLayout(ctx, review, 'square', '#22d3ee', 'This is cinema',
            { poster: image, avatar: null, mark: null }, 'dark', '107,137,93');
        return { draws, background: [...ctx.getImageData(930, 150, 1, 1).data].slice(0, 3) };
    });
    expect(result.draws).toHaveLength(1);
    expect(result.draws[0][2] / result.draws[0][3]).toBeCloseTo(2 / 3, 5);
    expect(result.background[1]).toBeGreaterThan(result.background[0]);
});

test('ticket surface and empty stars retain contrast over bright poster hues', async ({ page }) => {
    const cards = await page.evaluate(async () => {
        const { drawReviewShareLayout, createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
        const { getReviewRatingAccent } = await import('/utils/reviewRating.ts');
        const { getReviewVerdictOption } = await import('/utils/reviewVerdict.ts');
        const results = [];
        for (const ratingMode of ['reaction', 'stars'] as const) {
            for (const rating of [1, 2, 3, 4, 4.5]) {
                if (ratingMode === 'reaction' && rating === 4.5) continue;
                const surfaces: number[][] = [];
                for (const glow of ['146,66,42', '42,146,135', '110,85,146']) {
                    const review = { id: 'contrast', movieId: 'contrast', movieTitle: 'Digger',
                        userId: 'qa', userDisplayName: 'Reviewer', userUsername: 'reviewer', rating, ratingMode,
                        text: 'Nope.', createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [] };
                    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1080;
                    const ctx = canvas.getContext('2d')!;
                    const accent = getReviewRatingAccent(rating, ratingMode);
                    const label = ratingMode === 'reaction' ? getReviewVerdictOption(rating)!.label : '';
                    const strokes: string[] = [];
                    const original = ctx.stroke.bind(ctx);
                    ctx.stroke = (...args: Parameters<typeof original>) => { strokes.push(String(ctx.strokeStyle)); original(...args); };
                    drawReviewShareLayout(ctx, review, 'square', accent, label,
                        { poster: null, avatar: null, mark: null }, 'dark', glow);
                    const plan = createLayoutPlan(ctx, review, 'square', label);
                    surfaces.push([...ctx.getImageData(Math.round(plan.ratingX + 16), Math.round(plan.ratingTop + 37), 1, 1).data].slice(0, 3));
                    if (ratingMode === 'stars' && rating < 5) results.push({ emptyStroke: strokes.includes('#a69fad') });
                }
                results.push({ ratingMode, rating, surfaces });
            }
        }
        return results;
    });
    for (const card of cards) {
        if ('emptyStroke' in card) expect(card.emptyStroke).toBe(true);
        if ('surfaces' in card && card.surfaces) {
            expect(card.surfaces[0]).toEqual(card.surfaces[1]);
            expect(card.surfaces[0]).toEqual(card.surfaces[2]);
            const luminance = (channels: number[]) => channels.map(value => {
                const normalized = value / 255;
                return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
            }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
            const background = luminance(card.surfaces[0]);
            expect((luminance([243, 239, 232]) + 0.05) / (background + 0.05)).toBeGreaterThan(7);
            if (card.ratingMode === 'stars') {
                expect((luminance([166, 159, 173]) + 0.05) / (background + 0.05)).toBeGreaterThan(4.5);
            }
        }
    }
});
