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
        '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1067"><rect width="600" height="1067" fill="#25443c"/><circle cx="300" cy="350" r="160" fill="#ccaa82"/><path d="M80 1067V600Q300 450 520 600V1067Z" fill="#243137"/><text x="300" y="940" fill="#eee4c9" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="58">LAST HORIZON</text></svg>' }));
    await page.route('**/balance/avatar.svg', route => route.fulfill({ contentType: 'image/svg+xml', body:
        '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#6c3540"/><circle cx="60" cy="48" r="28" fill="#edb483"/><path d="M15 120V90Q60 55 105 90V120Z" fill="#201a23"/></svg>' }));
    await page.goto('/tests/e2e/fixtures/review-share.html');
});

for (const format of ['square', 'story'] as const) {
    for (const theme of ['dark', 'light'] as const) {
        test(`${format} ${theme}: native rating anchors the poster, review follows, and PNG stays within the grid`, async ({ page }, info) => {
            const results = await page.evaluate(async ({ base, format, theme }) => {
                const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
                const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
                const { getReviewVerdictOption } = await import('/utils/reviewVerdict.ts');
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
                    const plan = createLayoutPlan(ctx, review, format, verdict?.label || '');
                    const { poster, ratingTop, ratingBox, dividerY, authorTop, reviewTop, body, brandTop, infoX, infoWidth, reviewWidth } = plan;
                    let labelWidth = 0;
                    if (verdict) {
                        const badge = ratingBox as { size: number; tracking: number; text: string };
                        ctx.font = `900 ${badge.size}px "Manrope", "Inter", system-ui, sans-serif`;
                        const characters = Array.from(badge.text);
                        labelWidth = characters.reduce((sum, character) => sum + ctx.measureText(character).width, 0)
                            + (characters.length - 1) * badge.tracking;
                    }
                    const fill = [...ctx.getImageData(Math.round(infoX + 15), Math.round(ratingTop + ratingBox!.height / 2), 1, 1).data].slice(0, 3);
                    results.push({ rating, words, poster, ratingTop, ratingBox, dividerY, authorTop, reviewTop, body, brandTop, infoWidth, reviewWidth, fill, labelWidth,
                        accent: verdict?.accent, image: canvas.toDataURL() });
                }
                return results;
            }, { base, format, theme });
            for (const result of results) {
                expect(result.ratingTop + result.ratingBox!.height).toBeCloseTo(result.poster.y + result.poster.height, 5);
                expect(result.dividerY - result.poster.y - result.poster.height).toBeCloseTo(24, 5);
                expect(result.authorTop - result.dividerY).toBeCloseTo(format === 'story' ? 28 : 24, 5);
                expect(result.reviewTop).toBeGreaterThan(result.authorTop);
                expect(result.body.size).toBeGreaterThanOrEqual(format === 'story' ? 36 : 34);
                expect(result.reviewTop + result.body.height).toBeLessThan(result.brandTop - 32);
                expect(result.words.some(word => word.text === '@filmfan' && word.top > result.dividerY)).toBe(true);
                const date = result.words.find(word => word.text === '· 7 Oct 2023')!;
                const handle = result.words.find(word => word.text === '@filmfan')!;
                expect(date.x).toBeGreaterThan(handle.right);
                expect(Math.abs(date.bottom - handle.bottom)).toBeLessThan(8);
                expect(date.bottom).toBeLessThan(result.reviewTop);
                expect(result.words.some(word => word.text === 'SOCIAL CINEMA')).toBe(false);
                if (result.rating !== 4.5) {
                    expect(result.ratingBox!.width).toBeLessThanOrEqual(result.infoWidth);
                    // No blank tail: just the native accent rail and label padding.
                    expect(result.ratingBox!.width - result.labelWidth).toBeGreaterThanOrEqual(56);
                    expect(result.ratingBox!.width - result.labelWidth).toBeLessThan(57);
                    expect(result.ratingBox!.height).toBeGreaterThanOrEqual(80);
                    expect(result.fill).toEqual(result.accent!.match(/[\da-f]{2}/gi)!.map(hex => parseInt(hex, 16)));
                }
                for (const word of result.words) {
                    expect(word.x, word.text).toBeGreaterThanOrEqual(0);
                    expect(word.right, word.text).toBeLessThanOrEqual(1080);
                    expect(word.top, word.text).toBeGreaterThanOrEqual(0);
                    expect(word.bottom, word.text).toBeLessThanOrEqual(format === 'story' ? 1920 : 1080);
                }
                if (format === 'story') {
                    expect(result.poster.width / 264).toBeGreaterThanOrEqual(1.2);
                    expect(result.poster.width / 264).toBeLessThanOrEqual(1.31);
                    expect(result.poster.y).toBeGreaterThan(250);
                    expect(result.reviewWidth / 1080).toBeGreaterThanOrEqual(0.84);
                    expect(result.reviewWidth / 1080).toBeLessThanOrEqual(0.88);
                    // The old short Story left over 800px below the review.
                    expect(result.brandTop - result.reviewTop - result.body.height).toBeLessThan(320);
                } else {
                    expect(result.poster.width / 252).toBeGreaterThanOrEqual(1.08);
                    expect(result.poster.width / 252).toBeLessThanOrEqual(1.12);
                    expect(result.brandTop - result.reviewTop - result.body.height).toBeLessThan(150);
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
    expect(plans[0].size).toBeGreaterThan(42);
    const extreme = plans.at(-1)!;
    expect(extreme.truncated).toBe(true);
    expect(extreme.size).toBe(36);
    expect(extreme.readMoreTop).toBeGreaterThan(extreme.reviewBottom);
    expect(extreme.readMoreTop + 40).toBeLessThan(extreme.brandTop);
    expect(extreme.text.replace(/\s+/g, ' ').startsWith(extreme.lines.join(' ').replace(/…$/, ''))).toBe(true);
});
