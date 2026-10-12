import { describe, expect, it } from 'vitest';
import { isUpcomingInterest, resolveMovieRelease } from '../utils/movieRelease';
import martyrs from './fixtures/exorcist-martyrs-release.json';

const now = new Date(2026, 9, 12, 12);
const dates = (date: string, type = 3) => ({ results: [{ release_dates: [{ release_date: date, type }] }] });

describe('movie release metadata', () => {
    it('resolves the live Martyrs conflict without choosing the erroneous Ukrainian date', () => {
        expect(resolveMovieRelease(martyrs, now)).toEqual({ releaseDate: '2027-03-10', isUnreleased: true });
    });
    it.each(['Rumored', 'Planned', 'In Production', 'Post Production'])('keeps %s titles upcoming despite a missing or past date', status => {
        for (const release_date of [undefined, '', 'invalid', '2026-02-30', '2026-03-11']) {
            expect(resolveMovieRelease({ status, release_date }, now)).toEqual({ releaseDate: undefined, isUnreleased: true });
        }
    });
    it('ignores premieres and malformed dates when recovering a public release', () => {
        expect(resolveMovieRelease({ status: 'Post Production', release_date: '2026-01-01', release_dates: { results: [{ release_dates: [
            { type: 1, release_date: '2026-10-20T00:00:00Z' },
            { type: 3, release_date: '2027-02-30T00:00:00Z' },
            { type: 4, release_date: '2027-03-12T00:00:00Z' },
        ] }] } }, now)).toEqual({ releaseDate: '2027-03-12', isUnreleased: true });
    });
    it('does not block released movies because another country has a future release', () => {
        expect(resolveMovieRelease({ status: 'Released', release_date: '2026-01-01', release_dates: dates('2027-03-12') }, now))
            .toEqual({ releaseDate: '2026-01-01', isUnreleased: false });
    });
    it('preserves ordinary future dates and unlocks on the release day', () => {
        expect(resolveMovieRelease({ release_date: '2026-10-13' }, now).isUnreleased).toBe(true);
        expect(resolveMovieRelease({ release_date: '2026-10-12' }, now).isUnreleased).toBe(false);
        expect(resolveMovieRelease({ release_date: '2026-10-11' }, now).isUnreleased).toBe(false);
    });
    it('uses public release evidence when the primary date is absent, while leaving unknown dates alone', () => {
        expect(resolveMovieRelease({ release_dates: dates('2027-03-12') }, now).isUnreleased).toBe(true);
        expect(resolveMovieRelease({ release_dates: dates('2026-03-12') }, now).isUnreleased).toBe(false);
        expect(resolveMovieRelease({}, now)).toEqual({ releaseDate: undefined, isUnreleased: false });
    });
    it('retains explicitly undated interests but expires dated interests on release', () => {
        expect(isUpcomingInterest({ releasePending: true }, now)).toBe(true);
        expect(isUpcomingInterest({ release_date: '2026-10-12', releasePending: true }, now)).toBe(false);
        expect(isUpcomingInterest({ release_date: '2027-03-10' }, now)).toBe(true);
        expect(isUpcomingInterest({}, now)).toBe(false);
    });
});
