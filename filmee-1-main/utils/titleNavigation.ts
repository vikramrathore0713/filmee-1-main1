import type { NavigateFunction } from 'react-router-dom';
import type { Movie, Review } from '../types';

/** Pass public title information already painted in the source card. */
export function openTitle(navigate: NavigateFunction, title: Movie) {
    const media = title.media_type === 'tv' ? 'tv' : 'movie';
    navigate(`/${media}/${title.id}`, {state: {titleSeed: {...title, id: String(title.id), media_type: media}}});
}

/** A member's review score is not the title's catalogue score. */
export function openReviewTitle(navigate: NavigateFunction, review: Review) {
    openTitle(navigate, {
        id: review.movieId,
        title: review.movieTitle,
        poster: review.moviePoster,
        backdrop: review.movieBackdrop,
        year: review.movieYear,
        media_type: review.mediaType || 'movie',
    });
}
