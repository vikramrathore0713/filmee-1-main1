import { describe, expect, it } from 'vitest';
import { formatReviewShareDate } from '../utils/reviewShareDate';

describe('share card posting date', () => {
    it('includes the actual review year', () => {
        expect(formatReviewShareDate({ createdAt: '2023-10-07T15:40:00.000Z' })).toBe('7 Oct 2023');
    });
    it('uses the original review date for a repost', () => {
        expect(formatReviewShareDate({ createdAt: '2026-10-07T15:40:00Z', isRetweet: true,
            originalCreatedAt: '2023-12-21T10:00:00Z' })).toBe('21 Dec 2023');
    });
    it('omits an unresolved repost date rather than using its feed timestamp', () => {
        expect(formatReviewShareDate({ createdAt: '2026-10-07T15:40:00Z', isRetweet: true })).toBe('');
    });
    it('renders a stable UTC date across a year boundary', () => {
        expect(formatReviewShareDate({ createdAt: '2025-12-31T23:30:00-02:00' })).toBe('1 Jan 2026');
    });
    it.each(['', 'unknown', '2026-02-30T12:00:00Z', '2026-13-01', '2026-00-01', '2026-10-07T99:00:00Z'])('omits missing or invalid date %s', createdAt => {
        expect(formatReviewShareDate({ createdAt })).toBe('');
    });
});
