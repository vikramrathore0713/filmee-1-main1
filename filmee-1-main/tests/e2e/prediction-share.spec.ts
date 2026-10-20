import { test, expect, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { mockPredict, openPredict, predictRows } from './helpers/predict-fixture';

async function setup(page: Page, { title = 'The Last Screening', openingLakh = 8800, verdict = 'BLOCKBUSTER', posterPath = '/saved-poster.jpg', username = 'member' } = {}) {
    const state = await mockPredict(page, { signedIn: true });
    const movie = { ...predictRows[0].movie, title, posterPath };
    state.setDiscovery([{ ...predictRows[0], movie }, ...predictRows.slice(1)]);
    state.saved.set('101', { movieId: '101', movie, openingLakh, verdict, version: 2, editCount: 0, submittedAt: '2026-10-16T15:00:00Z', updatedAt: '2026-10-16T15:00:00Z' });
    await page.addInitScript(({ username }) => {
        localStorage.setItem('predict-fixture-username', username);
        (window as any).__predictionText = []; (window as any).__predictionShares = []; (window as any).__predictionCopy = ''; (window as any).__predictionOpens = []; (window as any).__predictionArtwork = [];
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { (window as any).__predictionCopy = text; } } });
        window.open = ((url: string) => { (window as any).__predictionOpens.push(url); return null; }) as any;
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function(image: any, ...args: any[]) {
            if ([1080,1920].includes(this.canvas.width) && image.naturalWidth > 100) (window as any).__predictionArtwork.push({ width: image.naturalWidth, height: image.naturalHeight, args });
            return (draw as any).call(this, image, ...args);
        } as any;
        const original = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function(value, x, y, ...args) {
            if ([1080, 1920].includes(this.canvas.width)) {
                const m = this.measureText(value), left = x - (this.textAlign === 'center' ? m.width / 2 : this.textAlign === 'right' ? m.width : 0);
                (window as any).__predictionText.push({ value, x: left, right: left + m.width, top: y - m.actualBoundingBoxAscent, bottom: y + m.actualBoundingBoxDescent, size: parseFloat(this.font.split(' ').find(v => v.endsWith('px'))!), height: this.canvas.height, canvasWidth: this.canvas.width });
            }
            return original.call(this, value, x, y, ...args);
        };
    }, { username });
    await page.route('**/services/authSessionService.ts*', r => r.fulfill({ contentType: 'application/javascript', body: `const user=()=>({id:'member',username:localStorage.getItem('predict-fixture-username'),displayName:'Do not use my display name',isProfileSetup:true,emailVerified:true});export const authSessionService={getCachedUser:user,subscribe:cb=>{cb(user(),{loading:false});return()=>{};}};` }));
    await page.route('**/api/tmdb?*', async route => {
        const url = new URL(route.request().url());
        if (url.searchParams.has('image')) await route.fulfill({ contentType: 'image/jpeg', body: await readFile('tests/fixtures/box-office/jailer-poster.jpg') });
        else await route.fulfill({ json: { results: [], ...(posterPath ? { backdrop_path: '/saved-backdrop.jpg' } : {}) } });
    });
    await openPredict(page);
    // Readiness for the dev server's cold lazy module, outside the interaction
    // assertion. Production serves an already compiled chunk. Do not retry clicks.
    await page.evaluate(path => import(path), '/components/predict/PredictionShareSheet.tsx');
    return state;
}
const share = (page: Page) => page.getByRole('button', { name: /^Share my prediction for / }).filter({ visible: true }).first();
async function open(page: Page) {
    await share(page).click();
    const dialog = page.getByRole('dialog', { name: 'Share my prediction', exact: true });
    await expect(dialog.getByRole('button', { name: 'Share image', exact: true })).toBeEnabled();
    return dialog;
}
test('saved card shares the personal amount and username rather than the community average; real PNG downloads', async ({ page }, info) => {
    const state = await setup(page);
    state.setAverages([{ movieId: '101', predictionCount: 4, averageOpeningLakh: 11528 }]);
    await expect(share(page)).toBeVisible();
    const dialog = await open(page);
    const text = await page.evaluate(() => (window as any).__predictionText);
    expect(text.some((r: any) => r.value === '₹88 Cr' && r.size > 150)).toBe(true);
    expect(text.some((r: any) => r.value === '@member')).toBe(true);
    expect(text.map((r: any) => r.value).join('')).toContain('MY PREDICTION');
    expect(text.map((r: any) => r.value).join('')).not.toMatch(/115.28|Community|Do not use|email/);
    for (const row of text) { expect(row.x, row.value).toBeGreaterThanOrEqual(0); expect(row.right, row.value).toBeLessThanOrEqual(row.canvasWidth); expect(row.top, row.value).toBeGreaterThanOrEqual(0); expect(row.bottom, row.value).toBeLessThan(row.height); }
    const event = page.waitForEvent('download'); await dialog.getByRole('button', { name: 'Download PNG', exact: true }).click();
    const download = await event, bytes = await readFile((await download.path())!);
    expect(download.suggestedFilename()).toBe('filmee-prediction-101-v2-portrait.png');
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1440]);
    await writeFile(info.outputPath('personal-prediction.png'), bytes);
    await dialog.getByRole('button', { name: 'Copy link', exact: true }).click();
    expect(await page.evaluate(() => (window as any).__predictionCopy)).toBe('https://www.filmeeweb.com/box-office/predict/101');
    expect(state.communityRequests).toEqual([]); expect(state.submissions).toEqual([]);
});
test('story export, long title and username, maximum and half-crore values fit without clipping', async ({ page }, info) => {
    await setup(page, { title: 'A Very Long Upcoming Film Title for a Small Phone and Everyone Who Loves Cinema', username: 'a_really_long_public_username_123', openingLakh: 29950, verdict: 'SUPER HIT' });
    const dialog = await open(page);
    await dialog.getByRole('button', { name: 'Story · 9:16', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Share image', exact: true })).toBeEnabled();
    const event = page.waitForEvent('download'); await dialog.getByRole('button', { name: 'Download PNG', exact: true }).click();
    const bytes = await readFile((await (await event).path())!); expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1920]);
    await writeFile(info.outputPath('personal-story.png'), bytes);
    const text = await page.evaluate(() => (window as any).__predictionText);
    expect(text.some((r: any) => r.value === '₹299.5 Cr')).toBe(true);
    expect(text.some((r: any) => r.value === '@a_really_long_public_username_123')).toBe(true);
    for (const row of text) { expect(row.x, row.value).toBeGreaterThanOrEqual(0); expect(row.right, row.value).toBeLessThanOrEqual(row.canvasWidth); expect(row.bottom, row.value).toBeLessThan(row.height); }
});
test('uses the canonical 16:9 TMDB backdrop without cropping in wide, portrait or story exports', async ({ page }) => {
    await setup(page);
    const requests: string[] = [];
    await page.route('**/api/tmdb?image=*', route => {
        requests.push(new URL(route.request().url()).searchParams.get('image')!);
        return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#273342"/><rect width="50" height="50" fill="#f00"/><rect x="1230" y="670" width="50" height="50" fill="#0f0"/></svg>' });
    });
    const dialog = await open(page);
    await expect(dialog.getByRole('button', { name: 'Portrait · 3:4', exact: true })).toHaveAttribute('aria-pressed', 'true');
    for (const name of ['Wide · 16:9', 'Story · 9:16']) {
        await dialog.getByRole('button', { name, exact: true }).click();
        await expect(dialog.getByRole('button', { name: 'Share image', exact: true })).toBeEnabled();
    }
    expect(requests).toEqual(['/saved-backdrop.jpg', '/saved-backdrop.jpg', '/saved-backdrop.jpg']);
    const draws = await page.evaluate(() => (window as any).__predictionArtwork.filter((draw: any) => draw.width === 1280));
    expect(draws).toHaveLength(3);
    for (const draw of draws) {
        // The five-argument canvas form draws the entire source. No crop rectangle.
        expect(draw.args).toHaveLength(4);
        expect(draw.args[2] / draw.args[3]).toBeCloseTo(16 / 9, 6);
    }
});
test('native sharing uses a prepared file with the public link and iPhone Save Image is file-only', async ({ page }) => {
    await setup(page);
    await page.evaluate(() => {
        Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'iPhone' });
        Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: any) => { (window as any).__predictionShares.push({ url: data.url, text: data.text, name: data.files[0].name, type: data.files[0].type, active: (navigator as any).userActivation?.isActive }); } });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    });
    const dialog = await open(page);
    await dialog.getByRole('button', { name: 'Share image', exact: true }).click();
    await dialog.getByRole('button', { name: 'Download PNG', exact: true }).click();
    await dialog.getByRole('button', { name: 'Instagram', exact: true }).click();
    const shares = await page.evaluate(() => (window as any).__predictionShares);
    expect(shares).toHaveLength(3); expect(shares[0]).toMatchObject({ url: 'https://www.filmeeweb.com/box-office/predict/101', type: 'image/png', name: 'filmee-prediction-101-v2-portrait.png' });
    expect(shares[0].text).toContain('₹88 Cr'); if (shares[0].active !== undefined) expect(shares[0].active).toBe(true);
    expect(shares[1].url).toBeUndefined(); expect(shares[1].text).toBeUndefined(); expect(shares[2].url).toBe(shares[0].url);
});
test('X opens a correctly encoded composer and provides the PNG for attachment', async ({ page }) => {
    await setup(page, { title: 'Cinema & Stories #2' }); const dialog = await open(page);
    const event = page.waitForEvent('download'); await dialog.getByRole('button', { name: 'Share to X', exact: true }).click(); await event;
    const url = new URL(await page.evaluate(() => (window as any).__predictionOpens[0]));
    expect(url.hostname).toBe('twitter.com'); expect(url.searchParams.get('text')).toContain('Cinema & Stories #2');
    expect(url.searchParams.get('url')).toBe('https://www.filmeeweb.com/box-office/predict/101');
    await expect(dialog).toContainText('Attach the downloaded PNG');
});
test('artwork failure cannot export a broken poster; retry recovers while copy link remains usable', async ({ page }) => {
    await setup(page); let failed = true;
    await page.route('**/api/tmdb?image=*', r => failed ? r.fulfill({ status: 503 }) : r.fulfill({ contentType: 'image/jpeg', path: 'tests/fixtures/box-office/jailer-poster.jpg' }));
    await share(page).click(); const dialog = page.getByRole('dialog', { name: 'Share my prediction', exact: true });
    await expect(dialog.getByRole('alert')).toContainText('poster could not load');
    await expect(dialog.getByRole('button', { name: 'Preparing image', exact: true })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Copy link', exact: true }).click();
    expect(await page.evaluate(() => (window as any).__predictionCopy)).toContain('/predict/101');
    failed = false; await dialog.getByRole('button', { name: 'Retry image', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Share image', exact: true })).toBeEnabled();
});
test('missing artwork uses the real film title, not invented art; sharing from My Predictions survives ranking changes', async ({ page }) => {
    const state = await setup(page, { posterPath: '' });
    state.setDiscovery(predictRows.slice(1));
    await page.getByRole('link', { name: 'My Predictions', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'My Predictions', exact: true })).toBeVisible();
    const dialog = await open(page);
    await expect(dialog.getByRole('img')).toHaveAttribute('alt', 'My prediction for The Last Screening by @member');
    await expect(dialog.getByRole('button', { name: 'Share image', exact: true })).toBeEnabled();
});
test('cancelled sharing stays retryable without claiming success; unsupported mixed payloads retain the PNG', async ({ page }) => {
    await setup(page); const dialog = await open(page);
    await page.evaluate(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('Cancelled', 'AbortError'); } });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    });
    await dialog.getByRole('button', { name: 'Share image', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Share image', exact: true })).toBeEnabled();
    await expect(dialog.getByRole('alert')).toHaveCount(0); await expect(dialog.getByRole('status')).toHaveCount(0);
    await page.evaluate(() => {
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: (data: any) => !data.url });
        Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: any) => { (window as any).__predictionShares.push({ url: data.url, type: data.files[0].type }); } });
    });
    await dialog.getByRole('button', { name: 'Share image', exact: true }).click();
    expect(await page.evaluate(() => (window as any).__predictionShares)).toEqual([{ url: undefined, type: 'image/png' }]);
    await expect(dialog).toContainText('Copy the link separately');
});
test('unsaved edits are not exported and unsubmitted films do not gain a share action', async ({ page }) => {
    const state = await setup(page);
    await expect(page.getByRole('button', { name: /^Share my prediction for / })).toHaveCount(1);
    await page.locator('.predict-row-toggle').first().click(); await page.getByRole('button', { name: 'Edit prediction', exact: true }).click();
    await page.getByRole('button', { name: 'Set opening prediction to 150 crore', exact: true }).click();
    await open(page);
    const text = await page.evaluate(() => (window as any).__predictionText.map((r: any) => r.value));
    expect(text).toContain('₹88 Cr'); expect(text).not.toContain('₹150 Cr'); expect(state.submissions).toEqual([]);
});
test('movie-view share sits at the far right of the community row and works while predictions are expanded', async ({ page }, info) => {
    const state = await setup(page);
    await page.goto('/tests/e2e/fixtures/predict.html?start=' + encodeURIComponent('/box-office/predict/101'));
    const article = page.locator('.predict-card').filter({ visible: true }).first();
    await expect(article.getByRole('button', { name: 'View others’ predictions', exact: true })).toBeVisible();
    for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        const row = article.locator('.predict-card-actions'), action = share(page);
        await expect(action.getByText('Share prediction', { exact: true })).toBeVisible();
        const communityBox = await row.getByRole('button', { name: 'View others’ predictions', exact: true }).boundingBox();
        const shareBox = await action.boundingBox(), rowBox = await row.boundingBox();
        expect(shareBox!.width).toBeGreaterThanOrEqual(44); expect(shareBox!.height).toBeGreaterThanOrEqual(44);
        expect(shareBox!.x).toBeGreaterThan(communityBox!.x + communityBox!.width);
        expect(shareBox!.x + shareBox!.width).toBeCloseTo(rowBox!.x + rowBox!.width, 0);
        expect(shareBox!.y + shareBox!.height / 2).toBeCloseTo(communityBox!.y + communityBox!.height / 2, 0);
        expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await article.getByRole('button', { name: 'View others’ predictions', exact: true }).click();
    await expect(article.getByText('@cinefan', { exact: true })).toBeVisible();
    const dialog = await open(page);
    await dialog.getByRole('button', { name: 'Close prediction share', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(article.getByText('@cinefan', { exact: true })).toBeVisible();
    await article.screenshot({ path: info.outputPath('movie-view-share-row.png') });
    expect(state.submissions).toEqual([]);
});
for (const viewport of [{ width: 320, height: 740 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) test(`${viewport.width}px share controls remain reachable without page overflow`, async ({ page }, info) => {
    await page.setViewportSize(viewport); await setup(page); const dialog = await open(page);
    for (const name of ['Close prediction share', 'Share image', 'Download PNG', 'Share to X', 'Instagram', 'Copy link']) await expect(dialog.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.screenshot({ path: info.outputPath('prediction-share-sheet.png') });
});
