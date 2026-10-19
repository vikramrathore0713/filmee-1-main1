import type { Movie } from '../types';
import type { TrackerMovie } from '../services/bmsTrackerService';
import type { PredictMovie } from '../types/predict';
import { trackerEligible } from './bmsTracker.js';

export function filmeeInterestMovies(tracker: TrackerMovie[], predictions: PredictMovie[], days = 120): Movie[] {
    const unique = new Map<string, Movie>();
    for (const row of [...tracker, ...predictions]) {
        if (!/^[1-9]\d*$/.test(row.movieId) || !trackerEligible({ ...row, upcoming: true }, days)) continue;
        if (unique.has(row.movieId)) continue;
        unique.set(row.movieId, {
            id: row.movieId, title: row.title, poster: row.posterPath ? `https://image.tmdb.org/t/p/w185${row.posterPath}` : '',
            release_date: row.releaseDate || '', releasePending: !row.releaseDate,
            year: row.releaseDate ? Number(row.releaseDate.slice(0, 4)) : undefined, media_type: 'movie',
        });
    }
    return [...unique.values()];
}
