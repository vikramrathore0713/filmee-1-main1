import type { ProfileCover, Review, UserMovie } from '../types';

export function buildProfileCoverCandidates(
  reviews: Review[],
  watched: UserMovie[],
  watchlist: UserMovie[],
): ProfileCover[] {
  const candidates: ProfileCover[] = [];
  const seen = new Set<string>();
  const add = (candidate: ProfileCover | null) => {
    if (!candidate?.imageUrl) return;
    const key = `${candidate.mediaType}:${candidate.movieId}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(candidate);
  };

  [...reviews]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .forEach((review) => add(review.movieBackdrop ? {
      imageUrl: review.movieBackdrop,
      movieId: review.movieId,
      mediaType: review.mediaType ?? 'movie',
      title: review.movieTitle,
    } : null));

  [...watched, ...watchlist].forEach(({ movie, movieId }) => add(movie.backdrop ? {
    imageUrl: movie.backdrop,
    movieId,
    mediaType: movie.media_type === 'tv' ? 'tv' : 'movie',
    title: movie.title,
  } : null));

  return candidates;
}

export function resolveProfileCover(saved: ProfileCover | null | undefined, reviews: Review[]): ProfileCover | null {
  if (saved?.imageUrl) return saved;
  return buildProfileCoverCandidates(reviews, [], [])[0] ?? null;
}
