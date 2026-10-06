import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname, join } from 'node:path';
import assert from 'node:assert/strict';

// Read-only production build check. External services are blocked; no user data is written.
const directory = resolve(process.argv[2] || 'dist');
const output = resolve(process.argv[3] || '/tmp/filmee-mobile-startup');
await mkdir(output, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
    '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const filename = resolve(directory, `.${pathname}`);
    if (filename !== directory && !filename.startsWith(`${directory}/`)) { response.writeHead(403).end(); return; }
    try {
        const content = await readFile(filename);
        response.writeHead(200, { 'Content-Type': mime[extname(filename)] || 'application/octet-stream' }).end(content);
    } catch {
        if (extname(pathname)) { response.writeHead(404).end(); return; }
        response.writeHead(200, { 'Content-Type': 'text/html' }).end(await readFile(join(directory, 'index.html')));
    }
});
await new Promise(resolveReady => server.listen(0, '127.0.0.1', resolveReady));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
const results = [];
try {
    for (const scenario of ['normal', 'slow', 'blocked-storage']) {
        const context = await browser.newContext({ viewport: { width: scenario === 'blocked-storage' ? 320 : 390, height: 844 },
            isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
        await context.route('https://**/*', route => route.abort());
        await context.route('**/api/tmdb*', route => route.fulfill({ json: { results: [], total_pages: 1 } }));
        await context.addInitScript(({ blocked }) => {
            if (blocked) {
                for (const method of ['getItem', 'setItem', 'removeItem']) {
                    Storage.prototype[method] = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
                }
            }
            window.__startupAudit = { shifts: 0, longTasks: [], errors: [] };
            try {
                new PerformanceObserver(list => list.getEntries().forEach(entry => {
                    if (!entry.hadRecentInput) window.__startupAudit.shifts += entry.value;
                })).observe({ type: 'layout-shift', buffered: true });
                new PerformanceObserver(list => list.getEntries().forEach(entry => {
                    window.__startupAudit.longTasks.push(Math.round(entry.duration));
                })).observe({ type: 'longtask', buffered: true });
            } catch { /* Optional measurement support. */ }
        }, { blocked: scenario === 'blocked-storage' });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        if (scenario === 'slow') {
            const cdp = await context.newCDPSession(page);
            await cdp.send('Network.enable');
            await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150,
                downloadThroughput: 500 * 1024, uploadThroughput: 250 * 1024 });
            await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        }
        for (const visit of scenario === 'normal' ? ['first', 'return', 'offline'] : ['first']) {
            if (visit === 'offline') {
                await page.evaluate(async () => {
                    await navigator.serviceWorker.ready;
                    if (!navigator.serviceWorker.controller) {
                        await new Promise(resolveControlled => navigator.serviceWorker.addEventListener('controllerchange', resolveControlled, { once: true }));
                    }
                });
                await context.setOffline(true);
            }
            if (visit === 'first') await page.goto(origin, { waitUntil: 'domcontentloaded' });
            else await page.reload({ waitUntil: 'domcontentloaded' });
            await page.getByRole('heading', { name: 'Movies are better together.' }).waitFor({ timeout: 30_000 });
            const ready = await page.evaluate(() => Math.round(performance.now()));
            // Give optional imports an equal observation window on both builds.
            await page.waitForTimeout(3000);
            const measurement = await page.evaluate(() => {
                const scripts = performance.getEntriesByType('resource').filter(entry => entry.initiatorType === 'script' && entry.name.includes('/assets/'));
                return { headingReadyMs: 0, cls: window.__startupAudit.shifts,
                    longTasks: window.__startupAudit.longTasks,
                    scriptBytes: scripts.reduce((sum, entry) => sum + entry.decodedBodySize, 0),
                    scriptChunks: scripts.map(entry => entry.name.split('/').pop()).sort(),
                    overflowPx: Math.max(0, document.documentElement.scrollWidth - innerWidth),
                    serviceWorkerControlled: Boolean(navigator.serviceWorker.controller) };
            });
            measurement.headingReadyMs = ready;
            if (!process.argv.includes('--record-only')) assert.deepEqual(errors, [], `${scenario}/${visit}: browser errors`);
            assert.ok(measurement.overflowPx <= 1, `${scenario}/${visit}: horizontal overflow`);
            if (visit === 'offline') assert.ok(measurement.serviceWorkerControlled);
            await page.screenshot({ path: join(output, `${scenario}-${visit}.png`) });
            results.push({ scenario, visit, ...measurement, pageErrors: errors.slice() });
        }
        await context.close();
    }
    await writeFile(join(output, 'results.json'), `${JSON.stringify(results, null, 2)}\n`);
    console.log(JSON.stringify(results.map(({ scriptChunks, longTasks, ...item }) => ({ ...item,
        scriptChunks: scriptChunks.length, homeCodeExecuted: scriptChunks.some(name => name.startsWith('Home-')),
        longTaskCount: longTasks.length, longestTaskMs: Math.max(0, ...longTasks) })), null, 2));
} finally {
    await browser.close();
    await new Promise(resolveClosed => server.close(resolveClosed));
}
