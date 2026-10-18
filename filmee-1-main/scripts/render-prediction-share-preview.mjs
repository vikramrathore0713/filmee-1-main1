import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

// Read-only visual verification. Examples stay in CI artifacts, never in the DB.
const base = process.env.PREDICT_PREVIEW_URL;
assert.equal(base, 'https://filmee-1-main1-git-preview-predict-share-harry-team3.vercel.app');
const output = 'test-results/predict-share-live';
await mkdir(output, { recursive: true });
const server = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1'], { stdio: 'ignore' });
let browser;
try {
    for (let attempt = 0; attempt < 40; attempt++) {
        if (await fetch('http://127.0.0.1:3000').then(r => r.ok).catch(() => false)) break;
        await new Promise(resolve => setTimeout(resolve, 250));
    }
    browser = await chromium.launch();
    const page = await browser.newPage();
    const discovery = await page.request.get(`${base}/api/predict?action=discovery`);
    assert.equal(discovery.status(), 200);
    const rows = (await discovery.json()).movies.filter(row => row.movie.posterPath).slice(0, 2);
    assert.ok(rows.length, 'Real BMS prediction films must have artwork for comparison.');
    const descriptions = [];
    for (const [index, row] of rows.entries()) {
        const details = await page.request.get(`${base}/api/tmdb?${new URLSearchParams({ endpoint: `/movie/${row.movie.movieId}` })}`);
        assert.equal(details.status(), 200);
        const metadata = await details.json();
        const artworkPath = metadata.backdrop_path || row.movie.posterPath;
        const query = new URLSearchParams({ image: artworkPath, size: 'w1280' });
        const artwork = await page.request.get(`${base}/api/tmdb?${query}`, { timeout: 30000 });
        assert.equal(artwork.status(), 200);
        const bytes = await artwork.body();
        await page.route('**/api/tmdb?*', route => new URL(route.request().url()).searchParams.has('image') ? route.fulfill({ contentType: artwork.headers()['content-type'], body: bytes }) : route.fulfill({ json: metadata }));
        await page.goto('http://127.0.0.1:3000/tests/e2e/fixtures/prediction-artwork.html');
        const snapshot = { username: 'preview_sample', prediction: {
            movieId: row.movie.movieId, movie: row.movie, openingLakh: index === 0 ? 8800 : 6750,
            verdict: index === 0 ? 'BLOCKBUSTER' : 'HIT', version: 1, editCount: 0,
            submittedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        } };
        for (const format of ['landscape', 'portrait', 'story']) {
            const encoded = await page.evaluate(async ({ snapshot, format }) => {
                const { createPredictionShareImage } = await import('/utils/predictionShareCard.ts');
                const blob = await createPredictionShareImage(snapshot, format);
                return new Promise(resolve => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.readAsDataURL(blob); });
            }, { snapshot, format });
            await writeFile(`${output}/${row.movie.movieId}-${format}.png`, Buffer.from(encoded, 'base64'));
        }
        descriptions.push({ movieId: row.movie.movieId, title: row.movie.title, posterPath: row.movie.posterPath, backdropPath: metadata.backdrop_path, exampleOnly: true, persisted: false });
        await page.unroute('**/api/tmdb?*');
    }
    await writeFile(`${output}/examples.json`, JSON.stringify(descriptions, null, 2));
    console.log(`Rendered ${rows.length} canonical BMS films in all three formats using their uncropped live TMDB 16:9 backdrops. Sample amounts and username are CI-only; no participant or account writes.`);
} finally { await browser?.close(); server.kill('SIGTERM'); }
