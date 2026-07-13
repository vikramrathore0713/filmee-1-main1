import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { MessageCircle, Heart, Repeat2, ArrowLeft, Loader2, ShieldAlert, Star } from 'lucide-react';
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

export function ReviewDetail({ isOpen, onClose, review, onCommentCountChange }: ReviewDetailProps) {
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

    useEffect(() => {
        if (isOpen && review) {
            setLocalReview(review);
            setIsSpoilerRevealed(!review.isSpoiler || wasSpoilerRevealed(review.id));
            likePendingRef.current = false;
            repostPendingRef.current = false;
            setIsLikePending(false);
            setIsRepostPending(false);
            setBackdropFailed(false);
            setPosterFailed(false);
            loadComments(review.id);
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
        onCommentCountChange?.(localReview.id, -1);
        try {
            await mockDb.deleteComment(comment.id, localReview.id);
        } catch (error) {
            setComments(previousComments);
            setLocalReview((item) => item ? { ...item, comments: (item.comments || 0) + 1 } : item);
            onCommentCountChange?.(localReview.id, 1);
            throw error;
        }
    };

    const handleLike = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!localReview || likePendingRef.current) return;

        const reviewId = localReview.id;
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
            if (!prev || prev.id !== reviewId) return prev;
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
            setLocalReview(prev => prev?.id === reviewId ? {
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
        if (!localReview || repostPendingRef.current) return;

        const reviewId = localReview.id;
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
        setLocalReview(prev => prev?.id === reviewId ? ({
            ...prev,
            reposts: Math.max(0, previousReposts + (nextIsRetweeted ? 1 : -1)),
            repostedBy: nextRepostedBy
        }) : prev);

        try {
            await mockDb.toggleReviewRepost(reviewId, nextIsRetweeted);
        } catch (error) {
            console.error("Failed to toggle retweet", error);
            setIsRetweeted(previousIsRetweeted);
            setLocalReview(prev => prev?.id === reviewId ? ({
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
        setConversationTarget(conversationTargetFromComment(comment, 'review'));
    };

    const handleReplyToReview = () => {
        if (localReview) setConversationTarget(conversationTargetFromReview(localReview));
    };

    const handleOptimisticCommentCount = (delta: number) => {
        if (!localReview) return;
        setLocalReview((item) => item ? { ...item, comments: Math.max(0, (item.comments || 0) + delta) } : item);
        onCommentCountChange?.(localReview.id, delta);
    };

    const commentTree = useMemo(() => buildCommentTree(comments), [comments]);

    const CommentNode = ({ node, depth = 0 }: { node: CommentTreeNode; depth?: number; key?: React.Key }) => {
        const currentUser = mockDb.currentUser;
        const ownsComment = !!currentUser && (
            node.userId ? node.userId === currentUser.id : node.username === currentUser.username
        );

        return (
            <div className={`relative ${depth > 0 && depth <= 2 ? 'ml-4 sm:ml-8' : depth > 2 ? 'sm:ml-8' : ''}`}>
                {depth > 0 && <div className="absolute -left-2 top-0 h-6 w-px bg-border sm:-left-4" aria-hidden="true" />}
                <div className="border-b border-border/60 px-4 py-4 transition-colors hover:bg-muted/[0.18] sm:px-6">
                    <div className="flex gap-3">
                        <ImageWithFallback
                            key={`${node.id}-${node.userAvatar || 'avatar'}`}
                            src={node.userAvatar}
                            fallbackSrc={`https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(node.username || node.user)}`}
                            alt={node.user}
                            className="h-10 w-10 shrink-0 rounded-full border border-border bg-muted object-cover"
                        />
                        <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                                <div className="mb-1 flex min-w-0 flex-wrap items-center gap-1.5">
                                    <span className="font-extrabold text-foreground">{node.user}</span>
                                    <VerificationBadge reviewCount={commentReviewCounts[node.username] || 0} type={commentUserBadges[node.username] || undefined} size={16} />
                                    <span className="text-xs font-medium text-muted-foreground">@{node.username}</span>
                                    <span className="text-xs font-medium text-muted-foreground/75">· {formatRelativeTime(node.createdAt)}</span>
                                </div>
                                {ownsComment && <Dropdown onEdit={() => setCommentAction({ mode: 'edit', comment: node })} onDelete={() => setCommentAction({ mode: 'delete', comment: node })} />}
                            </div>
                            <p className="whitespace-pre-wrap text-[15px] leading-6 text-foreground/90"><MentionText text={node.text} /></p>
                            <div className="mt-2 flex items-center gap-2">
                                <button type="button" aria-label={`Reply to ${node.user}`} className="pressable flex h-11 min-w-11 items-center justify-center rounded-lg px-3 text-muted-foreground hover:bg-cinema-cyan/10 hover:text-cinema-cyan" onClick={() => handleCommentReply(node)}><MessageCircle className="h-4 w-4" aria-hidden="true" /></button>
                                <button type="button" aria-label={`${node.likedBy?.includes(currentUser?.id || '') ? 'Unlike' : 'Like'} ${node.user}'s comment. ${node.likes || 0} likes`} aria-pressed={node.likedBy?.includes(currentUser?.id || '') || false} className={`pressable flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-3 ${node.likedBy?.includes(currentUser?.id || '') ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`} onClick={() => handleCommentLike(node)}>
                                    <Heart className={`h-4 w-4 ${node.likedBy?.includes(currentUser?.id || '') ? 'fill-current' : ''}`} aria-hidden="true" />
                                    <span className="text-xs font-extrabold tabular-nums">{node.likes || 0}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
                {node.children.map((child) => <CommentNode key={child.id} node={child} depth={depth + 1} />)}
            </div>
        );
    };

    if (!isOpen || !localReview) return null;
    const isLiked = localReview.likedBy?.includes(mockDb.currentUser?.id || '') || false;
    const posterUrl = localReview.moviePoster?.trim() || '';
    const backdropUrl = localReview.movieBackdrop?.trim() || '';
    const heroArtwork = !backdropFailed && backdropUrl
        ? { src: backdropUrl, source: 'backdrop' as const }
        : !posterFailed && posterUrl
            ? { src: posterUrl, source: 'poster' as const }
            : null;
    const avatarFallback = `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(localReview.userUsername || localReview.userDisplayName)}`;
    const reviewedDate = new Date(localReview.createdAt);
    const reviewedLabel = Number.isNaN(reviewedDate.getTime())
        ? 'Reviewed recently'
        : `Reviewed ${reviewedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} at ${reviewedDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;

    return (
        <>
        <Modal isOpen={isOpen} onClose={onClose} ariaLabel="Review" className="flex h-full w-full items-end justify-center sm:items-center sm:p-6" fullScreen>
            <ModalContent className="review-detail-surface flex h-[100dvh] max-h-none w-full max-w-none flex-col rounded-none border-0 bg-card sm:mx-auto sm:my-auto sm:h-[92vh] sm:max-h-[92vh] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-border/70">
                <header className="pointer-events-none relative z-30 shrink-0 border-b border-border/60 bg-card pt-[env(safe-area-inset-top)] text-foreground">
                    <div className="grid min-h-14 grid-cols-[2.75rem_1fr_2.75rem] items-center gap-2 px-3 sm:px-4">
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={onClose}
                            aria-label="Close review details"
                            className="pointer-events-auto h-11 w-11 border-transparent bg-transparent text-foreground shadow-none hover:border-border hover:bg-muted/60 hover:text-foreground"
                        >
                            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                        </Button>
                        <h2 className="pointer-events-none text-center text-base font-extrabold tracking-[-0.02em] text-foreground">Review</h2>
                        <img
                            src="/filmee-mark.svg"
                            alt="Filmee"
                            title="Original review on Filmee"
                            width="32"
                            height="32"
                            className="pointer-events-none block h-8 w-8 justify-self-end object-contain"
                        />
                    </div>
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto bg-card">
                    <article className="bg-card">
                        <section className="relative h-[clamp(15.5rem,34svh,21rem)] bg-[radial-gradient(circle_at_30%_18%,rgba(53,215,232,0.14),transparent_34%),linear-gradient(145deg,#111b2d,#080d18_72%)] sm:aspect-video sm:h-auto" aria-label={`${localReview.movieTitle} artwork`}>
                            <div className="absolute inset-0 overflow-hidden">
                            {heroArtwork && (
                                <motion.img
                                    key={`${localReview.id}-${heroArtwork.source}-${heroArtwork.src}`}
                                    src={heroArtwork.src}
                                    alt=""
                                    aria-hidden="true"
                                    data-review-hero
                                    data-artwork-source={heroArtwork.source}
                                    fetchPriority="high"
                                    initial={prefersReducedMotion ? false : { opacity: 0, scale: 1.015 }}
                                    animate={{ opacity: 1, scale: heroArtwork.source === 'poster' ? 1.12 : 1 }}
                                    transition={{ duration: prefersReducedMotion ? 0 : 0.38, ease: 'easeOut' }}
                                    onError={() => heroArtwork.source === 'backdrop' ? setBackdropFailed(true) : setPosterFailed(true)}
                                    className={`absolute inset-0 h-full w-full object-cover ${heroArtwork.source === 'poster' ? 'blur-[10px] saturate-[0.8]' : ''}`}
                                />
                            )}
                            <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(2,6,14,0.14)_0%,rgba(2,6,14,0.22)_42%,rgba(2,6,14,0.76)_73%,var(--card)_100%)]" aria-hidden="true" />
                            </div>

                            <div className="absolute inset-x-4 -bottom-4 z-10 flex items-end gap-3 sm:inset-x-7 sm:-bottom-5 sm:gap-4">
                                <button
                                    type="button"
                                    aria-label={`Open ${localReview.movieTitle} from poster`}
                                    className="pressable aspect-[2/3] w-[4.25rem] shrink-0 overflow-hidden rounded-lg border border-border bg-muted text-muted-foreground shadow-[0_14px_34px_rgba(0,0,0,0.36)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card max-[22rem]:w-14 sm:w-20"
                                    onClick={() => navigate(`/${localReview.mediaType || 'movie'}/${localReview.movieId}`)}
                                >
                                    {!posterFailed && posterUrl ? (
                                        <img
                                            src={posterUrl}
                                            alt={`${localReview.movieTitle} poster`}
                                            fetchPriority="high"
                                            className="h-full w-full object-cover"
                                            onError={() => setPosterFailed(true)}
                                        />
                                    ) : (
                                        <span role="img" aria-label={`${localReview.movieTitle} poster unavailable`} className="flex h-full w-full items-center justify-center bg-[linear-gradient(150deg,rgba(53,215,232,0.16),rgba(124,108,255,0.13),rgba(8,13,24,0.96))] px-2 text-center text-[8px] font-bold uppercase leading-3 tracking-[0.1em] text-slate-400">
                                            Artwork unavailable
                                        </span>
                                    )}
                                </button>

                                <button
                                    type="button"
                                    aria-label={`View ${localReview.movieTitle} details`}
                                    className="pressable min-w-0 flex-1 pb-0.5 text-left text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    onClick={() => navigate(`/${localReview.mediaType || 'movie'}/${localReview.movieId}`)}
                                >
                                    <span className="block text-[1.45rem] font-extrabold leading-[1.08] tracking-[-0.04em] text-foreground max-[22rem]:text-xl sm:text-[1.75rem]">
                                        {localReview.movieTitle}
                                        {localReview.movieYear && <span className="ml-2 whitespace-nowrap text-[0.58em] font-medium tracking-[-0.02em] text-muted-foreground">{localReview.movieYear}</span>}
                                    </span>
                                    <span className="mt-2.5 flex flex-wrap items-center gap-2.5">
                                        <VerdictTag rating={localReview.rating} variant="detail" />
                                        {(localReview.rating === 0 || localReview.rating > 4) && (
                                            <span className="flex items-center gap-1 text-sm font-semibold text-amber-500">
                                                <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                                                {localReview.rating}
                                            </span>
                                        )}
                                    </span>
                                </button>
                            </div>
                        </section>

                        <section className="bg-card px-4 pb-3 pt-9 sm:px-7 sm:pb-4 sm:pt-10">
                            <div className="flex flex-wrap items-center gap-3">
                                <button
                                    type="button"
                                    aria-label={`View ${localReview.userDisplayName}'s profile`}
                                    className="pressable flex min-h-11 min-w-0 items-center gap-3 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    onClick={() => navigate(`/profile/${localReview.userUsername}`)}
                                >
                                    <ImageWithFallback
                                        key={`${localReview.id}-${localReview.userAvatar || 'avatar'}`}
                                        src={localReview.userAvatar}
                                        fallbackSrc={avatarFallback}
                                        alt=""
                                        className="h-11 w-11 shrink-0 rounded-full border border-border bg-muted object-cover"
                                    />
                                    <span className="min-w-0">
                                        <span className="flex min-w-0 items-center gap-1.5">
                                            <span className="truncate text-[15px] font-extrabold tracking-[-0.015em] text-foreground">{localReview.userDisplayName}</span>
                                            <VerificationBadge reviewCount={reviewAuthorReviewCount} type={localReview.userVerificationBadge} size={16} />
                                        </span>
                                        <span className="block truncate text-xs font-medium text-muted-foreground">@{localReview.userUsername}</span>
                                    </span>
                                </button>
                                <span className="ml-auto max-w-[10rem] text-right text-[11px] font-medium leading-4 text-muted-foreground max-[22rem]:ml-14 max-[22rem]:basis-full max-[22rem]:max-w-none max-[22rem]:text-left">{reviewedLabel}</span>
                            </div>
                        </section>

                        <div className="mx-auto w-full max-w-[60ch] px-4 pb-5 pt-2 sm:px-7 sm:pb-6 sm:pt-2">
                        <div className="mb-6">
                        {localReview.isSpoiler && !isSpoilerRevealed ? (
                            <button
                                type="button"
                                aria-label="Reveal spoiler review"
                                className="group/spoiler flex min-h-20 w-full items-center gap-3 rounded-xl border border-violet-400/20 bg-violet-500/[0.055] px-4 py-4 text-left transition-colors duration-200 hover:border-violet-400/35 hover:bg-violet-500/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    rememberSpoilerReveal(localReview.id);
                                    setIsSpoilerRevealed(true);
                                }}
                            >
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-500/10 text-violet-500 dark:text-violet-300">
                                    <ShieldAlert className="h-[18px] w-[18px]" aria-hidden="true" />
                                </span>
                                <span>
                                    <span className="block text-sm font-extrabold text-foreground">Review contains spoilers</span>
                                    <span className="mt-0.5 block text-xs font-medium text-muted-foreground">Tap to reveal</span>
                                </span>
                            </button>
                        ) : (
                            <motion.p
                                initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
                                className="text-pretty whitespace-pre-wrap text-[17px] font-normal leading-7 tracking-[-0.01em] text-foreground/95 sm:text-[18px] sm:leading-8"
                            >
                                <MentionText text={localReview.text} />
                            </motion.p>
                        )}
                        </div>

                        <div className="flex max-w-sm items-center justify-between gap-3 border-y border-border/70 py-2 sm:justify-start sm:gap-5">
                            <motion.button
                                type="button"
                                aria-label={`Reply. ${localReview.comments || 0} comments`}
                                className="group/action flex h-11 min-w-16 items-center justify-center gap-2 rounded-full px-2 text-muted-foreground transition-colors duration-150 hover:bg-cinema-cyan/[0.08] hover:text-cyan-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-700/50 focus-visible:ring-offset-2 focus-visible:ring-offset-card dark:hover:text-cinema-cyan dark:focus-visible:ring-cinema-cyan/55"
                                whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                                transition={{ type: 'spring', stiffness: 550, damping: 34 }}
                                onClick={handleReplyToReview}
                            >
                                <motion.span
                                    className="inline-flex"
                                    whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                                    transition={{ duration: 0.14 }}
                                >
                                    <MessageCircle className="h-[18px] w-[18px]" aria-hidden="true" />
                                </motion.span>
                                <ActionCount value={localReview.comments || 0} reduceMotion={!!prefersReducedMotion} />
                            </motion.button>
                            <RepostMenu
                                isReposted={isRetweeted}
                                disabled={isRepostPending}
                                onSelect={handleRetweet}
                            >
                                {(triggerProps) => (
                                    <motion.button
                                        {...triggerProps}
                                        type="button"
                                        aria-label={`${isRetweeted ? 'Remove repost' : 'Repost'}. ${localReview.reposts || 0} reposts`}
                                        aria-pressed={isRetweeted}
                                        aria-busy={isRepostPending}
                                        disabled={isRepostPending}
                                        className={`group/action flex h-11 min-w-16 items-center justify-center gap-2 rounded-full px-2 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/50 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-wait disabled:opacity-70 dark:focus-visible:ring-emerald-400/55 ${isRetweeted ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground hover:bg-emerald-500/[0.08] hover:text-emerald-700 dark:hover:text-emerald-400'}`}
                                        whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                                        transition={{ type: 'spring', stiffness: 550, damping: 34 }}
                                    >
                                        <motion.span
                                            className="inline-flex"
                                            animate={prefersReducedMotion ? undefined : { rotate: isRetweeted ? -8 : 0, scale: isRetweeted ? 1.06 : 1 }}
                                            transition={{ type: 'spring', stiffness: 440, damping: 26 }}
                                        >
                                            <Repeat2 className="h-[18px] w-[18px]" aria-hidden="true" />
                                        </motion.span>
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
                                className={`group/action flex h-11 min-w-16 items-center justify-center gap-2 rounded-full px-2 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700/50 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-wait disabled:opacity-70 dark:focus-visible:ring-rose-400/55 ${isLiked ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400' : 'text-muted-foreground hover:bg-rose-500/[0.08] hover:text-rose-700 dark:hover:text-rose-400'}`}
                                whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                                transition={{ type: 'spring', stiffness: 550, damping: 34 }}
                                onClick={handleLike}
                            >
                                <motion.span
                                    className="inline-flex"
                                    animate={prefersReducedMotion ? undefined : { scale: isLiked ? [1, 1.22, 1] : 1 }}
                                    transition={{ duration: 0.24, times: [0, 0.45, 1], ease: 'easeOut' }}
                                >
                                    <Heart className={`h-[18px] w-[18px] transition-[fill] duration-150 ${isLiked ? 'fill-current' : 'fill-transparent'}`} aria-hidden="true" />
                                </motion.span>
                                <ActionCount value={localReview.likes || 0} reduceMotion={!!prefersReducedMotion} />
                            </motion.button>
                        </div>
                        </div>
                    </article>

                    <section className="border-t border-border/70 pb-4" aria-label="Replies">
                        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3.5 sm:px-6">
                            <h3 className="text-sm font-extrabold text-foreground">Replies</h3>
                            <span className="text-xs font-bold tabular-nums text-muted-foreground">{comments.length}</span>
                        </div>
                        {loading ? (
                            <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading replies" /></div>
                        ) : comments.length === 0 ? (
                            <div className="px-6 py-8 text-center"><p className="text-sm font-extrabold text-foreground">Start the conversation</p><p className="mt-1 text-sm text-muted-foreground">Be the first to share a thoughtful reply.</p></div>
                        ) : (
                            <>
                            {commentTree.map((comment) => <CommentNode key={comment.id} node={comment} />)}
                            </>
                        )}
                    </section>
                </div>

                <div className="shrink-0 border-t border-border/70 bg-card/92 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-xl sm:px-6 sm:pb-3">
                    <button
                        type="button"
                        className="pressable flex min-h-12 w-full items-center rounded-xl border border-border/80 bg-muted/45 px-4 text-left text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted/75 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                        onClick={handleReplyToReview}
                    >
                        Post your reply
                    </button>
                </div>
            </ModalContent >
        </Modal >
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
