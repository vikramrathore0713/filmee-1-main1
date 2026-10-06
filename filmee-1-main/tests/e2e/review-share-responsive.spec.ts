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
        const long = Array.from({ length: 80 }, (_, index) => `word${index}`).join(' ');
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
        const original = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...args) {
            const size = Number(this.font.match(/([\d.]+)px/)?.[1] || 0);
            if (this.font.startsWith('450 ') && text !== 'Movie • 2026') body.push({ text, size });
            if (text === 'Read full review on FILMEE') labels.push(text);
            return original.call(this, text, x, y, ...args);
        };
        let blob: Blob;
        try { blob = await createReviewShareImage({ review, format: 'story', url: location.origin }); }
        finally { CanvasRenderingContext2D.prototype.fillText = original; }
        const bitmap = await createImageBitmap(blob);
        const dimensions = [bitmap.width, bitmap.height]; bitmap.close();
        return { source, rendered: body.map(line => line.text).join(' '), sizes: body.map(line => line.size), labels, dimensions };
    });
    expect(result.dimensions).toEqual([1080, 1920]);
    expect(result.labels).toEqual(['Read full review on FILMEE']);
    expect(result.sizes.every(size => size >= 36)).toBe(true);
    const withoutEllipsis = result.rendered.replace(/…$/, '');
    expect(result.source.startsWith(withoutEllipsis)).toBe(true);
    expect(result.rendered).toMatch(/word\d+…$/);
});
