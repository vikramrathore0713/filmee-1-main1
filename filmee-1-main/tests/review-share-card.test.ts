import { describe, expect, it } from 'vitest';
import {
  chooseReviewShareArtworkSources,
  getReviewShareTheme,
  REVIEW_SHARE_FORMATS,
  reviewShareFileName,
} from '../utils/reviewShareCard';
import type { Review } from '../types';

const review = {
  movieTitle: 'The Last Horizon',
} as Review;

describe('review share formats', () => {
  it.each(['', 'dark', 'light'])('uses the app theme with dark as the default (%s)', className => {
    const previous = document.documentElement.className;
    try {
      document.documentElement.className = className;
      expect(getReviewShareTheme()).toBe(className === 'light' ? 'light' : 'dark');
    } finally { document.documentElement.className = previous; }
  });

  it('offers square, story, and landscape exports at the intended dimensions', () => {
    expect(REVIEW_SHARE_FORMATS).toEqual({
      square: { label: 'Square', detail: '1:1', width: 1080, height: 1080 },
      story: { label: 'Story', detail: '9:16', width: 1080, height: 1920 },
      landscape: { label: 'Wide', detail: '16:9', width: 1600, height: 900 },
    });
  });

  it('uses the square format name in downloaded files', () => {
    expect(reviewShareFileName(review, 'square')).toBe('filmee-the-last-horizon-square.png');
  });

  it('assigns different TMDB artwork to wide, square, and story cards when available', () => {
    const artwork = chooseReviewShareArtworkSources({
      ...review,
      movieId: '42',
      movieBackdrop: 'https://image.tmdb.org/t/p/w1280/primary.jpg',
      moviePoster: 'https://image.tmdb.org/t/p/w780/poster-primary.jpg',
    }, {
      backdrops: [
        { file_path: '/primary.jpg', width: 1920, height: 1080, vote_average: 5, iso_639_1: null },
        { file_path: '/alternate-square.jpg', width: 1920, height: 1080, vote_average: 4, iso_639_1: null },
        { file_path: '/alternate-story.jpg', width: 1920, height: 1080, vote_average: 3, iso_639_1: null },
      ],
      posters: [
        { file_path: '/poster-primary.jpg', width: 1000, height: 1500, vote_average: 5, iso_639_1: 'en' },
        { file_path: '/poster-alternate.jpg', width: 1000, height: 1500, vote_average: 4, iso_639_1: null },
      ],
    });

    expect(artwork.landscape.backdrop).toContain('/primary.jpg');
    expect(artwork.square.backdrop).toContain('/alternate-square.jpg');
    expect(artwork.square.backdrop).not.toBe(artwork.landscape.backdrop);
    expect(artwork.story.poster).toContain('/poster-primary.jpg');
  });

  it('falls back to saved review artwork when TMDB has no alternates', () => {
    const savedReview = {
      ...review,
      movieId: '42',
      movieBackdrop: '/only-backdrop.jpg',
      moviePoster: '/only-poster.jpg',
    } as Review;
    const artwork = chooseReviewShareArtworkSources(savedReview);

    expect(artwork.landscape.backdrop).toBe(savedReview.movieBackdrop);
    expect(artwork.square.backdrop).toBe(savedReview.movieBackdrop);
    expect(artwork.story.poster).toBe(savedReview.moviePoster);
  });
});
