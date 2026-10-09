import { describe, expect, it } from 'vitest';
import { HOME_TOUR_INACTIVITY_MS, insetHomeTourViewport, positionHomeTourCard, shouldShowHomeTour } from '../utils/homeTour';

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

describe('home tour positioning', () => {
    const mobile = { top: 0, left: 0, width: 390, height: 844 };

    it('keeps the Create card immediately above bottom navigation instead of at the screen top', () => {
        const create = { top: 746, left: 152, width: 85, height: 64 };
        const position = positionHomeTourCard(create, 270, mobile, 'above');
        expect(position.placement).toBe('above');
        expect(position.top + 270).toBe(create.top - 18);
        expect(position.left).toBe(12);
        expect(position.width).toBe(366);
    });

    it('puts a desktop navigation explanation to the right of the actual button', () => {
        const create = { top: 420, left: 8, width: 56, height: 56 };
        const position = positionHomeTourCard(create, 270, { top: 0, left: 0, width: 1440, height: 900 }, 'above');
        expect(position.placement).toBe('right');
        expect(position.left).toBe(create.left + create.width + 18);
        expect(position.top + 135).toBe(create.top + 28);
    });

    it('keeps a top search card below its target and within a narrow screen', () => {
        const search = { top: 28, left: 315, width: 44, height: 44 };
        const position = positionHomeTourCard(search, 290, { ...mobile, width: 360, height: 640 }, 'below');
        expect(position.placement).toBe('below');
        expect(position.top).toBe(search.top + search.height + 18);
        expect(position.left + position.width).toBeLessThanOrEqual(348);
    });

    it('allows the card content to scroll without covering its target on a short phone', () => {
        const create = { top: 330, left: 138, width: 85, height: 64 };
        const position = positionHomeTourCard(create, 450, { ...mobile, height: 430 }, 'above');
        expect(position.maxHeight).toBe(300);
        expect(position.top).toBe(12);
        expect(position.top + position.maxHeight).toBe(create.top - 18);
    });

    it('centers a bounded installation guide between the iOS status bar and home indicator', () => {
        const usable = insetHomeTourViewport(mobile, { top: 59, bottom: 34, left: 0, right: 0 });
        const position = positionHomeTourCard(null, 1200, usable, 'below', Math.min(600, usable.height * 0.82));
        expect(position.maxHeight).toBe(600);
        expect(position.top).toBeGreaterThan(59 + 12);
        expect(position.top + position.maxHeight).toBeLessThan(844 - 34 - 12);
        expect(position.top + position.maxHeight / 2).toBe(usable.top + usable.height / 2);
    });

    it('reserves landscape side insets and follows a shifted visual viewport', () => {
        const usable = insetHomeTourViewport({ top: 28, left: 0, width: 844, height: 330 }, { top: 0, bottom: 21, left: 59, right: 59 });
        const position = positionHomeTourCard(null, 900, usable, 'below', usable.height * 0.82);
        expect(position.left).toBeGreaterThanOrEqual(59 + 12);
        expect(position.left + position.width).toBeLessThanOrEqual(844 - 59 - 12);
        expect(position.top).toBeGreaterThan(28 + 12);
        expect(position.top + position.maxHeight).toBeLessThan(28 + 330 - 21 - 12);
    });
});
