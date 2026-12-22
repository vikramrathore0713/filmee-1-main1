import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const short = 'Brilliant direction keeps you hooked. The performances are beautifully controlled, every quiet moment feels earned, and the final scene gives everything before it a new meaning.';
const base = {
    id: 'balance', movieId: 'fixture', movieTitle: 'The Last Horizon', movieYear: 2026,
    moviePoster: '/balance/poster.svg', userAvatar: '/balance/avatar.svg',
    userId: 'fan', userDisplayName: 'Film fan', userUsername: 'filmfan', rating: 3,
    text: short, createdAt: '2023-10-07T12:00:00Z', likes: 0, comments: 0, reposts: 0,
};

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.route('**/balance/poster.svg', route => route.fulfill({ contentType: 'image/svg+xml', body:
        '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="960"><rect width="600" height="960" fill="#25443c"/><circle cx="300" cy="350" r="160" fill="#ccaa82"/><path d="M80 1067V600Q300 450 520 600V1067Z" fill="#243137"/><text x="300" y="940" fill="#eee4c9" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="58">LAST HORIZON</text></svg>' }));
    await page.route('**/balance/avatar.svg', route => route.fulfill({ contentType: 'image/svg+xml', body:
        '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#6c3540"/><circle cx="60" cy="48" r="28" fill="#edb483"/><path d="M15 120V90Q60 55 105 90V120Z" fill="#201a23"/></svg>' }));
    await page.goto('/tests/e2e/fixtures/review-share.html');
});

for (const format of ['square', 'portrait', 'story', 'landscape'] as const) {
    for (const theme of ['dark', 'light'] as const) {
        test(`${format} ${theme}: native rating anchors the poster, review follows, and PNG stays within the grid`, async ({ page }, info) => {
            const results = await page.evaluate(async ({ base, format, theme }) => {
                const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
                const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
                const { getReviewVerdictOption } = await import('/utils/reviewVerdict.ts');
                const { getStarRatingAccent } = await import('/utils/reviewRating.ts');
                const results = [];
                for (const rating of [1, 2, 3, 4, 4.5]) {
                    const review = { ...base, rating, ratingMode: rating === 4.5 ? 'stars' : 'reaction' };
                    const words: { text: string; x: number; top: number; bottom: number; right: number }[] = [];
                    const original = CanvasRenderingContext2D.prototype.fillText;
                    CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...args) {
                        const m = this.measureText(text);
                        words.push({ text, x, top: y - m.actualBoundingBoxAscent, bottom: y + m.actualBoundingBoxDescent, right: x + m.width });
                        return original.call(this, text, x, y, ...args);
                    };
                    let blob: Blob;
                    try { blob = await createReviewShareImage({ review, format, theme, url: location.origin }); }
                    finally { CanvasRenderingContext2D.prototype.fillText = original; }
                    const bitmap = await createImageBitmap(blob);
                    const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
                    const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); bitmap.close();
                    const verdict = getReviewVerdictOption(rating);
                    const plan = createLayoutPlan(ctx, review, format, verdict?.label || '', true, format === 'story' ? undefined : 600 / 960);
                    const { poster, ratingX, ratingTop, ratingBox, dividerY, authorTop, reviewTop, body, brandTop, infoX, infoWidth, reviewWidth, titleTop, title, reviewX, authorX, token } = plan;
                    let labelWidth = 0;
                    if (verdict) {
                        const badge = ratingBox as { size: number; tracking: number; text: string };
                        ctx.letterSpacing = "0px";
                        ctx.font = `900 ${badge.size}px "Manrope", "Inter", system-ui, sans-serif`;
                        const characters = Array.from(badge.text);
                        labelWidth = characters.reduce((sum, character) => sum + ctx.measureText(character).width, 0)
                            + (characters.length - 1) * badge.tracking;
                    }
                    const scale = plan.scale || 1;
                    const pixel = (x: number, y: number) => [...ctx.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data].slice(0, 3);
                    const fill = pixel(ratingX + 24, ratingTop + ratingBox!.height / 2);
                    const notch = pixel(ratingX + 2, ratingTop + ratingBox!.height / 2);
                    const surface = pixel(ratingX + 16, ratingTop + ratingBox!.height / 2);
                    results.push({ rating, words, poster, ratingX, ratingTop, ratingBox, dividerY, authorTop, reviewTop, body, brandTop, infoX, infoWidth, reviewWidth, titleTop, title, reviewX, authorX, token, fill, labelWidth, width: plan.width, height: plan.height,
                        accent: verdict?.accent || getStarRatingAccent(rating), notch, surface, image: canvas.toDataURL() });
                }
                return results;
            }, { base, format, theme });
            expect(new Set(results.map(result => result.ratingBox!.height)).size).toBe(1);
            expect(new Set(results.map(result => result.ratingTop)).size).toBe(1);
            const editorial = format !== 'story';
            for (const result of results) {
                if (editorial) expect(result.ratingX).toBe(result.infoX);
                else expect(result.ratingX + result.ratingBox!.width / 2).toBeCloseTo(result.infoX + result.infoWidth / 2, 5);
                expect(result.poster.width / result.poster.height).toBeCloseTo(editorial ? 600 / 960 : 0.763, 6);
                expect(result.title.lines.length).toBeLessThanOrEqual(2);
                expect(result.title.size).toBeGreaterThan(result.body.size);
                expect(result.authorTop - result.dividerY).toBeGreaterThanOrEqual(22);
                expect(result.authorTop - result.dividerY).toBeLessThanOrEqual(editorial ? 32 : 28);
                expect(result.body.size).toBeGreaterThanOrEqual(editorial ? 29 : 36);
                expect(result.body.size).toBeLessThanOrEqual(result.token.bodySize);
                expect(result.body.lineHeight / result.body.size).toBeGreaterThanOrEqual(1.35);
                expect(result.reviewTop + result.body.height).toBeLessThan((editorial ? result.height : result.brandTop) - 24);
                expect(result.words.some(word => word.text === '@filmfan' && word.top > result.dividerY)).toBe(true);
                expect(result.words.some(word => /7 Oct 2023|SOCIAL CINEMA/.test(word.text))).toBe(false);
                if (result.rating !== 4.5) {
                    expect(result.ratingBox!.width).toBeLessThanOrEqual(result.infoWidth);
                    expect(result.ratingBox!.width - result.labelWidth).toBeGreaterThanOrEqual(58);
                    expect(result.ratingBox!.width - result.labelWidth).toBeLessThan(59);
                }
                expect(result.fill).toEqual(result.accent.match(/[\da-f]{2}/gi)!.map(hex => parseInt(hex, 16)));
                expect(result.notch.reduce((difference, value, index) => difference + Math.abs(value - result.surface[index]), 0)).toBeGreaterThan(5);
                for (const word of result.words) {
                    expect(word.x, word.text).toBeGreaterThanOrEqual(0);
                    expect(word.right, word.text).toBeLessThanOrEqual(result.width);
                    expect(word.top, word.text).toBeGreaterThanOrEqual(0);
                    expect(word.bottom, word.text).toBeLessThanOrEqual(result.height);
                }
                if (format === 'story') {
                    expect(result.poster.x + result.poster.width / 2).toBeCloseTo(result.width / 2, 5);
                    expect(result.titleTop).toBeGreaterThan(result.poster.y + result.poster.height);
                    expect(result.ratingX + result.ratingBox!.width / 2).toBeCloseTo(result.width / 2, 5);
                    expect(result.dividerY).toBeGreaterThan(result.ratingTop + result.ratingBox!.height);
                    expect(result.brandTop - result.reviewTop - result.body.height).toBeLessThan(300);
                } else {
                    const ratingBottom = result.ratingTop + result.ratingBox!.height;
                    expect(ratingBottom).toBeLessThanOrEqual(result.poster.y + result.poster.height);
                    expect(result.dividerY).toBeGreaterThan(ratingBottom);
                    expect(result.dividerY).toBeLessThan(result.poster.y + result.poster.height);
                    expect(result.titleTop).toBe(result.poster.y);
                    expect(result.reviewX).toBe(result.infoX);
                    expect(result.authorX).toBe(result.infoX);
                    expect(result.reviewWidth).toBe(result.infoWidth);
                }
                if (format === 'story') {
                    expect(result.reviewWidth / result.width).toBeGreaterThanOrEqual(0.84);
                    expect(result.reviewWidth / result.width).toBeLessThanOrEqual(0.88);
                }
                await writeFile(info.outputPath(`${format}-${theme}-${result.rating}.png`), Buffer.from(result.image.split(',')[1], 'base64'));
            }
        });
    }
}

test('Story density progressively reduces header scale and moves upward; extreme reviews truncate at the approved minimum', async ({ page }) => {
    const plans = await page.evaluate(async ({ base, short }) => {
        const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
        await document.fonts.load('450 42px Manrope'); await document.fonts.load('800 70px Manrope');
        const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1920;
        return [short, short.repeat(3), short.repeat(6), short.repeat(30)].map(text => {
            const p = createLayoutPlan(canvas.getContext('2d')!, { ...base, text }, 'story', 'Recommended');
            return { text, width: p.poster.width, top: p.poster.y, size: p.body.size, lines: p.body.lines,
                truncated: p.truncated, reviewBottom: p.reviewTop + p.body.height, readMoreTop: p.readMoreTop, brandTop: p.brandTop };
        });
    }, { base, short });
    for (let index = 1; index < plans.length; index++) {
        expect(plans[index].width).toBeLessThanOrEqual(plans[index - 1].width);
        expect(plans[index].top).toBeLessThanOrEqual(plans[index - 1].top);
    }
    expect(plans[0].size).toBeGreaterThan(36);
    const extreme = plans.at(-1)!;
    expect(extreme.truncated).toBe(true);
    expect(extreme.size).toBe(38);
    expect(extreme.readMoreTop).toBeGreaterThan(extreme.reviewBottom);
    expect(extreme.readMoreTop + 40).toBeLessThan(extreme.brandTop);
    expect(extreme.text.replace(/\s+/g, ' ').startsWith(extreme.lines.join(' ').replace(/…$/, ''))).toBe(true);
});

test('long movie titles follow each format’s wrapping rules without obscuring the rating or review', async ({ page }) => {
    const results = await page.evaluate(async base => {
        const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
        const { REVIEW_SHARE_FORMATS } = await import('/utils/reviewShareCard.ts');
        await document.fonts.load('800 76px Manrope');
        return Object.entries(REVIEW_SHARE_FORMATS).map(([format, dimensions]) => {
            const canvas = document.createElement('canvas'); Object.assign(canvas, dimensions);
            const p = createLayoutPlan(canvas.getContext('2d')!, { ...base,
                movieTitle: 'An Extraordinary Journey Through the Endless Horizon and the Last Forgotten City of Dreams '.repeat(2),
            }, format, 'Recommended');
            const editorial = format !== 'story';
            return { editorial, lines: editorial ? p.title.lines.map(line => line.text) : p.title.lines, titleBottom: p.titleTop + p.title.height, metadataTop: p.metadataTop,
                ratingTop: p.ratingTop, metadataBottom: p.metadataTop + p.token.metadataSize, reviewBottom: p.reviewTop + p.body.height, brandTop: editorial ? p.height - p.token.margin + 1 : p.brandTop };
        });
    }, base);
    for (const result of results) {
        if (result.editorial) {
            expect(result.lines.join(' ')).toBe('An Extraordinary Journey Through the Endless Horizon and the Last Forgotten City of Dreams '.repeat(2).trim());
        } else {
            expect(result.lines.length).toBeLessThanOrEqual(2);
            expect(result.lines.join(' ')).toContain('…');
        }
        expect(result.titleBottom).toBeLessThan(result.metadataTop);
        expect(result.metadataBottom).toBeLessThan(result.ratingTop);
        expect(result.reviewBottom).toBeLessThan(result.brandTop);
    }
});
