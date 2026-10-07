import React, { useState, useEffect, useRef, type CSSProperties } from 'react';
import { useCommentLikes } from '../hooks/useCommentLikes';
import { useNavigate } from 'react-router-dom';
import { openReviewTitle } from '../utils/titleNavigation';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { MessageCircle, Heart, Repeat2, ArrowLeft, ShieldAlert, Share2, LogIn, RefreshCw } from 'lucide-react';
import { Modal, ModalContent, Button } from './ui';
import { Review, Comment, ConversationTarget } from '../types';
import { mockDb } from '../mockDb';
import { VerificationBadge } from './VerificationBadge';
import { MentionText } from './MentionText';
import { VerdictTag } from './VerdictTag';
import { RepostMenu } from './RepostMenu';
import { ImageWithFallback } from './ImageWithFallback';
import { rememberSpoilerReveal, wasSpoilerRevealed } from '../utils/spoilerRevealSession';
import { getReviewRatingAccent } from '../utils/reviewRating';
import { getCanonicalReviewId } from '../utils/reviewLinks';
import { useScrollDiagnosticState } from './ScrollDiagnostics';
import { ReviewShareSheet } from './ReviewShareSheet';
import { haptic } from '../utils/haptics';
import { getCachedReplies, loadReviewReplies, rememberReplies, rememberReview, loadReviewAuthor } from '../utils/reviewDetailCache';
import {
    CommentAction,
    CommentActionDialog,
    ConversationComposer,
    conversationTargetFromComment,
    conversationTargetFromReview,
} from './ConversationComposer';
import { ConversationThreadList, findConversationRootId } from './ConversationThreadList';

interface ReviewDetailProps {
    isOpen: boolean;
    onClose: () => void;
    review: Review | null;
    onCommentCountChange?: (contentId: string, delta: number) => void;
    presentation?: 'modal' | 'page';
}

function ActionCount({ value, reduceMotion }: { value: number; reduceMotion: boolean }) {
    return (
        <span className="relative inline-flex min-w-[1ch] justify-center overflow-hidden text-xs font-extrabold tabular-nums">
            <AnimatePresence initial={false} mode="popLayout">
                <motion.span
                    key={value}
                    initial={reduceMotion ? false : { opacity: 0, y: 5, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -5, scale: 0.92 }}
                    transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 34, mass: 0.45 }}
                >
                    {value}
                </motion.span>
            </AnimatePresence>
        </span>
    );
}

export function ReviewDetail({ isOpen, onClose, review, onCommentCountChange, presentation = 'modal' }: ReviewDetailProps) {
    const navigate = useNavigate();
    const prefersReducedMotion = useReducedMotion();
    const reviewId = review ? getCanonicalReviewId(review) : '';
    const [comments, setComments] = useState<Comment[]>(() => getCachedReplies(reviewId) ?? []);
    const commentLikes = useCommentLikes(isOpen && review ? getCanonicalReviewId(review) : '', mockDb.currentUser?.id, setComments);
    const [loading, setLoading] = useState(Boolean(isOpen && review && !getCachedReplies(reviewId)));
    const [showRepliesSkeleton, setShowRepliesSkeleton] = useState(false);
    const [commentsError, setCommentsError] = useState(false);
    const [localReview, setLocalReview] = useState<Review | null>(review);
    const [reviewAuthorReviewCount, setReviewAuthorReviewCount] = useState(0);
    const [commentReviewCounts, setCommentReviewCounts] = useState<Record<string, number>>({});
    const [commentUserBadges, setCommentUserBadges] = useState<Record<string, 'bronze' | 'silver' | 'blue' | 'gold' | null>>({});
    const [isRetweeted, setIsRetweeted] = useState(Boolean(review?.repostedBy?.includes(mockDb.currentUser?.id || '')));
    const [isSpoilerRevealed, setIsSpoilerRevealed] = useState(Boolean(review && (!review.isSpoiler || wasSpoilerRevealed(getCanonicalReviewId(review)))));
    const [isLikePending, setIsLikePending] = useState(false);
    const [isRepostPending, setIsRepostPending] = useState(false);
    const [backdropFailed, setBackdropFailed] = useState(false);
    const [posterFailed, setPosterFailed] = useState(false);
    const likePendingRef = useRef(false);
    const repostPendingRef = useRef(false);
    const [conversationTarget, setConversationTarget] = useState<ConversationTarget | null>(null);
    const [commentAction, setCommentAction] = useState<CommentAction>(null);
    const [isShareOpen, setIsShareOpen] = useState(false);
    const [expandedThreadIds, setExpandedThreadIds] = useState<Set<string>>(() => new Set());
    const contentGenerationRef = useRef(0);
    const commentsRequestRef = useRef(0);
    const loadedReviewIdRef = useRef<string | null>(null);
    useScrollDiagnosticState('ReviewDetail', () => ({ reviewId: localReview?.id, isOpen, presentation, loading, commentsError,
        comments: comments.length, isSpoilerRevealed, isShareOpen, isLikePending, isRepostPending,
        repliesExpanded: [...expandedThreadIds].join('|'), conversationOpen: Boolean(conversationTarget),
        backdropFailed, posterFailed, reviewPropId: review?.id }));

    useEffect(() => {
        ++contentGenerationRef.current;
        if (isOpen && review) {
            const reviewId = getCanonicalReviewId(review);
            if (loadedReviewIdRef.current !== reviewId) {
                setComments(getCachedReplies(reviewId) ?? []);
                setReviewAuthorReviewCount(0);
                setCommentReviewCounts({});
                setCommentUserBadges({});
            }
            loadedReviewIdRef.current = reviewId;
            setLocalReview(review);
            setIsSpoilerRevealed(!review.isSpoiler || wasSpoilerRevealed(getCanonicalReviewId(review)));
            likePendingRef.current = false;
            repostPendingRef.current = false;
            setIsLikePending(false);
            setIsRepostPending(false);
            setBackdropFailed(false);
            setPosterFailed(false);
            setIsShareOpen(false);
            setCommentsError(false);
            setExpandedThreadIds(new Set());
            setIsRetweeted(Boolean(review.repostedBy?.includes(mockDb.currentUser?.id || '')));
            // Start reads after the existing review has had an opportunity to paint.
            let second = 0;
            const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => {
                void loadComments(reviewId);
                void loadAuthorReviewCount(review.userUsername || '');
            }); });
            return () => {
                cancelAnimationFrame(first); cancelAnimationFrame(second);
                ++contentGenerationRef.current; ++commentsRequestRef.current;
            };

        } else {
            loadedReviewIdRef.current = null;
            setComments([]);
            setReviewAuthorReviewCount(0);
            setCommentReviewCounts({});
            setCommentUserBadges({});
            setIsRetweeted(false);
            setIsSpoilerRevealed(false);
            likePendingRef.current = false;
            repostPendingRef.current = false;
            setIsLikePending(false);
            setIsRepostPending(false);
            setBackdropFailed(false);
            setPosterFailed(false);
            setConversationTarget(null);
            setCommentAction(null);
            setIsShareOpen(false);
            setCommentsError(false);
            setExpandedThreadIds(new Set());
        }
        return () => {
            ++contentGenerationRef.current;
            ++commentsRequestRef.current;
        };
    }, [isOpen, reviewId]);

    // Background refreshes update content without restarting replies, spoiler or composer state.
    useEffect(() => {
        if (!review) return;
        setLocalReview(previous => previous === review ? previous : previous && getCanonicalReviewId(previous) === reviewId ? {
            ...review,
            ...(likePendingRef.current ? { likes: previous.likes, likedBy: previous.likedBy } : {}),
            ...(repostPendingRef.current ? { reposts: previous.reposts, repostedBy: previous.repostedBy } : {}),
            comments: getCachedReplies(reviewId)?.length ?? review.comments,
        } : review);
        if (!repostPendingRef.current) setIsRetweeted(Boolean(review.repostedBy?.includes(mockDb.currentUser?.id || '')));
    }, [review]);

    useEffect(() => {
        if (!loading || comments.length) { setShowRepliesSkeleton(false); return; }
        const timer = window.setTimeout(() => setShowRepliesSkeleton(true), 200);
        return () => clearTimeout(timer);
    }, [loading, comments.length]);

    useEffect(() => {
        if (localReview) rememberReview(localReview);
    }, [localReview]);
    useEffect(() => {
        if (loadedReviewIdRef.current === reviewId && !loading && !commentsError) rememberReplies(reviewId, comments);
    }, [comments, loading, commentsError, reviewId]);

    const loadAuthorReviewCount = async (username: string) => {
        if (!username) return;
        const generation = contentGenerationRef.current;
        try {
            const author = await loadReviewAuthor(username);
            if (generation === contentGenerationRef.current) setReviewAuthorReviewCount(author.reviewsCount);
        } catch (e) {
            console.error('Failed to load author review count', e);
        }
    };

    const loadComments = async (id: string, force = false) => {
        const generation = contentGenerationRef.current;
        const request = ++commentsRequestRef.current;
        const isCurrent = () => generation === contentGenerationRef.current && request === commentsRequestRef.current;
        if (!getCachedReplies(id)?.length) setLoading(true);
        setCommentsError(false);
        try {
            const c = await loadReviewReplies(id, force);
            if (!isCurrent()) return;
            rememberReplies(id, c);
            setComments(c);

            // Update local review comment count to match actual comments
            setLocalReview(prev => prev && getCanonicalReviewId(prev) === id ? { ...prev, comments: c.length } : prev);

            // Show comments immediately, then load badges in background
            setLoading(false);

            // Load review counts and verification badges in background (no loading spinner)
            const counts: Record<string, number> = {};
            const badges: Record<string, 'bronze' | 'silver' | 'blue' | 'gold' | null> = {};
            const uniqueUsernames = [...new Set(c.map(comment => comment.username).filter(Boolean))];
            // Four workers bound metadata reads even on a large reply thread.
            let cursor = 0;
            await Promise.all(Array.from({ length: Math.min(4, uniqueUsernames.length) }, async () => {
                while (cursor < uniqueUsernames.length && isCurrent()) {
                    const username = uniqueUsernames[cursor++];
                    try {
                        const author = await loadReviewAuthor(username);
                        if (!isCurrent()) return;
                        counts[username] = author.reviewsCount;
                        badges[username] = author.badge;
                    } catch { /* A missing badge must never hold back replies. */ }
                }
            }));
            if (!isCurrent()) return;
            setCommentReviewCounts(counts);
            setCommentUserBadges(badges);
        } catch (e) {
            if (!isCurrent()) return;
            console.error("Failed to load comments", e);
            setCommentsError(true);
            setLoading(false);
        }
    };

    const requireSignedIn = () => {
        if (mockDb.currentUser) return true;
        navigate('/login', { state: { returnTo: window.location.pathname } });
        return false;
    };

    const handleEditComment = async (comment: Comment, newText: string) => {
        if (newText === comment.text) return;
        setComments((items) => items.map((item) => item.id === comment.id ? { ...item, text: newText } : item));
        try {
            await mockDb.updateComment(comment.id, newText);
        } catch (error) {
            setComments((items) => items.map((item) => item.id === comment.id ? comment : item));
            throw error;
        }
    };

    const handleDeleteComment = async (comment: Comment) => {
        if (!localReview) return;
        const previousComments = comments;
        setComments((items) => items.filter((item) => item.id !== comment.id));
        setLocalReview((item) => item ? { ...item, comments: Math.max(0, (item.comments || 0) - 1) } : item);
        onCommentCountChange?.(getCanonicalReviewId(localReview), -1);
        try {
            await mockDb.deleteComment(comment.id, getCanonicalReviewId(localReview));
        } catch (error) {
            setComments(previousComments);
            setLocalReview((item) => item ? { ...item, comments: (item.comments || 0) + 1 } : item);
            onCommentCountChange?.(getCanonicalReviewId(localReview), 1);
            throw error;
        }
    };

    const handleLike = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!localReview || likePendingRef.current || !requireSignedIn()) return;

        const reviewId = getCanonicalReviewId(localReview);
        const previousLikedBy = [...(localReview.likedBy || [])];
        const previousLikes = localReview.likes || 0;
        const userId = mockDb.currentUser?.id || '';
        const wasLiked = previousLikedBy.includes(userId);
        const nextLikedBy = wasLiked
            ? previousLikedBy.filter(id => id !== userId)
            : [...previousLikedBy, userId];

        haptic('lightImpact');
        likePendingRef.current = true;
        setIsLikePending(true);

        // Optimistic update
        setLocalReview(prev => {
            if (!prev || getCanonicalReviewId(prev) !== reviewId) return prev;
            return {
                ...prev,
                likedBy: nextLikedBy,
                likes: nextLikedBy.length
            };
        });

        try {
            await mockDb.toggleReviewLike(reviewId);
        } catch (error) {
            haptic('error');
            console.error("Failed to toggle like", error);
            setLocalReview(prev => prev && getCanonicalReviewId(prev) === reviewId ? {
                ...prev,
                likedBy: previousLikedBy,
                likes: previousLikes
            } : prev);
        } finally {
            likePendingRef.current = false;
            setIsLikePending(false);
        }
    };

    const handleRetweet = async () => {
        if (!localReview || repostPendingRef.current || !requireSignedIn()) return;

        const reviewId = getCanonicalReviewId(localReview);
        const previousIsRetweeted = isRetweeted;
        const previousRepostedBy = [...(localReview.repostedBy || [])];
        const previousReposts = localReview.reposts || 0;
        const currentUserId = mockDb.currentUser?.id || '';
        const nextIsRetweeted = !previousIsRetweeted;
        const nextRepostedBy = nextIsRetweeted
            ? [...previousRepostedBy.filter(id => id !== currentUserId), currentUserId]
            : previousRepostedBy.filter(id => id !== currentUserId);

        repostPendingRef.current = true;
        setIsRepostPending(true);

        // Optimistic update
        setIsRetweeted(nextIsRetweeted);
        setLocalReview(prev => prev && getCanonicalReviewId(prev) === reviewId ? ({
            ...prev,
            reposts: Math.max(0, previousReposts + (nextIsRetweeted ? 1 : -1)),
            repostedBy: nextRepostedBy
        }) : prev);

        try {
            await mockDb.toggleReviewRepost(reviewId, nextIsRetweeted);
        } catch (error) {
            haptic('error');
            console.error("Failed to toggle retweet", error);
            setIsRetweeted(previousIsRetweeted);
            setLocalReview(prev => prev && getCanonicalReviewId(prev) === reviewId ? ({
                ...prev,
                reposts: previousReposts,
                repostedBy: previousRepostedBy
            }) : prev);
        } finally {
            repostPendingRef.current = false;
            setIsRepostPending(false);
        }
    };

    const handleCommentLike = (comment: Comment) => {
        if (!requireSignedIn()) return;
        void commentLikes.toggle(comment);
    };

    const handleCommentReply = (comment: Comment) => {
        if (!requireSignedIn()) return;
        setConversationTarget(conversationTargetFromComment(comment, 'review'));
    };

    const handleReplyToReview = () => {
        if (localReview && requireSignedIn()) {
            setConversationTarget(conversationTargetFromReview({ ...localReview, id: getCanonicalReviewId(localReview) }));
        }
    };

    const handleOptimisticCommentCount = (delta: number) => {
        if (!localReview) return;
        setLocalReview((item) => item ? { ...item, comments: Math.max(0, (item.comments || 0) + delta) } : item);
        onCommentCountChange?.(getCanonicalReviewId(localReview), delta);
    };

    const handleReplyPosted = (comment: Comment, target: ConversationTarget) => {
        setComments((items) => items.some((item) => item.id === comment.id) ? items : [...items, comment]);
        if (target.parentCommentId) {
            const rootId = findConversationRootId(target.parentCommentId, comments);
            setExpandedThreadIds((current) => new Set(current).add(rootId));
        }
    };

    if (!isOpen || !localReview) return null;
    const isLiked = localReview.likedBy?.includes(mockDb.currentUser?.id || '') || false;
    const posterUrl = localReview.moviePoster?.trim() || '';
    const backdropUrl = localReview.movieBackdrop?.trim() || '';
    const heroArtwork = !posterFailed && posterUrl
        ? { src: posterUrl, source: 'poster' as const }
        : !backdropFailed && backdropUrl
            ? { src: backdropUrl, source: 'backdrop' as const }
            : null;
    const avatarFallback = `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(localReview.userUsername || localReview.userDisplayName)}`;
    const reviewedDate = new Date(localReview.createdAt);
    const reviewedLabel = Number.isNaN(reviewedDate.getTime())
        ? 'Reviewed recently'
        : `${reviewedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ${reviewedDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
    const canonicalReviewId = getCanonicalReviewId(localReview);
    const reviewerFirstName = localReview.userDisplayName.trim().split(/\s+/)[0] || 'their';
    const experienceStyle = {
        '--review-accent': getReviewRatingAccent(localReview.rating, localReview.ratingMode),
    } as CSSProperties;
    const handleOpenShare = () => {
        setIsShareOpen(true);
    };
    const experience = (
        <div
            className={`review-detail-experience flex w-full flex-col ${presentation === 'modal' ? 'h-full' : 'min-h-dvh'}`}
            style={experienceStyle}
            data-review-presentation={presentation}
            data-review-shell={canonicalReviewId}
        >
            <header className={`review-detail-header z-30 shrink-0 border-b border-border/60 bg-card text-foreground ${presentation === 'page' ? 'sticky top-0' : ''}`}>
                <div className="mx-auto grid min-h-14 w-full max-w-3xl grid-cols-[2.75rem_1fr_2.75rem] items-center gap-2 px-3 pt-[var(--safe-area-top)] sm:px-5">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={onClose}
                        aria-label="Go back"
                        className="pressable h-11 w-11 border-transparent bg-transparent text-foreground shadow-none hover:border-border hover:bg-muted/70 hover:text-foreground"
                    >
                        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    </Button>

                    <div className="flex items-center justify-center gap-2" role="img" aria-label="Filmee review">
                        <img src="/filmee-mark.svg" alt="" width="20" height="20" className="h-5 w-5 object-contain" />
                        <span className="text-[11px] font-black tracking-[0.16em] text-foreground">FILMEE</span>
                        <span aria-hidden="true" className="h-3 w-px bg-border" />
                        <span className="text-[9px] font-extrabold tracking-[0.12em] text-muted-foreground">REVIEW</span>
                    </div>

                    <button
                        type="button"
                        onClick={handleOpenShare}
                        aria-label="Share this review"
                        className="pressable flex h-11 w-11 items-center justify-center justify-self-end rounded-full text-foreground transition-colors hover:bg-muted/70"
                    >
                        <Share2 className="h-[18px] w-[18px]" aria-hidden="true" />
                    </button>
                </div>
            </header>

            <div
                className={`review-detail-scroll-region ${presentation === 'modal' ? 'min-h-0 flex-1 overflow-y-auto' : 'flex-1'}`}
                data-modal-scroll={presentation === 'modal' ? true : undefined}
            >
                <main className={`review-detail-canvas mx-auto w-full max-w-3xl sm:px-5 sm:py-6 ${presentation === 'page' ? 'review-detail-page-canvas' : 'pb-[calc(2rem+env(safe-area-inset-bottom))]'}`}>
                    <motion.article
                        initial={false}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="review-detail-article overflow-hidden bg-card sm:rounded-[1.75rem] sm:border sm:border-border/70 sm:shadow-[0_24px_80px_rgba(15,23,42,0.12)] dark:sm:shadow-[0_28px_90px_rgba(0,0,0,0.32)]"
                    >
                        <section
                            className="review-share-surface"
                            role="region"
                            aria-label={`Filmee review by ${localReview.userDisplayName}`}
                            data-review-share-surface
                        >
                            <section className="review-editorial-surface relative isolate overflow-hidden">

                                <div className="review-editorial-layout relative z-10">
                                    <section
                                        className="review-film-summary grid grid-cols-[5.5rem_minmax(0,1fr)] gap-4 px-[var(--review-gutter)] pb-6 pt-5 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:gap-5 sm:px-8 sm:pb-8 sm:pt-8"
                                        role="region"
                                        aria-label={`${localReview.movieTitle} film summary`}
                                    >
                                        {!backdropFailed && backdropUrl && (
                                            <div className="review-film-summary-backdrop" aria-hidden="true">
                                                <motion.img
                                                    key={`${canonicalReviewId}-summary-backdrop-${backdropUrl}`}
                                                    src={backdropUrl}
                                                    alt=""
                                                    initial={false}
                                                    animate={{ opacity: 0.62 }}
                                                    transition={{ duration: prefersReducedMotion ? 0 : 0.38, ease: 'easeOut' }}
                                                    onError={() => setBackdropFailed(true)}
                                                />
                                            </div>
                                        )}
                                        <button
                                            type="button"
                                            aria-label={`Open ${localReview.movieTitle} from poster`}
                                            className="pressable relative z-10 aspect-[2/3] w-full self-start overflow-hidden rounded-lg border border-border/80 bg-muted shadow-[0_16px_34px_rgba(0,0,0,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                                            data-detail-path={`/${localReview.mediaType || 'movie'}/${localReview.movieId}`}
                                            onClick={() => openReviewTitle(navigate, localReview)}
                                        >
                                            {heroArtwork ? (
                                                <motion.img
                                                    key={`${canonicalReviewId}-${heroArtwork.source}-${heroArtwork.src}`}
                                                    src={heroArtwork.src}
                                                    alt={`${localReview.movieTitle} ${heroArtwork.source}`}
                                                    data-review-hero
                                                    data-artwork-source={heroArtwork.source}
                                                    fetchPriority="high"
                                                    decoding="async"
                                                    initial={false}
                                                    animate={{ opacity: 1 }}
                                                    transition={{ duration: prefersReducedMotion ? 0 : 0.24 }}
                                                    onError={() => heroArtwork.source === 'backdrop' ? setBackdropFailed(true) : setPosterFailed(true)}
                                                    className="h-full w-full object-cover"
                                                />
                                            ) : (
                                                <span role="img" aria-label={`${localReview.movieTitle} artwork unavailable`} className="flex h-full w-full items-center justify-center bg-[linear-gradient(145deg,var(--muted),var(--card))] px-2 text-center text-[9px] font-black uppercase leading-4 tracking-[0.12em] text-muted-foreground">
                                                    No artwork
                                                </span>
                                            )}
                                        </button>

                                        <div className="relative z-10 flex min-w-0 flex-col items-start py-0.5">
                                            <span className="section-eyebrow">Film review</span>
                                            <h1 aria-label={localReview.movieTitle} className="mt-2 text-[1.45rem] font-black leading-[1.04] tracking-[-0.045em] text-foreground sm:text-[1.8rem]">
                                                <button
                                                    type="button"
                                                    aria-label={`View ${localReview.movieTitle} details`}
                                                    className="pressable line-clamp-3 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                                                    data-detail-path={`/${localReview.mediaType || 'movie'}/${localReview.movieId}`}
                                                    onClick={() => openReviewTitle(navigate, localReview)}
                                                >
                                                    {localReview.movieTitle}
                                                </button>
                                            </h1>
                                            {localReview.movieYear && <span className="mt-1.5 text-sm font-semibold tabular-nums text-muted-foreground">{localReview.movieYear}</span>}
                                            <div className="mt-auto pt-4"><VerdictTag rating={localReview.rating} ratingMode={localReview.ratingMode} variant="detail" /></div>
                                        </div>
                                    </section>

                                    <article
                                        className="review-reading-surface px-[var(--review-gutter)] pb-7 pt-4 sm:px-8 sm:pb-9 sm:pt-5"
                                        aria-label={`Review by ${localReview.userDisplayName}`}
                                    >
                                    <button
                                        type="button"
                                        aria-label={`View ${localReview.userDisplayName}'s profile`}
                                        className="pressable flex min-h-12 w-full min-w-0 items-center gap-3 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                                        onClick={() => navigate(`/profile/${localReview.userUsername}`)}
                                    >
                                        <ImageWithFallback
                                            key={`${canonicalReviewId}-${localReview.userAvatar || 'avatar'}`}
                                            src={localReview.userAvatar}
                                            fallbackSrc={avatarFallback}
                                            alt=""
                                            className="h-10 w-10 shrink-0 rounded-full border border-border/80 bg-muted object-cover shadow-sm"
                                        />
                                        <span className="min-w-0 flex-1">
                                            <span className="flex min-w-0 items-center gap-1.5">
                                                <span className="truncate text-sm font-extrabold tracking-[-0.015em] text-foreground">{localReview.userDisplayName}</span>
                                                <VerificationBadge reviewCount={reviewAuthorReviewCount} type={localReview.userVerificationBadge} size={16} />
                                            </span>
                                            <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[10px] font-semibold text-muted-foreground">
                                                <span className="truncate">@{localReview.userUsername}</span>
                                                <span aria-hidden="true">·</span>
                                                <time dateTime={localReview.createdAt} className="ml-auto shrink-0 text-right">{reviewedLabel}</time>
                                            </span>
                                        </span>
                                    </button>

                                    <div className="mt-5 min-w-0 sm:mt-6">
                                        {localReview.isSpoiler && !isSpoilerRevealed ? (
                                            <button
                                                type="button"
                                                aria-label="Reveal spoiler review"
                                                className="group/spoiler flex min-h-28 w-full items-center gap-3.5 rounded-2xl border border-border/80 bg-muted/55 px-4 py-4 text-left transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    rememberSpoilerReveal(canonicalReviewId);
                                                    setIsSpoilerRevealed(true);
                                                }}
                                            >
                                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                                                    <ShieldAlert className="h-[18px] w-[18px]" aria-hidden="true" />
                                                </span>
                                                <span>
                                                    <span className="block text-sm font-extrabold text-foreground">Spoilers ahead</span>
                                                    <span className="mt-0.5 block text-xs font-medium text-muted-foreground">Tap to reveal {reviewerFirstName}'s review</span>
                                                </span>
                                            </button>
                                        ) : (
                                            <motion.p
                                                initial={false}
                                                animate={{ opacity: 1, y: 0 }}
                                                transition={{ duration: prefersReducedMotion ? 0 : 0.22 }}
                                                className="review-editorial-copy text-pretty whitespace-pre-wrap text-[1rem] font-medium leading-[1.68] tracking-[-0.012em] text-foreground/92 sm:text-[1.0625rem]"
                                            >
                                                <MentionText text={localReview.text} />
                                            </motion.p>
                                        )}
                                    </div>
                                    </article>

                                </div>
                            </section>
                        </section>

                        <div className="review-action-dock grid grid-cols-3 border-y border-border/65 bg-card px-2 py-1.5 sm:px-5" aria-label="Review actions">
                            <motion.button
                                type="button"
                                aria-label={`Reply. ${localReview.comments || 0} comments`}
                                className="group/action flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 text-muted-foreground transition-colors hover:bg-cinema-cyan/[0.08] hover:text-cyan-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-700/50 dark:hover:text-cinema-cyan"
                                whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                                onClick={handleReplyToReview}
                            >
                                <MessageCircle className="h-[17px] w-[17px]" aria-hidden="true" />
                                <span className="text-xs font-extrabold">Reply</span>
                                <ActionCount value={localReview.comments || 0} reduceMotion={!!prefersReducedMotion} />
                            </motion.button>

                            <RepostMenu isReposted={isRetweeted} disabled={isRepostPending} onSelect={handleRetweet}>
                                {(triggerProps) => (
                                    <motion.button
                                        {...triggerProps}
                                        type="button"
                                        aria-label={`${isRetweeted ? 'Remove repost' : 'Repost'}. ${localReview.reposts || 0} reposts`}
                                        aria-pressed={isRetweeted}
                                        aria-busy={isRepostPending}
                                        disabled={isRepostPending}
                                        className={`group/action flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:cursor-wait disabled:opacity-70 ${isRetweeted ? 'text-primary' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'}`}
                                        whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                                    >
                                        <motion.span className="inline-flex" animate={prefersReducedMotion ? undefined : { rotate: isRetweeted ? -8 : 0 }}>
                                            <Repeat2 className="h-[17px] w-[17px]" aria-hidden="true" />
                                        </motion.span>
                                        <span className="text-xs font-extrabold">Repost</span>
                                        <ActionCount value={localReview.reposts || 0} reduceMotion={!!prefersReducedMotion} />
                                    </motion.button>
                                )}
                            </RepostMenu>

                            <motion.button
                                type="button"
                                aria-label={`${isLiked ? 'Unlike' : 'Like'}. ${localReview.likes || 0} likes`}
                                aria-pressed={isLiked}
                                aria-busy={isLikePending}
                                disabled={isLikePending}
                                className={`group/action flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:cursor-wait disabled:opacity-70 ${isLiked ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'}`}
                                whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                                onClick={handleLike}
                            >
                                <motion.span className="inline-flex" animate={prefersReducedMotion ? undefined : { scale: isLiked ? [1, 1.2, 1] : 1 }} transition={{ duration: 0.22 }}>
                                    <Heart className={`h-[17px] w-[17px] ${isLiked ? 'fill-current' : ''}`} aria-hidden="true" />
                                </motion.span>
                                <span className="text-xs font-extrabold">{isLiked ? 'Liked' : 'Like'}</span>
                                <ActionCount value={localReview.likes || 0} reduceMotion={!!prefersReducedMotion} />
                            </motion.button>
                        </div>

                        <section className={`review-conversation bg-card ${presentation === 'page' ? '' : 'pb-2'}`} aria-label="Conversation">
                            <div className="flex items-center justify-between gap-4 px-[var(--review-gutter)] pb-3 pt-5">
                                <h2 className="text-xl font-extrabold tracking-[-0.035em] text-foreground">Replies</h2>
                                <span className="text-xs font-bold tabular-nums text-muted-foreground">{comments.length} {comments.length === 1 ? 'reply' : 'replies'}</span>
                            </div>

                            <div className="px-[var(--review-gutter)] pb-3">
                                <button
                                    type="button"
                                    className="pressable flex min-h-12 w-full items-center gap-3 rounded-2xl border border-border/75 bg-muted/45 px-3.5 text-left transition-colors hover:bg-muted/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                                    onClick={handleReplyToReview}
                                >
                                    {mockDb.currentUser?.profileImageUrl ? (
                                        <ImageWithFallback
                                            src={mockDb.currentUser.profileImageUrl}
                                            fallbackSrc={`https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(mockDb.currentUser.username || 'filmee')}`}
                                            alt=""
                                            className="h-8 w-8 shrink-0 rounded-full border border-border bg-card object-cover"
                                        />
                                    ) : (
                                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card text-muted-foreground shadow-sm"><LogIn className="h-4 w-4" aria-hidden="true" /></span>
                                    )}
                                    <span className="flex-1 text-sm font-semibold text-muted-foreground">{mockDb.currentUser ? 'Join the conversation' : 'Sign in to join the conversation'}</span>
                                    <MessageCircle className="h-4 w-4 text-muted-foreground/70" aria-hidden="true" />
                                </button>
                            </div>

                            {loading ? (
                                <div className="min-h-24 px-6 py-5" role="status" aria-label="Loading conversation" aria-busy="true">
                                    {showRepliesSkeleton && <div data-replies-skeleton className="space-y-5" aria-hidden="true">
                                        {[0, 1].map(row => <div key={row} className="flex gap-3">
                                            <span className="h-8 w-8 shrink-0 rounded-full bg-muted" />
                                            <div className="flex-1 space-y-2"><div className="h-2.5 w-24 rounded bg-muted" /><div className="h-2.5 w-4/5 rounded bg-muted/60" /></div>
                                        </div>)}
                                    </div>}
                                </div>
                            ) : commentsError ? (
                                <div className="review-conversation-empty px-6 py-9 text-center" role="alert">
                                    <p className="text-sm font-extrabold text-foreground">Replies could not be loaded</p>
                                    <p className="mt-1 text-sm text-muted-foreground">Check your connection and try again.</p>
                                    <Button
                                        variant="ghost"
                                        onClick={() => loadComments(canonicalReviewId, true)}
                                        className="mt-3 min-h-11 gap-2 rounded-xl px-4 text-primary"
                                    >
                                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                                        Try again
                                    </Button>
                                </div>
                            ) : comments.length === 0 ? (
                                <div className="review-conversation-empty px-6 py-9 text-center">
                                    <p className="text-sm font-extrabold text-foreground">No replies yet</p>
                                    <p className="mt-1 text-sm text-muted-foreground">Add the first thoughtful response.</p>
                                </div>
                            ) : (
                                <>
                                    {commentLikes.error && <p role="alert" className="mb-3 text-sm text-destructive">{commentLikes.error}</p>}
                                    <ConversationThreadList
                                        comments={comments}
                                        commentReviewCounts={commentReviewCounts}
                                        commentUserBadges={commentUserBadges}
                                        currentUserId={mockDb.currentUser?.id}
                                        currentUsername={mockDb.currentUser?.username}
                                        expandedThreadIds={expandedThreadIds}
                                        onExpandedThreadIdsChange={setExpandedThreadIds}
                                        onReply={handleCommentReply}
                                        onLike={handleCommentLike}
                                        pendingLikeIds={commentLikes.pendingIds}
                                        onEdit={(comment) => setCommentAction({ mode: 'edit', comment })}
                                        onDelete={(comment) => setCommentAction({ mode: 'delete', comment })}
                                    />
                                </>
                            )}
                        </section>
                    </motion.article>
                </main>
            </div>
        </div>
    );

    return (
        <>
        {presentation === 'modal' ? (
            <Modal
                isOpen={isOpen}
                onClose={onClose}
                ariaLabel={`${localReview.userDisplayName}'s review of ${localReview.movieTitle}`}
                className="flex h-full w-full items-end justify-center sm:items-center sm:p-6"
                fullScreen
            >
                <ModalContent className="review-detail-surface flex h-[100dvh] max-h-none w-full max-w-none flex-col overflow-hidden rounded-none border-0 bg-background sm:mx-auto sm:my-auto sm:h-[92vh] sm:max-h-[92vh] sm:max-w-3xl sm:rounded-[1.75rem] sm:border sm:border-border/70">
                    {experience}
                </ModalContent>
            </Modal>
        ) : experience}
        <ReviewShareSheet
            isOpen={isShareOpen}
            onClose={() => setIsShareOpen(false)}
            review={localReview}
            isSpoilerRevealed={isSpoilerRevealed}
        />
        <ConversationComposer
            isOpen={!!conversationTarget}
            target={conversationTarget}
            onClose={() => setConversationTarget(null)}
            onOptimisticCountChange={handleOptimisticCommentCount}
            onReplyPosted={handleReplyPosted}
        />
        <CommentActionDialog
            action={commentAction}
            onClose={() => setCommentAction(null)}
            onEdit={handleEditComment}
            onDelete={handleDeleteComment}
        />
        </>
    );
}
