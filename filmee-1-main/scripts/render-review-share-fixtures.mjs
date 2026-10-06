import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const fixtureDir = path.join(root, 'public', '__review-share-qa');
const outputDir = process.argv[2] || path.join(root, 'review-share-examples');
if (path.dirname(path.resolve(fixtureDir)) !== path.join(root, 'public')) throw new Error('Fixture directory must stay inside public.');
await mkdir(fixtureDir, { recursive: true });
await mkdir(outputDir, { recursive: true });

const art = {
    horror: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#103137"/><stop offset=".54" stop-color="#22333a"/><stop offset="1" stop-color="#100d14"/></linearGradient><radialGradient id="g"><stop stop-color="#c4cabb" stop-opacity=".64"/><stop offset="1" stop-color="#dae0d4" stop-opacity="0"/></radialGradient></defs><rect width="1600" height="1000" fill="url(#s)"/><circle cx="560" cy="320" r="520" fill="url(#g)"/><path fill="#0d171d" d="M0 700 150 590 260 645 375 430 530 520 690 410 845 570 1020 430 1220 560 1410 450 1600 600V1000H0Z"/><path fill="#071017" d="M0 875 210 728 334 756 495 676 635 765 802 720 1024 804 1200 695 1400 760 1600 700V1000H0Z"/><path fill="#1b2428" d="M290 480h320v335H290z"/><path fill="#0b1318" d="M270 480 445 360 635 480Z"/><path fill="#a5b3a8" d="M430 520h50v105h-50z" opacity=".34"/><path fill="#a5b3a8" d="M350 520h45v65h-45zm170 0h45v65h-45z" opacity=".23"/><path d="M980 840q-34-130 12-250l54-80 50 82q44 122 16 248Z" fill="#080c10"/><circle cx="1042" cy="480" r="58" fill="#11171b"/><path d="M1054 430q100 22 97 117-37-55-100-58Z" fill="#0b0f13"/><path d="M0 790q370-120 700 0t900 0v210H0Z" fill="#a8b3a8" opacity=".08"/></svg>`,
    bright: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="#ffe17b"/><stop offset=".45" stop-color="#ff8f6f"/><stop offset="1" stop-color="#6960a6"/></linearGradient></defs><rect width="1600" height="1000" fill="url(#a)"/><circle cx="580" cy="380" r="250" fill="#fff2ac"/><path d="M0 720q250-150 470-50t440 10 690-40v360H0Z" fill="#346979"/><path d="M0 830q270-100 520 0t570-30 510 5v195H0Z" fill="#183b57"/><g fill="#fceab6"><circle cx="150" cy="190" r="45"/><circle cx="1340" cy="210" r="84"/><circle cx="1110" cy="530" r="30"/></g><g stroke="#fdf4d5" stroke-width="15" opacity=".8"><path d="M80 500q250-330 490-45" fill="none"/><path d="M840 140q130 230 280 160" fill="none"/></g><path d="M630 800q-25-130 15-230l80-65 90 75q50 130 20 220Z" fill="#38274e"/><circle cx="725" cy="457" r="72" fill="#664057"/><path d="M660 435q50-120 130-10" fill="#22273e"/></svg>`,
    poster: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1200"><defs><linearGradient id="b" x2="0" y2="1"><stop stop-color="#314165"/><stop offset="1" stop-color="#0d1423"/></linearGradient></defs><rect width="800" height="1200" fill="url(#b)"/><circle cx="400" cy="470" r="260" fill="#cea77b" opacity=".65"/><path d="M0 800q150-240 340-120t460-50v570H0Z" fill="#131c2d"/><path d="M330 950q-50-200 30-440l60-70 70 90q80 240 22 420Z" fill="#080f19"/><circle cx="420" cy="420" r="85" fill="#111724"/><text x="400" y="180" text-anchor="middle" fill="#f0dfc3" font-family="Georgia" font-size="63" letter-spacing="8">THE LAST</text><text x="400" y="260" text-anchor="middle" fill="#f0dfc3" font-family="Georgia" font-size="94" letter-spacing="8">HORIZON</text><text x="400" y="1095" text-anchor="middle" fill="#d8c2a2" font-family="sans-serif" font-size="30" letter-spacing="7">COMING SOON</text></svg>`,
};
for (const [name, svg] of Object.entries(art)) {
    const dimensions = name === 'poster' ? 'width="800" height="1200"' : 'width="1600" height="1000"';
    await writeFile(path.join(fixtureDir, `${name}.svg`), svg.replace('<svg xmlns=', `<svg ${dimensions} xmlns=`));
}

const base = { id: 'qa', movieId: 'qa', movieTitle: 'Resident Evil', moviePoster: '', movieBackdrop: '/__review-share-qa/horror.svg', movieYear: 2002, rating: 3, userId: 'qa', userDisplayName: 'Alex Morgan', userUsername: 'alexmorgan', text: 'A relentless descent into the Hive. The atmosphere does more work than the scares, and that final image still lingers long after the credits.', createdAt: '', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [] };
const fixtures = {
    reportedSpacing: { ...base, movieTitle: 'Drishyam: The Conclusion', movieYear: 2026, moviePoster: '/__review-share-qa/poster.svg', userUsername: 'iamharryghai', userDisplayName: 'Harry Ghai', text: 'Brilliant direction, keeps you hooked, no boring moments. Vijay Salgaonkar is the OP ! Jaideep Ahlawat shines tremendously in his scenes, what a command on his screen presence.' },
    sample: { ...base, movieTitle: 'The Last Horizon', movieYear: 2026, movieBackdrop: '/__review-share-qa/horror.svg', moviePoster: '/__review-share-qa/poster.svg', text: 'A great adventure with a remarkably human heart. The film builds its world with care, letting the smallest conversations carry as much weight as its grandest images. I admired how confidently it moves between wonder and tenderness without losing sight of the people at its centre. Every quiet pause feels earned, every burst of colour purposeful. The performances make even the most improbable moments feel honest, and the final scene gives everything that came before it a new meaning. This is the kind of story that stays with you long after the screen goes dark.' },
    tmdbBackdrop: { ...base, movieBackdrop: 'https://image.tmdb.org/t/p/original/l5KvxFVOru3Qyf3dl2asNw5g1MD.jpg', moviePoster: '' },
    tmdbPoster: { ...base, movieBackdrop: '', moviePoster: 'https://image.tmdb.org/t/p/w780/1UKNef590A0ZaMnxsscIcWuK1Em.jpg' },
    realPoster: { ...base, movieBackdrop: '', moviePoster: 'https://image.tmdb.org/t/p/w780/1UKNef590A0ZaMnxsscIcWuK1Em.jpg' },
    realBright: { ...base, movieTitle: 'Barbie', movieYear: 2023, movieBackdrop: 'https://image.tmdb.org/t/p/original/1esAE8sLJRWWFsLLeh5r3g2WanI.jpg', rating: 4 },
    bright: { ...base, movieTitle: 'Sunbreak', movieBackdrop: '/__review-share-qa/bright.svg', text: 'Bright, restless, and full of small surprises. The crowded frame somehow makes room for a surprisingly tender story.' },
    poster: { ...base, movieTitle: 'The Last Horizon', movieBackdrop: '', moviePoster: '/__review-share-qa/poster.svg' },
    portraitBackdrop: { ...base, movieTitle: 'The Last Horizon', movieBackdrop: '/__review-share-qa/poster.svg', moviePoster: '' },
    long: { ...base, movieTitle: 'The Extraordinary and Completely Unexpected Journey Through the Mountains of Tomorrow', userDisplayName: 'Alexandra Victoria Montgomery-Santiago', userUsername: 'alexandra_victoria_montgomery', movieBackdrop: '/__review-share-qa/bright.svg', text: 'The opening promises a familiar adventure, but every turn makes the characters a little stranger and the stakes a little more personal. I kept thinking I knew where it was going. Then a tiny exchange near the end changed the meaning of everything before it. The performances give even the most crowded scenes room to breathe, and the final image feels earned.' },
    missing: { ...base, movieTitle: 'Untitled', movieBackdrop: '', moviePoster: '', userAvatar: '', rating: 1 },
    oneTimeWatch: { ...base, movieTitle: 'Sunbreak', movieBackdrop: '/__review-share-qa/bright.svg', rating: 2 },
    thisIsCinema: { ...base, movieTitle: 'Sunbreak', movieBackdrop: '/__review-share-qa/bright.svg', rating: 4 },
    short: { ...base, text: 'Every frame earns its place.' },
    extreme: { ...base, userDisplayName: 'Alexandra Victoria Montgomery-Santiago'.repeat(4), userUsername: 'alexandra_victoria_montgomery'.repeat(4), movieTitle: 'An Unexpected Journey Through the Mountains of Tomorrow '.repeat(5), text: base.text.repeat(20), rating: 2 },
};

let browser;
try {
    browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
    const page = await browser.newPage();
    await page.goto(process.env.REVIEW_SHARE_QA_URL || 'http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded' });
    for (const [name, review] of Object.entries(fixtures)) {
        for (const format of ['landscape', 'square', 'story']) {
            const base64 = await page.evaluate(async ({ review, format }) => {
                const { createReviewShareImages } = await import('/utils/reviewShareCard.ts');
                const texts = [];
                let pageIndex = 0;
                const originalBlob = HTMLCanvasElement.prototype.toBlob;
                HTMLCanvasElement.prototype.toBlob = function(...args) { const result = originalBlob.apply(this, args); pageIndex++; return result; };
                const original = CanvasRenderingContext2D.prototype.fillText;
                CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...args) {
                    const size = Number(this.font.match(/([\d.]+)px/)?.[1]);
                    if (size < 100) {
                        const m = this.measureText(text);
                        const measuredWidth = m.width;
                        const left = this.textAlign === 'right' || this.textAlign === 'end'
                            ? x - measuredWidth
                            : this.textAlign === 'center' ? x - measuredWidth / 2 : x;
                        texts.push({ text, page: pageIndex, size, color: this.fillStyle, weight: this.font.startsWith('bold ') ? '700' : this.font.match(/^(\d{3}) /)?.[1] || '400', left, right: left + measuredWidth, top: y - m.actualBoundingBoxAscent, bottom: y + m.actualBoundingBoxDescent, width: this.canvas.width, height: this.canvas.height });
                    }
                    return original.call(this, text, x, y, ...args);
                };
                let blobs;
                try { blobs = await createReviewShareImages({ review, format, url: location.origin }); }
                finally { CanvasRenderingContext2D.prototype.fillText = original; HTMLCanvasElement.prototype.toBlob = originalBlob; }
                for (const t of texts) {
                    if (t.left < 0 || t.right > t.width || t.top < 0 || t.bottom > t.height) throw new Error('Clipped text: ' + t.text);
                    if (format === 'story' && (t.top < 60 || t.bottom > 1800)) throw new Error('Unsafe Story text: ' + t.text);
                }
                const quote = texts.filter(t => t.weight === '450' && t.text !== 'Reviewed recently' && !t.text.startsWith('Movie •'));
                if (!quote.length) throw new Error('Review text missing');
                const renderedReview = quote.map(t => t.text).join('').replace(/\s/g, '');
                if (renderedReview !== review.text.replace(/\s/g, '')) throw new Error('Review wording changed or truncated');
                if (texts.some(t => t.text.includes('FULL REVIEW') || t.text.includes('…'))) throw new Error('Unexpected truncation treatment');
                const renderedTitle = texts.filter(t => t.page === 0 && t.weight === '800' && t.text !== 'FILMEE' && t.text !== '“' && t.left === texts.find(t => t.text.startsWith('Movie •')).left).map(t => t.text).join('').replace(/\s/g, '');
                if (renderedTitle !== review.movieTitle.replace(/\s/g, '')) throw new Error('Movie title changed or truncated');
                if (!texts.some(t => t.text.startsWith('@'))) throw new Error('Reviewer handle missing');
                return await Promise.all(blobs.map(blob => new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(blob); })));
            }, { review, format });
            for (const [index, data] of base64.entries()) await writeFile(path.join(outputDir, `${name}-${format}${index ? `-${index + 1}` : ''}.png`), Buffer.from(data, 'base64'));
            console.log(`${name}-${format}: ${base64.length} image(s)`);
        }
    }
    // Inspect the same exported pixels at a 360px phone display width.
    for (const format of ['landscape', 'square', 'story']) {
        const cards = await Promise.all(Object.keys(fixtures).map(async name => {
            const data = await readFile(path.join(outputDir, `${name}-${format}.png`));
            return `<figure><figcaption>${name} / ${format}</figcaption><img src="data:image/png;base64,${data.toString('base64')}" /></figure>`;
        }));
        await page.setViewportSize({ width: 1536, height: 900 });
        await page.setContent(`<style>body{margin:0;padding:24px;background:#24242a;color:white;font:14px sans-serif;display:grid;grid-template-columns:repeat(4,360px);gap:16px}figure{margin:0}figcaption{padding:8px 0}img{display:block;width:360px}</style>${cards.join('')}`);
        await page.evaluate(() => Promise.all(Array.from(document.images, img => img.decode())));
        await page.screenshot({ path: path.join(outputDir, `inspection-${format}.png`), fullPage: true });
    }
    const samples = await Promise.all(['landscape', 'square', 'story'].map(async format => {
        const data = await readFile(path.join(outputDir, `sample-${format}.png`));
        return `<figure><figcaption>${format === 'landscape' ? '16:9' : format === 'square' ? '1:1' : '9:16'}</figcaption><img src="data:image/png;base64,${data.toString('base64')}" /></figure>`;
    }));
    await page.setViewportSize({ width: 2400, height: 1800 });
    await page.setContent(`<style>html{background:#17151d}body{margin:0;padding:50px;background:#17151d;color:#aaa2bb;font:600 24px Manrope,Arial;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:start;gap:34px}figure{margin:0}figcaption{padding:0 0 16px;text-transform:uppercase;letter-spacing:.16em}img{display:block;width:100%;height:auto;box-shadow:0 24px 80px rgba(0,0,0,.35)}</style>${samples.join('')}`);
    await page.evaluate(() => Promise.all(Array.from(document.images, img => img.decode())));
    await page.screenshot({ path: path.join(outputDir, 'final-three-side-by-side.png'), fullPage: true });
    console.log('All exports passed text bounds, original wording, title/handle presence, and Story safe-area checks.');
    await page.close();
} finally {
    await browser?.close();
    await rm(fixtureDir, { recursive: true, force: true });
}
