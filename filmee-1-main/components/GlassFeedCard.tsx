import React from 'react';
import { Heart, MessageCircle, Repeat2, Send, Play, Volume2, VolumeX, Maximize2, Lock, ShieldAlert } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Dropdown } from './Dropdown';
import { VideoModal } from './VideoModal';
import { VerificationBadge } from './VerificationBadge';
import { ImageWithFallback } from './ImageWithFallback';
import { FilmPoster } from './FilmPoster';
import { ReviewShareSheet } from './ReviewShareSheet';

import { ReportModal } from './ReportModal';
import { ExpandableText } from './ExpandableText';
import { mockDb } from '../mockDb';
import type { MovieTag, Review, ReviewRatingMode } from '../types';
import { VerdictTag } from './VerdictTag';
import { RepostMenu } from './RepostMenu';
import { rememberSpoilerReveal, wasSpoilerRevealed } from '../utils/spoilerRevealSession';
import { showAppToast } from './NetworkProvider';
import { usePostDoubleTap } from './usePostDoubleTap';
import { PostLikeHeart, type PostLikeBurst } from './PostLikeHeart';
import { useReviewCardPress } from './useReviewCardPress';
import { useReviewPrefetch } from './useReviewPrefetch';
import { haptic } from '../utils/haptics';
import { getCanonicalReviewId } from '../utils/reviewLinks';
import { scrollDiagnosticsEnabled } from '../utils/scrollDiagnostics';
import { fetchTaggedTitleBackdrop } from '../services/taggedTitleArtwork';
import '../src/styles/home-community-refinement.css';

const compactCount = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const largeCount = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 0 });
const formatCount = (count: number) => count >= 10_000
    ? largeCount.format(count)
    : count >= 1_000 ? compactCount.format(count) : count;

interface GlassFeedCardProps {
    key?: any;
    id?: string; // Added id for reporting
    user: {
        name: string;
        username: string;
        avatar: string;
        verificationBadge?: 'bronze' | 'silver' | 'blue' | 'gold';
    };
    content: string;
    timestamp: string;
    stats: {
        likes: number;
        retweets: number;
        comments: number;
    };
    movie?: {
        title: string;
        year: number;
        rating: number;
        ratingMode?: ReviewRatingMode;
        poster: string;
        backdrop?: string;
    };
    image?: string;
    videoUrl?: string;
    videoStartTime?: number;
    videoEndTime?: number;
    isLiked?: boolean;
    isRetweeted?: boolean; // User has retweeted this
    isRetweet?: boolean;   // This card IS a retweet
    retweetedBy?: string;  // Name of retweeter
    isSpoiler?: boolean;   // Added isSpoiler prop
    movieTags?: MovieTag[]; // Tagged movies in text (for dialogs)
    shareReview?: Review; // Reviews can export a shareable card directly from the feed
    // Prediction-specific props
    isPrediction?: boolean;
    predictionMovie?: {
        id: string;
        title: string;
        poster?: string;
    };
    onLike?: () => void | Promise<void>;
    onRetweet?: (shouldRepost: boolean) => void | Promise<void>;
    onComment?: () => void;
    onUserClick?: () => void;
    onMovieClick?: () => void;
    movieDetailPath?: string;
    onEdit?: () => void;
    onDelete?: () => void;
    onClick?: () => void;
    variant?: 'default' | 'home';
}

export function GlassFeedCard({
    id,
    user,
    content,
    timestamp,
    stats,
    movie,
    image,
    videoUrl,
    videoStartTime,
    videoEndTime,
    isLiked,
    isRetweeted,
    isRetweet,
    retweetedBy,
    onLike,
    onRetweet,
    onComment,
    onUserClick,
    onMovieClick,
    movieDetailPath,
    onEdit,
    onDelete,
    onClick,
    isSpoiler,
    movieTags,
    shareReview,
    isPrediction,
    predictionMovie,
    variant = 'default',
}: GlassFeedCardProps) {
    const [isPlaying, setIsPlaying] = React.useState(false);
    const [isMuted, setIsMuted] = React.useState(true);
    const [isVideoModalOpen, setIsVideoModalOpen] = React.useState(false);
    const [isReportModalOpen, setIsReportModalOpen] = React.useState(false);
    const [isShareOpen, setIsShareOpen] = React.useState(false);
    const [isRevealed, setIsRevealed] = React.useState(false);
    const [isLikePending, setIsLikePending] = React.useState(false);
    const [displayIsLiked, setDisplayIsLiked] = React.useState(Boolean(isLiked));
    const [displayLikes, setDisplayLikes] = React.useState(stats.likes);
    const [likeError, setLikeError] = React.useState<string | null>(null);
    const [isRetweetPending, setIsRetweetPending] = React.useState(false);
    const [displayIsRetweeted, setDisplayIsRetweeted] = React.useState(Boolean(isRetweeted));
    const [displayRetweets, setDisplayRetweets] = React.useState(stats.retweets);
    const [repostError, setRepostError] = React.useState<string | null>(null);
    const likePendingRef = React.useRef(false);
    const retweetPendingRef = React.useRef(false);
    const videoRef = React.useRef<HTMLVideoElement>(null);
    const homePostRef = React.useRef<HTMLElement>(null);
    const prepareReview = useReviewPrefetch(homePostRef, movie ? shareReview : undefined);
    const reviewPress = useReviewCardPress(homePostRef, Boolean(movie && onClick), shareReview ? getCanonicalReviewId(shareReview) : id, prepareReview);
    const homeLikeRef = React.useRef<HTMLButtonElement>(null);
    const burstSequence = React.useRef(0);
    const [likeBurst, setLikeBurst] = React.useState<PostLikeBurst | null>(null);
    const shouldReduceMotion = useReducedMotion();
    const isRegularSpoilerSealed = Boolean(isSpoiler && !isPrediction && !isRevealed);
    const spoilerRevealDuration = shouldReduceMotion ? 0 : 0.2;
    const repostAttribution = displayIsRetweeted
        ? 'You reposted'
        : isRetweet && retweetedBy
            ? `${retweetedBy} reposted`
            : null;

    React.useEffect(() => {
        if (likePendingRef.current) return;
        setDisplayIsLiked(Boolean(isLiked));
        setDisplayLikes(stats.likes);
    }, [isLiked, stats.likes]);

    React.useEffect(() => {
        if (retweetPendingRef.current) return;
        setDisplayIsRetweeted(Boolean(isRetweeted));
        setDisplayRetweets(stats.retweets);
    }, [isRetweeted, stats.retweets]);

    React.useEffect(() => {
        if (!repostError) return;
        const timer = window.setTimeout(() => setRepostError(null), 3000);
        return () => window.clearTimeout(timer);
    }, [repostError]);

    React.useEffect(() => {
        if (isSpoiler && !isPrediction) {
            setIsRevealed(wasSpoilerRevealed(id));
        } else {
            setIsRevealed(false);
        }
    }, [id, isPrediction, isSpoiler]);

    const revealRegularSpoiler = () => {
        rememberSpoilerReveal(id);
        setIsRevealed(true);
    };

    const handleCardClick = (event: React.MouseEvent<HTMLElement>) => {
        if (isRegularSpoilerSealed) {
            event.stopPropagation();
            revealRegularSpoiler();
            return;
        }
        onClick?.();
    };

    const togglePlay = (e: React.SyntheticEvent) => {
        e.stopPropagation();
        const video = videoRef.current;
        if (!video) return;

        if (video.paused) {
            void video.play().catch(() => setIsPlaying(false));
        } else {
            video.pause();
        }
    };

    const toggleMute = (e: React.SyntheticEvent) => {
        e.stopPropagation();
        const video = videoRef.current;
        if (!video) return;

        video.muted = !video.muted;
        setIsMuted(video.muted);
    };

    const openFullscreen = (e: React.SyntheticEvent) => {
        e.stopPropagation();
        if (videoRef.current) {
            videoRef.current.pause();
        }
        setIsVideoModalOpen(true);
    };

    const handleTimeUpdate = () => {
        if (videoRef.current && videoEndTime) {
            if (videoRef.current.currentTime >= videoEndTime) {
                videoRef.current.currentTime = videoStartTime || 0;
                void videoRef.current.play().catch(() => setIsPlaying(false));
            }
        }
    };

    const handleVideoLoaded = () => {
        if (videoRef.current && videoStartTime) {
            videoRef.current.currentTime = videoStartTime;
        }
    };

    const handleReport = async (reason: string) => {
        if (id) {
            await mockDb.createReport(reason, id, user.username);
            showAppToast('Thanks. Your report was sent for review.', 'success');
        }
    };

    const handleRetweet = async () => {
        if (!onRetweet || retweetPendingRef.current) return;

        const previousIsRetweeted = displayIsRetweeted;
        const previousRetweets = displayRetweets;
        const nextIsRetweeted = !previousIsRetweeted;

        retweetPendingRef.current = true;
        setIsRetweetPending(true);
        setRepostError(null);
        setDisplayIsRetweeted(nextIsRetweeted);
        setDisplayRetweets(Math.max(0, previousRetweets + (nextIsRetweeted ? 1 : -1)));

        try {
            await onRetweet(nextIsRetweeted);
        } catch (error) {
            haptic('error');
            console.error('Unable to update repost', error);
            setDisplayIsRetweeted(previousIsRetweeted);
            setDisplayRetweets(previousRetweets);
            setRepostError("Couldn't update repost. Please try again.");
        } finally {
            retweetPendingRef.current = false;
            setIsRetweetPending(false);
        }
    };

    const toggleLike = async () => {
        if (!onLike || likePendingRef.current) return;
        const previousIsLiked = displayIsLiked;
        const previousLikes = displayLikes;
        haptic('lightImpact');
        likePendingRef.current = true;
        setIsLikePending(true);
        setLikeError(null);
        setDisplayIsLiked(!previousIsLiked);
        setDisplayLikes(Math.max(0, previousLikes + (previousIsLiked ? -1 : 1)));

        try {
            await onLike();
        } catch (error) {
            haptic('error');
            console.error('Unable to update like', error);
            setDisplayIsLiked(previousIsLiked);
            setDisplayLikes(previousLikes);
            setLikeError("Couldn't update like. Please try again.");
        } finally {
            likePendingRef.current = false;
            setIsLikePending(false);
        }
    };

    const handleLike = (event: React.MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        void toggleLike();
    };

    const { handleTap, cancelPendingTap, holdPendingTap, movePointer, releasePointer, cancelPointer } = usePostDoubleTap(event => {
        if (!onLike) return;
        const post = homePostRef.current?.getBoundingClientRect();
        const button = homeLikeRef.current?.getBoundingClientRect();
        if (post && button) {
            setLikeBurst({
                id: ++burstSequence.current,
                x: Math.max(36, Math.min(post.width - 36, event.clientX - post.left)),
                y: Math.max(36, event.clientY - post.top),
                destinationX: button.left + button.width / 2 - post.left,
                destinationY: button.top + button.height / 2 - post.top,
            });
        }
        // Repeated double taps acknowledge the like without ever unliking it.
        if (!displayIsLiked) void toggleLike();
    });

    const handlePostTap = (event: React.MouseEvent<HTMLElement>, onSingleTap: () => void) => {
        if (onLike) handleTap(event, onSingleTap);
        else { cancelPendingTap(); onSingleTap(); }
    };
    const isExplicitControl = (target: EventTarget) => Boolean((target as Element).closest(
        'button:not(.post-double-tap-target), a, input, textarea, select, video, [role="menu"], [contenteditable="true"]',
    ));
    const postGestureHandlers = {
        ...reviewPress,
        onPointerEnter: prepareReview,
        tabIndex: movie && onClick ? 0 : undefined,
        onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
            if (event.target !== event.currentTarget || !movie || !onClick || !['Enter', ' '].includes(event.key)) return;
            event.preventDefault();
            handleCardClick(event as unknown as React.MouseEvent<HTMLElement>);
        },
        onClick: (event: React.MouseEvent<HTMLElement>) => {
            // Disabled native controls can still bubble clicks to the article.
            // Repeated taps on a pending action must not navigate into the post.
            if (isExplicitControl(event.target)) { cancelPendingTap(); return; }
            // Review navigation cannot wait for the 650ms double-tap window.
            if (movie && onClick) { cancelPendingTap(); handleCardClick(event); }
            else handlePostTap(event, () => handleCardClick(event));
        },
        onPointerDownCapture: (event: React.PointerEvent<HTMLElement>) => {
            if (isExplicitControl(event.target)) cancelPendingTap();
            else {
                holdPendingTap(event);
                // Native focus on a tall article can scroll its top into view.
                // Establish the same focus without moving the retained feed.
                if (movie && onClick && event.button === 0 && event.isPrimary !== false) event.currentTarget.focus({preventScroll:true});
            }
            reviewPress.onPointerDownCapture(event);
        },
        onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
            movePointer(event);
            reviewPress.onPointerMove(event);
        },
        onPointerUp: () => { releasePointer(); reviewPress.onPointerUp(); },
        onPointerCancel: () => { cancelPointer(); reviewPress.onPointerCancel(); },
        onClickCapture: (event: React.MouseEvent<HTMLElement>) => {
            reviewPress.onClickCapture();
            if (isExplicitControl(event.target)) cancelPendingTap();
        },
    };

    const handleShare = async (event: React.MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        if (shareReview) {
            setIsShareOpen(true);
            return;
        }
        // Dialogs have no public detail route. Share the opinion without inventing one.
        const text = isRegularSpoilerSealed || (isPrediction && !isRevealed)
            ? `@${user.username} posted ${isPrediction ? 'a prediction' : 'a spoiler'} on Filmee.`
            : `${content}\n\n— @${user.username} on Filmee`;
        try {
            if (navigator.share) {
                await navigator.share({ title: 'Filmee', text });
            } else {
                await navigator.clipboard.writeText(text);
                showAppToast('Post copied to clipboard.', 'success');
            }
        } catch (error) {
            if (error instanceof Error && error.name === 'AbortError') return;
            showAppToast("Couldn't share this post. Please try again.", 'error');
        }
    };

    const taggedMovie = variant === 'home' && !movie ? movieTags?.[0] : undefined;
    const taggedMovieKey = taggedMovie ? `${taggedMovie.media_type}:${taggedMovie.id}` : '';
    const [taggedBackdrop, setTaggedBackdrop] = React.useState<{ key: string; url: string } | null>(null);
    React.useEffect(() => {
        if (!taggedMovie || taggedMovie.backdrop) return;
        const controller = new AbortController();
        void fetchTaggedTitleBackdrop(taggedMovie.id, taggedMovie.media_type, controller.signal)
            .then(url => { if (url && !controller.signal.aborted) setTaggedBackdrop({ key: taggedMovieKey, url }); })
            .catch(() => { /* Keep the poster fallback if catalogue artwork is unavailable. */ });
        return () => controller.abort();
    }, [taggedMovieKey, taggedMovie?.backdrop]);

    if (variant === 'home') {
        const chapterTitle = movie?.title || predictionMovie?.title || taggedMovie?.title;
        const chapterPoster = movie?.poster || predictionMovie?.poster || taggedMovie?.poster;
        const chapterBackdrop = movie?.backdrop || taggedMovie?.backdrop || (taggedBackdrop?.key === taggedMovieKey ? taggedBackdrop.url : undefined);
        const chapterArtwork = chapterBackdrop || chapterPoster;
        const hasMovieContext = Boolean(chapterTitle);

        const artwork = hasMovieContext ? (
            <button
                type="button"
                className="home-chapter-art post-double-tap-target group"
                data-home-artwork={chapterBackdrop ? 'backdrop' : 'poster'}
                aria-label={`Open ${chapterTitle}`}
                onClick={event => { event.stopPropagation(); handlePostTap(event, () => onMovieClick?.()); }}
                data-detail-path={movieDetailPath}
                disabled={!onMovieClick && !onLike}
            >
                <ImageWithFallback
                    src={chapterArtwork}
                    alt=""
                    fallbackIcon="film"
                    sizes="(max-width: 767px) calc(100vw - 48px), 688px"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.025] motion-reduce:transition-none"
                />
                <span className="home-chapter-art-scrim" aria-hidden="true" />
                {(movie || isPrediction) && <span
                    className="home-chapter-format"
                    data-home-post-kind={movie ? 'review' : isPrediction ? 'prediction' : 'dialog'}
                >
                    <span>{movie ? 'Review' : isPrediction ? 'Prediction' : 'Dialog'}</span>
                </span>}
                <FilmPoster
                    src={chapterPoster}
                    title={chapterTitle || 'Film'}
                    decorative
                    className="home-chapter-poster"
                    sizes="76px"
                />
                <span className="home-chapter-film">
                    <span role="heading" aria-level={3} className="home-chapter-title">{chapterTitle}</span>
                    <span className="home-chapter-film-meta">
                        {movie?.year && <span>{movie.year}</span>}
                        {movie?.rating ? <VerdictTag rating={movie.rating} ratingMode={movie.ratingMode} /> : null}
                        {isPrediction && <span className="text-amber-300">Locked prediction</span>}
                    </span>
                </span>
            </button>
        ) : null;

        const actions = (
            <div className="home-chapter-actions" aria-label="Post actions">
                <motion.button
                    type="button"
                    aria-label={`Reply. ${stats.comments} replies`}
                    onClick={event => { event.stopPropagation(); onComment?.(); }}
                    disabled={!onComment}
                    whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                >
                    <MessageCircle strokeWidth={1.8} aria-hidden="true" />
                    <span>{stats.comments > 0 ? formatCount(stats.comments) : 'Reply'}</span>
                </motion.button>

                <RepostMenu
                    isReposted={displayIsRetweeted}
                    disabled={!onRetweet || isRetweetPending}
                    onSelect={handleRetweet}
                >
                    {triggerProps => (
                        <motion.button
                            {...triggerProps}
                            type="button"
                            aria-label={`${displayIsRetweeted ? 'Remove repost' : 'Repost'}. ${displayRetweets} reposts`}
                            aria-pressed={displayIsRetweeted}
                            aria-busy={isRetweetPending}
                            disabled={!onRetweet || isRetweetPending}
                            whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                            className={displayIsRetweeted ? 'is-reposted' : ''}
                        >
                            <Repeat2 strokeWidth={displayIsRetweeted ? 2.35 : 1.8} aria-hidden="true" />
                            <span>{displayRetweets > 0 ? formatCount(displayRetweets) : 'Repost'}</span>
                        </motion.button>
                    )}
                </RepostMenu>

                <motion.button
                    type="button"
                    aria-label={`${displayIsLiked ? 'Unlike' : 'Like'}. ${displayLikes} likes`}
                    ref={homeLikeRef}
                    aria-pressed={displayIsLiked}
                    aria-busy={isLikePending}
                    onClick={handleLike}
                    disabled={!onLike || isLikePending}
                    whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                    className={displayIsLiked ? 'is-liked' : ''}
                >
                    <motion.span
                        className="inline-flex"
                        animate={shouldReduceMotion ? undefined : { scale: displayIsLiked ? [1, 1.25, 1] : 1 }}
                        transition={{ duration: 0.28, ease: 'easeOut' }}
                    >
                        <Heart className={displayIsLiked ? 'fill-current' : ''} strokeWidth={1.8} aria-hidden="true" />
                    </motion.span>
                    <span>{displayLikes > 0 ? formatCount(displayLikes) : 'Like'}</span>
                </motion.button>

                <motion.button
                    type="button"
                    aria-label={shareReview ? 'Share review card' : 'Share post'}
                    onClick={handleShare}
                    whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                >
                    <Send strokeWidth={1.8} aria-hidden="true" />
                    <span className="sr-only sm:not-sr-only">Share</span>
                </motion.button>
            </div>
        );

        return (
            <>
                <article
                    {...postGestureHandlers}
                    ref={homePostRef}
                    data-feed-card
                    data-scroll-post-id={scrollDiagnosticsEnabled ? id : undefined}
                    data-home-chapter
                    className={`home-film-chapter ${onClick ? 'cursor-pointer' : ''}`}
                    aria-label={`${movie ? 'Review' : isPrediction ? 'Prediction' : 'Dialog'} by ${user.name}`}
                >
                    {repostAttribution && (
                        <div className="home-chapter-repost">
                            <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{repostAttribution}</span>
                        </div>
                    )}

                    {(movie || isPrediction) && artwork}

                    <div className="home-chapter-body">
                        <div className="home-chapter-identity">
                            <button
                                type="button"
                                className="home-chapter-avatar post-double-tap-target"
                                aria-label={`View ${user.name}'s profile`}
                                onClick={event => {
                                    event.stopPropagation();
                                    handlePostTap(event, () => onUserClick?.());
                                }}
                            >
                                <ImageWithFallback
                                    src={user.avatar}
                                    fallbackSrc={`https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(user.username || user.name)}`}
                                    alt=""
                                    width={40}
                                    height={40}
                                    sizes="40px"
                                    className="h-full w-full object-cover"
                                />
                            </button>
                            <button
                                type="button"
                                className="post-double-tap-target min-w-0 flex-1 text-left"
                                onClick={event => {
                                    event.stopPropagation();
                                    handlePostTap(event, () => onUserClick?.());
                                }}
                            >
                                <span className="flex min-w-0 items-center gap-1.5">
                                    <span className="truncate text-[0.86rem] font-bold text-foreground">{user.name}</span>
                                    <VerificationBadge type={user.verificationBadge} size={15} />
                                    {movie && <span className="truncate text-[0.74rem] font-medium text-muted-foreground">watched this</span>}
                                </span>
                                <span className="home-chapter-metadata mt-0.5 flex min-w-0 items-center gap-1.5 text-[0.7rem] font-medium text-muted-foreground">
                                    <span className="min-w-0 truncate">@{user.username}</span>
                                    {!movie && !isPrediction && <span className="feed-dialog-label">DIALOG</span>}
                                    <span className="shrink-0">· {timestamp}</span>
                                </span>
                            </button>
                            <div onClick={event => event.stopPropagation()}>
                                <Dropdown onEdit={onEdit} onDelete={onDelete} onReport={() => setIsReportModalOpen(true)} />
                            </div>
                        </div>

                        {!hasMovieContext && isPrediction && (
                            <div className="home-dialog-label">
                                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                                <span>{isPrediction ? 'Prediction' : 'Dialog'}</span>
                            </div>
                        )}

                        <div className="home-chapter-opinion">
                            {isRegularSpoilerSealed ? (
                                <button
                                    type="button"
                                    className="home-chapter-spoiler"
                                    aria-label={`Reveal spoiler in this ${movie ? 'review' : 'dialog'}`}
                                    onClick={event => { event.stopPropagation(); revealRegularSpoiler(); }}
                                >
                                    <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                                    <span><strong>{movie ? 'Review contains spoilers' : 'Dialog contains spoilers'}</strong><small>Tap to reveal</small></span>
                                </button>
                            ) : isPrediction && !isRevealed ? (
                                <button
                                    type="button"
                                    className="home-chapter-spoiler home-chapter-spoiler--prediction"
                                    aria-label="Reveal prediction"
                                    onClick={event => { event.stopPropagation(); setIsRevealed(true); }}
                                >
                                    <Lock className="h-5 w-5" aria-hidden="true" />
                                    <span><strong>Prediction sealed</strong><small>Tap to reveal</small></span>
                                </button>
                            ) : (
                                <ExpandableText text={content} movieTags={movieTags} lineLimit={6} />
                            )}
                        </div>

                        {!movie && !isPrediction && artwork}

                        {image && (
                            <div className="home-chapter-media">
                                <img src={image} alt="Post content" className="h-full w-full object-cover" loading="lazy" decoding="async" />
                            </div>
                        )}
                        {videoUrl && (
                            <div className="group/video home-chapter-media relative bg-black">
                                <video
                                    ref={videoRef}
                                    src={videoUrl}
                                    className="h-full w-full object-contain"
                                    muted={isMuted}
                                    loop={!videoEndTime}
                                    onTimeUpdate={handleTimeUpdate}
                                    onLoadedMetadata={handleVideoLoaded}
                                    onPlay={() => setIsPlaying(true)}
                                    onPause={() => setIsPlaying(false)}
                                    onEnded={() => setIsPlaying(false)}
                                    onVolumeChange={event => setIsMuted(event.currentTarget.muted)}
                                    aria-label="Attached video"
                                    playsInline
                                />
                                <button type="button" aria-label={isPlaying ? 'Pause video' : 'Play video'} className="absolute inset-0 grid place-items-center" onClick={togglePlay}>
                                    {!isPlaying && <span className="grid h-14 w-14 place-items-center rounded-full bg-black/65 text-white"><Play className="h-6 w-6 fill-current" /></span>}
                                </button>
                                <button type="button" aria-label="Open video fullscreen" className="absolute bottom-3 right-3 z-20 grid h-11 w-11 place-items-center rounded-full bg-black/65 text-white" onClick={openFullscreen}>
                                    <Maximize2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                            </div>
                        )}

                        {actions}
                        <span className="sr-only" role={repostError || likeError ? 'alert' : 'status'} aria-live="polite">
                            {likeError || repostError || (displayIsRetweeted ? 'Reposted' : '')}
                        </span>
                    </div>
                    {likeBurst && (
                        <PostLikeHeart
                            burst={likeBurst}
                            onComplete={() => setLikeBurst(current => current?.id === likeBurst.id ? null : current)}
                        />
                    )}
                </article>

                {videoUrl && isVideoModalOpen && (
                    <VideoModal
                        isOpen={isVideoModalOpen}
                        onClose={() => setIsVideoModalOpen(false)}
                        videoUrl={videoUrl}
                        startTime={videoStartTime}
                        endTime={videoEndTime}
                        initialTime={videoRef.current?.currentTime || 0}
                    />
                )}
                {isReportModalOpen && (
                    <ReportModal
                        isOpen={isReportModalOpen}
                        onClose={() => setIsReportModalOpen(false)}
                        onSubmit={handleReport}
                    />
                )}
                {shareReview && isShareOpen && (
                    <ReviewShareSheet
                        isOpen={isShareOpen}
                        onClose={() => setIsShareOpen(false)}
                        review={shareReview}
                        isSpoilerRevealed={!shareReview.isSpoiler || isRevealed}
                    />
                )}
            </>
        );
    }

    return (
        <>
            <article
                {...postGestureHandlers}
                ref={homePostRef}
                data-feed-card
                data-scroll-post-id={scrollDiagnosticsEnabled ? id : undefined}
                className={`feed-post relative border-b border-border/60 ${onClick ? 'cursor-pointer' : ''}`}
                aria-label={`${movie ? 'Review' : isPrediction ? 'Prediction' : 'Dialog'} by ${user.name}`}
            >
                <div className="feed-post-inner relative">
                    {/* Retweet Header */}
                    {repostAttribution && (
                        <div className="feed-social-context flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                            <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{repostAttribution}</span>
                        </div>
                    )}

                    {/* Prediction Context - Always visible */}
                    {isPrediction && predictionMovie && (
                        <div className="feed-social-context flex flex-wrap items-center gap-2 text-amber-600 dark:text-amber-400">
                            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Prediction for <span className="text-amber-500">{predictionMovie.title}</span></span>
                            {isRevealed && (
                                <div className="ml-1 text-[9px] font-black uppercase tracking-[0.12em] text-green-500">
                                    Revealed
                                </div>
                            )}
                        </div>
                    )}

                    {/* Header Row - Never blurred */}
                    <div className="feed-post-header flex items-start justify-between gap-2">
                        <div className="feed-identity-rail flex min-w-0 flex-1 items-center">
                            {/* Avatar */}
                            <button
                                type="button"
                                aria-label={`View ${user.name}'s profile`}
                                className="feed-avatar-target post-double-tap-target pressable relative shrink-0 rounded-full"
                                onClick={(e) => { e.stopPropagation(); handlePostTap(e, () => onUserClick?.()); }}
                            >
                                <span className={`feed-avatar block overflow-hidden rounded-full border bg-muted ${isPrediction ? 'border-amber-500/50' : 'border-border'}`}>
                                    <ImageWithFallback
                                        src={user.avatar}
                                        fallbackSrc={`https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(user.username || user.name)}`}
                                        alt=""
                                        width={40}
                                        height={40}
                                        sizes="40px"
                                        className="h-full w-full object-cover"
                                    />
                                </span>
                            </button>

                            {/* User Info */}
                            <button
                                type="button"
                                aria-label={`View @${user.username}'s profile`}
                                className="feed-identity post-double-tap-target pressable flex min-w-0 flex-1 flex-col gap-0.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                onClick={(e) => { e.stopPropagation(); handlePostTap(e, () => onUserClick?.()); }}
                            >
                                <span className="flex w-full min-w-0 items-center gap-1.5">
                                    <span className="feed-username truncate">{user.name}</span>
                                    <VerificationBadge type={user.verificationBadge} size={16} />
                                </span>
                                <span className="feed-metadata flex w-full min-w-0 items-center gap-1">
                                    <span className="min-w-0 truncate">@{user.username}</span>
                                    <span aria-hidden="true">·</span>
                                    <span className={!movie && !isPrediction ? 'feed-dialog-label' : 'shrink-0'}>
                                        {isPrediction ? 'Prediction' : movie ? 'Review' : 'DIALOG'}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="shrink-0">{timestamp}</span>
                                </span>
                            </button>
                        </div>

                        {/* Dropdown Menu */}
                        <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                            <Dropdown
                                onEdit={onEdit}
                                onDelete={onDelete}
                                onReport={() => setIsReportModalOpen(true)}
                            />
                        </div>
                    </div>

                    {/* Content Body */}
                    <div className="feed-post-body relative">
                        {/* Prediction Spoiler Overlay - Cleaner */}
                        {isPrediction && !isRevealed && (
                            <button
                                type="button"
                                aria-label="Reveal prediction"
                                className="absolute inset-0 z-10 flex w-full flex-col items-center justify-center rounded-lg border border-amber-500/20 bg-background/95 transition-colors hover:bg-background"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setIsRevealed(true);
                                }}
                            >
                                <span className="pressable flex min-h-11 items-center gap-2 rounded-lg border border-amber-500/30 bg-background px-4 py-2 text-sm font-extrabold text-amber-500">
                                    <Lock className="h-4 w-4" aria-hidden="true" />
                                    <span>Tap to reveal prediction</span>
                                </span>
                            </button>
                        )}
                        {/* Regular spoilers use a violet sealed-review treatment; predictions retain their own amber language. */}
                        <AnimatePresence initial={false}>
                            {isRegularSpoilerSealed && (
                                <motion.button
                                    key="sealed-spoiler"
                                    type="button"
                                    aria-label={`Reveal spoiler in this ${movie ? 'review' : 'dialog'}`}
                                    exit={{ opacity: 0 }}
                                    transition={{ duration: spoilerRevealDuration, ease: [0.22, 1, 0.36, 1] }}
                                    className="group/spoiler absolute inset-0 z-10 flex min-h-11 w-full items-center justify-center overflow-hidden rounded-xl border border-violet-400/30 bg-[radial-gradient(circle_at_50%_28%,rgba(139,92,246,0.2),rgba(12,8,22,0.9)_68%)] px-4 py-5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-[2px] transition-colors duration-200 hover:border-violet-400/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        revealRegularSpoiler();
                                    }}
                                >
                                    <span
                                        className="pointer-events-none absolute inset-x-[12%] top-0 h-px bg-gradient-to-r from-transparent via-violet-300/65 to-transparent"
                                        aria-hidden="true"
                                    />
                                    <span className="relative flex min-h-11 items-center gap-3 rounded-xl border border-primary/20 bg-primary/10 px-4 py-2.5 shadow-[0_14px_40px_rgba(76,29,149,0.18)] transition-colors duration-200 group-hover/spoiler:bg-primary/15">
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-violet-300/25 bg-violet-500/12 text-violet-300 shadow-[0_0_24px_rgba(139,92,246,0.18)]">
                                            <ShieldAlert className="h-[18px] w-[18px]" aria-hidden="true" />
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block text-sm font-extrabold tracking-[-0.01em] text-foreground">
                                                {movie ? 'Review contains spoilers' : 'Dialog contains spoilers'}
                                            </span>
                                            <span className="mt-0.5 block text-xs font-semibold text-primary">Tap to reveal</span>
                                        </span>
                                    </span>
                                </motion.button>
                            )}
                        </AnimatePresence>
                        <motion.div
                            aria-hidden={isRegularSpoilerSealed || undefined}
                            inert={isRegularSpoilerSealed || undefined}
                            initial={false}
                            animate={isSpoiler && !isPrediction ? {
                                filter: isRegularSpoilerSealed ? 'blur(7px)' : 'blur(0px)',
                                opacity: isRegularSpoilerSealed ? 0.3 : 1
                            } : undefined}
                            transition={{ duration: spoilerRevealDuration, ease: [0.22, 1, 0.36, 1] }}
                            className={`${isPrediction && !isRevealed ? 'blur-lg opacity-40' : ''} ${(isRegularSpoilerSealed || (isPrediction && !isRevealed)) ? 'select-none pointer-events-none' : ''}`}
                        >
                            {/* Prediction Text Styling */}
                            {isPrediction ? (
                                <div className="relative border-l-2 border-amber-500/45 py-1 pl-4">
                                    {/* Quote indicator line */}
                                    <div className="flex items-start gap-2">
                                        <div className="feed-review-text italic">
                                            <ExpandableText text={content} movieTags={movieTags} lineLimit={6} />
                                        </div>
                                    </div>
                                </div>
                            ) : movie ? (
                                <div className="w-full">
                                    {/* Movie identity leads the review on every viewport. */}
                                    <div className="group/movie feed-movie-context">
                                        <button
                                            type="button"
                                            aria-label={`Open ${movie.title}`}
                                            className="feed-movie-link post-double-tap-target pressable flex w-full items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            onClick={(e) => { e.stopPropagation(); handlePostTap(e, () => onMovieClick?.()); }}
                                            data-detail-path={movieDetailPath}
                                        >
                                            <FilmPoster
                                                src={movie.poster}
                                                title={movie.title}
                                                className="feed-poster shrink-0"
                                                imageClassName="transition-transform duration-300 group-hover/movie:scale-[1.025] motion-reduce:transition-none"
                                            />
                                            <span className="min-w-0 flex-1">
                                                <span role="heading" aria-level={4} className="feed-movie-title block">{movie.title}</span>
                                                <span className="mt-2 flex flex-wrap items-center gap-2">
                                                    <VerdictTag rating={movie.rating} ratingMode={movie.ratingMode} />
                                                    {movie.year && <span className="feed-metadata">{movie.year}</span>}
                                                </span>
                                            </span>
                                        </button>

                                    </div>

                                    <div className="feed-review-text">
                                        <ExpandableText text={content} movieTags={movieTags} lineLimit={6} />
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div className="feed-review-text">
                                        <ExpandableText text={content} movieTags={movieTags} lineLimit={6} />
                                    </div>
                                    {image && (
                                        <div className="relative mt-3 aspect-[4/3] overflow-hidden rounded-xl bg-muted">
                                            <img
                                                src={image}
                                                alt="Post content"
                                                className="h-full w-full object-contain"
                                                loading="lazy"
                                                decoding="async"
                                            />
                                        </div>
                                    )}
                                    {videoUrl && (
                                        <div className="group/video relative mt-3 aspect-video overflow-hidden rounded-xl bg-black">
                                            <video
                                                ref={videoRef}
                                                src={videoUrl}
                                                className="w-full h-full object-contain"
                                                muted={isMuted}
                                                loop={!videoEndTime} // Native loop if no trim
                                                onTimeUpdate={handleTimeUpdate}
                                                onLoadedMetadata={handleVideoLoaded}
                                                onPlay={() => setIsPlaying(true)}
                                                onPause={() => setIsPlaying(false)}
                                                onEnded={() => setIsPlaying(false)}
                                                onVolumeChange={(event) => setIsMuted(event.currentTarget.muted)}
                                                aria-label="Attached video"
                                                playsInline
                                            />

                                            {/* The full-frame button preserves click-to-toggle and makes the same action keyboard operable. */}
                                            <button
                                                type="button"
                                                aria-label={isPlaying ? 'Pause video' : 'Play video'}
                                                className="absolute inset-0 z-10 flex cursor-pointer items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
                                                onClick={togglePlay}
                                            >
                                                {!isPlaying && (
                                                    <span className="pressable pointer-events-none flex h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white transition-colors group-hover/video:bg-black/75">
                                                        <Play className="h-7 w-7 translate-x-0.5 fill-current" aria-hidden="true" />
                                                    </span>
                                                )}
                                            </button>

                                            {/* Bottom Controls */}
                                            <div className="pointer-events-auto absolute bottom-3 right-3 z-20 flex gap-2">
                                                <button
                                                    type="button"
                                                    aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                                                    onClick={toggleMute}
                                                    className="pressable flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white hover:bg-black/75"
                                                >
                                                    {isMuted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-label="Open video fullscreen"
                                                    onClick={openFullscreen}
                                                    className="pressable flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white hover:bg-black/75"
                                                >
                                                    <Maximize2 className="h-4 w-4" aria-hidden="true" />
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </motion.div>
                    </div>

                    {/* Each icon and its count form one 44px tap target. */}
                    <div className="feed-actions" aria-label="Post actions">
                        <motion.button
                            type="button"
                            aria-label={`Reply. ${stats.comments} replies`}
                            onClick={event => { event.stopPropagation(); onComment?.(); }}
                            disabled={!onComment}
                            whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                            className="feed-action hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <span className="feed-action-icon"><MessageCircle strokeWidth={1.8} aria-hidden="true" /></span>
                            {stats.comments > 0 && <span className="feed-action-count">{formatCount(stats.comments)}</span>}
                        </motion.button>

                        <RepostMenu
                            isReposted={displayIsRetweeted}
                            disabled={!onRetweet || isRetweetPending}
                            onSelect={handleRetweet}
                        >
                            {triggerProps => (
                                <motion.button
                                    {...triggerProps}
                                    type="button"
                                    aria-label={`${displayIsRetweeted ? 'Remove repost' : 'Repost'}. ${displayRetweets} reposts`}
                                    aria-pressed={displayIsRetweeted}
                                    aria-busy={isRetweetPending}
                                    disabled={!onRetweet || isRetweetPending}
                                    whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                                    className={`feed-action hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-primary ${displayIsRetweeted ? 'text-emerald-700 dark:text-emerald-400' : 'hover:text-foreground'}`}
                                >
                                    <span className="feed-action-icon"><Repeat2 strokeWidth={displayIsRetweeted ? 2.4 : 1.8} aria-hidden="true" /></span>
                                    {displayRetweets > 0 && <span className="feed-action-count">{formatCount(displayRetweets)}</span>}
                                </motion.button>
                            )}
                        </RepostMenu>

                        <motion.button
                            type="button"
                            aria-label={`${displayIsLiked ? 'Unlike' : 'Like'}. ${displayLikes} likes`}
                            ref={homeLikeRef}
                            aria-pressed={displayIsLiked}
                            aria-busy={isLikePending}
                            onClick={handleLike}
                            disabled={!onLike || isLikePending}
                            whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                            className={`feed-action hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-primary ${displayIsLiked ? 'text-rose-700 dark:text-rose-400' : 'hover:text-foreground'}`}
                        >
                            <motion.span
                                className="feed-action-icon"
                                initial={false}
                                animate={{ scale: shouldReduceMotion || !displayIsLiked ? 1 : [1, 1.12, 1] }}
                                transition={{ duration: 0.15, ease: 'easeOut' }}
                            >
                                <Heart className={displayIsLiked ? 'fill-current' : ''} strokeWidth={1.8} aria-hidden="true" />
                            </motion.span>
                            {displayLikes > 0 && <span className="feed-action-count">{formatCount(displayLikes)}</span>}
                        </motion.button>

                        <motion.button
                            type="button"
                            aria-label={shareReview ? 'Share review card' : 'Share post'}
                            onClick={handleShare}
                            whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                            className="feed-action feed-action--share hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <span className="feed-action-icon"><Send strokeWidth={1.8} aria-hidden="true" /></span>
                        </motion.button>
                    </div>
                    <span className="sr-only" role={repostError || likeError ? 'alert' : 'status'} aria-live="polite">
                        {likeError || repostError || (displayIsRetweeted ? 'Reposted' : '')}
                    </span>
                </div>
                {likeBurst && (
                    <PostLikeHeart
                        burst={likeBurst}
                        onComplete={() => setLikeBurst(current => current?.id === likeBurst.id ? null : current)}
                    />
                )}
            </article>

            {videoUrl && isVideoModalOpen && (
                <VideoModal
                    isOpen={isVideoModalOpen}
                    onClose={() => setIsVideoModalOpen(false)}
                    videoUrl={videoUrl}
                    startTime={videoStartTime}
                    endTime={videoEndTime}
                    initialTime={videoRef.current?.currentTime || 0}
                />
            )}
            {isReportModalOpen && <ReportModal
                isOpen={isReportModalOpen}
                onClose={() => setIsReportModalOpen(false)}
                onSubmit={handleReport}
            />}
            {shareReview && isShareOpen && (
                <ReviewShareSheet
                    isOpen={isShareOpen}
                    onClose={() => setIsShareOpen(false)}
                    review={shareReview}
                    isSpoilerRevealed={!shareReview.isSpoiler || isRevealed}
                />
            )}
        </>
    );
}
