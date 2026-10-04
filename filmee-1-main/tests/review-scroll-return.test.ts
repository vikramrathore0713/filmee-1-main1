import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { restoreNavigationScroll } from '../utils/restoreNavigationScroll';

let position = 1347;
let stop: (() => void) | undefined;
let originalUrl: string;
let originalState: unknown;

function browserReset(top = 0) {
    position = top;
    window.dispatchEvent(new Event('scroll'));
}

function touch(type: 'touchstart' | 'touchmove', x: number, y: number) {
    const event = new Event(type);
    Object.defineProperty(event, 'touches', { value: [{ clientX: x, clientY: y }] });
    window.dispatchEvent(event);
}

beforeEach(() => {
    vi.useFakeTimers();
    position = 1347;
    originalUrl = location.href;
    originalState = history.state;
    history.replaceState({ key: 'fourth-review-feed' }, '', '/home');
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => position });
    vi.mocked(window.scrollTo).mockImplementation((options: ScrollToOptions | number) => {
        position = typeof options === 'number' ? options : options.top ?? 0;
    });
});

afterEach(() => {
    stop?.();
    stop = undefined;
    history.replaceState(originalState, '', originalUrl);
    vi.clearAllTimers();
    vi.useRealTimers();
});

describe('review Back scroll ownership', () => {
    it('keeps the saved post through late resets without extending an arbitrary timeout', () => {
        stop = restoreNavigationScroll(1347, { untilInteraction: true });
        for (const delay of [550, 1500, 5000]) {
            vi.advanceTimersByTime(delay);
            browserReset();
            expect(position).toBe(1347);
        }
    });

    it('corrects the scroll before existing feed listeners can save a reset to zero', () => {
        let saved = position;
        const captureFeed = () => { saved = window.scrollY; };
        window.addEventListener('scroll', captureFeed);
        try {
            stop = restoreNavigationScroll(1347, { untilInteraction: true });
            vi.advanceTimersByTime(550);
            browserReset();
            expect(saved).toBe(1347);
        } finally {
            window.removeEventListener('scroll', captureFeed);
        }
    });

    it('does not interpret the end of a horizontal gesture as vertical feed intent', () => {
        stop = restoreNavigationScroll(1347, { untilInteraction: true });
        touch('touchstart', 10, 300);
        touch('touchmove', 230, 303);
        vi.advanceTimersByTime(550);
        browserReset();
        expect(position).toBe(1347);
        // A new vertical gesture must immediately give the document to the user.
        touch('touchstart', 200, 400);
        touch('touchmove', 201, 340);
        browserReset(1480);
        expect(position).toBe(1480);
        vi.advanceTimersByTime(1000);
        browserReset(1600);
        expect(position).toBe(1600);
    });

    it.each(['wheel', 'click', 'pagehide', 'popstate'])('releases listeners on %s', type => {
        stop = restoreNavigationScroll(1347, { untilInteraction: true });
        window.dispatchEvent(new Event(type));
        browserReset(0);
        expect(position).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('lets mouse or scrollbar input intentionally move the feed', () => {
        stop = restoreNavigationScroll(1347, { untilInteraction: true });
        const event = new Event('pointerdown');
        Object.defineProperty(event, 'pointerType', { value: 'mouse' });
        window.dispatchEvent(event);
        browserReset(700);
        expect(position).toBe(700);
    });

    it('allows keyboard scrolling but does not mistake typing spaces for scroll intent', () => {
        stop = restoreNavigationScroll(1347, { untilInteraction: true });
        const textarea = document.createElement('textarea');
        document.body.append(textarea);
        textarea.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
        browserReset();
        expect(position).toBe(1347);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown' }));
        browserReset(1750);
        expect(position).toBe(1750);
        textarea.remove();
    });

    it('cannot restore an old bookmark into another history entry', () => {
        stop = restoreNavigationScroll(1347, { untilInteraction: true });
        history.replaceState({ key: 'new-feed-entry' }, '', '/home');
        browserReset(420);
        expect(position).toBe(420);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('allows a new keyboard focus action to reveal its target', () => {
        stop = restoreNavigationScroll(1347, { untilInteraction: true });
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
        browserReset(200);
        expect(position).toBe(200);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('disposes restoration when the owning route stack starts a new layer or unmounts', () => {
        stop = restoreNavigationScroll(1347, { untilInteraction: true });
        stop();
        browserReset(0);
        expect(position).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('keeps the existing bounded policy for other route transitions', () => {
        stop = restoreNavigationScroll(1347);
        vi.advanceTimersByTime(301);
        browserReset(100);
        expect(position).toBe(100);
        expect(vi.getTimerCount()).toBe(0);
    });
});
