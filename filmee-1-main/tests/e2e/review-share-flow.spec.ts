import { expect, test } from '@playwright/test';

for (const format of ['portrait', 'story'] as const) {
    test(`${format} preserves text and widens only after clearing the poster`, async ({ page }) => {
        await page.route('https://**/*', route => route.abort());
        await page.goto('/tests/e2e/fixtures/review-share.html');
        const cases = await page.evaluate(async format => {
            const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
            const { loadShareFonts } = await import('/utils/reviewShareCard.ts');
            await loadShareFonts();
            const canvas = document.createElement('canvas');
            canvas.width = 1080;
            canvas.height = format === 'portrait' ? 1350 : 1920;
            const ctx = canvas.getContext('2d')!;
            const sentence = 'It stayed with me long after the lights came up. ';
            return [sentence.repeat(15), 'हर बार वही जादू। 👩🏽‍🚀\nਦਿਲ ਨੂੰ ਛੂਹ ਗਈ।\n\n' + sentence.repeat(12),
                'https://example.org/' + 'verylong'.repeat(44) + ' ' + sentence.repeat(6)].map((text, i) => {
                if (format === 'story') text += sentence.repeat(6);
                const review = { movieTitle: i ? 'The City That Came Back to Life After Midnight' : 'Interstellar',
                    userUsername: 'cinema', rating: i ? 3.5 : 2, ratingMode: i ? 'stars' : 'reaction', text };
                const plan = createLayoutPlan(ctx, review, format, i ? '' : 'One-time watch', false, i ? 0.72 : 2 / 3);
                const { poster, token, body, reviewTop, infoX } = plan;
                ctx.font = body.font;
                const lines = body.lines.map(line => {
                    const ink = ctx.measureText(line.text);
                    const x = infoX - line.shift;
                    return { x, top: reviewTop + line.baseline - ink.actualBoundingBoxAscent,
                        bottom: reviewTop + line.baseline + ink.actualBoundingBoxDescent,
                        right: x + ink.actualBoundingBoxRight, text: line.text };
                });
                return { text, lines, infoX, margin: token.margin, posterBottom: poster.y + poster.height, height: canvas.height };
            });
        }, format);
        for (const item of cases) {
            const clean = (s: string) => s.replace(/\s/g, '');
            expect(clean(item.lines.map(line => line.text).join(''))).toBe(clean(item.text));
            const first = item.lines.findIndex(line => Math.abs(line.x - item.margin) < 0.01);
            expect(first).toBeGreaterThan(0);
            for (const [index, line] of item.lines.entries()) {
                expect(line.x).toBeCloseTo(index < first ? item.infoX : item.margin);
                if (index >= first) expect(line.top).toBeGreaterThan(item.posterBottom + 8);
                expect(line.right).toBeLessThanOrEqual(1080 - item.margin);
                expect(line.bottom).toBeLessThanOrEqual(item.height - item.margin);
            }
        }
    });
}

test('standalone long reviews keep the exact preview bytes in both tall downloads', async ({ page }, info) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { value: true });
        Object.defineProperty(navigator, 'share', { value: undefined });
    });
    await page.route('https://**/*', route => route.abort());
    await page.route('**/api/tmdb*', route => route.request().url().includes('image=')
        ? route.fulfill({ path: 'tests/fixtures/box-office/jailer-poster.jpg', contentType: 'image/jpeg' })
        : route.fulfill({ json: { posters: [], backdrops: [] } }));
    await page.goto('/tests/e2e/fixtures/review-share.html?hundredWords&artwork');
    const start = await page.evaluate(() => performance.now());
    await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
    for (const [name, height] of [['Story', 1920], ['Portrait', 1350]] as const) {
        const then = name === 'Story' ? start : await page.evaluate(() => performance.now());
        if (name === 'Portrait') await page.getByRole('radio', { name: /^Portrait/ }).click();
        const preview = page.getByRole('region', { name: name + ' share card preview' }).locator('img');
        await expect(preview).toBeVisible();
        await expect(page.getByRole('radio', { name: /^Square/ })).toBeDisabled();
        const result = await preview.evaluate(async (img: HTMLImageElement) => {
            await img.decode();
            const now = performance.now();
            const bytes = await (await fetch(img.src)).arrayBuffer();
            return { now, height: img.naturalHeight, hash: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))) };
        });
        console.log(info.project.name, name, 'preview ms', Math.round(result.now - then));
        expect(result.height).toBe(height);
        const pending = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Save review image' }).click();
        const { readFile } = await import('node:fs/promises');
        const { createHash } = await import('node:crypto');
        const bytes = await readFile((await (await pending).path())!);
        expect([...createHash('sha256').update(bytes).digest()]).toEqual(result.hash);
    }
});

test('two or more narrow trailing rows always expand, even if they collapse into one wide row', async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.goto('/tests/e2e/fixtures/review-share.html');
    const outcomes = await page.evaluate(async () => {
        const { fitPosterReview, fit, FONT } = await import('/utils/reviewShareEditorial.ts');
        const { loadShareFonts } = await import('/utils/reviewShareCard.ts');
        await loadShareFonts();
        const ctx = document.createElement('canvas').getContext('2d')!;
        ctx.font = '450 40px ' + FONT;
        const width = ctx.measureText('Cinema').width + 16;
        const flow = { clearAt: 45, extraWidth: width };
        return ['Cinema Cinema', 'Cinema Cinema Cinema Cinema', 'One\nTwo\nThree',
            'Cinema Cinema Cinema Cinema Cinema Cinema', 'One\nTwo\nThree\nFour', 'Cinema Cinema Cinema Cinema']
            .map((tail, i) => {
                const text = 'Start\n' + tail;
                const room = i === 5 ? 180 : 800;
                const candidate = fit(ctx, text, width, room, 450, 40, 40, 1.4, flow);
                const chosen = fitPosterReview(ctx, text, width, room, 30, 40, 1.4, flow);
                return {
                    count: candidate.lines.filter(line => line.shift).length,
                    wide: chosen.lines.some(line => line.shift), size: chosen.size,
                    complete: chosen.lines.map(line => line.text).join(' ') === text.replaceAll('\n', ' '),
                };
            });
    });
    expect(outcomes.map(item => item.count)).toEqual([1, 2, 3, 3, 4, 2]);
    expect(outcomes.map(item => item.wide)).toEqual([true, true, true, true, true, true]);
    expect(outcomes.every(item => item.complete && item.size === 40)).toBe(true);
});

test('Portrait counts narrow lines before widening and protects the visible bottom edge', async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.goto('/tests/e2e/fixtures/review-share.html');
    const results = await page.evaluate(async () => {
        const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
        const { fitPosterReview, FONT } = await import('/utils/reviewShareEditorial.ts');
        const { loadShareFonts } = await import('/utils/reviewShareCard.ts');
        await loadShareFonts();
        const canvas = document.createElement('canvas');
        canvas.width = 1080;
        canvas.height = 1350;
        const ctx = canvas.getContext('2d')!;
        ctx.font = '450 36px ' + FONT;
        const width = ctx.measureText('Cinema').width + 16;
        const tails = ['Cinema', 'Cinema Cinema', 'Cinema Cinema Cinema', 'One\nTwo'].map(tail => {
            const body = fitPosterReview(ctx, 'Start\n' + tail, width, 500, 24, 36, 1.4,
                { clearAt: 44, extraWidth: width });
            return body.lines.map(line => Boolean(line.shift));
        });
        const safety = [8, 15, 19, 22, 25, 30, 33, 40, 50, 100].map(count => {
            const text = 'A quiet night, a long journey and a final goodbye. '.repeat(count) + 'Why? 🥲';
            const review = { movieTitle: 'The last train', userUsername: 'sam', movieYear: 2026, text, rating: 3.5, ratingMode: 'stars' };
            const plan = createLayoutPlan(ctx, review, 'portrait', '', false, 2 / 3);
            if (!plan) return null;
            ctx.font = plan.body.font;
            const lines = plan.body.lines;
            const bottom = Math.max(...lines.map(line => plan.reviewTop + line.baseline + ctx.measureText(line.text).actualBoundingBoxDescent));
            return { space: canvas.height - bottom, size: plan.body.size,
                complete: lines.map(line => line.text).join('').replace(/\s/g, '') === text.replace(/\s/g, '') };
        });
        return { tails, safety };
    });
    expect(results.tails).toEqual([[false, false], [false, true], [false, true, true], [false, true, true]]);
    expect(results.safety[0]).not.toBeNull();
    expect(results.safety.at(-1)).toBeNull();
    for (const row of results.safety) if (row) {
        expect(row.complete).toBe(true);
        expect(row.size).toBeGreaterThanOrEqual(24);
        expect(row.space).toBeGreaterThanOrEqual(64);
    }
});

test('Portrait softens saturated red and lime without muting teal and copper', async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.goto('/tests/e2e/fixtures/review-share.html');
    const values = await page.evaluate(async () => {
        const { portraitPalette } = await import('/utils/portraitLighting.ts');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d')!;
        const result = [];
        for (const color of ['#e90b09', '#bcdd19', '#008f91', '#b46a39', '#ffffff']) {
            ctx.fillStyle = color;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            const image = new Image();
            image.src = canvas.toDataURL();
            await image.decode();
            const palette = portraitPalette(image, color);
            result.push([palette.lavender, palette === portraitPalette(image, color)]);
        }
        return result;
    });
    for (const [level, cached] of values.slice(0, 2)) {
        expect(level).toBeLessThan(0.65);
        expect(level).toBeGreaterThan(0.34);
        expect(cached).toBe(true);
    }
    for (const [level] of values.slice(2)) expect(level).toBeGreaterThan(0.85);
});

test('review spacing keeps conclusions together and centres Story within safe margins', async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.goto('/tests/e2e/fixtures/review-share.html');
    const cards = await page.evaluate(async () => {
        const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
        const { loadShareFonts } = await import('/utils/reviewShareCard.ts');
        await loadShareFonts();
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d')!;
        const text = 'PEAK IS THE WORD WHICH IS EVEN UNDERSTATEMENT FOR KING! SRK’s Performance, Action and Princess Suhana at their top of their game. Abhishek is the highlight villian, though Anil sir and other were good too. 100% Recommended.';
        return ['story', 'portrait', 'landscape', 'square'].map(format => {
            canvas.width = format === 'landscape' ? 2400 : 1080;
            canvas.height = { story: 1920, portrait: 1350, landscape: 1800, square: 1080 }[format]!;
            const layout = (text: string) => createLayoutPlan(ctx, { movieTitle: 'King', movieYear: 2026,
                userUsername: 'iamharryghai', ratingMode: 'stars', rating: 5, text }, format, '', false, 2 / 3);
            const plan = layout(text);
            const { poster, brandMarkTop, body, reviewTop, token } = plan;
            return { format, top: brandMarkTop, gap: poster.y - brandMarkTop - token.brandSize,
                width: poster.width, size: body.size, text, lines: body.lines.map(line => line.text),
                bottom: plan.height - Math.max(poster.y + poster.height, reviewTop + body.height),
                explicit: layout('A last word.\nRecommended.').body.lines.at(-1).text };
        });
    });
    for (const card of cards) {
        expect(card.lines.join(' ')).toBe(card.text);
        expect(card.lines.at(-1)).toContain('100% Recommended.');
        expect(card.explicit).toBe('Recommended.');
        if (card.format === 'story') {
            expect(card.width).toBeGreaterThan(414);
            expect(card.size).toBeGreaterThan(46);
            expect(card.gap).toBeGreaterThanOrEqual(60);
            expect(card.gap).toBeLessThanOrEqual(100);
            expect(Math.abs(card.top - card.bottom)).toBeLessThan(2);
        }
    }
});
