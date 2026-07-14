import type { Review } from '../types';

type ReviewLinkSource = Pick<Review, 'id' | 'isRetweet' | 'originalId'>;

/** Reposts should always resolve to the original review's durable public URL. */
export function getCanonicalReviewId(review: ReviewLinkSource): string {
    return review.isRetweet && review.originalId ? review.originalId : review.id;
}

export function getReviewPath(review: ReviewLinkSource): string {
    return `/review/${encodeURIComponent(getCanonicalReviewId(review))}`;
}

