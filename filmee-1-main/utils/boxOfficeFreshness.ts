import type { BoxOfficeMovie } from '../services/boxOfficeService';

/** Match the record used by the worldwide headline, rather than a newer daily report. */
export function collectionFetchedAt(movie: BoxOfficeMovie): string | null {
    const worldwide = movie.records.find(record => record.metric === 'worldwide_gross' && record.scope === 'cumulative' && record.language === 'all');
    return [worldwide?.importedAt, movie.source.lastSuccessfulFetch]
        .find(value => value && Number.isFinite(Date.parse(value))) || null;
}

export function boxOfficeTimestamp(value?: string | null): string | null {
    if (!value || !Number.isFinite(Date.parse(value))) return null;
    return new Date(value).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
    }) + ' IST';
}
