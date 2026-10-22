// Exercise real worker installation/activation against the production build.
// No Google login, Firebase writes or remote application data are used.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { chromium } from '@playwright/test';

const root = resolve('dist');
await stat(resolve(root, 'sw.js'));
let revision = 0;
const types = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (pathname.startsWith('/api/')) { response.writeHead(200, { 'Content-Type': 'application/json' }); response.end('{"results":[]}'); return; }
    let file = resolve(root, `.${pathname}`);
    if (!file.startsWith(`${root}/`) && file !== root) { response.writeHead(403); response.end(); return; }
    try { if (!(await stat(file)).isFile()) file = resolve(root, 'index.html'); }
    catch { file = resolve(root, 'index.html'); }
    let body = await readFile(file);
    if (pathname === '/sw.js') body = Buffer.concat([body, Buffer.from(`\n// isolated-update-check-${revision}\n`)]);
    response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(body);
  } catch { response.writeHead(500); response.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium', headless: true });
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'allow' });
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.goto(origin);
    await page.getByRole('heading', { name: 'Movies are better together.' }).waitFor();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
    const boot = await page.evaluate(() => performance.timeOrigin);
    await page.evaluate(() => {
      const section = document.createElement('section'); section.hidden = true;
      section.innerHTML = '<form><input value="cached@example.test"><input type="password" value="cached-password"></form>';
      document.body.append(section);
    });
    revision++;
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.waitForFunction(old => performance.timeOrigin !== old, boot, { timeout: 15000 });
    await page.getByRole('heading', { name: 'Movies are better together.' }).waitFor();
    console.log(`${width}px: real waiting worker activates and reloads past hidden auth fields`);

    const formBoot = await page.evaluate(() => performance.timeOrigin);
    await page.evaluate(() => {
      const form = document.createElement('form'); form.id = 'visible-update-draft';
      form.innerHTML = '<input aria-label="Visible unsaved name" value="Keep my name">'; document.body.append(form);
    });
    revision++;
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.getByRole('status', { name: 'App update' }).waitFor();
    assert.equal(await page.evaluate(() => performance.timeOrigin), formBoot);
    assert.equal(await page.getByLabel('Visible unsaved name').inputValue(), 'Keep my name');
    await page.evaluate(() => { document.getElementById('visible-update-draft').hidden = true; });
    await page.waitForFunction(old => performance.timeOrigin !== old, formBoot, { timeout: 15000 });
    console.log(`${width}px: visible form survives update; hiding the cached screen resumes activation`);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
