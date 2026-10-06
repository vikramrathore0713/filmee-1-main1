import type { Review } from '../types';

/** Show the original review's posting date, never a repost or movie release date. */
export function formatReviewShareDate(review: Pick<Review, 'createdAt' | 'isRetweet' | 'originalCreatedAt'>): string {
    const value = review.isRetweet ? review.originalCreatedAt : review.createdAt;
    if (!value) return '';
    const calendar = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(value);
    if (!calendar) return '';
    const [, year, month, day] = calendar.map(Number);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return '';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}
