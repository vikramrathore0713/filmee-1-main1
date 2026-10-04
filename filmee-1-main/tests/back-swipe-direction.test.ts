import { describe, expect, it } from 'vitest';
import { backSwipeDirection } from '../utils/backSwipeDirection';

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
