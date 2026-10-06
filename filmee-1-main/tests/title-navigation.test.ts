import { describe, expect, it, vi } from 'vitest';
import { openReviewTitle } from '../utils/titleNavigation';
import type { Review } from '../types';

describe('review title handoff', () => {
    it('passes known artwork without confusing the personal score or review text with catalogue metadata', () => {
        const navigate = vi.fn();
        openReviewTitle(navigate, { movieId: '42', movieTitle: 'Known series', moviePoster: '/poster.jpg',
            movieBackdrop: '/backdrop.jpg', movieYear: 2026, mediaType: 'tv', rating: 5, text: 'My personal review' } as Review);
        expect(navigate).toHaveBeenCalledWith('/tv/42', { state: { titleSeed: {
            id: '42', title: 'Known series', poster: '/poster.jpg', backdrop: '/backdrop.jpg', year: 2026, media_type: 'tv',
        } } });
    });
});
