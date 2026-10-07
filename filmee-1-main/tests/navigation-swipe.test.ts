import { describe, expect, it } from 'vitest';
import { isNavigationSwipeStart, navigationSwipeDirection, swipeTabDestination } from '../utils/navigationSwipe';

describe('navigation gesture policy', () => {
    it.each([360, 393, 440])('excludes the left quarter on a %dpx phone', width => {
        for (const fraction of [-0.1, 0, 0.01, 0.249, 1.01]) expect(isNavigationSwipeStart(width * fraction, width)).toBe(false);
        for (const fraction of [0.25, 0.5, 0.75, 0.99, 1]) expect(isNavigationSwipeStart(width * fraction, width)).toBe(true);
    });
    it.each([[2, 8], [60, -150], [102, -270], [20, 20], [-40, -80]])('leaves reading movement (%d, %d) native', (dx, dy) => {
        expect(navigationSwipeDirection(dx, dy)).toBe('native');
    });
    it.each([[7, 3], [18, -16], [26, 20], [-26, 20]])('waits for unambiguous intent (%d, %d)', (dx, dy) => {
        expect(navigationSwipeDirection(dx, dy)).toBe('pending');
    });
    it('accepts both directions with the same horizontal threshold', () => {
        expect(navigationSwipeDirection(60, 40)).toBe('back');
        expect(navigationSwipeDirection(-60, 40)).toBe('forward');
    });
    it('cycles Home, Popular, Notifications and Profile in both directions', () => {
        let path = '/home';
        const forwards = ['/popular', '/notifications', '/profile', '/home'];
        for (const next of forwards) { path = swipeTabDestination(path, 'forward')!; expect(path).toBe(next); }
        for (const next of ['/profile', '/notifications', '/popular', '/home']) {
            path = swipeTabDestination(path, 'back')!; expect(path).toBe(next);
        }
    });
    it('leaves Create and detail routes out of the tab cycle', () => {
        for (const path of ['/compose', '/review', '/review/42', '/profile/avery', '/movie/42', '/search']) {
            expect(swipeTabDestination(path, 'forward')).toBeUndefined();
            expect(swipeTabDestination(path, 'back')).toBeUndefined();
        }
    });
});
