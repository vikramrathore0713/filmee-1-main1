import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageCircle, Heart, Repeat2, ArrowLeft, Loader2, Star } from 'lucide-react';
import { Modal, ModalContent, Button } from './ui';
import { Review, Comment, ConversationTarget } from '../types';
import { mockDb } from '../mockDb';
import { Dropdown } from './Dropdown';
import { formatRelativeTime } from '../utils/dateUtils';
import { VerificationBadge } from './VerificationBadge';
import { MentionText } from './MentionText';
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

function ReviewRatingPill({ rating }: { rating: number }) {
    if (rating === 1) return <span className="rounded-md bg-red-500 px-2.5 py-1 text-[10px] font-black tracking-[0.08em] text-white">TERRIBLE</span>;
    if (rating === 2) return <span className="rounded-md bg-yellow-500 px-2.5 py-1 text-[10px] font-black tracking-[0.08em] text-black">ONE TIME WATCH</span>;
    if (rating === 3) return <span className="rounded-md bg-green-500 px-2.5 py-1 text-[10px] font-black tracking-[0.08em] text-white">RECOMMENDED</span>;
    if (rating === 4) return <span className="rounded-md bg-blue-600 px-2.5 py-1 text-[10px] font-black tracking-[0.08em] text-white">THIS IS CINEMA</span>;
    return null;
}

export function ReviewDetail({ isOpen, onClose, review, onCommentCountChange }: ReviewDetailProps) {
    const navigate = useNavigate();
    const [comments, setComments] = useState<Comment[]>([]);
    const [loading, setLoading] = useState(false);
    const [localReview, setLocalReview] = useState<Review | null>(null);
    const [reviewAuthorReviewCount, setReviewAuthorReviewCount] = useState(0);
    const [commentReviewCounts, setCommentReviewCounts] = useState<Record<string, number>>({});
    const [commentUserBadges, setCommentUserBadges] = useState<Record<string, 'bronze' | 'silver' | 'blue' | 'gold' | null>>({});
    const [isRetweeted, setIsRetweeted] = useState(false);
    const [conversationTarget, setConversationTarget] = useState<ConversationTarget | null>(null);
    const [commentAction, setCommentAction] = useState<CommentAction>(null);

    useEffect(() => {
        if (isOpen && review) {
            setLocalReview(review);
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
        if (!localReview) return;

        // Optimistic update
        setLocalReview(prev => {
            if (!prev) return null;
            const userId = mockDb.currentUser?.id || '';
            const likedBy = prev.likedBy || [];
            const isLiked = likedBy.includes(userId);
            const newLikedBy = isLiked ? likedBy.filter(id => id !== userId) : [...likedBy, userId];
            return {
                ...prev,
                likedBy: newLikedBy,
                likes: newLikedBy.length
            };
        });

        try {
            await mockDb.toggleReviewLike(localReview.id);
        } catch (e) {
            console.error("Failed to toggle like", e);
            // Revert could be complex here without keeping track of previous state, 
            // but for now we'll assume success or user will refresh if it fails.
        }
    };

    const handleRetweet = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!localReview) return;

        // Optimistic update
        const newIsRetweeted = !isRetweeted;
        setIsRetweeted(newIsRetweeted);
        setLocalReview(prev => prev ? ({
            ...prev,
            reposts: (prev.reposts || 0) + (newIsRetweeted ? 1 : -1),
            repostedBy: newIsRetweeted
                ? [...(prev.repostedBy || []), mockDb.currentUser?.id || '']
                : (prev.repostedBy || []).filter(id => id !== mockDb.currentUser?.id)
        }) : null);

        try {
            await mockDb.toggleReviewRepost(localReview.id);
        } catch (error) {
            console.error("Failed to toggle retweet", error);
            // Revert on error
            setIsRetweeted(!newIsRetweeted);
            setLocalReview(prev => prev ? ({
                ...prev,
                reposts: (prev.reposts || 0) + (!newIsRetweeted ? 1 : -1)
            }) : null);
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
                <div className="border-b border-cinema-blue/10 px-4 py-4 transition-colors hover:bg-surface-raised/55 sm:px-5">
                    <div className="flex gap-3">
                        <img src={node.userAvatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(node.user)}`} alt={node.user} className="h-10 w-10 shrink-0 rounded-full border border-border bg-muted object-cover" />
                        <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                                <div className="mb-1 flex min-w-0 flex-wrap items-center gap-1.5">
                                    <span className="font-extrabold text-foreground">{node.user}</span>
                                    <VerificationBadge reviewCount={commentReviewCounts[node.username] || 0} type={commentUserBadges[node.username] || undefined} size={16} />
                                    <span className="text-xs font-medium text-muted-foreground">@{node.username}</span>
                                    <span className="text-xs font-medium text-cinema-blue/65">· {formatRelativeTime(node.createdAt)}</span>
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

    return (
        <>
        <Modal isOpen={isOpen} onClose={onClose} className="flex h-full w-full items-end justify-center sm:items-center sm:p-6" fullScreen>
            <ModalContent className="flex h-[100dvh] max-h-none w-full max-w-none flex-col rounded-none border-x-0 border-b-0 border-cinema-blue/20 bg-card sm:h-[92vh] sm:max-h-[92vh] sm:max-w-2xl sm:rounded-xl sm:border">
                {/* Header */}
                <div className="z-20 flex shrink-0 items-center gap-3 border-b border-cinema-blue/15 bg-surface-raised px-4 py-3 sm:px-5">
                    <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close review details" className="pressable h-11 w-11 rounded-full text-foreground">
                        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    </Button>
                    <div>
                        <span className="section-eyebrow !text-cinema-cyan/80">Conversation</span>
                        <h2 className="text-lg font-extrabold text-foreground">Review</h2>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto bg-background/20">
                    {/* Main Review */}
                    <article className="border-b border-cinema-blue/15 bg-card px-4 py-5 sm:px-6 sm:py-6">
                        <div className="mb-5 flex items-center gap-3">
                            <img
                                src={localReview.userAvatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${localReview.userDisplayName}`}
                                alt={localReview.userDisplayName}
                                className="h-12 w-12 rounded-full border border-border bg-muted object-cover"
                            />
                            <div className="min-w-0">
                                <div className="flex min-w-0 items-center gap-2">
                                    <div className="truncate text-base font-extrabold text-foreground">{localReview.userDisplayName}</div>
                                    <VerificationBadge reviewCount={reviewAuthorReviewCount} type={localReview.userVerificationBadge} size={18} />
                                </div>
                                <div className="truncate text-sm font-medium text-muted-foreground">@{localReview.userUsername}</div>
                            </div>
                        </div>

                        {/* Movie Info */}
                        <div
                            onClick={() => navigate(`/${localReview.mediaType || 'movie'}/${localReview.movieId}`)}
                            className="group/movie mb-5 flex cursor-pointer gap-4 overflow-hidden rounded-xl border border-cinema-blue/15 bg-surface-raised/65 p-3.5 transition-colors hover:bg-muted/60"
                        >
                            <img src={localReview.moviePoster} alt={localReview.movieTitle} className="h-24 w-16 shrink-0 rounded-lg border border-border object-cover" />
                            <div className="flex min-w-0 flex-1 flex-col justify-center">
                                <div className="mb-2 flex flex-wrap items-center gap-2">
                                    <h4 className="min-w-0 flex-1 truncate text-lg font-extrabold text-foreground">{localReview.movieTitle}</h4>
                                    <div className="shrink-0"><ReviewRatingPill rating={localReview.rating} /></div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-semibold text-cinema-blue/70">{localReview.movieYear}</span>
                                    {(localReview.rating === 0 || localReview.rating > 4) && (
                                        <div className="flex items-center gap-0.5">
                                            <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" aria-hidden="true" />
                                            <span className="text-sm font-bold text-yellow-400">{localReview.rating}</span>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        <p className="mb-5 whitespace-pre-wrap text-[19px] leading-8 text-foreground sm:text-xl">
                            <MentionText text={localReview.text} />
                        </p>

                        <div className="border-b border-cinema-blue/10 py-4 text-sm font-medium text-cinema-blue/65">
                            {new Date(localReview.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {new Date(localReview.createdAt).toLocaleDateString()}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-3 sm:justify-start sm:gap-8">
                            <button type="button" aria-label={`Reply. ${localReview.comments || 0} comments`} className="pressable flex h-11 min-w-[4.75rem] items-center justify-center gap-2 rounded-lg px-3 text-muted-foreground hover:bg-cinema-cyan/10 hover:text-cinema-cyan" onClick={handleReplyToReview}>
                                <MessageCircle className="h-[18px] w-[18px]" aria-hidden="true" />
                                <span className="text-xs font-extrabold tabular-nums">{localReview.comments || 0}</span>
                            </button>
                            <button
                                type="button"
                                aria-label={`${isRetweeted ? 'Remove repost' : 'Repost'}. ${localReview.reposts || 0} reposts`}
                                aria-pressed={isRetweeted}
                                className={`pressable flex h-11 min-w-[4.75rem] items-center justify-center gap-2 rounded-lg px-3 ${isRetweeted ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                                onClick={handleRetweet}
                            >
                                <Repeat2 className="h-[18px] w-[18px]" aria-hidden="true" />
                                <span className="text-xs font-extrabold tabular-nums">{localReview.reposts || 0}</span>
                            </button>
                            <button type="button" aria-label={`${isLiked ? 'Unlike' : 'Like'}. ${localReview.likes || 0} likes`} aria-pressed={isLiked} className={`pressable flex h-11 min-w-[4.75rem] items-center justify-center gap-2 rounded-lg px-3 ${isLiked ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`} onClick={handleLike}>
                                <Heart className={`h-[18px] w-[18px] ${isLiked ? 'fill-current' : ''}`} aria-hidden="true" />
                                <span className="text-xs font-extrabold tabular-nums">{localReview.likes || 0}</span>
                            </button>
                        </div>
                    </article>

                    {/* Comments */}
                    <section className="pb-6" aria-label="Replies">
                        <div className="flex items-center justify-between border-b border-cinema-blue/10 bg-surface-raised/45 px-4 py-3 sm:px-5">
                            <h3 className="text-sm font-extrabold text-foreground">Replies</h3>
                            <span className="text-xs font-bold text-cinema-blue/70">{comments.length}</span>
                        </div>
                        {loading ? (
                            <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading replies" /></div>
                        ) : comments.length === 0 ? (
                            <div className="px-6 py-12 text-center"><p className="font-extrabold text-foreground">Start the conversation</p><p className="mt-1 text-sm text-muted-foreground">Be the first to share a thoughtful reply.</p></div>
                        ) : (
                            <>
                            {commentTree.map((comment) => <CommentNode key={comment.id} node={comment} />)}
                            {/* Legacy flat timestamp node retained only to avoid an encoding-only rewrite:
                                                    <span className="text-xs font-medium text-cinema-blue/65">· {formatRelativeTime(comment.createdAt)}</span>
                            */}
                            </>
                        )}
                    </section>
                </div>

                {/* Reply Input Area (Sticky Bottom) */}
                <div className="shrink-0 border-t border-cinema-blue/15 bg-surface-raised px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:px-5 sm:pb-4">
                    <button
                        type="button"
                        className="pressable flex min-h-12 w-full items-center rounded-lg border border-border bg-muted/60 px-4 text-left text-sm font-bold text-muted-foreground hover:bg-muted hover:text-foreground"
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
