import React, { useState, useEffect, useMemo } from 'react';
import { MessageCircle, Heart, Repeat2, ArrowLeft, Loader2, Play, Volume2, VolumeX, Maximize2 } from 'lucide-react';
import { Modal, ModalContent, Button } from './ui';
import { Dialog, Comment, ConversationTarget } from '../types';
import { mockDb } from '../mockDb';
import { VideoModal } from './VideoModal';
import { RepostMenu } from './RepostMenu';

import { Dropdown } from './Dropdown';
import { formatRelativeTime } from '../utils/dateUtils';
import { VerificationBadge } from './VerificationBadge';
import { MentionText } from './MentionText';
import {
    CommentAction,
    CommentActionDialog,
    ConversationComposer,
    conversationTargetFromComment,
    conversationTargetFromDialog,
} from './ConversationComposer';

interface TweetDetailProps {
    isOpen: boolean;
    onClose: () => void;
    tweet: Dialog | null;
    onCommentCountChange?: (contentId: string, delta: number) => void;
}

// Helper to build tree from flat list
const buildCommentTree = (comments: Comment[]) => {
    const commentMap: Record<string, Comment & { children: any[] }> = {};
    const roots: any[] = [];

    // First pass: create map nodes
    comments.forEach(c => {
        commentMap[c.id] = { ...c, children: [] };
    });

    // Second pass: link children to parents
    comments.forEach(c => {
        if (c.parentId && commentMap[c.parentId]) {
            commentMap[c.parentId].children.push(commentMap[c.id]);
        } else {
            roots.push(commentMap[c.id]);
        }
    });

    // Sort by date (newest first for roots? or oldest first? usually oldest first for convos)
    // Let's do oldest first for chronological conversation flow
    const sortComments = (nodes: any[]) => {
        nodes.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        nodes.forEach(n => sortComments(n.children));
    };

    sortComments(roots);
    return roots;
};

export function TweetDetail({ isOpen, onClose, tweet, onCommentCountChange }: TweetDetailProps) {
    const [comments, setComments] = useState<Comment[]>([]);
    const [loading, setLoading] = useState(false);
    const [localTweet, setLocalTweet] = useState<Dialog | null>(null);
    const [tweetAuthorReviewCount, setTweetAuthorReviewCount] = useState(0);
    const [commentReviewCounts, setCommentReviewCounts] = useState<Record<string, number>>({});
    const [commentUserBadges, setCommentUserBadges] = useState<Record<string, 'bronze' | 'silver' | 'blue' | 'gold' | null>>({});
    const [isLiked, setIsLiked] = useState(false);
    const [isRetweeted, setIsRetweeted] = useState(false);
    const [isRepostPending, setIsRepostPending] = useState(false);
    const repostPendingRef = React.useRef(false);
    const [conversationTarget, setConversationTarget] = useState<ConversationTarget | null>(null);
    const [commentAction, setCommentAction] = useState<CommentAction>(null);

    const [isPlaying, setIsPlaying] = useState(false);
    const [isMuted, setIsMuted] = useState(true);
    const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);
    const videoRef = React.useRef<HTMLVideoElement>(null);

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
        if (videoRef.current && localTweet?.videoEndTime) {
            if (videoRef.current.currentTime >= localTweet.videoEndTime) {
                videoRef.current.currentTime = localTweet.videoStartTime || 0;
                void videoRef.current.play().catch(() => setIsPlaying(false));
            }
        }
    };

    const handleVideoLoaded = () => {
        if (videoRef.current && localTweet?.videoStartTime) {
            videoRef.current.currentTime = localTweet.videoStartTime;
        }
    };

    useEffect(() => {
        if (isOpen && tweet) {
            // Only update if it's a new tweet or we don't have one yet
            setLocalTweet(prev => (prev?.id === tweet.id ? prev : tweet));

            // Only load data if it's a new tweet
            if (localTweet?.id !== tweet.id) {
                loadComments(tweet.id);
                loadAuthorReviewCount(tweet.username || '');

                // Initialize interaction states only on fresh load
                const currentUserId = mockDb.currentUser?.id;
                if (currentUserId) {
                    setIsLiked(tweet.likedBy?.includes(currentUserId) || false);
                    setIsRetweeted(tweet.repostedBy?.includes(currentUserId) || false);
                }
                repostPendingRef.current = false;
                setIsRepostPending(false);
            }
        } else if (!isOpen) {
            // Reset when closed
            setComments([]);
            setTweetAuthorReviewCount(0);
            setCommentReviewCounts({});
            setCommentUserBadges({});
            setIsLiked(false);
            setIsRetweeted(false);
            repostPendingRef.current = false;
            setIsRepostPending(false);
            setConversationTarget(null);
            setCommentAction(null);
            setLocalTweet(null);
        }
    }, [isOpen, tweet?.id]);

    const loadAuthorReviewCount = async (username: string) => {
        if (!username) return;
        try {
            const stats = await mockDb.getUserStats(username);
            setTweetAuthorReviewCount(stats.reviewsCount || 0);
        } catch (e) {
            console.error('Failed to load author review count', e);
        }
    };

    const loadComments = async (id: string) => {
        setLoading(true);
        console.log(`[TweetDetail] Loading comments for ${id}`);
        try {
            const c = await mockDb.getComments(id);
            console.log(`[TweetDetail] Loaded ${c.length} comments`);
            setComments(c);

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
        if (!localTweet) return;
        const previousComments = comments;
        setComments((items) => items.filter((item) => item.id !== comment.id));
        setLocalTweet((item) => item ? { ...item, comments: Math.max(0, (item.comments || 0) - 1) } : item);
        onCommentCountChange?.(localTweet.id, -1);
        try {
            await mockDb.deleteComment(comment.id, localTweet.id);
        } catch (error) {
            setComments(previousComments);
            setLocalTweet((item) => item ? { ...item, comments: (item.comments || 0) + 1 } : item);
            onCommentCountChange?.(localTweet.id, 1);
            throw error;
        }
    };

    const handleLike = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!localTweet) return;

        // Optimistic update
        const newIsLiked = !isLiked;
        setIsLiked(newIsLiked);
        setLocalTweet(prev => prev ? ({
            ...prev,
            likes: (prev.likes || 0) + (newIsLiked ? 1 : -1),
            likedBy: newIsLiked
                ? [...(prev.likedBy || []), mockDb.currentUser?.id || '']
                : (prev.likedBy || []).filter(id => id !== mockDb.currentUser?.id)
        }) : null);

        try {
            await mockDb.toggleDialogLike(localTweet.id);
        } catch (error) {
            console.error("Failed to toggle like", error);
            // Revert on error
            setIsLiked(!newIsLiked);
            setLocalTweet(prev => prev ? ({
                ...prev,
                likes: (prev.likes || 0) + (!newIsLiked ? 1 : -1)
            }) : null);
        }
    };

    const handleRetweet = async () => {
        if (!localTweet || repostPendingRef.current) return;

        const dialogId = localTweet.id;
        const userId = mockDb.currentUser?.id || '';
        const previousIsRetweeted = isRetweeted;
        const previousReposts = localTweet.reposts || 0;
        const previousRepostedBy = [...(localTweet.repostedBy || [])];
        const nextIsRetweeted = !previousIsRetweeted;

        repostPendingRef.current = true;
        setIsRepostPending(true);
        setIsRetweeted(nextIsRetweeted);
        setLocalTweet(prev => prev?.id === dialogId ? ({
            ...prev,
            reposts: Math.max(0, previousReposts + (nextIsRetweeted ? 1 : -1)),
            repostedBy: nextIsRetweeted
                ? [...previousRepostedBy.filter(id => id !== userId), userId]
                : previousRepostedBy.filter(id => id !== userId)
        }) : prev);

        try {
            await mockDb.toggleDialogRepost(dialogId, nextIsRetweeted);
        } catch (error) {
            console.error("Failed to toggle repost", error);
            setIsRetweeted(previousIsRetweeted);
            setLocalTweet(prev => prev?.id === dialogId ? ({
                ...prev,
                reposts: previousReposts,
                repostedBy: previousRepostedBy,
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
        if (localTweet) {
            setConversationTarget(conversationTargetFromComment(comment, 'dialog'));
        }
    };

    const handleReplyToTweet = () => {
        if (localTweet) setConversationTarget(conversationTargetFromDialog(localTweet));
    };

    const handleOptimisticCommentCount = (delta: number) => {
        if (!localTweet) return;
        setLocalTweet((item) => item ? { ...item, comments: Math.max(0, (item.comments || 0) + delta) } : item);
        onCommentCountChange?.(localTweet.id, delta);
    };

    const commentTree = useMemo(() => buildCommentTree(comments), [comments]);

    const CommentNode = ({ node, depth = 0 }: { node: Comment & { children: Array<Comment & { children: any[] }> }, depth?: number, key?: any }) => {
        const currentUser = mockDb.currentUser;
        const ownsComment = !!currentUser && (
            node.userId ? node.userId === currentUser.id : node.username === currentUser.username
        );

        return (
            <div className={`relative ${depth > 0 && depth <= 2 ? 'ml-4 sm:ml-8' : depth > 2 ? 'sm:ml-8' : ''}`}>
                {/* Connector Line for nested comments */}
                {depth > 0 && (
                    <div className="absolute -left-3 bottom-0 top-0 w-px bg-border sm:-left-4"
                        style={{ height: '100%', top: '-20px' }} // Extend up to connect with parent
                    />
                )}

                <div className="border-b border-cinema-blue/10 px-4 py-4 transition-colors hover:bg-surface-raised/55 sm:px-5">
                    <div className="flex gap-3">
                        <div className="flex flex-col items-center">
                            <img
                                src={node.userAvatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${node.user}`}
                                alt={node.user}
                                className="z-10 h-10 w-10 rounded-full border border-border bg-surface-raised object-cover"
                            />
                            {/* Vertical line if there are children */}
                            {node.children.length > 0 && (
                                <div className="mt-2 w-px flex-1 bg-border" />
                            )}
                        </div>

                        <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                                <div className="mb-1 flex flex-wrap items-center gap-1.5">
                                    <span className="font-extrabold text-foreground">{node.user}</span>
                                    <VerificationBadge reviewCount={commentReviewCounts[node.username] || 0} type={commentUserBadges[node.username] || undefined} size={16} />
                                    <span className="text-xs font-medium text-muted-foreground">@{node.username}</span>
                                    <span className="text-xs font-medium text-cinema-blue/65">· {formatRelativeTime(node.createdAt)}</span>
                                </div>
                                {ownsComment && (
                                    <Dropdown
                                        onEdit={() => setCommentAction({ mode: 'edit', comment: node })}
                                        onDelete={() => setCommentAction({ mode: 'delete', comment: node })}
                                    />
                                )}
                            </div>
                            <p className="whitespace-pre-wrap text-[15px] leading-6 text-foreground/90"><MentionText text={node.text} /></p>

                            {/* Comment Actions */}
                            <div className="mt-2 flex items-center gap-2">
                                <button
                                    type="button"
                                    aria-label={`Reply to ${node.user}`}
                                    className="pressable flex h-11 min-w-11 items-center justify-center rounded-lg px-3 text-muted-foreground hover:bg-cinema-cyan/10 hover:text-cinema-cyan"
                                    onClick={() => handleCommentReply(node)}
                                >
                                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                                </button>
                                <button
                                    type="button"
                                    aria-label={`${node.likedBy?.includes(mockDb.currentUser?.id || '') ? 'Unlike' : 'Like'} ${node.user}'s comment. ${node.likes || 0} likes`}
                                    aria-pressed={node.likedBy?.includes(mockDb.currentUser?.id || '') || false}
                                    className={`pressable flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-3 ${node.likedBy?.includes(mockDb.currentUser?.id || '') ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                                    onClick={() => handleCommentLike(node)}
                                >
                                    <Heart className={`h-4 w-4 ${node.likedBy?.includes(mockDb.currentUser?.id || '') ? 'fill-current' : ''}`} aria-hidden="true" />
                                    <span className="text-xs font-extrabold tabular-nums">{node.likes || 0}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Render Children */}
                {node.children.length > 0 && (
                    <div className="comment-children">
                        {node.children.map((child: any) => (
                            <CommentNode key={child.id} node={child} depth={depth + 1} />
                        ))}
                    </div>
                )}
            </div>
        );
    };

    if (!isOpen || !localTweet) return null;

    return (
        <>
        <Modal isOpen={isOpen} onClose={onClose} className="flex h-full w-full items-end justify-center sm:items-center sm:p-6" fullScreen>
            <ModalContent className="flex h-[100dvh] max-h-none w-full max-w-none flex-col rounded-none border-x-0 border-b-0 border-cinema-blue/20 bg-card sm:h-[92vh] sm:max-h-[92vh] sm:max-w-2xl sm:rounded-xl sm:border">
                {/* Header */}
                <div className="z-20 flex shrink-0 items-center gap-3 border-b border-cinema-blue/15 bg-surface-raised px-4 py-3 sm:px-5">
                    <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close post details" className="pressable h-11 w-11 rounded-full text-foreground">
                        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    </Button>
                    <div>
                        <span className="section-eyebrow !text-cinema-cyan/80">Conversation</span>
                        <h2 className="text-lg font-extrabold text-foreground">Post</h2>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto bg-background/20">
                    {/* Main Tweet */}
                    <article className="border-b border-cinema-blue/15 bg-card px-4 py-5 sm:px-6 sm:py-6">
                        <div className="mb-5 flex items-center gap-3">
                            <img
                                src={localTweet.userAvatar || `https://api.dicebear.com/7.x/thumbs/svg?seed=${localTweet.user}`}
                                alt={localTweet.user}
                                className="h-12 w-12 rounded-full border border-border bg-muted object-cover"
                            />
                            <div className="min-w-0">
                                <div className="flex min-w-0 items-center gap-2">
                                    <div className="truncate text-base font-extrabold text-foreground">{localTweet.user}</div>
                                    <VerificationBadge reviewCount={tweetAuthorReviewCount} type={localTweet.userVerificationBadge} size={18} />
                                </div>
                                <div className="truncate text-sm font-medium text-muted-foreground">@{localTweet.username}</div>
                            </div>
                        </div>

                        <p className="mb-5 whitespace-pre-wrap text-[19px] leading-8 text-foreground sm:text-xl">
                            <MentionText text={localTweet.text} movieTags={localTweet.movieTags} />
                        </p>

                        {localTweet.imageUrl && (
                            <div className="mb-5 overflow-hidden rounded-xl border border-border bg-muted">
                                <img src={localTweet.imageUrl} alt="Post content" className="h-auto w-full" />
                            </div>
                        )}

                        {localTweet.videoUrl && (
                            <div className="group/video relative mb-5 aspect-video overflow-hidden rounded-xl border border-border bg-black">
                                <video
                                    ref={videoRef}
                                    src={localTweet.videoUrl}
                                    className="w-full h-full object-contain"
                                    muted={isMuted}
                                    loop={!localTweet.videoEndTime}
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

                        <div className="border-b border-cinema-blue/10 py-4 text-sm font-medium text-cinema-blue/65">
                            {new Date(localTweet.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {new Date(localTweet.createdAt).toLocaleDateString()}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-3 sm:justify-start sm:gap-8">
                            <button type="button" aria-label={`Reply. ${localTweet.comments || 0} comments`} className="pressable flex h-11 min-w-[4.75rem] items-center justify-center gap-2 rounded-lg px-3 text-muted-foreground hover:bg-cinema-cyan/10 hover:text-cinema-cyan" onClick={handleReplyToTweet}>
                                <MessageCircle className="h-[18px] w-[18px]" aria-hidden="true" />
                                <span className="text-xs font-extrabold tabular-nums">{localTweet.comments || 0}</span>
                            </button>
                            <RepostMenu
                                isReposted={isRetweeted}
                                disabled={isRepostPending}
                                onSelect={handleRetweet}
                            >
                                {(triggerProps) => (
                                    <button
                                        {...triggerProps}
                                        type="button"
                                        aria-label={`${isRetweeted ? 'Remove repost' : 'Repost'}. ${localTweet.reposts || 0} reposts`}
                                        aria-pressed={isRetweeted}
                                        aria-busy={isRepostPending}
                                        disabled={isRepostPending}
                                        className={`pressable flex h-11 min-w-[4.75rem] items-center justify-center gap-2 rounded-lg px-3 disabled:cursor-wait disabled:opacity-70 ${isRetweeted ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400'}`}
                                    >
                                        <Repeat2 className="h-[18px] w-[18px]" aria-hidden="true" />
                                        <span className="text-xs font-extrabold tabular-nums">{localTweet.reposts || 0}</span>
                                    </button>
                                )}
                            </RepostMenu>
                            <button
                                type="button"
                                aria-label={`${isLiked ? 'Unlike' : 'Like'}. ${localTweet.likes || 0} likes`}
                                aria-pressed={isLiked}
                                className={`pressable flex h-11 min-w-[4.75rem] items-center justify-center gap-2 rounded-lg px-3 ${isLiked ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                                onClick={handleLike}
                            >
                                <Heart className={`h-[18px] w-[18px] ${isLiked ? 'fill-current' : ''}`} aria-hidden="true" />
                                <span className="text-xs font-extrabold tabular-nums">{localTweet.likes || 0}</span>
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
                            commentTree.map(node => (
                                <CommentNode key={node.id} node={node} />
                            ))
                        )}
                    </section>
                </div>

                {/* Reply Input Area (Sticky Bottom) */}
                <div className="shrink-0 border-t border-cinema-blue/15 bg-surface-raised px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:px-5 sm:pb-4">
                    <button
                        type="button"
                        className="pressable flex min-h-12 w-full items-center rounded-lg border border-border bg-muted/60 px-4 text-left text-sm font-bold text-muted-foreground hover:bg-muted hover:text-foreground"
                        onClick={handleReplyToTweet}
                    >
                        Post your reply
                    </button>
                </div>

                {localTweet?.videoUrl && (
                    <VideoModal
                        isOpen={isVideoModalOpen}
                        onClose={() => setIsVideoModalOpen(false)}
                        videoUrl={localTweet.videoUrl}
                        startTime={localTweet.videoStartTime}
                        endTime={localTweet.videoEndTime}
                        initialTime={videoRef.current?.currentTime || 0}
                    />
                )}
            </ModalContent>
        </Modal>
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
