import type { ReviewRatingMode } from '../types';
import { getReviewVerdictOption } from './reviewVerdict';

/** Both methods use one persisted value; the mode prevents a star value being read as a reaction. */
export function isValidReviewRating(rating: unknown, mode: ReviewRatingMode = 'reaction'): rating is number {
    if (typeof rating !== 'number' || !Number.isFinite(rating)) return false;
    return mode === 'stars'
        ? rating >= 0.5 && rating <= 5 && Number.isInteger(rating * 2)
        : getReviewVerdictOption(rating) !== null;
}

export function getStarRatingAccent(rating: number): string {
    // Reuse the exact red, green and blue/cyan of Filmee's existing reactions.
    return getReviewVerdictOption(rating <= 2.5 ? 1 : rating <= 4 ? 3 : 4)!.accent;
}

export function getReviewRatingAccent(rating: number, mode: ReviewRatingMode = 'reaction'): string {
    if (!isValidReviewRating(rating, mode)) return '#8b5cf6';
    return mode === 'stars' ? getStarRatingAccent(rating) : getReviewVerdictOption(rating)!.accent;
}

export function getReviewRatingLabel(rating: number, mode: ReviewRatingMode = 'reaction'): string {
    if (!isValidReviewRating(rating, mode)) return '';
    return mode === 'stars' ? `${rating.toFixed(1)} out of 5 stars` : getReviewVerdictOption(rating)!.label;
}

/** One silhouette shared by the SVG controls and the exported canvas artwork. */
export const REVIEW_STAR_POINTS: readonly (readonly [number, number])[] = Array.from({ length: 10 }, (_, index) => {
    const angle = -Math.PI / 2 + index * Math.PI / 5;
    const radius = index % 2 === 0 ? 10 : 4.7;
    return [12 + Math.cos(angle) * radius, 12 + Math.sin(angle) * radius] as const;
});
export const REVIEW_STAR_POLYGON = REVIEW_STAR_POINTS.map(point => point.join(',')).join(' ');
