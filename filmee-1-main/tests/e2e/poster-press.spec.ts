import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, standalone = false) {
    await page.addInitScript(value => {
        Object.defineProperty(navigator, 'standalone', { configurable: true, value });
        const original = window.matchMedia.bind(window);
        window.matchMedia = query => {
            const result = original(query);
            if (query === '(display-mode: standalone)') Object.defineProperty(result, 'matches', { value });
            return result;
        };
    }, standalone);
    await page.route('https://**/*', route => route.abort());
    await page.goto('/tests/e2e/fixtures/poster-press.html');
    await expect(page.getByRole('button', { name: 'Discovery poster' })).toBeVisible();
}

for (const standalone of [false, true]) {
    test(`press feedback starts before navigation and releases gently (${standalone ? 'PWA' : 'browser'})`, async ({ page }) => {
        await open(page, standalone);
        const card = page.getByRole('button', { name: 'Discovery poster' });
        const original = await card.boundingBox();
        const box = original!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await expect(card).toHaveAttribute('data-poster-pressed', 'true');
        await expect(page.locator('[data-opens]')).toHaveText('0');
        await expect.poll(() => card.evaluate(node => Number(getComputedStyle(node).scale))).toBeCloseTo(0.97, 2);
        await expect.poll(() => card.evaluate(node => getComputedStyle(node).filter)).toBe('brightness(0.93)');
        await page.mouse.up();
        await expect(page.locator('[data-opens]')).toHaveText('1');
        await expect(card).not.toHaveAttribute('data-poster-pressed');
        await expect.poll(() => card.evaluate(node => getComputedStyle(node).scale)).toBe('none');
        expect(await card.boundingBox()).toEqual(original);
        await page.getByRole('link', { name: 'Poster link' }).click();
        await expect(page.locator('[data-path]')).toHaveText('/movie/42');
        expect(new URL(page.url()).pathname).toBe('/movie/42');
    });

    test(`native mobile taps give immediate feedback and one activation (${standalone ? 'PWA' : 'browser'})`, async ({ page, isMobile }) => {
        test.skip(!isMobile, 'Native touchscreen input requires a mobile browser context.');
        await open(page, standalone);
        await page.evaluate(() => {
            (window as any).__presses = [];
            document.addEventListener('pointerdown', event => {
                const surface = (event.target as Element).closest('[data-poster-pressable]');
                if (surface) (window as any).__presses.push(surface.getAttribute('data-poster-pressed'));
            });
        });
        const card = page.getByRole('button', { name: 'Discovery poster' });
        await card.tap();
        await expect(page.locator('[data-opens]')).toHaveText('1');
        expect(await page.evaluate(() => (window as any).__presses)).toEqual(['true']);
        await expect(card).not.toHaveAttribute('data-poster-pressed');
        // Touch-end's pointer-out must not cancel the next native activation.
        await card.tap();
        await expect(page.locator('[data-opens]')).toHaveText('2');
    });
}

test('native vertical scrolling cancels the press without opening a movie', async ({ page, browserName, isMobile }) => {
    test.skip(!isMobile || browserName !== 'chromium', 'Held native touch uses the Chromium input protocol.');
    await open(page, true);
    const card = page.getByRole('button', { name: 'Discovery poster' });
    const box = (await card.boundingBox())!;
    const input = await page.context().newCDPSession(page);
    const points = (y: number) => [{ x: box.x + box.width / 2, y, id: 1 }];
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(box.y + box.height - 25) });
    await expect(card).toHaveAttribute('data-poster-pressed', 'true');
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(box.y + 30) });
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(card).not.toHaveAttribute('data-poster-pressed');
    await expect(page.locator('[data-opens]')).toHaveText('0');
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
});

test('drag cancellation and rapid taps keep activation counts correct', async ({ page }) => {
    await open(page);
    const card = page.getByRole('button', { name: 'Discovery poster' });
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 15);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 15, box.y + box.height - 15);
    await expect(card).not.toHaveAttribute('data-poster-pressed');
    await page.mouse.up();
    await expect(page.locator('[data-opens]')).toHaveText('0');
    for (let i = 0; i < 8; i++) await card.click();
    await expect(page.locator('[data-opens]')).toHaveText('8');
});

test('stationary edge presses do not flicker or lose their click as the card shrinks', async ({ page }) => {
    await open(page);
    const card = page.getByRole('button', { name: 'Discovery poster' });
    for (const edge of ['left', 'right']) {
        await expect.poll(() => card.evaluate(node => getComputedStyle(node).scale)).toBe('none');
        const box = (await card.boundingBox())!;
        await page.mouse.move(edge === 'left' ? box.x + 1 : box.x + box.width - 1, box.y + box.height - 15);
        await page.mouse.down();
        await expect.poll(() => card.evaluate(node => Number(getComputedStyle(node).scale))).toBeCloseTo(0.97, 2);
        await expect(card).toHaveAttribute('data-poster-pressed', 'true');
        await page.mouse.up();
        await expect(card).not.toHaveAttribute('data-poster-pressed');
    }
    await expect(page.locator('[data-opens]')).toHaveText('2');
});

test('reduced motion keeps brightness feedback and native keyboard activation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const card = page.getByRole('button', { name: 'Discovery poster' });
    await card.focus();
    await page.keyboard.down(' ');
    await expect(card).toHaveAttribute('data-poster-pressed', 'true');
    expect(await card.evaluate(node => getComputedStyle(node).scale)).toBe('none');
    expect(await card.evaluate(node => getComputedStyle(node).filter)).toBe('brightness(0.93)');
    await page.keyboard.up(' ');
    await expect(page.locator('[data-opens]')).toHaveText('1');
});

test('feed and carousel artwork use the same full-surface press feedback', async ({ page }) => {
    await open(page);
    for (const name of ['Open Carousel film', 'Open default film', 'Open home film']) {
        const card = page.getByRole('button', { name, exact: true });
        await card.scrollIntoViewIfNeeded();
        const box = (await card.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await expect(card).toHaveAttribute('data-poster-pressed', 'true');
        await expect.poll(() => card.evaluate(node => Number(getComputedStyle(node).scale))).toBeCloseTo(0.97, 2);
        await page.mouse.up();
    }
    await expect(page.locator('[data-opens]')).toHaveText('3');
});

for (const standalone of [false, true]) {
    test(`feed movie activation runs within the click event (${standalone ? 'PWA' : 'browser'})`, async ({ page, isMobile }) => {
        await open(page, standalone);
        for (const variant of ['default', 'home']) {
            const poster = page.getByRole('button', { name: `Open ${variant} film`, exact: true });
            await poster.scrollIntoViewIfNeeded();
            // Record whether React commits the open before the next task. A
            // double-tap timeout would still be pending at that point.
            await poster.evaluate(element => {
                element.addEventListener('click', () => {
                    setTimeout(() => {
                        (window as any).__openedOnNextTask = document.querySelector('[data-opens]')?.textContent;
                    }, 0);
                }, { once: true });
            });
            if (isMobile) await poster.tap();
            else await poster.click();
            const expected = variant === 'default' ? '1' : '2';
            await expect.poll(() => page.evaluate(() => (window as any).__openedOnNextTask)).toBe(expected);
            await expect(page.locator('[data-opens]')).toHaveText(expected);
        }
    });
}
