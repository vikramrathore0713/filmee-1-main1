import React from 'react';
import { Heart, MessageCircle, Repeat2, Share2, Play, Volume2, VolumeX, Maximize2, Lock, ShieldAlert } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Dropdown } from './Dropdown';
import { VideoModal } from './VideoModal';
import { VerificationBadge } from './VerificationBadge';
import { ImageWithFallback } from './ImageWithFallback';
import { ReviewShareSheet } from './ReviewShareSheet';

import { ReportModal } from './ReportModal';
import { ExpandableText } from './ExpandableText';
import { mockDb } from '../mockDb';
import type { MovieTag, Review } from '../types';
import { VerdictTag } from './VerdictTag';
import { RepostMenu } from './RepostMenu';
import { rememberSpoilerReveal, wasSpoilerRevealed } from '../utils/spoilerRevealSession';
import { showAppToast } from './NetworkProvider';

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
    onEdit?: () => void;
    onDelete?: () => void;
    onClick?: () => void;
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
    onEdit,
    onDelete,
    onClick,
    isSpoiler,
    movieTags,
    shareReview,
    isPrediction,
    predictionMovie
}: GlassFeedCardProps) {
    const [isTall, setIsTall] = React.useState(false);
    const [isPlaying, setIsPlaying] = React.useState(false);
    const [isMuted, setIsMuted] = React.useState(true);
    const [isVideoModalOpen, setIsVideoModalOpen] = React.useState(false);
    const [isReportModalOpen, setIsReportModalOpen] = React.useState(false);
    const [isShareOpen, setIsShareOpen] = React.useState(false);
    const [isRevealed, setIsRevealed] = React.useState(false);
    const [likeBurstKey, setLikeBurstKey] = React.useState(0);
    const [isLikePending, setIsLikePending] = React.useState(false);
    const [isRetweetPending, setIsRetweetPending] = React.useState(false);
    const [displayIsRetweeted, setDisplayIsRetweeted] = React.useState(Boolean(isRetweeted));
    const [displayRetweets, setDisplayRetweets] = React.useState(stats.retweets);
    const [repostError, setRepostError] = React.useState<string | null>(null);
    const likePendingRef = React.useRef(false);
    const retweetPendingRef = React.useRef(false);
    const videoRef = React.useRef<HTMLVideoElement>(null);
    const shouldReduceMotion = useReducedMotion();
    const isRegularSpoilerSealed = Boolean(isSpoiler && !isPrediction && !isRevealed);
    const spoilerRevealDuration = shouldReduceMotion ? 0 : 0.2;
    const repostAttribution = displayIsRetweeted
        ? 'You reposted'
        : isRetweet && retweetedBy
            ? `${retweetedBy} reposted`
            : null;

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

    const runPendingAction = (
        action: (() => void | Promise<void>) | undefined,
        pendingRef: React.MutableRefObject<boolean>,
        setPending: React.Dispatch<React.SetStateAction<boolean>>,
        actionName: 'like' | 'repost'
    ) => {
        if (!action || pendingRef.current) return false;

        // The ref closes the same-tick gap before React applies the pending state.
        pendingRef.current = true;
        setPending(true);

        void Promise.resolve()
            .then(action)
            .catch((error) => {
                console.error(`Unable to update ${actionName}`, error);
            })
            .finally(() => {
                pendingRef.current = false;
                setPending(false);
            });

        return true;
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
            console.error('Unable to update repost', error);
            setDisplayIsRetweeted(previousIsRetweeted);
            setDisplayRetweets(previousRetweets);
            setRepostError("Couldn't update repost. Please try again.");
        } finally {
            retweetPendingRef.current = false;
            setIsRetweetPending(false);
        }
    };

    const handleLike = (event: React.MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        const actionStarted = runPendingAction(onLike, likePendingRef, setIsLikePending, 'like');

        if (actionStarted && !isLiked && !shouldReduceMotion) {
            setLikeBurstKey((current) => current + 1);
        }
    };

    return (
        <>
            <article
                data-feed-card
                className={`relative border-b border-border/60 transition-colors duration-200 hover:bg-muted/[0.1] ${onClick ? 'cursor-pointer' : ''}`}
                onClick={handleCardClick}
                aria-label={`${movie ? 'Review' : isPrediction ? 'Prediction' : 'Dialog'} by ${user.name}`}
            >
                <div className="relative px-2 py-5 sm:px-3 sm:py-6">
                    {/* Retweet Header */}
                    {repostAttribution && (
                        <div className="mb-3 ml-12 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.1em] text-green-500/80">
                            <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{repostAttribution}</span>
                        </div>
                    )}

                    {/* Prediction Context - Always visible */}
                    {isPrediction && predictionMovie && (
                        <div className="mb-3 ml-12 flex flex-wrap items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.1em] text-amber-500/90">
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
                    <div className="mb-3 flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3 overflow-hidden">
                            {/* Avatar */}
                            <button
                                type="button"
                                aria-label={`View ${user.name}'s profile`}
                                className={`pressable relative h-11 w-11 shrink-0 overflow-hidden rounded-full border bg-muted ${isPrediction ? 'border-amber-500/50' : 'border-border'}`}
                                onClick={(e) => { e.stopPropagation(); onUserClick?.(); }}
                            >
                                <ImageWithFallback
                                    src={user.avatar}
                                    fallbackSrc={`https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(user.username || user.name)}`}
                                    alt=""
                                    className="h-full w-full object-cover"
                                />
                            </button>

                            {/* User Info */}
                            <div className="flex min-w-0 flex-col gap-0.5">
                                <div className="flex min-w-0 items-center gap-1.5">
                                    <button
                                        type="button"
                                        className="pressable flex min-h-6 min-w-0 items-center truncate rounded-md text-left text-[14px] font-bold tracking-[-0.015em] text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-[15px]"
                                        onClick={(e) => { e.stopPropagation(); onUserClick?.(); }}
                                    >
                                        {user.name}
                                    </button>
                                    <VerificationBadge type={user.verificationBadge} size={14} />
                                </div>
                                <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-muted-foreground/75">
                                    <span className="truncate">@{user.username}</span>
                                    <span aria-hidden="true">·</span>
                                    <span className={`shrink-0 font-semibold ${isPrediction ? 'text-amber-500/85' : movie ? 'text-primary/85' : 'text-cinema-cyan/85'}`}>
                                        {isPrediction ? 'Prediction' : movie ? 'Review' : 'Dialog'}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="shrink-0">{timestamp}</span>
                                </div>
                            </div>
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
                    <div className="relative pl-14">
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
                                    <span className="relative flex min-h-11 items-center gap-3 rounded-xl border border-violet-300/15 bg-violet-950/25 px-4 py-2.5 shadow-[0_14px_40px_rgba(76,29,149,0.18)] transition-colors duration-200 group-hover/spoiler:bg-violet-950/35">
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-violet-300/25 bg-violet-500/12 text-violet-300 shadow-[0_0_24px_rgba(139,92,246,0.18)]">
                                            <ShieldAlert className="h-[18px] w-[18px]" aria-hidden="true" />
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block text-sm font-extrabold tracking-[-0.01em] text-white">
                                                {movie ? 'Review contains spoilers' : 'Dialog contains spoilers'}
                                            </span>
                                            <span className="mt-0.5 block text-xs font-semibold text-violet-200/75">Tap to reveal</span>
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
                                        <p className="whitespace-pre-wrap text-[15px] italic leading-6 text-foreground/90 sm:text-base sm:leading-7">
                                            <ExpandableText text={content} movieTags={movieTags} wordLimit={55} />
                                        </p>
                                    </div>
                                </div>
                            ) : movie ? (
                                <div className="w-full">
                                    {/* Movie identity leads the review on every viewport. */}
                                    <div className="group/movie mb-4 w-full rounded-xl">
                                        <div className="flex min-h-[5rem] items-center gap-3 sm:mb-3 sm:min-h-0">
                                            <button
                                                type="button"
                                                aria-label={`Open ${movie.title}`}
                                                className="pressable poster-depth aspect-[2/3] w-14 shrink-0 overflow-hidden rounded-lg border border-border bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:hidden"
                                                onClick={(e) => { e.stopPropagation(); onMovieClick?.(); }}
                                            >
                                                <ImageWithFallback
                                                    src={movie.poster}
                                                    alt={`${movie.title} poster`}
                                                    className="h-full w-full object-cover"
                                                />
                                            </button>
                                            <div className="min-w-0 flex-1">
                                                <div className="min-w-0">
                                                    <h4 className="text-base font-black leading-tight tracking-[-0.03em] text-foreground sm:text-xl">{movie.title}</h4>
                                                    <div className="mt-2 flex flex-wrap items-center gap-2">
                                                        <VerdictTag rating={movie.rating} />
                                                        {movie.year && <span className="text-[11px] font-bold text-muted-foreground">{movie.year}</span>}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="relative hidden aspect-[16/9] overflow-hidden rounded-xl bg-muted sm:block">
                                            <ImageWithFallback
                                                src={movie.backdrop || movie.poster}
                                                alt=""
                                                className="h-full w-full object-cover object-top transition-transform duration-500 group-hover/movie:scale-[1.025]"
                                            />
                                        </div>
                                    </div>

                                    <p className="mb-4 whitespace-pre-wrap text-[15px] leading-6 text-foreground/90 sm:text-base sm:leading-7">
                                        <ExpandableText text={content} movieTags={movieTags} wordLimit={55} />
                                    </p>
                                </div>
                            ) : (
                                <>
                                    <p className="mb-4 whitespace-pre-wrap text-[15px] leading-6 text-foreground/90 sm:text-base sm:leading-7">
                                        <ExpandableText text={content} movieTags={movieTags} wordLimit={55} />
                                    </p>
                                    {image && (
                                        <div className={`relative mb-4 overflow-hidden rounded-xl bg-muted ${isTall ? 'aspect-[4/5]' : ''}`}>
                                            <img
                                                src={image}
                                                alt="Post content"
                                                className={`w-full ${isTall ? 'h-full object-cover object-top' : 'h-auto'}`}
                                                loading="lazy"
                                                onLoad={(e) => {
                                                    const img = e.currentTarget;
                                                    if (img.naturalHeight / img.naturalWidth > 1.1) {
                                                        setIsTall(true);
                                                    }
                                                }}
                                            />
                                        </div>
                                    )}
                                    {videoUrl && (
                                        <div className="group/video relative mb-4 aspect-video overflow-hidden rounded-xl bg-black">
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

                    {/* Actions */}
                    <div className={`mt-2.5 grid ${shareReview ? 'grid-cols-4' : 'grid-cols-3'} gap-1 pl-12 text-muted-foreground sm:pl-14`} aria-label="Post actions">
                        <motion.button
                            type="button"
                            aria-label={`Comment. ${stats.comments} comments`}
                            onClick={(e) => { e.stopPropagation(); onComment?.(); }}
                            disabled={!onComment}
                            whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                            transition={{ type: 'spring', stiffness: 650, damping: 38, mass: 0.35 }}
                            className="group/action flex min-h-11 min-w-0 items-center justify-center gap-0.5 rounded-[10px] px-1 text-muted-foreground outline-none transition-colors duration-150 hover:bg-muted/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/55 disabled:cursor-default disabled:opacity-45"
                        >
                            <span className="flex h-8 w-8 items-center justify-center rounded-full transition-transform duration-150 group-hover/action:-translate-y-px">
                                <MessageCircle className="h-[18px] w-[18px]" strokeWidth={1.85} aria-hidden="true" />
                            </span>
                            <motion.span
                                key={`comments-${stats.comments}`}
                                initial={shouldReduceMotion ? false : { y: 3, opacity: 0.55 }}
                                animate={{ y: 0, opacity: 1 }}
                                transition={{ duration: 0.16, ease: 'easeOut' }}
                                className="min-w-4 text-center text-xs font-medium tracking-[-0.01em] tabular-nums"
                            >
                                {stats.comments}
                            </motion.span>
                        </motion.button>

                        <RepostMenu
                            isReposted={displayIsRetweeted}
                            disabled={!onRetweet || isRetweetPending}
                            onSelect={handleRetweet}
                        >
                            {(triggerProps) => (
                                <motion.button
                                    {...triggerProps}
                                    type="button"
                                    aria-label={`${displayIsRetweeted ? 'Remove repost' : 'Repost'}. ${displayRetweets} reposts`}
                                    aria-pressed={displayIsRetweeted}
                                    aria-busy={isRetweetPending}
                                    disabled={!onRetweet || isRetweetPending}
                                    whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                                    transition={{ type: 'spring', stiffness: 650, damping: 38, mass: 0.35 }}
                                    className={`group/action flex min-h-11 min-w-0 items-center justify-center gap-0.5 rounded-[10px] px-1 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-primary/55 disabled:cursor-default disabled:opacity-45 ${displayIsRetweeted ? 'text-emerald-700 hover:bg-emerald-700/[0.07] dark:text-emerald-400 dark:hover:bg-emerald-400/[0.07]' : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'}`}
                                >
                                    <span className={`flex h-8 w-8 items-center justify-center rounded-full transition-[background-color,transform] duration-150 group-hover/action:-translate-y-px ${displayIsRetweeted ? 'bg-emerald-700/[0.1] dark:bg-emerald-400/[0.1]' : ''}`}>
                                        <motion.span
                                            initial={false}
                                            animate={shouldReduceMotion || !displayIsRetweeted
                                                ? { rotate: 0, scale: 1 }
                                                : { rotate: [0, -7, 8, 0], scale: [1, 1.08, 1] }}
                                            transition={{ duration: 0.24, ease: 'easeOut' }}
                                        >
                                            <Repeat2 className="h-[18px] w-[18px]" strokeWidth={1.85} aria-hidden="true" />
                                        </motion.span>
                                    </span>
                                    <motion.span
                                        key={`reposts-${displayRetweets}`}
                                        initial={shouldReduceMotion ? false : { y: 3, opacity: 0.55 }}
                                        animate={{ y: 0, opacity: 1 }}
                                        transition={{ duration: 0.16, ease: 'easeOut' }}
                                        className="min-w-4 text-center text-xs font-medium tracking-[-0.01em] tabular-nums"
                                    >
                                        {displayRetweets}
                                    </motion.span>
                                </motion.button>
                            )}
                        </RepostMenu>

                        <span className="sr-only" role={repostError ? 'alert' : 'status'} aria-live="polite">
                            {repostError || (displayIsRetweeted ? 'Reposted' : 'Repost removed')}
                        </span>

                        <motion.button
                            type="button"
                            aria-label={`${isLiked ? 'Unlike' : 'Like'}. ${stats.likes} likes`}
                            aria-pressed={!!isLiked}
                            aria-busy={isLikePending}
                            onClick={handleLike}
                            disabled={!onLike || isLikePending}
                            whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                            transition={{ type: 'spring', stiffness: 650, damping: 38, mass: 0.35 }}
                            className={`group/action flex min-h-11 min-w-0 items-center justify-center gap-0.5 rounded-[10px] px-1 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-primary/55 disabled:cursor-default disabled:opacity-45 ${isLiked ? 'text-rose-700 hover:bg-rose-700/[0.07] dark:text-rose-400 dark:hover:bg-rose-400/[0.07]' : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'}`}
                        >
                            <span className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-[background-color,transform] duration-150 group-hover/action:-translate-y-px ${isLiked ? 'bg-rose-700/[0.1] dark:bg-rose-400/[0.1]' : ''}`}>
                                {likeBurstKey > 0 && (
                                    <motion.span
                                        key={likeBurstKey}
                                        className="pointer-events-none absolute inset-[7px] rounded-full border border-rose-700/75 dark:border-rose-400/75"
                                        initial={{ opacity: 0.8, scale: 0.35 }}
                                        animate={{ opacity: 0, scale: 1.7 }}
                                        transition={{ duration: 0.32, ease: 'easeOut' }}
                                        onAnimationComplete={() => setLikeBurstKey(0)}
                                        aria-hidden="true"
                                    />
                                )}
                                <motion.span
                                    initial={false}
                                    animate={shouldReduceMotion || !isLiked
                                        ? { scale: 1 }
                                        : { scale: [1, 1.2, 0.96, 1] }}
                                    transition={{ duration: 0.25, ease: 'easeOut' }}
                                >
                                    <Heart className={`h-[18px] w-[18px] transition-[fill] duration-150 ${isLiked ? 'fill-current' : ''}`} strokeWidth={1.85} aria-hidden="true" />
                                </motion.span>
                            </span>
                            <motion.span
                                key={`likes-${stats.likes}`}
                                initial={shouldReduceMotion ? false : { y: 3, opacity: 0.55 }}
                                animate={{ y: 0, opacity: 1 }}
                                transition={{ duration: 0.16, ease: 'easeOut' }}
                                className="min-w-4 text-center text-xs font-medium tracking-[-0.01em] tabular-nums"
                            >
                                {stats.likes}
                            </motion.span>
                        </motion.button>

                        {shareReview && (
                            <motion.button
                                type="button"
                                aria-label="Share review card"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    setIsShareOpen(true);
                                }}
                                whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                                transition={{ type: 'spring', stiffness: 650, damping: 38, mass: 0.35 }}
                                className="group/action flex min-h-11 min-w-0 items-center justify-center rounded-[10px] px-1 text-muted-foreground outline-none transition-colors duration-150 hover:bg-muted/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/55"
                            >
                                <span className="flex h-8 w-8 items-center justify-center rounded-full transition-transform duration-150 group-hover/action:-translate-y-px">
                                    <Share2 className="h-[18px] w-[18px]" strokeWidth={1.85} aria-hidden="true" />
                                </span>
                            </motion.button>
                        )}

                    </div>
                </div>
            </article>

            {videoUrl && (
                <VideoModal
                    isOpen={isVideoModalOpen}
                    onClose={() => setIsVideoModalOpen(false)}
                    videoUrl={videoUrl}
                    startTime={videoStartTime}
                    endTime={videoEndTime}
                    initialTime={videoRef.current?.currentTime || 0}
                />
            )}
            <ReportModal
                isOpen={isReportModalOpen}
                onClose={() => setIsReportModalOpen(false)}
                onSubmit={handleReport}
            />
            {shareReview && (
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
