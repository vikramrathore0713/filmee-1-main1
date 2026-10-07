import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const out = path.resolve(process.argv[2] || 'review-share-examples/reference-layout');
await mkdir(out, { recursive: true });
const films = [
    { key: 'the-batman', title: 'The Batman', year: 2022, rating: 4,
        poster: 'https://image.tmdb.org/t/p/w780/74xTEgt7R36Fpooo50r9T25onhq.jpg',
        text: 'Gotham feels alive in every frame. The mystery keeps the tension close to its characters, and the final choice gives the spectacle a human center.' },
    { key: 'the-matrix', title: 'The Matrix', year: 1999, rating: 3,
        poster: 'https://image.tmdb.org/t/p/w780/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg',
        text: 'The ideas still feel daring, and the action never loses sight of the people inside the story. Every return reveals another detail worth thinking about.' },
];
const posters = new Map(await Promise.all(films.map(async film => {
    const response = await fetch(film.poster, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`Poster unavailable for ${film.title}: ${response.status}`);
    return [film.key, Buffer.from(await response.arrayBuffer())];
})));
const formats = ['square', 'portrait', 'story', 'landscape'];
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
try {
    const page = await browser.newPage();
    await page.route('**/__card-example/*.jpg', route => route.fulfill({ contentType: 'image/jpeg', body: posters.get(path.basename(new URL(route.request().url()).pathname, '.jpg')) }));
    await page.goto(process.env.REVIEW_SHARE_QA_URL || 'http://127.0.0.1:3000/tests/e2e/fixtures/review-share.html');
    for (const film of films) for (const format of formats) {
        const data = await page.evaluate(async ({ film, format }) => {
            const { createReviewShareImage } = await import('/utils/reviewShareCard.ts');
            const review = {
                id: `example-${film.key}`, movieId: `example-${film.key}`, movieTitle: film.title,
                moviePoster: `/__card-example/${film.key}.jpg`, movieYear: film.year,
                userId: 'example', userDisplayName: 'Filmee Preview', userUsername: 'filmeepreview',
                rating: film.rating, text: film.text, createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [],
            };
            const lines = [];
            const original = CanvasRenderingContext2D.prototype.fillText;
            CanvasRenderingContext2D.prototype.fillText = function(value, x, y, ...args) {
                if (this.font.startsWith('450 ') && !value.startsWith('Movie •') && !value.startsWith('TV Series •')) lines.push(value);
                return original.call(this, value, x, y, ...args);
            };
            let blob;
            try { blob = await createReviewShareImage({ review, format, url: location.origin }); }
            finally { CanvasRenderingContext2D.prototype.fillText = original; }
            if (lines.join('').replace(/\s/g, '') !== film.text.replace(/\s/g, '')) throw new Error(`Review text changed in ${film.key}/${format}`);
            return await new Promise(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(blob); });
        }, { film, format });
        await writeFile(path.join(out, `${film.key}-${format}.png`), Buffer.from(data, 'base64'));
        console.log(`${film.key} ${format}: exported`);
    }
    for (const film of films) {
        const glow = await page.evaluate(async key => {
            const { getPosterGlow } = await import('/utils/posterGlow.ts');
            return getPosterGlow(new Image(), new URL(`/__card-example/${key}.jpg`, location.origin).toString());
        }, film.key);
        console.log(`${film.key} poster glow: ${glow || 'plain near-black'}`);
    }
    for (const film of films) {
        const cards = await Promise.all(formats.map(async format => {
            const data = await readFile(path.join(out, `${film.key}-${format}.png`));
            return `<figure><figcaption>${format === 'portrait' ? '4:5' : format === 'square' ? '1:1' : format === 'story' ? '9:16' : '16:9'}</figcaption><img src="data:image/png;base64,${data.toString('base64')}"></figure>`;
        }));
        await page.setViewportSize({ width: 1530, height: 900 });
        await page.setContent(`<style>body{margin:0;padding:28px;background:#222127;color:#e9e5ed;font:600 21px Arial;display:grid;grid-template-columns:repeat(4,1fr);gap:22px}figure{margin:0}figcaption{margin-bottom:10px}img{display:block;width:100%;height:auto;box-shadow:0 14px 50px #0008}</style>${cards.join('')}`);
        await page.evaluate(() => Promise.all(Array.from(document.images, image => image.decode())));
        await page.screenshot({ path: path.join(out, `${film.key}-overview.png`), fullPage: true });
    }
} finally { await browser.close(); }
