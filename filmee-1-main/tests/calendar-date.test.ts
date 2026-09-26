import { describe, expect, it } from 'vitest';

import { formatCalendarDate, isFutureCalendarDate, parseCalendarDate } from '../utils/dateUtils';

describe('calendar date utilities', () => {
    it('validates ISO calendar dates and rejects impossible values', () => {
        expect(parseCalendarDate('2028-02-29')?.toISOString()).toBe('2028-02-29T00:00:00.000Z');
        expect(parseCalendarDate('2027-02-29')).toBeNull();
        expect(parseCalendarDate('2026-13-01')).toBeNull();
        expect(parseCalendarDate('09/29/2026')).toBeNull();
        expect(parseCalendarDate()).toBeNull();
    });

    it('compares release dates as local calendar days', () => {
        const lateOnReleaseDay = new Date(2026, 8, 29, 23, 59, 59);

        expect(isFutureCalendarDate('2026-09-30', lateOnReleaseDay)).toBe(true);
        expect(isFutureCalendarDate('2026-09-29', lateOnReleaseDay)).toBe(false);
        expect(isFutureCalendarDate('2026-09-28', lateOnReleaseDay)).toBe(false);
    });

    it('handles month and year boundaries', () => {
        expect(isFutureCalendarDate('2027-01-01', new Date(2026, 11, 31, 23, 59))).toBe(true);
        expect(isFutureCalendarDate('2026-12-31', new Date(2027, 0, 1, 0, 1))).toBe(false);
    });

    it('does not block actions when the date is absent or invalid', () => {
        const now = new Date(2026, 8, 29);
        expect(isFutureCalendarDate(undefined, now)).toBe(false);
        expect(isFutureCalendarDate('', now)).toBe(false);
        expect(isFutureCalendarDate('TBA', now)).toBe(false);
    });

    it('formats the declared day without a timezone shift', () => {
        expect(formatCalendarDate('2026-09-29')).toBe('September 29, 2026');
        expect(formatCalendarDate('invalid')).toBe('');
    });
});
