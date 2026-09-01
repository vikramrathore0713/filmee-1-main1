import { describe, expect, it } from 'vitest';
import { HOME_TOUR_INACTIVITY_MS, shouldShowHomeTour } from '../utils/homeTour';

describe('home tour eligibility', () => {
    const now = Date.UTC(2026, 8, 1);

    it('shows the tour on a first recorded home visit', () => {
        expect(shouldShowHomeTour(undefined, now)).toBe(true);
        expect(shouldShowHomeTour('not-a-date', now)).toBe(true);
    });

    it('does not repeat for active members but returns after six months away', () => {
        expect(shouldShowHomeTour(new Date(now - 14 * 24 * 60 * 60 * 1000).toISOString(), now)).toBe(false);
        expect(shouldShowHomeTour(new Date(now - HOME_TOUR_INACTIVITY_MS).toISOString(), now)).toBe(true);
    });
});
