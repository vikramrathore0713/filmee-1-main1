import { useOpenReview } from './ReviewNavigation';
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { profilePath } from '../utils/profileNavigation';
import { Review } from '../types';
import { mockDb } from '../mockDb';
import { getOriginalPostAuthorId } from '../utils/postOwnership';
import { formatRelativeTime } from '../utils/dateUtils';
import { GlassFeedCard } from './GlassFeedCard';
import { openReviewTitle } from '../utils/titleNavigation';

interface ReviewCardProps {
    key?: React.Key;
    review: Review;
    onLike?: () => void;
    onRepost?: (shouldRepost: boolean) => void | Promise<void>;
    onComment?: () => void;
    onClick?: () => void;
    onEdit?: () => void;
    onDelete?: () => void;
}

/**
 * Compatibility wrapper for older call sites. Reviews now use the same card
 * grammar as Dialogs and predictions so their hierarchy and controls stay in sync.
 */
export function ReviewCard({
    review,
    onLike,
    onRepost,
    onComment,
    onClick,
    onEdit,
    onDelete,
}: ReviewCardProps) {
    const navigate = useNavigate();
    const openReviewPage = useOpenReview();
    const currentUserId = mockDb.currentUser?.id;
    const openReview = onClick ?? (() => openReviewPage(review));

    return (
        <GlassFeedCard
            id={review.id}
            user={{
                id: getOriginalPostAuthorId(review),
                name: review.userDisplayName,
                username: review.userUsername,
                avatar: review.userAvatar || '',
            }}
            content={review.text}
            timestamp={formatRelativeTime(review.createdAt)}
            stats={{
                likes: review.likes || 0,
                retweets: review.reposts || 0,
                comments: review.comments || 0,
            }}
            movie={{
                title: review.movieTitle,
                year: review.movieYear,
                rating: review.rating,
                ratingMode: review.ratingMode,
                poster: review.moviePoster,
                backdrop: review.movieBackdrop,
            }}
            shareReview={review}
            isLiked={Boolean(currentUserId && review.likedBy?.includes(currentUserId))}
            isRetweeted={Boolean(currentUserId && review.repostedBy?.includes(currentUserId))}
            isRetweet={Boolean(review.isRetweet)}
            retweetedBy={review.retweetedByUsername || review.retweetedBy}
            isSpoiler={review.isSpoiler}
            onLike={onLike}
            onRetweet={onRepost}
            onComment={onComment}
            onClick={openReview}
            onEdit={onEdit}
            onDelete={onDelete}
            onUserClick={() => navigate(profilePath(getOriginalPostAuthorId(review), review.userUsername))}
            onMovieClick={() => openReviewTitle(navigate, review)}
        />
    );
}
