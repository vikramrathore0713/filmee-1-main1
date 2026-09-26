import { describe, expect, it } from 'vitest';
import type { Review, UserMovie } from '../types';
import { buildProfileCoverCandidates, resolveProfileCover } from '../utils/profileCover';

const review = (overrides: Partial<Review> = {}): Review => ({
  id: 'review-1', movieId: '10', movieTitle: 'Arrival', moviePoster: '', movieBackdrop: '/arrival-wide.jpg',
  mediaType: 'movie', rating: 4, userId: 'u1', userDisplayName: 'A', userUsername: 'a', text: '',
  createdAt: '2026-01-02T00:00:00Z', likes: 0, likedBy: [], comments: 0, reposts: 0, repostedBy: [], ...overrides,
});

const saved = (id: string, title: string, backdrop: string, mediaType: 'movie' | 'tv' = 'movie') => ({
  id: `entry-${id}`, userId: 'u1', movieId: id, status: 'watched' as const, dateAdded: '2026-01-01',
  movie: { id, title, backdrop, media_type: mediaType },
}) as UserMovie;

describe('profile cover candidates', () => {
  it('uses newest review artwork first and deduplicates by media type and title id', () => {
    const candidates = buildProfileCoverCandidates(
      [review(), review({ id: 'new', movieId: '20', movieTitle: 'Dune', movieBackdrop: '/dune.jpg', createdAt: '2026-02-01T00:00:00Z' })],
      [saved('10', 'Arrival duplicate', '/duplicate.jpg'), saved('30', 'Andor', '/andor.jpg', 'tv')],
      [],
    );
    expect(candidates.map(({ title }) => title)).toEqual(['Dune', 'Arrival', 'Andor']);
  });

  it('prefers a saved cover and falls back to newest usable review artwork', () => {
    const savedCover = { imageUrl: '/saved.jpg', movieId: '1', mediaType: 'movie' as const, title: 'Saved' };
    expect(resolveProfileCover(savedCover, [review()])).toBe(savedCover);
    expect(resolveProfileCover(null, [review()])?.title).toBe('Arrival');
    expect(resolveProfileCover(null, [review({ movieBackdrop: undefined })])).toBeNull();
  });
});
