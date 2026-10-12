import type { Page, CDPSession } from '@playwright/test';

/** Chromium uses real touch input. WebKit exercises synthetic touch-list events. */
export async function carouselTouch(page: Page, browserName: string) {
    const client: CDPSession | null = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
    if (client) await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    const send = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => {
        if (client) {
            await client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
        } else {
            await page.evaluate(({ type, x, y }) => {
                const root = document.querySelector('.filmstrip-carousel')!;
                // WebKit exposes Touch/TouchEvent but disallows their constructors.
                // These events test engine behavior, not native iOS scrolling.
                const touch = { identifier: 1, target: root, clientX: x, clientY: y,
                    pageX: x + scrollX, pageY: y + scrollY, screenX: x, screenY: y };
                const event = new Event(type.toLowerCase(), { bubbles: true, cancelable: true });
                Object.defineProperties(event, {
                    touches: { value: type === 'touchEnd' ? [] : [touch] },
                    targetTouches: { value: type === 'touchEnd' ? [] : [touch] },
                    changedTouches: { value: [touch] },
                });
                root.dispatchEvent(event);
            }, { type, x, y });
        }
    };
    return { send, client };
}

export async function animationFrames(page: Page, count = 1) {
    await page.evaluate(async count => {
        for (let frame = 0; frame < count; frame++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }, count);
}

export async function swipeFilm(page: Page, browserName: string, direction: 'left' | 'right', steps = 12) {
    const touch = await carouselTouch(page, browserName);
    const box = (await page.locator('.filmstrip-carousel').boundingBox())!;
    const start = direction === 'left' ? 0.8 : 0.2;
    const distance = direction === 'left' ? -0.6 : 0.6;
    const y = box.y + box.height / 2;
    await touch.send('touchStart', box.x + box.width * start, y);
    for (let index = 1; index <= steps; index++) {
        await touch.send('touchMove', box.x + box.width * (start + distance * index / steps), y);
        await animationFrames(page);
    }
    await touch.send('touchEnd', box.x + box.width * (start + distance), y);
}
