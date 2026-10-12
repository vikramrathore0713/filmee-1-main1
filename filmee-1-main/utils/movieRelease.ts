import { isFutureCalendarDate, parseCalendarDate } from './dateUtils';

export interface MovieReleaseMetadata {
    release_date?: string;
    status?: string;
    release_dates?: {
        results?: { release_dates: { release_date?: string; type: number }[] }[];
    };
}

const PRE_RELEASE_STATUSES = new Set(['Rumored', 'Planned', 'In Production', 'Post Production']);

/** Production status protects upcoming titles from missing or erroneous past dates. */
export function resolveMovieRelease(movie: MovieReleaseMetadata, now = new Date()) {
    const preRelease = PRE_RELEASE_STATUSES.has(movie.status || '');
    const primary = parseCalendarDate(movie.release_date) ? movie.release_date : undefined;
    const publicDates = (movie.release_dates?.results || [])
        .flatMap(region => region.release_dates)
        // Premieres (type 1) are not a scheduled public release. Types 2–6
        // cover theatrical, digital, physical and television releases.
        .filter(release => release.type >= 2 && release.type <= 6)
        .map(release => release.release_date?.slice(0, 10))
        .filter((date): date is string => Boolean(parseCalendarDate(date)))
        .sort();
    const releaseDate = preRelease && !isFutureCalendarDate(primary, now)
        ? publicDates.find(date => isFutureCalendarDate(date, now))
        : primary || publicDates[0];

    return { releaseDate, isUnreleased: preRelease || isFutureCalendarDate(releaseDate, now) };
}

/** Dated interests expire normally; explicitly undated upcoming titles stay visible. */
export function isUpcomingInterest(movie?: { release_date?: string; releasePending?: boolean }, now = new Date()) {
    return isFutureCalendarDate(movie?.release_date, now)
        || (!parseCalendarDate(movie?.release_date) && movie?.releasePending === true);
}
