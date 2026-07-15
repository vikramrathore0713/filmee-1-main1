import React, { useState, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { MessageCircle, Heart, Repeat2, ArrowLeft, Loader2, ShieldAlert, Share2, LogIn } from 'lucide-react';
import { Modal, ModalContent, Button } from './ui';
import { Review, Comment, ConversationTarget } from '../types';
import { mockDb } from '../mockDb';
import { Dropdown } from './Dropdown';
import { formatRelativeTime } from '../utils/dateUtils';
import { VerificationBadge } from './VerificationBadge';
import { MentionText } from './MentionText';
import { VerdictTag } from './VerdictTag';
import { RepostMenu } from './RepostMenu';
import { ImageWithFallback } from './ImageWithFallback';
import { rememberSpoilerReveal, wasSpoilerRevealed } from '../utils/spoilerRevealSession';
import { getReviewVerdictOption } from '../utils/reviewVerdict';
import { getCanonicalReviewId } from '../utils/reviewLinks';
import { ReviewShareSheet } from './ReviewShareSheet';
import {
    CommentAction,
    CommentActionDialog,
    ConversationComposer,
    conversationTargetFromComment,
    conversationTargetFromReview,
} from './ConversationComposer';

interface ReviewDetailProps {
    isOpen: boolean;
    onClose: () => void;
    review: Review | null;
    onCommentCountChange?: (contentId: string, delta: number) => void;
    presentation?: 'modal' | 'page';
}

type CommentTreeNode = Comment & { children: CommentTreeNode[] };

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

const buildCommentTree = (comments: Comment[]): CommentTreeNode[] => {
    const byId = new Map<string, CommentTreeNode>();
    const roots: CommentTreeNode[] = [];
    comments.forEach((comment) => byId.set(comment.id, { ...comment, children: [] }));
    comments.forEach((comment) => {
        const node = byId.get(comment.id)!;
        const parent = comment.parentId ? byId.get(comment.parentId) : undefined;
        if (parent) parent.children.push(node);
        else roots.push(node);
    });
    const sortChronologically = (nodes: CommentTreeNode[]) => {
        nodes.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        nodes.forEach((node) => sortChronologically(node.children));
    };
    sortChronologically(roots);
    return roots;
};

export function ReviewDetail({ isOpen, onClose, review, onCommentCountChange, presentation = 'modal' }: ReviewDetailProps) {
    const navigate = useNavigate();
    const prefersReducedMotion = useReducedMotion();
    const [comments, setComments] = useState<Comment[]>([]);
    const [loading, setLoading] = useState(false);
    const [localReview, setLocalReview] = useState<Review | null>(null);
    const [reviewAuthorReviewCount, setReviewAuthorReviewCount] = useState(0);
    const [commentReviewCounts, setCommentReviewCounts] = useState<Record<string, number>>({});
    const [commentUserBadges, setCommentUserBadges] = useState<Record<string, 'bronze' | 'silver' | 'blue' | 'gold' | null>>({});
    const [isRetweeted, setIsRetweeted] = useState(false);
    const [isSpoilerRevealed, setIsSpoilerRevealed] = useState(false);
    const [isLikePending, setIsLikePending] = useState(false);
    const [isRepostPending, setIsRepostPending] = useState(false);
    const [backdropFailed, setBackdropFailed] = useState(false);
    const [posterFailed, setPosterFailed] = useState(false);
    const likePendingRef = useRef(false);
    const repostPendingRef = useRef(false);
    const [conversationTarget, setConversationTarget] = useState<ConversationTarget | null>(null);
    const [commentAction, setCommentAction] = useState<CommentAction>(null);
    const [isShareOpen, setIsShareOpen] = useState(false);

    useEffect(() => {
        if (isOpen && review) {
            setLocalReview(review);
            setIsSpoilerRevealed(!review.isSpoiler || wasSpoilerRevealed(getCanonicalReviewId(review)));
            likePendingRef.current = false;
            repostPendingRef.current = false;
            setIsLikePending(false);
            setIsRepostPending(false);
            setBackdropFailed(false);
            setPosterFailed(false);
            setIsShareOpen(false);
            loadComments(getCanonicalReviewId(review));
            loadAuthorReviewCount(review.userUsername || '');

            // Initialize retweet state
            const currentUserId = mockDb.currentUser?.id;
            if (currentUserId) {
                setIsRetweeted(review.repostedBy?.includes(currentUserId) || false);
            }
        } else {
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
        }
    }, [isOpen, review]);

    const loadAuthorReviewCount = async (username: string) => {
        if (!username) return;
        try {
            const stats = await mockDb.getUserStats(username);
            setReviewAuthorReviewCount(stats.reviewsCount || 0);
        } catch (e) {
            console.error('Failed to load author review count', e);
        }
    };

    const loadComments = async (id: string) => {
        setLoading(true);
        try {
            const c = await mockDb.getComments(id);
            setComments(c);

            // Update local review comment count to match actual comments
            setLocalReview(prev => prev ? { ...prev, comments: c.length } : null);

            // Show comments immediately, then load badges in background
            setLoading(false);

            // Load review counts and verification badges in background (no loading spinner)
            const counts: Record<string, number> = {};
            const badges: Record<string, 'bronze' | 'silver' | 'blue' | 'gold' | null> = {};
            const uniqueUsernames = [...new Set(c.map(comment => comment.username).filter(Boolean))];
            await Promise.all(
                uniqueUsernames.map(async (username) => {
                    try {
                        const stats = await mockDb.getUserStats(username);
                        counts[username] = stats.reviewsCount || 0;
                        // Fetch user profile to get their verification badge
                        const user = await mockDb.getUserByUsername(username);
                        badges[username] = user?.verificationBadge || null;
                    } catch (e) {
                        console.error(`Failed to load stats for ${username}`, e);
                    }
                })
            );
            setCommentReviewCounts(counts);
            setCommentUserBadges(badges);
        } catch (e) {
            console.error("Failed to load comments", e);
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

    const handleCommentLike = async (comment: Comment) => {
        if (!requireSignedIn()) return;
        const userId = mockDb.currentUser?.id || '';
        const isCurrentlyLiked = comment.likedBy?.includes(userId) || false;

        // Optimistic update - update UI immediately
        setComments(prev => prev.map(c => {
            if (c.id === comment.id) {
                const newLikedBy = isCurrentlyLiked
                    ? (c.likedBy || []).filter(id => id !== userId)
                    : [...(c.likedBy || []), userId];
                return {
                    ...c,
                    likedBy: newLikedBy,
                    likes: newLikedBy.length
                };
            }
            return c;
        }));

        try {
            await mockDb.toggleCommentLike(comment.id);
        } catch (e) {
            console.error("Failed to like comment", e);
            // Revert on error
            setComments(prev => prev.map(c => {
                if (c.id === comment.id) {
                    const revertedLikedBy = isCurrentlyLiked
                        ? [...(c.likedBy || []), userId]
                        : (c.likedBy || []).filter(id => id !== userId);
                    return {
                        ...c,
                        likedBy: revertedLikedBy,
                        likes: revertedLikedBy.length
                    };
                }
                return c;
            }));
        }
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

    const commentTree = useMemo(() => buildCommentTree(comments), [comments]);

    const CommentNode = ({ node, depth = 0 }: { node: CommentTreeNode; depth?: number; key?: React.Key }) => {
        const currentUser = mockDb.currentUser;
        const ownsComment = !!currentUser && (
            node.userId ? node.userId === currentUser.id : node.username === currentUser.username
        );

        return (
            <div className={`review-comment relative ${depth > 0 && depth <= 2 ? 'ml-5 sm:ml-8' : depth > 2 ? 'sm:ml-8' : ''}`}>
                {depth > 0 && <div className="absolute -left-3 top-0 h-7 w-px bg-[color-mix(in_srgb,var(--review-accent)_25%,var(--border))] sm:-left-4" aria-hidden="true" />}
                <article className="group/comment px-[var(--review-gutter)] py-4 transition-colors hover:bg-muted/[0.16] sm:rounded-2xl">
                    <div className="flex gap-3">
                        <ImageWithFallback
                            key={`${node.id}-${node.userAvatar || 'avatar'}`}
                            src={node.userAvatar}
                            fallbackSrc={`https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(node.username || node.user)}`}
                            alt={node.user}
                            className="h-10 w-10 shrink-0 rounded-full border border-border/80 bg-muted object-cover shadow-sm"
                        />
                        <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                                <div className="mb-1.5 min-w-0">
                                    <span className="flex min-w-0 items-center gap-1.5">
                                        <span className="truncate text-sm font-extrabold tracking-[-0.015em] text-foreground">{node.user}</span>
                                        <VerificationBadge reviewCount={commentReviewCounts[node.username] || 0} type={commentUserBadges[node.username] || undefined} size={16} />
                                    </span>
                                    <span className="block truncate text-[11px] font-semibold text-muted-foreground">@{node.username} · {formatRelativeTime(node.createdAt)}</span>
                                </div>
                                {ownsComment && <Dropdown onEdit={() => setCommentAction({ mode: 'edit', comment: node })} onDelete={() => setCommentAction({ mode: 'delete', comment: node })} />}
                            </div>
                            <p className="whitespace-pre-wrap text-[15px] leading-[1.65] text-foreground/90"><MentionText text={node.text} /></p>
                            <div className="mt-2.5 flex items-center gap-1">
                                <button type="button" aria-label={`Reply to ${node.user}`} className="pressable flex h-10 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold text-muted-foreground hover:bg-cinema-cyan/10 hover:text-cinema-cyan" onClick={() => handleCommentReply(node)}><MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /><span>Reply</span></button>
                                <button type="button" aria-label={`${node.likedBy?.includes(currentUser?.id || '') ? 'Unlike' : 'Like'} ${node.user}'s comment. ${node.likes || 0} likes`} aria-pressed={node.likedBy?.includes(currentUser?.id || '') || false} className={`pressable flex h-10 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold ${node.likedBy?.includes(currentUser?.id || '') ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`} onClick={() => handleCommentLike(node)}>
                                    <Heart className={`h-4 w-4 ${node.likedBy?.includes(currentUser?.id || '') ? 'fill-current' : ''}`} aria-hidden="true" />
                                    <span className="tabular-nums">{node.likes || 0}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </article>
                {node.children.map((child) => <CommentNode key={child.id} node={child} depth={depth + 1} />)}
            </div>
        );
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
    const verdict = getReviewVerdictOption(localReview.rating);
    const reviewerFirstName = localReview.userDisplayName.trim().split(/\s+/)[0] || 'their';
    const experienceStyle = {
        '--review-accent': verdict?.accent || '#8b5cf6',
    } as CSSProperties;
    const handleOpenShare = () => {
        setIsShareOpen(true);
    };
    const experience = (
        <div
            className={`review-detail-experience flex w-full flex-col ${presentation === 'modal' ? 'h-full' : 'min-h-dvh'}`}
            style={experienceStyle}
            data-review-presentation={presentation}
        >
            <header className={`review-detail-header z-30 shrink-0 border-b border-border/60 bg-card/92 text-foreground backdrop-blur-xl ${presentation === 'page' ? 'sticky top-0' : ''}`}>
                <div className="mx-auto grid min-h-14 w-full max-w-3xl grid-cols-[2.75rem_1fr_2.75rem] items-center gap-2 px-3 pt-[env(safe-area-inset-top)] sm:px-5">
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
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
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
                                                    initial={prefersReducedMotion ? false : { opacity: 0, scale: 1.06 }}
                                                    animate={{ opacity: 0.62, scale: 1.035 }}
                                                    transition={{ duration: prefersReducedMotion ? 0 : 0.38, ease: 'easeOut' }}
                                                    onError={() => setBackdropFailed(true)}
                                                />
                                            </div>
                                        )}
                                        <button
                                            type="button"
                                            aria-label={`Open ${localReview.movieTitle} from poster`}
                                            className="pressable relative z-10 aspect-[2/3] w-full self-start overflow-hidden rounded-lg border border-border/80 bg-muted shadow-[0_16px_34px_rgba(0,0,0,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                                            onClick={() => navigate(`/${localReview.mediaType || 'movie'}/${localReview.movieId}`)}
                                        >
                                            {heroArtwork ? (
                                                <motion.img
                                                    key={`${canonicalReviewId}-${heroArtwork.source}-${heroArtwork.src}`}
                                                    src={heroArtwork.src}
                                                    alt={`${localReview.movieTitle} ${heroArtwork.source}`}
                                                    data-review-hero
                                                    data-artwork-source={heroArtwork.source}
                                                    fetchPriority="high"
                                                    initial={prefersReducedMotion ? false : { opacity: 0 }}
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
                                                    onClick={() => navigate(`/${localReview.mediaType || 'movie'}/${localReview.movieId}`)}
                                                >
                                                    {localReview.movieTitle}
                                                </button>
                                            </h1>
                                            {localReview.movieYear && <span className="mt-1.5 text-sm font-semibold tabular-nums text-muted-foreground">{localReview.movieYear}</span>}
                                            <div className="mt-auto pt-4"><VerdictTag rating={localReview.rating} variant="detail" /></div>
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
                                                initial={prefersReducedMotion ? false : { opacity: 0, y: 5 }}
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
                                        className={`group/action flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/50 disabled:cursor-wait disabled:opacity-70 ${isRetweeted ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground hover:bg-emerald-500/[0.08] hover:text-emerald-700 dark:hover:text-emerald-400'}`}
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
                                className={`group/action flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700/50 disabled:cursor-wait disabled:opacity-70 ${isLiked ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400' : 'text-muted-foreground hover:bg-rose-500/[0.08] hover:text-rose-700 dark:hover:text-rose-400'}`}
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
                            <div className="flex items-end justify-between gap-4 px-[var(--review-gutter)] pb-3 pt-6">
                                <div>
                                    <span className="section-eyebrow">Discussion</span>
                                    <h2 className="mt-1.5 text-xl font-extrabold tracking-[-0.035em] text-foreground">Conversation</h2>
                                </div>
                                <span className="pb-0.5 text-xs font-bold tabular-nums text-muted-foreground">{comments.length} {comments.length === 1 ? 'reply' : 'replies'}</span>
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
                                <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading conversation" /></div>
                            ) : comments.length === 0 ? (
                                <div className="review-conversation-empty px-6 py-9 text-center">
                                    <p className="text-sm font-extrabold text-foreground">No replies yet</p>
                                    <p className="mt-1 text-sm text-muted-foreground">Add the first thoughtful response.</p>
                                </div>
                            ) : (
                                <div className="divide-y divide-border/55">
                                    {commentTree.map((comment) => <CommentNode key={comment.id} node={comment} />)}
                                </div>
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
            onReplyPosted={(comment) => setComments((items) => items.some((item) => item.id === comment.id) ? items : [...items, comment])}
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
