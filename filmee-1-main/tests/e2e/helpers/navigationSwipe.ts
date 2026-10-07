import type { Page } from '@playwright/test';

/** Exercise the same native touch listeners in Chromium and WebKit. */
export async function navigationSwipe(page: Page, xFraction: number, deltaFraction: number, yFraction = 0.5, cancelled = false) {
    return page.evaluate(({ xFraction, deltaFraction, yFraction, cancelled }) => {
        const target = document.querySelector('[data-review-route-layer]') || document.querySelector('[data-app-route-viewport]')!;
        const x = innerWidth * xFraction, y = innerHeight * yFraction;
        const send = (type: string, clientX: number) => {
            const touch = { identifier: 1, target, clientX, clientY: y };
            // WebKit does not expose a constructible Touch. Supply the native
            // listener's event fields without relying on that browser-only constructor.
            const event = new Event(type, { bubbles: true, cancelable: true });
            Object.defineProperties(event, {
                touches: { value: type === 'touchend' || type === 'touchcancel' ? [] : [touch] },
                changedTouches: { value: [touch] },
            });
            target.dispatchEvent(event);
            return event.defaultPrevented;
        };
        send('touchstart', x);
        const prevented = send('touchmove', x + innerWidth * deltaFraction);
        send(cancelled ? 'touchcancel' : 'touchend', x + innerWidth * deltaFraction);
        return prevented;
    }, { xFraction, deltaFraction, yFraction, cancelled });
}
