import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// QA only: extract the existing poster/avatar pixels from the supplied exports.
// The application still loads each review's original poster and profile photo.
const inputDirectory = process.argv[2];
if (!inputDirectory) throw new Error('Usage: node scripts/render-review-header-regressions.mjs <supplied-exports-directory> [output-directory]');
const outputDirectory = path.resolve(process.argv[3] || 'review-share-examples/alignment-contrast');
const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'filmee-header-artwork-'));
await mkdir(outputDirectory, { recursive: true });
const examples = [
    { key: 'drishyam', photo: 1, poster: '447x586+82+145', avatar: '74x74+80+806',
        title: 'Drishyam: The Conclusion', username: 'iamharryghai', rating: 3, mode: 'reaction',
        text: 'Brilliant direction, keeps you hooked, no boring moments. Vijay Salgaonkar is the OP ! Jaideep Ahlawat shines tremendously in his scenes, what a command on his screen presence.' },
    { key: 'dont-trouble', photo: 2, poster: '378x496+69+130', avatar: '60x60+68+689',
        title: 'Don’t Trouble the Trouble', username: 'iAKDash', rating: 2, mode: 'reaction',
        text: 'Apart from FaFa’s acting, nothing clicked for me. 🥲' },
    { key: 'lanterns', photo: 3, poster: '378x496+69+124', avatar: '60x60+68+683',
        title: 'Lanterns', username: 'iAKDash', rating: 4, mode: 'reaction', mediaType: 'tv',
        text: 'Lanterns works because it trusts grounded storytelling over spectacle. That restraint is DC’s real edge, and it’s what Marvel keeps trying to capture.\n\nCan’t wait for the last episode.' },
    { key: 'bethlehem', photo: 4, poster: '378x496+69+130', avatar: '60x60+68+689',
        title: 'Bethlehem Kudumba Unit', username: 'shaikashrat420', rating: 4, mode: 'reaction',
        text: 'Best rom com in the year 2026 🩷🫠 A must watch movie' },
    { key: 'digger', photo: 5, poster: '378x496+69+132', avatar: '60x60+68+691',
        title: 'Digger', username: 'iAKDash', rating: 2, mode: 'stars', text: 'Nope.' },
];
const formats = ['square', 'portrait', 'story', 'landscape'];
const browser = await chromium.launch({ headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
try {
    const page = await browser.newPage();
    for (const example of examples) {
        const screenshot = path.join(inputDirectory, `${example.photo}-Photo-${example.photo}.jpg`);
        for (const kind of ['poster', 'avatar']) {
            const cropped = path.join(temporaryDirectory, `${example.key}-${kind}.png`);
            execFileSync('magick', [screenshot, '-crop', example[kind], '+repage', cropped]);
            const body = await readFile(cropped);
            await page.route(`**/__header-example/${example.key}-${kind}.png`, route => route.fulfill({ contentType: 'image/png', body }));
        }
    }
    await page.goto(process.env.REVIEW_SHARE_QA_URL || 'http://127.0.0.1:3000/tests/e2e/fixtures/review-share.html');
    for (const example of examples) {
        for (const format of formats) {
            const review = {
                id: `header-${example.key}`, movieId: `header-${example.key}`, movieTitle: example.title,
                moviePoster: `/__header-example/${example.key}-poster.png`, movieYear: 2026,
                mediaType: example.mediaType || 'movie', userId: example.username,
                userDisplayName: example.username, userUsername: example.username,
                userAvatar: `/__header-example/${example.key}-avatar.png`,
                rating: example.rating, ratingMode: example.mode, text: example.text,
                createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
            };
            const result = await page.evaluate(async ({ review, format }) => {
                const { createReviewShareImage, REVIEW_SHARE_FORMATS } = await import('/utils/reviewShareCard.ts');
                const { createLayoutPlan } = await import('/utils/reviewShareLayout.ts');
                const { getReviewVerdictOption } = await import('/utils/reviewVerdict.ts');
                const blob = await createReviewShareImage({ review, format, url: location.origin });
                const canvas = document.createElement('canvas'); Object.assign(canvas, REVIEW_SHARE_FORMATS[format]);
                const label = review.ratingMode === 'stars' ? '' : getReviewVerdictOption(review.rating).label;
                const plan = createLayoutPlan(canvas.getContext('2d'), review, format, label);
                const data = await new Promise(resolve => {
                    const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(blob);
                });
                return { data, metrics: { titleSize: plan.title.size, titleLines: plan.title.lines,
                    headerCenterX: plan.headerCenterX, ratingCenterX: plan.ratingX + plan.ratingBox.width / 2,
                    poster: plan.poster, bodySize: plan.body.size, complete: plan.complete } };
            }, { review, format });
            // Full-size square examples are committed; other native ratios remain
            // available in the temporary QA directory and the overview sheets.
            const directory = format === 'square' ? outputDirectory : temporaryDirectory;
            await writeFile(path.join(directory, `${example.key}-${format}.png`), Buffer.from(result.data, 'base64'));
            console.log(`${example.key}/${format}: ${JSON.stringify(result.metrics)}`);
        }
    }
    async function sheet(name, files, columns, labels) {
        const figures = await Promise.all(files.map(async (file, index) => {
            const data = await readFile(file);
            return `<figure><figcaption>${labels[index]}</figcaption><img src="data:image/png;base64,${data.toString('base64')}"></figure>`;
        }));
        await page.setViewportSize({ width: columns * 400 + 32, height: 1000 });
        await page.setContent(`<style>body{margin:0;padding:16px;background:#222127;color:#eee;font:600 17px Arial;display:grid;grid-template-columns:repeat(${columns},1fr);gap:16px}figure{margin:0}figcaption{margin-bottom:10px}img{display:block;width:100%;height:auto}</style>${figures.join('')}`);
        await page.evaluate(() => Promise.all(Array.from(document.images, image => image.decode())));
        await page.screenshot({ path: path.join(outputDirectory, name), fullPage: true });
    }
    await sheet('all-five-square.png', examples.map(example => path.join(outputDirectory, `${example.key}-square.png`)), 3, examples.map(example => example.title));
    for (const key of ['drishyam', 'lanterns']) {
        await sheet(`${key}-all-ratios.png`, formats.map(format => path.join(format === 'square' ? outputDirectory : temporaryDirectory, `${key}-${format}.png`)), 4, ['1:1', '4:5', '9:16', '16:9']);
    }
    console.log(`Other full-resolution ratios: ${temporaryDirectory}`);
} finally { await browser.close(); }
