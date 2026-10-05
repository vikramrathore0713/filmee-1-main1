import React, { useState, useEffect } from 'react';
import { useCommentLikes } from '../hooks/useCommentLikes';
import { MessageCircle, Heart, Repeat2, ArrowLeft, Loader2, Play, Volume2, VolumeX, Maximize2, RefreshCw } from 'lucide-react';
import { Modal, ModalContent, Button } from './ui';
import { Dialog, Comment, ConversationTarget } from '../types';
import { mockDb } from '../mockDb';
import { VideoModal } from './VideoModal';
import { RepostMenu } from './RepostMenu';

import { VerificationBadge } from './VerificationBadge';
import { MentionText } from './MentionText';
import {
    CommentAction,
    CommentActionDialog,
    ConversationComposer,
    conversationTargetFromComment,
    conversationTargetFromDialog,
} from './ConversationComposer';
import { ConversationThreadList, findConversationRootId } from './ConversationThreadList';
import { showAppToast } from './NetworkProvider';

interface TweetDetailProps {
    isOpen: boolean;
    onClose: () => void;
    tweet: Dialog | null;
    onCommentCountChange?: (contentId: string, delta: number) => void;
}

export function TweetDetail({ isOpen, onClose, tweet, onCommentCountChange }: TweetDetailProps) {
    const [comments, setComments] = useState<Comment[]>([]);
    const commentLikes = useCommentLikes(isOpen ? tweet?.id || '' : '', mockDb.currentUser?.id, setComments);
    const [loading, setLoading] = useState(Boolean(isOpen && tweet));
    const [commentsError, setCommentsError] = useState(false);
    const [localTweet, setLocalTweet] = useState<Dialog | null>(tweet);
    const [tweetAuthorReviewCount, setTweetAuthorReviewCount] = useState(0);
    const [commentReviewCounts, setCommentReviewCounts] = useState<Record<string, number>>({});
    const [commentUserBadges, setCommentUserBadges] = useState<Record<string, 'bronze' | 'silver' | 'blue' | 'gold' | null>>({});
    const [isLiked, setIsLiked] = useState(() => tweet?.likedBy?.includes(mockDb.currentUser?.id || '') || false);
    const [isLikePending, setIsLikePending] = useState(false);
    const likePendingRef = React.useRef(false);
    const contentGenerationRef = React.useRef(0);
    const commentsRequestRef = React.useRef(0);
    const [isRetweeted, setIsRetweeted] = useState(() => tweet?.repostedBy?.includes(mockDb.currentUser?.id || '') || false);
    const [isRepostPending, setIsRepostPending] = useState(false);
    const repostPendingRef = React.useRef(false);
    const [conversationTarget, setConversationTarget] = useState<ConversationTarget | null>(null);
    const [commentAction, setCommentAction] = useState<CommentAction>(null);
    const [expandedThreadIds, setExpandedThreadIds] = useState<Set<string>>(() => new Set());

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

    const loadedTweet = React.useRef<string | null>(null);
    if (isOpen && tweet && localTweet?.id !== tweet.id) setLocalTweet(tweet);

    useEffect(() => {
        ++contentGenerationRef.current;
        if (isOpen && tweet) {
            // Only update if it's a new tweet or we don't have one yet
            setLocalTweet(prev => (prev?.id === tweet.id ? prev : tweet));

            // Only load data if it's a new tweet
            if (loadedTweet.current !== tweet.id) {
                loadedTweet.current = tweet.id;
                setComments([]);
                setTweetAuthorReviewCount(0);
                setCommentReviewCounts({});
                setCommentUserBadges({});
                setCommentsError(false);
                setExpandedThreadIds(new Set());
                loadComments(tweet.id);
                loadAuthorReviewCount(tweet.username || '');

                // Initialize interaction states only on fresh load
                const currentUserId = mockDb.currentUser?.id;
                if (currentUserId) {
                    setIsLiked(tweet.likedBy?.includes(currentUserId) || false);
                    setIsRetweeted(tweet.repostedBy?.includes(currentUserId) || false);
                }
                repostPendingRef.current = false;
                likePendingRef.current = false;
                setIsLikePending(false);
                setIsRepostPending(false);
            }
        } else if (!isOpen) {
            // Reset when closed
            setComments([]);
            setTweetAuthorReviewCount(0);
            setCommentReviewCounts({});
            setCommentUserBadges({});
            setIsLiked(false);
            likePendingRef.current = false;
            setIsLikePending(false);
            setIsRetweeted(false);
            repostPendingRef.current = false;
            setIsRepostPending(false);
            setConversationTarget(null);
            setCommentAction(null);
            setCommentsError(false);
            setExpandedThreadIds(new Set());
            loadedTweet.current = null;
        }
        return () => {
            ++contentGenerationRef.current;
            ++commentsRequestRef.current;
            loadedTweet.current = null;
        };
    }, [isOpen, tweet?.id]);

    const loadAuthorReviewCount = async (username: string) => {
        if (!username) return;
        const generation = contentGenerationRef.current;
        try {
            const stats = await mockDb.getUserStats(username);
            if (generation === contentGenerationRef.current) setTweetAuthorReviewCount(stats.reviewsCount || 0);
        } catch (e) {
            console.error('Failed to load author review count', e);
        }
    };

    const loadComments = async (id: string) => {
        const generation = contentGenerationRef.current;
        const request = ++commentsRequestRef.current;
        const isCurrent = () => generation === contentGenerationRef.current && request === commentsRequestRef.current;
        setLoading(true);
        setCommentsError(false);
        try {
            const c = await mockDb.getComments(id);
            if (!isCurrent()) return;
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
                        if (!isCurrent()) return;
                        counts[username] = stats.reviewsCount || 0;
                        // Fetch user profile to get their verification badge
                        const user = await mockDb.getUserByUsername(username);
                        badges[username] = user?.verificationBadge || null;
                    } catch (e) {
                        console.error(`Failed to load stats for ${username}`, e);
                    }
                })
            );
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
        if (!localTweet || likePendingRef.current) return;

        const dialogId = localTweet.id;
        const generation = contentGenerationRef.current;
        const isCurrent = () => generation === contentGenerationRef.current;
        const userId = mockDb.currentUser?.id || '';
        if (!userId) {
            showAppToast('Sign in to like this dialog.', 'info');
            return;
        }
        const previousIsLiked = isLiked;
        const previousLikedBy = [...(localTweet.likedBy || [])];
        const previousLikes = localTweet.likes || 0;
        likePendingRef.current = true;
        setIsLikePending(true);

        // Optimistic update
        const newIsLiked = !isLiked;
        setIsLiked(newIsLiked);
        setLocalTweet(prev => prev?.id === dialogId ? ({
            ...prev,
            likes: (prev.likes || 0) + (newIsLiked ? 1 : -1),
            likedBy: newIsLiked
                ? [...(prev.likedBy || []).filter(id => id !== userId), userId]
                : (prev.likedBy || []).filter(id => id !== userId)
        }) : prev);

        try {
            await mockDb.toggleDialogLike(dialogId);
        } catch (error) {
            if (!isCurrent()) return;
            console.error("Failed to toggle like", error);
            // Revert on error
            setIsLiked(previousIsLiked);
            setLocalTweet(prev => prev?.id === dialogId ? ({
                ...prev,
                likes: previousLikes,
                likedBy: previousLikedBy,
            }) : prev);
            showAppToast('Your like could not be saved. Please try again.', 'error');
        } finally {
            if (isCurrent()) {
                likePendingRef.current = false;
                setIsLikePending(false);
            }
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

    const handleCommentLike = (comment: Comment) => {
        void commentLikes.toggle(comment);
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

    const handleReplyPosted = (comment: Comment, target: ConversationTarget) => {
        setComments((items) => items.some((item) => item.id === comment.id) ? items : [...items, comment]);
        if (target.parentCommentId) {
            const rootId = findConversationRootId(target.parentCommentId, comments);
            setExpandedThreadIds((current) => new Set(current).add(rootId));
        }
    };

    if (!localTweet) return null;

    return (
        <>
        <Modal isOpen={isOpen} onClose={onClose} ariaLabel="Post conversation" className="flex h-full min-h-0 w-full items-end justify-center sm:items-center sm:p-6" fullScreen>
            <ModalContent className="tweet-detail-surface flex h-full max-h-full min-h-0 w-full max-w-none flex-col rounded-none border-x-0 border-b-0 border-cinema-blue/20 bg-card sm:max-w-2xl sm:rounded-xl sm:border">
                {/* Header */}
                <header className="tweet-detail-header z-20 flex shrink-0 items-center gap-3 border-b border-cinema-blue/15 bg-surface-raised px-4 pb-3 pt-[calc(0.75rem+var(--safe-area-top))] sm:px-5">
                    <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close post details" className="pressable h-11 w-11 rounded-full text-foreground">
                        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    </Button>
                    <div>
                        <span className="section-eyebrow !text-cinema-cyan/80">Conversation</span>
                        <h2 className="text-lg font-extrabold text-foreground">Post</h2>
                    </div>
                </header>

                <div className="tweet-detail-scroll-region min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background/20" data-modal-scroll>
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
                            <button type="button" aria-label={`Reply. ${localTweet.comments || 0} comments`} className="pressable flex h-11 min-w-[4.75rem] items-center justify-center gap-2 rounded-lg px-3 text-muted-foreground hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60" onClick={handleReplyToTweet}>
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
                                        className={`pressable flex h-11 min-w-[4.75rem] items-center justify-center gap-2 rounded-lg px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:cursor-wait disabled:opacity-70 ${isRetweeted ? 'text-primary' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'}`}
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
                                aria-busy={isLikePending}
                                disabled={isLikePending}
                                className={`pressable flex h-11 min-w-[4.75rem] items-center justify-center gap-2 rounded-lg px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${isLiked ? 'text-rose-600 dark:text-rose-400' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'}`}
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
                        ) : commentsError ? (
                            <div className="px-6 py-10 text-center" role="alert">
                                <p className="font-extrabold text-foreground">Replies could not be loaded</p>
                                <p className="mt-1 text-sm text-muted-foreground">Check your connection and try again.</p>
                                <Button variant="ghost" onClick={() => loadComments(localTweet.id)} className="mt-3 min-h-11 gap-2 rounded-xl px-4 text-primary">
                                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                                    Try again
                                </Button>
                            </div>
                        ) : comments.length === 0 ? (
                            <div className="px-6 py-12 text-center"><p className="font-extrabold text-foreground">Start the conversation</p><p className="mt-1 text-sm text-muted-foreground">Be the first to share a thoughtful reply.</p></div>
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
                </div>

                {/* Reply Input Area (Sticky Bottom) */}
                <div className="shrink-0 border-t border-cinema-blue/15 bg-surface-raised px-4 pb-[calc(1rem+var(--safe-area-bottom))] pt-3 sm:px-5 sm:pb-4">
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
