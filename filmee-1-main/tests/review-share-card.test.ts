import { describe, expect, it } from 'vitest';
import {
  REVIEW_SHARE_FORMATS,
  reviewShareFileName,
} from '../utils/reviewShareCard';
import type { Review } from '../types';

const review = {
  movieTitle: 'The Last Horizon',
} as Review;

describe('review share formats', () => {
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
});
