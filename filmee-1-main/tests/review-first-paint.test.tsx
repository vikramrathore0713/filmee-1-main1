import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ReviewDetail } from '../components/ReviewDetail';
import type { Review } from '../types';

vi.mock('../mockDb', () => ({
    DEFAULT_AVATAR: '/filmee-mark.svg', TMDB_IMAGE_BASE: '', TMDB_BACKDROP_BASE: '',
    mockDb: { currentUser: null },
}));

const review: Review = {
    id: 'first-paint', movieId: '42', movieTitle: 'The Last Horizon', moviePoster: '/poster.jpg',
    rating: 4.5, ratingMode: 'stars', userId: 'author', userDisplayName: 'Avery Stone', userUsername: 'avery',
    text: 'The final scene stays with you.', createdAt: '2026-10-04T00:00:00Z', likes: 12,
    likedBy: [], comments: 3, reposts: 2, repostedBy: [],
};

describe('ReviewDetail before any effects or network requests', () => {
    it('paints the complete review and opaque article in its first render', () => {
        const html = renderToString(<MemoryRouter><ReviewDetail isOpen review={review} presentation="page" onClose={() => {}} /></MemoryRouter>);
        expect(html).toContain('review-detail-article');
        expect(html).toContain('The Last Horizon');
        expect(html).toContain('Avery Stone');
        expect(html).toContain(review.text);
        expect(html).toContain('4.5 out of 5 stars');
        expect(html).toMatch(/style="opacity:1;transform:none"[^>]*class="review-detail-article|class="review-detail-article[^>]*style="opacity:1;transform:none"/);
    });

    it('keeps spoilers concealed on first paint, before the spoiler effect runs', () => {
        const html = renderToString(<MemoryRouter><ReviewDetail isOpen review={{ ...review, isSpoiler: true }} presentation="page" onClose={() => {}} /></MemoryRouter>);
        expect(html).toContain('Spoilers ahead');
        expect(html).not.toContain(review.text);
    });
});
