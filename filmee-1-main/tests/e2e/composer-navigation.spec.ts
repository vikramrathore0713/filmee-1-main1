import { expect, test, type Page } from '@playwright/test';

test.use({ video: process.env.FILMEE_CAPTURE_COMPOSER_VIDEO ? 'on' : 'off' });

const fixture = '/tests/e2e/fixtures/composer-navigation.html';
const screen = (page: Page, kind: string) => page.locator(`[data-composer-screen="${kind}"]`);
const settled = async (page: Page, kind: string) => {
    await expect.poll(() => screen(page, kind).evaluate((element: HTMLElement) => {
        const rect = element.getBoundingClientRect();
        const stack = element.parentElement!.getBoundingClientRect();
        return Math.abs(rect.left - stack.left) < 0.2;
    })).toBe(true);
    // Closing removes the outgoing layer only on motion completion.
    if (kind === 'choice') await expect(page.locator('[data-composer-screen]:not([data-composer-screen="choice"])')).toHaveCount(0);
};

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
        const viewport = new EventTarget();
        let height: number | undefined;
        let offsetTop = 0;
        Object.defineProperties(viewport, {
            height: { get: () => height ?? innerHeight - 54 }, offsetTop: { get: () => offsetTop }, scale: { value: 1 },
        });
        Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
        (window as any).__setViewport = (nextHeight: number, nextTop = 0) => {
            height = nextHeight; offsetTop = nextTop;
            viewport.dispatchEvent(new Event('resize')); viewport.dispatchEvent(new Event('scroll'));
        };
    });
    await page.route('https://**/*', route => route.abort());
    await page.route('**/mockDb.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const DEFAULT_AVATAR='/filmee-mark.svg'; export const TMDB_IMAGE_BASE=''; export const TMDB_BACKDROP_BASE='';
        const user={id:'writer',username:'writer',displayName:'Writer'};
        export const mockDb={currentUser:user,getMe:async()=>user,createDialog:async()=>({id:'posted'}),getUserReviewForMovie:async()=>null};
    ` }));
    await page.route('**/services/taggableTitleSearch.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export async function searchTaggableTitles(query,options) {
            await new Promise(resolve=>setTimeout(resolve,700));
            if(options.signal?.aborted) throw new DOMException('Aborted','AbortError');
            window.__searchCompleted=(window.__searchCompleted||0)+1;
            return {results:[],lastPage:1,totalPages:1};
        }
    ` }));
});

for (const kind of ['review', 'dialog']) {
    test(`${kind}: full-size coordinated layers, stable headers, retained Create and draft`, async ({ page, isMobile }, testInfo) => {
        const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
        await page.goto(`${fixture}?mode=choice`);
        await page.getByRole('button', { name: 'Open Create overlay' }).click();
        await settled(page, 'choice');
        const button = page.getByRole('button', { name: kind === 'review' ? 'Review' : 'Dialog', exact: true });
        await screen(page, 'choice').evaluate((element: HTMLElement) => {
            (window as any).__choice = element;
            const body = element.querySelector<HTMLElement>('.conversation-composer-body')!;
            // Exercise retained scroll even where the normal short chooser fits.
            body.firstElementChild!.setAttribute('style', 'min-height:1200px'); body.scrollTop = 90;
            element.addEventListener('click', () => { (window as any).__choiceScroll = body.scrollTop; }, { capture:true, once:true });
        });
        await page.evaluate(() => {
            (window as any).__frames = []; const start = performance.now();
            function sample() {
                const layers = [...document.querySelectorAll<HTMLElement>('[data-composer-screen]')];
                (window as any).__frames.push(layers.map(element => {
                    const rect = element.getBoundingClientRect(); const header = element.querySelector('header')!.getBoundingClientRect();
                    return { kind: element.dataset.composerScreen, left: rect.left, height: rect.height, top: header.top,
                        opacity: getComputedStyle(element).opacity };
                }));
                if (performance.now() - start < 600) requestAnimationFrame(sample);
            } requestAnimationFrame(sample);
        });
        await button.click();
        await settled(page, kind);
        expect(await page.evaluate(() => document.activeElement?.matches('input, textarea'))).toBe(false);
        const input = kind === 'review' ? page.getByRole('searchbox') : page.getByRole('textbox', { name: 'Post text' });
        await input.fill(kind === 'review' ? 'Matrix' : 'A retained dialog draft.');
        await page.evaluate(() => (window as any).__setViewport(335, 36));
        if (isMobile) await expect.poll(() => page.locator('.conversation-composer-surface').evaluate((e: HTMLElement) => Math.round(e.getBoundingClientRect().top))).toBe(36);
        await page.screenshot({ path: `/tmp/composer-${kind}-${testInfo.project.name}-keyboard.png` });
        await page.getByRole('button', { name: 'Back to post type' }).click();
        await page.evaluate(() => (window as any).__setViewport(innerHeight - 54));
        await settled(page, 'choice');
        expect(await screen(page, 'choice').evaluate((e: HTMLElement) => e === (window as any).__choice)).toBe(true);
        expect(await screen(page, 'choice').locator('.conversation-composer-body').evaluate((e: HTMLElement) => e.scrollTop)).toBe(await page.evaluate(() => (window as any).__choiceScroll));
        await button.click(); await settled(page, kind);
        await expect(input).toHaveValue(kind === 'review' ? '@Matrix' : 'A retained dialog draft.');
        if (kind === 'review') {
            await expect.poll(() => page.evaluate(() => (window as any).__searchCompleted || 0)).toBeGreaterThan(0);
            await settled(page, kind);
        }
        const frames = await page.evaluate(() => (window as any).__frames as {kind:string;left:number;height:number;top:number;opacity:string}[][]);
        const paired = frames.filter(frame => frame.length === 2);
        expect(paired.length).toBeGreaterThan(2);
        expect(paired.every(frame => Math.abs(frame[0].height-frame[1].height)<1 && Math.abs(frame[0].top-frame[1].top)<1 && frame.every(layer=>layer.opacity==='1'))).toBe(true);
        expect(paired.some(frame => frame[0].left<0 && frame[1].left>5)).toBe(true);
        expect(errors).toEqual([]);
        await page.screenshot({ path: `/tmp/composer-${kind}-${testInfo.project.name}-after.png` });
    });
}

test('rapid taps, interrupted opening, browser Back/Forward and Cancel clean up history', async ({ page }) => {
    await page.goto(fixture);
    await page.getByRole('button', { name: 'Open Create overlay' }).click(); await settled(page, 'choice');
    const initialLength = await page.evaluate(() => history.length);
    await page.getByRole('button', { name: 'Review', exact: true }).evaluate((e: HTMLElement) => { e.click(); e.click(); });
    await expect(page.getByRole('button', { name: 'Back to post type' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to post type' }).evaluate((e: HTMLElement) => e.click());
    await settled(page, 'choice');
    expect(await page.evaluate(() => history.length)).toBe(initialLength + 1);
    await page.goForward(); await settled(page, 'review');
    await page.goBack(); await settled(page, 'choice');
    await page.getByRole('button', { name: 'Dialog', exact: true }).evaluate((e: HTMLElement) => { e.click(); e.click(); });
    await page.goBack(); await settled(page, 'choice');
    await page.getByRole('button', { name: 'Dialog', exact: true }).click(); await settled(page, 'dialog');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => Boolean(history.state?.__filmeeModalLayer || history.state?.__filmeeComposer))).toBe(false);
    await expect(page.getByRole('button', { name: 'Open Create overlay' })).toBeVisible();
});

test('body scroll and feed state survive the modal session', async ({ page }) => {
    await page.goto(fixture);
    await page.getByRole('textbox', { name: 'Feed draft' }).fill('Feed state stays');
    await page.evaluate(() => { (document.activeElement as HTMLElement).blur(); scrollTo({ top:450, behavior:'instant' }); });
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(450);
    const scroll = await page.evaluate(() => scrollY);
    await page.getByRole('button', { name: 'Open Create overlay' }).click(); await settled(page,'choice');
    await page.getByRole('button', { name: 'Dialog', exact: true }).click(); await settled(page,'dialog');
    await page.getByRole('button', { name: 'Back to post type' }).click(); await settled(page,'choice');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(scroll);
    await expect(page.getByRole('textbox', { name: 'Feed draft' })).toHaveValue('Feed state stays');
});

test('route entry, inner history, refresh recovery and submission return correctly', async ({ page }) => {
    await page.goto(fixture);
    await page.getByRole('button', { name: 'Open Create route' }).click(); await settled(page, 'choice');
    await page.getByRole('button', { name: 'Dialog', exact: true }).click(); await settled(page, 'dialog');
    await page.getByRole('textbox', { name: 'Post text' }).fill('Recovered after refresh');
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('filmee:draft:v1:writer:compose:new') || '{}').data?.text)).toBe('Recovered after refresh');
    await page.reload(); await settled(page, 'dialog');
    await expect(page.getByRole('textbox', { name: 'Post text' })).toHaveValue('Recovered after refresh');
    await page.getByRole('button', { name: 'Post dialog', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Open Create route' })).toBeVisible();
});

test('reduced motion and direct composer entry stay accessible', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${fixture}?screen=compose`); await settled(page, 'choice');
    await page.getByRole('button', { name: 'Review', exact: true }).click(); await settled(page, 'review');
    await expect(screen(page, 'choice')).toHaveAttribute('inert');
    await expect(page.getByRole('button', { name: 'Review', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Back to post type' }).click(); await settled(page, 'choice');
    await expect(screen(page,'choice')).not.toHaveAttribute('inert');
});
