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
