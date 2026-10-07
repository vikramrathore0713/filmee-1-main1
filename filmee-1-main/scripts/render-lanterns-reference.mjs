import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const posterPath = process.argv[2];
const avatarPath = process.argv[3];
const outputDir = path.resolve(process.argv[4] || 'review-share-examples/lanterns-reference');
if (!posterPath || !avatarPath) {
    throw new Error('Usage: node scripts/render-lanterns-reference.mjs <poster.jpg> <avatar.jpg> [output-directory]');
}

await mkdir(outputDir, { recursive: true });
const [poster, avatar] = await Promise.all([readFile(posterPath), readFile(avatarPath)]);
const formats = ['square', 'portrait', 'story', 'landscape'];
const review = {
    id: 'lanterns-reference', movieId: 'lanterns-reference', movieTitle: 'Lanterns',
    moviePoster: '/__lanterns-reference/poster.jpg', movieYear: 2026, mediaType: 'tv',
    userId: 'lanterns-reviewer', userDisplayName: 'iAKDash', userUsername: 'iAKDash',
    userAvatar: '/__lanterns-reference/avatar.jpg', rating: 4, ratingMode: 'reaction',
    text: "Lanterns works because it trusts grounded storytelling over spectacle. That restraint is DC’s real edge, and it’s what Marvel keeps trying to capture.\n\nCan’t wait for the last episode.",
    createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
};

const browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
        ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
        : {}),
});

try {
    const page = await browser.newPage();
    await page.route('**/__lanterns-reference/poster.jpg', route => route.fulfill({ contentType: 'image/jpeg', body: poster }));
    await page.route('**/__lanterns-reference/avatar.jpg', route => route.fulfill({ contentType: 'image/jpeg', body: avatar }));
    await page.goto(process.env.REVIEW_SHARE_QA_URL || 'http://127.0.0.1:3000/tests/e2e/fixtures/review-share.html');
    const glow = await page.evaluate(async () => {
        const { getPosterGlow } = await import('/utils/posterGlow.ts');
        const image = new Image(); image.src = '/__lanterns-reference/poster.jpg'; await image.decode();
        return getPosterGlow(image, 'lanterns-reference');
    });
    console.log(`poster glow: ${glow || 'plain near-black'}`);

    for (const format of formats) {
        const result = await page.evaluate(async ({ review, format }) => {
            const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
            const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
            const blob = await createReviewShareImage({ review, format, url: location.origin });
            const bitmap = await createImageBitmap(blob);
            const canvas = document.createElement('canvas');
            canvas.width = bitmap.width; canvas.height = bitmap.height;
            const context = canvas.getContext('2d');
            context.drawImage(bitmap, 0, 0); bitmap.close();
            const plan = createLayoutPlan(context, review, format, 'This is cinema');
            const data = await new Promise(resolve => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result).split(',')[1]);
                reader.readAsDataURL(blob);
            });
            return {
                data,
                metrics: {
                    poster: plan.poster,
                    titleSize: plan.title.size,
                    titleTop: plan.titleTop,
                    metadataTop: plan.metadataTop,
                    ratingTop: plan.ratingTop,
                    dividerY: plan.dividerY,
                    authorTop: plan.authorTop,
                    reviewTop: plan.reviewTop,
                    bodySize: plan.body.size,
                    bodyLineHeight: plan.body.lineHeight,
                    bodyHeight: plan.body.height,
                    maxReviewHeight: plan.maxReviewHeight,
                },
            };
        }, { review, format });
        await writeFile(path.join(outputDir, `lanterns-${format}.png`), Buffer.from(result.data, 'base64'));
        console.log(`${format}: ${JSON.stringify(result.metrics)}`);
    }

    const cards = await Promise.all(formats.map(async format => {
        const data = await readFile(path.join(outputDir, `lanterns-${format}.png`));
        const label = format === 'square' ? '1:1' : format === 'portrait' ? '4:5' : format === 'story' ? '9:16' : '16:9';
        return `<figure><figcaption>${label}</figcaption><img src="data:image/png;base64,${data.toString('base64')}"></figure>`;
    }));
    await page.setViewportSize({ width: 1530, height: 900 });
    await page.setContent(`<style>body{margin:0;padding:28px;background:#222127;color:#e9e5ed;font:600 21px Arial;display:grid;grid-template-columns:repeat(4,1fr);gap:22px}figure{margin:0}figcaption{margin-bottom:10px}img{display:block;width:100%;height:auto;box-shadow:0 14px 50px #0008}</style>${cards.join('')}`);
    await page.evaluate(() => Promise.all(Array.from(document.images, image => image.decode())));
    await page.screenshot({ path: path.join(outputDir, 'lanterns-overview.png'), fullPage: true });
} finally {
    await browser.close();
}
