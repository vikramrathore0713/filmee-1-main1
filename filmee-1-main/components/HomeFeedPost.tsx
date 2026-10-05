import { useOpenReview } from './ReviewNavigation';
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { FeedPost } from './FeedPost';
import { mockDb } from '../mockDb';
import type { Dialog, FeedItem, Review } from '../types';
import { getBadgeTier } from '../utils/badgeUtils';
import { formatRelativeTime } from '../utils/dateUtils';
import { getCanonicalReviewId } from '../utils/reviewLinks';
import { getOriginalPostForAction, isOriginalPostAuthor } from '../utils/postOwnership';
import { useScrollDiagnosticState } from './ScrollDiagnostics';
import { openTitle, openReviewTitle } from '../utils/titleNavigation';

export type HomeFeedAction =
    | { type: 'openDialog' | 'replyDialog' | 'editDialog' | 'deleteDialog'; post: Dialog }
    | { type: 'replyReview' | 'editReview' | 'deleteReview'; post: Review };

interface HomeFeedPostProps {
    item: FeedItem;
    reviewCount: number;
    viewerId?: string;
    viewerUsername?: string;
    onAction: (action: HomeFeedAction) => void;
}

// Firestore recreates document objects on every snapshot. Compare small record
// fields and arrays so a like on one post doesn't redraw all the other posts.
function sameRecord(left: Record<string, unknown>, right: Record<string, unknown>, viewerId?: string) {
    if (left === right) return true;
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length && keys.every(key => {
        const a = left[key];
        const b = right[key];
        if (Object.is(a, b)) return true;
        if (key === 'likedBy' || key === 'repostedBy') {
            return Boolean(viewerId && Array.isArray(a) && a.includes(viewerId))
                === Boolean(viewerId && Array.isArray(b) && b.includes(viewerId));
        }
        if (Array.isArray(a) && Array.isArray(b)) {
            return a.length === b.length && a.every((value, index) => Object.is(value, b[index]) || (
                value && b[index] && typeof value === 'object' && typeof b[index] === 'object'
                && Object.keys(value).length === Object.keys(b[index]).length
                && Object.keys(value).every(field => Object.is(value[field], b[index][field]))
            ));
        }
        return Boolean(a && b && typeof a === 'object' && typeof b === 'object'
            && Object.keys(a).length === Object.keys(b).length
            && Object.keys(a).every(field => Object.is(
                (a as Record<string, unknown>)[field], (b as Record<string, unknown>)[field],
            )));
    });
}

export const HomeFeedPost = React.memo(function HomeFeedPost({
    item, reviewCount, viewerId, viewerUsername, onAction,
}: HomeFeedPostProps) {
    useScrollDiagnosticState('HomeFeedPost', () => ({ id: item.id, type: item.type, key: `${item.type}:${item.id}`, viewerId }));
    const navigate = useNavigate();
    const openReviewPage = useOpenReview();
    const tier = getBadgeTier(reviewCount);
    const autoBadge = tier === 'beginner' ? 'bronze' : tier === 'movie-buff' ? 'silver' : tier === 'seasoned' ? 'gold' : undefined;
    const post = item.payload as Dialog | Review;
    const badge = post.userVerificationBadge === 'blue' ? 'blue' : (autoBadge || post.userVerificationBadge || undefined);
    const isOwner = isOriginalPostAuthor(post, viewerId, viewerUsername);
    const retweetedBy = post.isRetweet
        ? (post.retweetedByUsername && post.retweetedByUsername === viewerUsername ? 'You' : post.retweetedBy)
        : undefined;
    const stats = { likes: post.likes || 0, retweets: post.reposts || 0, comments: post.comments || 0 };
    const isLiked = Boolean(viewerId && post.likedBy?.includes(viewerId));
    const isRetweeted = Boolean(viewerId && post.repostedBy?.includes(viewerId));

    if (item.type === 'dialog') {
        const dialog = post as Dialog;
        const username = dialog.username || dialog.user.toLowerCase().replace(/\s+/g, '');
        const linkedMovie = dialog.predictionMovie || dialog.movieTags?.[0];
        const linkedMediaType = dialog.predictionMovie?.mediaType || dialog.movieTags?.[0]?.media_type || 'movie';
        return (
            <FeedPost
                variant="home"
                id={dialog.id}
                user={{ name: dialog.user, username, avatar: dialog.userAvatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(username)}`, verificationBadge: badge }}
                content={dialog.text}
                timestamp={formatRelativeTime(dialog.createdAt)}
                stats={stats}
                image={dialog.imageUrl}
                videoUrl={dialog.videoUrl}
                videoStartTime={dialog.videoStartTime}
                videoEndTime={dialog.videoEndTime}
                movieTags={dialog.movieTags}
                isLiked={isLiked}
                isRetweeted={isRetweeted}
                isRetweet={!!dialog.isRetweet}
                retweetedBy={retweetedBy}
                isPrediction={dialog.isPrediction}
                predictionMovie={dialog.predictionMovie}
                onLike={() => mockDb.toggleDialogLike(dialog.id)}
                onRetweet={shouldRepost => mockDb.toggleDialogRepost(dialog.id, shouldRepost)}
                onComment={() => onAction({ type: 'replyDialog', post: dialog })}
                onUserClick={() => navigate(`/profile/${username}`)}
                movieDetailPath={linkedMovie ? `/${linkedMediaType}/${linkedMovie.id}` : undefined}
                onMovieClick={linkedMovie ? () => openTitle(navigate, { id: String(linkedMovie.id),
                    title: linkedMovie.title, poster: linkedMovie.poster || '', media_type: linkedMediaType }) : undefined}
                onEdit={isOwner && !dialog.isPrediction ? () => onAction({ type: 'editDialog', post: getOriginalPostForAction(dialog) }) : undefined}
                onDelete={isOwner ? () => onAction({ type: 'deleteDialog', post: getOriginalPostForAction(dialog) }) : undefined}
                onClick={() => onAction({ type: 'openDialog', post: dialog })}
            />
        );
    }

    if (item.type !== 'review_real') return null;
    const review = post as Review;
    return (
        <FeedPost
            variant="home"
            id={review.id}
            user={{ name: review.userDisplayName, username: review.userUsername, avatar: review.userAvatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(review.userUsername)}`, verificationBadge: badge }}
            content={review.text}
            timestamp={formatRelativeTime(review.createdAt)}
            stats={stats}
            movie={{ title: review.movieTitle, year: review.movieYear, rating: review.rating, ratingMode: review.ratingMode, poster: review.moviePoster, backdrop: review.movieBackdrop }}
            shareReview={review}
            isLiked={isLiked}
            isRetweeted={isRetweeted}
            isRetweet={!!review.isRetweet}
            isSpoiler={review.isSpoiler}
            retweetedBy={retweetedBy}
            onLike={() => mockDb.toggleReviewLike(getCanonicalReviewId(review))}
            onRetweet={shouldRepost => mockDb.toggleReviewRepost(getCanonicalReviewId(review), shouldRepost)}
            onComment={() => onAction({ type: 'replyReview', post: review })}
            onUserClick={() => navigate(`/profile/${review.userUsername}`)}
            movieDetailPath={`/${review.mediaType || 'movie'}/${review.movieId}`}
            onMovieClick={() => openReviewTitle(navigate, review)}
            onEdit={isOwner ? () => onAction({ type: 'editReview', post: getOriginalPostForAction(review) }) : undefined}
            onDelete={isOwner ? () => onAction({ type: 'deleteReview', post: getOriginalPostForAction(review) }) : undefined}
            onClick={() => openReviewPage(review)}
        />
    );
}, (previous, next) => (
    previous.item.type === next.item.type && previous.item.id === next.item.id
    && previous.reviewCount === next.reviewCount
    && previous.viewerId === next.viewerId && previous.viewerUsername === next.viewerUsername
    && previous.onAction === next.onAction
    && sameRecord(previous.item.payload, next.item.payload, next.viewerId)
));
