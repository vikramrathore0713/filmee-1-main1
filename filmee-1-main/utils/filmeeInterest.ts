import type { Movie } from '../types';
import type { PredictMovie } from '../types/predict';
import { upcomingMovie } from './predict.js';

export function filmeeInterestMovies(predictions: PredictMovie[], days = 120): Movie[] {
    const unique = new Map<string, Movie>();
    for (const row of predictions) {
        if (!/^[1-9]\d*$/.test(row.movieId) || !upcomingMovie({ ...row, upcoming: true }, days)) continue;
        if (unique.has(row.movieId)) continue;
        unique.set(row.movieId, {
            id: row.movieId, title: row.title, poster: row.posterPath ? `https://image.tmdb.org/t/p/w185${row.posterPath}` : '',
            release_date: row.releaseDate || '', releasePending: !row.releaseDate,
            year: row.releaseDate ? Number(row.releaseDate.slice(0, 4)) : undefined, media_type: 'movie',
        });
    }
    return [...unique.values()];
}
