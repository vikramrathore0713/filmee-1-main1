import React, { useId } from 'react';
import { ArrowRight, Heart, MessageCircle } from 'lucide-react';
import type { Review } from '../../types';
import { formatRelativeTime } from '../../utils/dateUtils';
import { VerificationBadge } from '../VerificationBadge';
import { VerdictTag } from '../VerdictTag';
import { getOriginalPostAuthorId } from '../../utils/postOwnership';

const MAX_VISIBLE_REVIEWS = 3;

export interface MovieReviewsSectionProps {
    reviews: Review[];
    totalCount?: number;
    onReviewClick?: (review: Review) => void;
    onViewAll?: () => void;
}

function avatarFallback(review: Review) {
    const seed = review.userUsername || review.userDisplayName || review.userId;
    return `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(seed)}`;
}

function ReviewPreview({
    review,
    onReviewClick,
}: {
    review: Review;
    onReviewClick?: (review: Review) => void;
}) {
    const displayName = review.userDisplayName || review.userUsername || 'Filmee member';
    const username = review.userUsername ? `@${review.userUsername.replace(/^@/, '')}` : null;
    const preview = review.isSpoiler
        ? 'Contains spoilers. Open the review when you are ready.'
        : review.text;

    const reviewText = (
        <span
            className={`block whitespace-pre-wrap text-[0.9375rem] leading-6 ${
                review.isSpoiler ? 'font-medium text-muted-foreground' : 'text-foreground/90'
            }`}
        >
            <span className="line-clamp-3">{preview}</span>
        </span>
    );

    return (
        <article className="rounded-2xl border border-border/70 bg-card/55 p-4 shadow-[0_14px_40px_-30px_rgba(0,0,0,0.75)] backdrop-blur-sm sm:p-5">
            <div className="flex min-w-0 items-start gap-3">
                <img
                    src={review.userAvatar || avatarFallback(review)}
                    alt={`${displayName}'s avatar`}
                    loading="lazy"
                    decoding="async"
                    className="h-10 w-10 shrink-0 rounded-full border border-border bg-muted object-cover sm:h-11 sm:w-11"
                />

                <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-start justify-between gap-3">
                        <div className="min-w-0">
                            <div className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate text-sm font-bold text-foreground sm:text-[0.9375rem]">
                                    {displayName}
                                </span>
                                <VerificationBadge
                                    userId={getOriginalPostAuthorId(review)}
                                    username={review.userUsername}
                                    size={15}
                                    className="shrink-0"
                                />
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                {username && <span className="max-w-32 truncate">{username}</span>}
                                {username && <span aria-hidden="true">·</span>}
                                <time dateTime={review.createdAt}>{formatRelativeTime(review.createdAt)}</time>
                            </div>
                        </div>

                        <VerdictTag rating={review.rating} ratingMode={review.ratingMode} />
                    </div>

                    <div className="mt-3">
                        {onReviewClick ? (
                            <button
                                type="button"
                                onClick={() => onReviewClick(review)}
                                aria-label={`Open review by ${displayName}`}
                                className="block w-full rounded-lg text-left outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                            >
                                {reviewText}
                            </button>
                        ) : (
                            reviewText
                        )}
                    </div>

                    {(review.likes > 0 || review.comments > 0) && (
                        <div className="mt-3 flex items-center gap-4 text-xs font-semibold text-muted-foreground" aria-label="Review engagement">
                            {review.likes > 0 && (
                                <span className="inline-flex items-center gap-1.5" aria-label={`${review.likes} ${review.likes === 1 ? 'like' : 'likes'}`}>
                                    <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                                    {review.likes}
                                </span>
                            )}
                            {review.comments > 0 && (
                                <span className="inline-flex items-center gap-1.5" aria-label={`${review.comments} ${review.comments === 1 ? 'comment' : 'comments'}`}>
                                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                    {review.comments}
                                </span>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </article>
    );
}

/** Compact, presentational previews of reviews written by Filmee members. */
export function MovieReviewsSection({
    reviews,
    totalCount,
    onReviewClick,
    onViewAll,
}: MovieReviewsSectionProps) {
    const headingId = useId();

    if (reviews.length === 0) return null;

    const visibleReviews = reviews.slice(0, MAX_VISIBLE_REVIEWS);
    const resolvedTotalCount = Math.max(totalCount ?? reviews.length, reviews.length);
    const hasMoreReviews = resolvedTotalCount > visibleReviews.length;

    return (
        <section aria-labelledby={headingId} className="space-y-4">
            <div className="flex items-end justify-between gap-4">
                <div>
                    <p className="text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-primary">
                        From the community
                    </p>
                    <h2 id={headingId} className="mt-1 text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                        Filmee reviews
                    </h2>
                </div>

                {hasMoreReviews && onViewAll && (
                    <button
                        type="button"
                        onClick={onViewAll}
                        aria-label={`View all ${resolvedTotalCount} reviews`}
                        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                        View all
                        <span className="text-xs text-muted-foreground" aria-hidden="true">
                            {resolvedTotalCount}
                        </span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                )}
            </div>

            <ul className="grid gap-3" aria-label="Filmee member reviews">
                {visibleReviews.map((review) => (
                    <li key={review.id}>
                        <ReviewPreview review={review} onReviewClick={onReviewClick} />
                    </li>
                ))}
            </ul>
        </section>
    );
}
