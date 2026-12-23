import { expect, test } from '@playwright/test';

const review = {
    id: 'visual-qa', movieId: 'visual-qa', movieTitle: 'The Shape of Tomorrow', movieYear: 2026,
    userId: 'reviewer', userDisplayName: 'Alex Morgan', userUsername: 'alexmorgan', rating: 4,
    text: 'The quieter scenes make the finale feel earned. Every detail serves the story.',
    createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
};

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    // This fixture intentionally has no artwork; distinguish that from a
    // metadata outage, which must now block an incomplete export.
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { posters: [], backdrops: [] } }));
    for (const [name, color] of [['green', '#356d51'], ['blue', '#4b659d']] as const) {
        await page.route(`**/__card-visual/${name}.svg`, route => route.fulfill({ contentType: 'image/svg+xml', body:
            `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="${color}"/></svg>` }));
    }
    await page.goto('/tests/e2e/fixtures/review-share.html');
});

test('all four ratios keep the reference hierarchy and text, with poster tint on every format', async ({ page }) => {
    const cards = await page.evaluate(async review => {
        const { createReviewShareImage, REVIEW_SHARE_FORMATS } = await import('/utils/reviewShareCard.ts');
        const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
        const results = [];
        for (const format of ['square', 'portrait', 'story', 'landscape'] as const) {
            for (const poster of ['green', 'blue'] as const) {
                const input = { ...review, moviePoster: `/__card-visual/${poster}.svg` };
                const lines: string[] = [];
                const original = CanvasRenderingContext2D.prototype.fillText;
                CanvasRenderingContext2D.prototype.fillText = function(value, x, y, ...args) {
                    if (this.font.startsWith('450 ') && !value.startsWith('Movie •')) lines.push(value);
                    return original.call(this, value, x, y, ...args);
                };
                let blob: Blob;
                try { blob = await createReviewShareImage({ review: input, format, url: location.origin, theme: 'light' }); }
                finally { CanvasRenderingContext2D.prototype.fillText = original; }
                const bitmap = await createImageBitmap(blob);
                const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
                const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); bitmap.close();
                const plan = createLayoutPlan(ctx, input, format, 'This is cinema');
                const scale = plan.scale || 1;
                const pixel = (x: number, y: number) => [...ctx.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data].slice(0, 3);
                results.push({ format, poster, dimensions: [canvas.width, canvas.height], expected: [REVIEW_SHARE_FORMATS[format].width, REVIEW_SHARE_FORMATS[format].height],
                    heading: format !== 'story' ? pixel(155, 105) : pixel(canvas.width * 0.88, plan.poster.y + plan.poster.height * 0.25),
                    reviewBackground: pixel(8, plan.reviewTop + 20),
                    divider: pixel(plan.width * 0.5, plan.dividerY),
                    body: lines.join('').replace(/\s/g, ''),
                    source: review.text.replace(/\s/g, ''),
                    titleSize: plan.title.size, bodySize: plan.body.size, posterX: plan.poster.x, posterWidth: plan.poster.width,
                    ratingX: plan.ratingX, ratingWidth: plan.ratingBox?.width, titleWidth: plan.titleWidth, dividerY: plan.dividerY,
                    reviewTop: plan.reviewTop, avatarTop: plan.authorTop, markTop: plan.brandMarkTop,
                    markBottom: plan.brandMarkTop + plan.token.brandSize, posterTop: plan.poster.y,
                    titleBottom: plan.titleTop + plan.title.height, metadataTop: plan.metadataTop,
                    metadataX: plan.metadataX, infoX: plan.infoX, infoWidth: plan.infoWidth,
                    metadataBottom: plan.metadataTop + plan.token.metadataSize, ratingTop: plan.ratingTop,
                    width: canvas.width });
            }
        }
        return results;
    }, review);
    for (const card of cards) {
        expect(card.dimensions).toEqual(card.expected);
        expect(card.body).toBe(card.source);
        expect(card.titleSize).toBeGreaterThan(card.bodySize);
        expect(card.bodySize).toBeGreaterThanOrEqual(card.format === 'square' ? 34 : 36);
        expect(card.markTop).toBeGreaterThanOrEqual(48);
        expect(card.markBottom).toBeLessThan(card.posterTop);
        const editorial = card.format !== 'story';
        if (editorial) {
            expect(card.metadataX).toBe(card.infoX);
            expect(card.ratingX).toBe(card.infoX);
            expect(card.metadataTop).toBeGreaterThan(card.titleBottom);
            expect(card.ratingTop).toBeGreaterThan(card.metadataBottom);
            expect(Math.max(...card.reviewBackground)).toBeLessThan(100);
            expect(Math.min(...card.divider)).toBeGreaterThan(50);
        } else {
            expect(card.metadataTop - card.titleBottom).toBe(22);
            expect(card.ratingTop - card.metadataBottom).toBe(24);
            expect(card.reviewBackground).toEqual([11, 11, 13]);
            expect(card.divider[2]).toBeGreaterThan(card.divider[0]);
            expect(card.divider[0]).toBeGreaterThan(card.divider[1]);
        }
        expect(card.dividerY).toBeLessThan(card.avatarTop);
        expect(card.avatarTop).toBeLessThan(card.reviewTop);
        expect(card.heading.every(channel => channel < 92)).toBe(true);
        if (card.format === 'story') {
            expect(card.posterX + card.posterWidth / 2).toBeCloseTo(card.width / 2, 5);
            expect(card.ratingX + card.ratingWidth! / 2).toBeCloseTo(card.width / 2, 5);
        }
    }
    for (const format of ['square', 'portrait', 'story', 'landscape']) {
        const green = cards.find(card => card.format === format && card.poster === 'green')!.heading;
        const blue = cards.find(card => card.format === format && card.poster === 'blue')!.heading;
        expect(green[1]).toBeGreaterThan(green[0]);
        expect(blue[2]).toBeGreaterThan(blue[0]);
        expect(green).not.toEqual(blue);
    }
});

test('glow choice is cached and unsuitable or absent posters use charcoal', async ({ page }) => {
    const result = await page.evaluate(async review => {
        const { getPosterGlow } = await import('/utils/posterGlow.ts');
        const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
        const image = new Image(); image.src = '/__card-visual/green.svg'; await image.decode();
        let reads = 0;
        const original = CanvasRenderingContext2D.prototype.getImageData;
        CanvasRenderingContext2D.prototype.getImageData = function(...args) { reads++; return original.apply(this, args); };
        let first, second, unsuitable;
        try {
            first = getPosterGlow(image, 'cache-qa-green');
            second = getPosterGlow(image, 'cache-qa-green');
            const white = new Image(); white.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="white"/></svg>';
            await white.decode(); unsuitable = getPosterGlow(white, 'cache-qa-white');
        } finally { CanvasRenderingContext2D.prototype.getImageData = original; }
        const blob = await createReviewShareImage({ review: { ...review, moviePoster: '' }, format: 'square', url: location.origin });
        const bitmap = await createImageBitmap(blob);
        const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); bitmap.close();
        return { first, second, unsuitable, reads, missing: [...ctx.getImageData(900, 200, 1, 1).data].slice(0, 3) };
    }, review);
    expect(result.first).toBeTruthy(); expect(result.second).toBe(result.first);
    expect(result.reads).toBe(2); // One read per distinct poster key.
    expect(result.unsuitable).toBeNull();
    expect(Math.max(...result.missing)).toBeLessThan(50);
    expect(Math.max(...result.missing) - Math.min(...result.missing)).toBeLessThan(10);
});

test('oversized reviews cannot export a partial PNG in any format', async ({ page }) => {
    const results = await page.evaluate(async review => {
        const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
        const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
        const title = 'An Extraordinary Journey Through the Endless Mountains and the Last Forgotten City of Dreams';
        const long = Array.from({ length: 480 }, (_, index) => `word${index + 1}`).join(' ');
        const cards = [];
        for (const format of ['square', 'portrait', 'story', 'landscape'] as const) {
            const canvas = document.createElement('canvas');
            canvas.width = format === 'landscape' ? 2400 : 1080;
            canvas.height = format === 'square' ? 1080 : format === 'portrait' ? 1350 : format === 'story' ? 1920 : 1800;
            const input = { ...review, movieTitle: title, moviePoster: '', text: long };
            const plan = createLayoutPlan(canvas.getContext('2d')!, input, format, 'This is cinema');
            if (plan) throw Error('Oversized text must not be clipped');
            try { await createReviewShareImage({ review: input, format, url: location.origin }); }
            catch (error) { if (error instanceof RangeError) cards.push(format); }
        }
        return cards;
    }, review);
    expect(results).toEqual(['square', 'portrait', 'story', 'landscape']);
});

test('a mobile viewport downloads every selected PNG at full export resolution', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
    const { readFile } = await import('node:fs/promises');
    for (const [format, size] of [['Square', [1080, 1080]], ['Portrait', [1080, 1350]], ['Story', [1080, 1920]], ['Landscape', [2400, 1800]]] as const) {
        await page.getByRole('radio', { name: new RegExp(`^${format}\\b`) }).click();
        await expect(page.getByRole('region', { name: `${format} share card preview` }).locator('img')).toBeVisible();
        const download = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Save review image', exact: true }).click();
        const file = await download;
        const png = await readFile((await file.path())!);
        expect(file.suggestedFilename()).toBe(`filmee-inception-${format.toLowerCase()}.png`);
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual(size);
    }
});

test('Portrait keeps a full paragraph below the illuminated poster and exports opaque pixels', async ({ page }) => {
    const result = await page.evaluate(async base => {
        const { createReviewShareImage, loadShareFonts } = await import('/utils/reviewShareCard.ts');
        const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
        await loadShareFonts();
        const input = { ...base, movieTitle: 'A Journey Through the Valley', moviePoster: '/__card-visual/green.svg',
            text: 'One\nTwo\nThree\nFour\n\nThe journey continues.\nOne last scene. 🎞️' };
        const bitmap = await createImageBitmap(await createReviewShareImage({ review: input, format: 'portrait', url: '' }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const plan = createLayoutPlan(ctx, input, 'portrait', 'This is cinema');
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let opaque = true;
        for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) opaque = false;
        return { opaque, dimensions: [canvas.width, canvas.height], poster: plan.poster, reviewTop: plan.reviewTop,
            lines: plan.body.lines.map(line => ({ text: line.text, x: plan.infoX - (line.shift || 0), baseline: line.baseline })) };
    }, review);
    expect(result.dimensions).toEqual([1080, 1350]);
    expect(result.opaque).toBe(true);
    expect(result.poster).toMatchObject({ x: 48, width: 426, height: 639 });
    expect(result.lines.map(line => line.x)).toEqual([516, 516, 516, 516, 48, 48]);
    expect(result.lines[4].baseline + result.reviewTop).toBeGreaterThan(result.poster.y + result.poster.height + 30);
    expect(result.lines[5].text).toBe('One last scene. 🎞️');
});
