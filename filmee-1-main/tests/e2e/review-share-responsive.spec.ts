import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.route('https://**/*', route => route.abort());
    await page.goto('/tests/e2e/fixtures/review-share.html');
});

test('automatic format uses measured composition as well as word count', async ({ page }) => {
    const formats = await page.evaluate(async () => {
        const { getAutomaticReviewShareFormat } = await import('/utils/reviewShareCard.ts');
        const base = {
            id: 'qa', movieId: 'qa', movieTitle: 'A Film', moviePoster: '', movieYear: 2026,
            userId: 'qa', userDisplayName: 'Film fan', userUsername: 'filmfan', rating: 3,
            createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
        };
        const short = 'Every frame feels alive and the ending lands beautifully.';
        const long = Array.from({ length: 101 }, (_, index) => `word${index}`).join(' ');
        const paragraphHeavy = Array.from({ length: 30 }, (_, index) => `Moment ${index + 1}`).join('\n');
        return {
            short: await getAutomaticReviewShareFormat({ ...base, text: short }),
            long: await getAutomaticReviewShareFormat({ ...base, text: long }),
            paragraphHeavy: await getAutomaticReviewShareFormat({ ...base, text: paragraphHeavy }),
        };
    });
    expect(formats).toEqual({ short: 'square', long: 'story', paragraphHeavy: 'story' });
});

test('extreme Story reviews keep the minimum font, end on a word, and show the FILMEE continuation', async ({ page }) => {
    const result = await page.evaluate(async () => {
        const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
        const source = Array.from({ length: 600 }, (_, index) => `word${index + 1}`).join(' ');
        const review = {
            id: 'qa', movieId: 'qa', movieTitle: 'An Extremely Long Review', moviePoster: '', movieYear: 2026,
            userId: 'qa', userDisplayName: 'Film fan', userUsername: 'filmfan', rating: 3,
            text: source, createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
        };
        const body: { text: string; size: number }[] = [];
        const labels: string[] = [];
        let continuation: { size: number; color: string } | null = null;
        const original = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...args) {
            const size = Number(this.font.match(/([\d.]+)px/)?.[1] || 0);
            if (this.font.startsWith('450 ') && text !== 'Movie • 2026') body.push({ text, size });
            if (text === 'Read full review on FILMEE') { labels.push(text); continuation = { size, color: String(this.fillStyle) }; }
            return original.call(this, text, x, y, ...args);
        };
        let blob: Blob;
        try { blob = await createReviewShareImage({ review, format: 'story', url: location.origin }); }
        finally { CanvasRenderingContext2D.prototype.fillText = original; }
        const bitmap = await createImageBitmap(blob);
        const dimensions = [bitmap.width, bitmap.height]; bitmap.close();
        return { source, rendered: body.map(line => line.text).join(' '), sizes: body.map(line => line.size), labels, dimensions, continuation };
    });
    expect(result.dimensions).toEqual([1080, 1920]);
    expect(result.labels).toEqual(['Read full review on FILMEE']);
    expect(result.continuation!.size).toBeLessThan(30);
    expect(result.continuation!.color).toBe('#9b88bd');
    expect(result.sizes.every(size => size >= 36)).toBe(true);
    const withoutEllipsis = result.rendered.replace(/…$/, '');
    expect(result.source.startsWith(withoutEllipsis)).toBe(true);
    expect(result.rendered).toMatch(/word\d+…$/);
});

test('a dense 100-word review selects Story when the larger Square poster leaves too little room', async ({ page }, info) => {
    const result = await page.evaluate(async () => {
        const { getAutomaticReviewShareFormat, createReviewShareImage } = await import('/utils/reviewShareCard.ts');
        const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
        const text = 'Every frame feels alive and the ending lands beautifully today. '.repeat(10).trim();
        const review = {
            id: 'hundred', movieId: 'fixture', movieTitle: 'The Last Horizon', moviePoster: '', movieYear: 2026,
            userId: 'qa', userDisplayName: 'Film fan', userUsername: 'filmfan', rating: 3,
            text, createdAt: '2023-10-07T12:00:00Z', likes: 0, comments: 0, reposts: 0,
        };
        const format = await getAutomaticReviewShareFormat(review);
        const overflow = await getAutomaticReviewShareFormat({ ...review, text: text + ' Wonderful.' });
        const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1080;
        const plan = createLayoutPlan(canvas.getContext('2d')!, review, 'square', 'Recommended');
        const blob = await createReviewShareImage({ review, format: 'story', url: location.origin });
        const bitmap = await createImageBitmap(blob);
        const dimensions = [bitmap.width, bitmap.height]; canvas.getContext('2d')!.drawImage(bitmap, 0, 0); bitmap.close();
        return { format, overflow, wordCount: text.split(/\s+/).length, text, lines: plan.body.lines,
            minimumSize: plan.body.size, complete: plan.complete, truncated: plan.truncated,
            reviewBottom: plan.reviewTop + plan.body.height, brandTop: plan.brandTop, dimensions, image: canvas.toDataURL() };
    });
    expect(result.wordCount).toBe(100);
    expect(result.format).toBe('story');
    expect(result.overflow).toBe('story');
    expect(result.dimensions).toEqual([1080, 1920]);
    expect(result.complete).toBe(false);
    expect(result.truncated).toBe(true);
    expect(result.minimumSize).toBeGreaterThanOrEqual(34);
    expect(result.text.replace(/\s/g, '').startsWith(result.lines.join(' ').replace(/…$/, '').replace(/\s/g, ''))).toBe(true);
    expect(result.reviewBottom).toBeLessThan(result.brandTop);
    const { writeFile } = await import('node:fs/promises');
    await writeFile(info.outputPath('story-100-words.png'), Buffer.from(result.image.split(',')[1], 'base64'));
});

test('the share sheet selects Story and downloads its actual 100-word PNG', async ({ page }) => {
    await page.route('**/api/tmdb*', route => route.fulfill({ json: { posters: [], backdrops: [] } }));
    await page.goto('/tests/e2e/fixtures/review-share.html?hundredWords=1');
    await page.getByRole('button', { name: 'Share review 1', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Square' })).toBeDisabled();
    await expect(page.getByRole('radio', { name: /^Story\b/ })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('region', { name: 'Story share card preview' }).locator('img')).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save review image', exact: true }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('filmee-inception-story.png');
    const { readFile } = await import('node:fs/promises');
    const png = await readFile((await file.path())!);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
});
