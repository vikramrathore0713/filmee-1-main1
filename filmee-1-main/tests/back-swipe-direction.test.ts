import { describe, expect, it } from 'vitest';
import { backSwipeDirection, browserOwnsBackSwipe } from '../utils/backSwipeDirection';

describe('back swipe intent', () => {
    it.each([[0, 0], [7, 3], [18, -16], [26, 20], [80, 65]])(
        'leaves small or ambiguous movement (%d, %d) to native input', (dx, dy) => {
            expect(backSwipeDirection(dx, dy)).toBe('pending');
        },
    );

    it.each([[2, 8], [60, -150], [102, -270], [20, 20], [-21, 0], [-40, -20]])(
        'rejects vertical or leftward movement (%d, %d)', (dx, dy) => {
            expect(backSwipeDirection(dx, dy)).toBe('native');
        },
    );

    it.each([[20, 0], [60, 40], [200, -12]])(
        'accepts deliberate, clearly horizontal Back movement (%d, %d)', (dx, dy) => {
            expect(backSwipeDirection(dx, dy)).toBe('back');
        },
    );
});

describe('browser Back gesture ownership', () => {
    const iphone = {
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.2 Mobile/15E148 Safari/604.1',
        platform: 'iPhone', maxTouchPoints: 5, standalone: false,
    };

    it('reserves the edge where the supplied iPhone trace started', () => {
        expect(browserOwnsBackSwipe(4, iphone)).toBe(true);
        expect(browserOwnsBackSwipe(23.99, iphone)).toBe(true);
    });

    it('keeps the custom gesture outside the reserved edge, including the successful middle swipe', () => {
        expect(browserOwnsBackSwipe(24, iphone)).toBe(false);
        expect(browserOwnsBackSwipe(187, iphone)).toBe(false);
    });

    it('keeps screen-edge swipes custom in the installed PWA', () => {
        expect(browserOwnsBackSwipe(4, { ...iphone, standalone: true })).toBe(false);
    });

    it('recognizes an iPad requesting the desktop website without reserving a desktop Mac edge', () => {
        const desktopAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/26.6 Safari/605.1.15';
        expect(browserOwnsBackSwipe(4, { ...iphone, userAgent: desktopAgent, platform: 'MacIntel' })).toBe(true);
        expect(browserOwnsBackSwipe(4, { ...iphone, userAgent: desktopAgent, platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false);
    });

    it('keeps the Android custom edge gesture', () => {
        expect(browserOwnsBackSwipe(4, { ...iphone, userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36',
            platform: 'Linux aarch64' })).toBe(false);
    });
});
