import React from 'react';
import { ChevronRight, Heart, MessageCircle, Repeat2, Play, Volume2, VolumeX, Maximize2, Lock } from 'lucide-react';
import { motion } from 'framer-motion';
import { Dropdown } from './Dropdown';
import { VideoModal } from './VideoModal';
import { VerificationBadge } from './VerificationBadge';
import { ImageWithFallback } from './ImageWithFallback';

import { ReportModal } from './ReportModal';
import { ExpandableText } from './ExpandableText';
import { mockDb } from '../mockDb';
import { MovieTag } from '../types';
import { getReviewVerdict } from '../utils/reviewVerdict';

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
    // Prediction-specific props
    isPrediction?: boolean;
    predictionMovie?: {
        id: string;
        title: string;
        poster?: string;
    };
    onLike?: () => void;
    onRetweet?: () => void;
    onComment?: () => void;
    onUserClick?: () => void;
    onMovieClick?: () => void;
    onEdit?: () => void;
    onDelete?: () => void;
    onClick?: () => void;
}

function ReviewRatingPill({ rating }: { rating: number }) {
    const verdict = getReviewVerdict(rating);
    if (!verdict) return null;

    return (
        <span className={`rounded-full px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.11em] ${verdict.className}`}>
            {verdict.label}
        </span>
    );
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
    isPrediction,
    predictionMovie
}: GlassFeedCardProps) {
    const [isTall, setIsTall] = React.useState(false);
    const [isPlaying, setIsPlaying] = React.useState(false);
    const [isMuted, setIsMuted] = React.useState(true);
    const [isVideoModalOpen, setIsVideoModalOpen] = React.useState(false);
    const [isReportModalOpen, setIsReportModalOpen] = React.useState(false);
    const [isRevealed, setIsRevealed] = React.useState(false);
    const videoRef = React.useRef<HTMLVideoElement>(null);

    const togglePlay = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (videoRef.current) {
            if (isPlaying) {
                videoRef.current.pause();
            } else {
                videoRef.current.play();
            }
            setIsPlaying(!isPlaying);
        }
    };

    const toggleMute = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (videoRef.current) {
            videoRef.current.muted = !isMuted;
            setIsMuted(!isMuted);
        }
    };

    const openFullscreen = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (videoRef.current) {
            videoRef.current.pause();
            setIsPlaying(false);
        }
        setIsVideoModalOpen(true);
    };

    const handleTimeUpdate = () => {
        if (videoRef.current && videoEndTime) {
            if (videoRef.current.currentTime >= videoEndTime) {
                videoRef.current.currentTime = videoStartTime || 0;
                videoRef.current.play();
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
            alert("Thank you for reporting");
        }
    };

    return (
        <>
            <article
                className={`relative border-b border-border/70 transition-colors duration-200 hover:bg-muted/[0.12] ${onClick ? 'cursor-pointer' : ''}`}
                onClick={onClick}
                aria-label={`${movie ? 'Review' : isPrediction ? 'Prediction' : 'Dialog'} by ${user.name}`}
            >
                <div className="relative px-1 py-5 sm:px-2 sm:py-6">
                    {/* Retweet Header */}
                    {isRetweet && (
                        <div className="mb-3 ml-12 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.1em] text-green-500/80">
                            <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{retweetedBy} refilmed</span>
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
                                        className="pressable flex min-h-11 min-w-0 items-center truncate rounded-md text-left text-[14px] font-extrabold tracking-[-0.015em] text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-[15px]"
                                        onClick={(e) => { e.stopPropagation(); onUserClick?.(); }}
                                    >
                                        {user.name}
                                    </button>
                                    <VerificationBadge type={user.verificationBadge} size={14} />
                                    <span className="truncate text-xs font-medium text-muted-foreground">@{user.username}</span>
                                </div>
                                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground/70">
                                    <span className={isPrediction ? 'text-amber-500/85' : movie ? 'text-primary/85' : 'text-cinema-cyan/85'}>
                                        {isPrediction ? 'Prediction' : movie ? 'Review' : 'Dialog'}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="normal-case tracking-normal">{timestamp}</span>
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
                    <div className="relative pl-12">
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
                        {/* Regular Spoiler Overlay */}
                        {isSpoiler && !isPrediction && !isRevealed && (
                            <button
                                type="button"
                                aria-label="Reveal spoiler"
                                className="absolute inset-0 z-10 flex w-full items-center justify-center rounded-xl border border-border bg-background/95 transition-colors hover:bg-background"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setIsRevealed(true);
                                }}
                            >
                                <span className="pressable flex min-h-11 items-center rounded-lg border border-border bg-background px-4 py-2 text-sm font-extrabold text-foreground">
                                    Contains Spoilers
                                </span>
                            </button>
                        )}
                        <div className={((isSpoiler && !isPrediction) || isPrediction) && !isRevealed ? 'blur-lg opacity-40 select-none pointer-events-none' : ''}>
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
                                    <button
                                        type="button"
                                        aria-label={`Open ${movie.title}`}
                                        className="pressable group/movie mb-4 block w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        onClick={(e) => { e.stopPropagation(); onMovieClick?.(); }}
                                    >
                                        <div className="flex min-h-[5rem] items-center gap-3 sm:mb-3 sm:min-h-0">
                                            <div className="poster-depth aspect-[2/3] w-14 shrink-0 overflow-hidden rounded-lg border border-border bg-muted sm:hidden">
                                                <ImageWithFallback
                                                    src={movie.poster}
                                                    alt=""
                                                    className="h-full w-full object-cover"
                                                />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-start justify-between gap-2">
                                                    <h4 className="min-w-0 flex-1 text-base font-black leading-tight tracking-[-0.03em] text-foreground sm:text-xl">{movie.title}</h4>
                                                    <div className="shrink-0"><ReviewRatingPill rating={movie.rating} /></div>
                                                </div>
                                                {movie.year && <span className="mt-1.5 block text-[11px] font-bold text-muted-foreground">{movie.year}</span>}
                                            </div>
                                        </div>

                                        <div className="relative hidden aspect-[16/9] overflow-hidden rounded-xl bg-muted sm:block">
                                            <ImageWithFallback
                                                src={movie.backdrop || movie.poster}
                                                alt=""
                                                className="h-full w-full object-cover object-top transition-transform duration-500 group-hover/movie:scale-[1.025]"
                                            />
                                        </div>
                                    </button>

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
                                        <div
                                            className="group/video relative mb-4 aspect-video cursor-pointer overflow-hidden rounded-xl bg-black"
                                            onClick={togglePlay}
                                        >
                                            <video
                                                ref={videoRef}
                                                src={videoUrl}
                                                className="w-full h-full object-contain"
                                                muted={isMuted}
                                                loop={!videoEndTime} // Native loop if no trim
                                                onTimeUpdate={handleTimeUpdate}
                                                onLoadedMetadata={handleVideoLoaded}
                                                onClick={togglePlay}
                                                playsInline
                                            />

                                            {/* Controls Overlay - Play Button */}
                                            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                                {!isPlaying && (
                                                    <button
                                                        type="button"
                                                        aria-label="Play video"
                                                        className="pressable pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white hover:bg-black/75"
                                                        onClick={togglePlay}
                                                    >
                                                        <Play className="h-7 w-7 translate-x-0.5 fill-current" aria-hidden="true" />
                                                    </button>
                                                )}
                                            </div>

                                            {/* Bottom Controls */}
                                            <div className="absolute bottom-3 right-3 flex gap-2 pointer-events-auto">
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
                        </div>
                    </div>

                    {/* Actions */}
                    <div className="mt-3 flex max-w-[24rem] items-center justify-between gap-2 pl-12 text-muted-foreground">
                        <button
                            type="button"
                            aria-label={`Comment. ${stats.comments} comments`}
                            onClick={(e) => { e.stopPropagation(); onComment?.(); }}
                            disabled={!onComment}
                            className="pressable group/action flex min-h-11 min-w-[3.75rem] items-center justify-center gap-1.5 rounded-full px-2 text-muted-foreground hover:bg-cinema-cyan/[0.08] hover:text-cinema-cyan disabled:cursor-default disabled:opacity-50"
                        >
                            <MessageCircle className="h-[18px] w-[18px] transition-transform group-hover/action:-rotate-6" aria-hidden="true" />
                            <span className="min-w-4 text-center text-xs font-extrabold tabular-nums">{stats.comments}</span>
                        </button>

                        <button
                            type="button"
                            aria-label={`${isRetweeted ? 'Remove repost' : 'Repost'}. ${stats.retweets} reposts`}
                            aria-pressed={!!isRetweeted}
                            onClick={(e) => { e.stopPropagation(); onRetweet?.(); }}
                            disabled={!onRetweet}
                            className={`pressable group/action flex min-h-11 min-w-[3.75rem] items-center justify-center gap-1.5 rounded-full px-2 disabled:cursor-default disabled:opacity-50 ${isRetweeted ? 'text-primary' : 'text-muted-foreground hover:bg-cinema-cyan/[0.08] hover:text-cinema-cyan'}`}
                        >
                            <Repeat2 className="h-[18px] w-[18px] transition-transform group-hover/action:rotate-12" aria-hidden="true" />
                            <span className="min-w-4 text-center text-xs font-extrabold tabular-nums">{stats.retweets}</span>
                        </button>

                        <button
                            type="button"
                            aria-label={`${isLiked ? 'Unlike' : 'Like'}. ${stats.likes} likes`}
                            aria-pressed={!!isLiked}
                            onClick={(e) => { e.stopPropagation(); onLike?.(); }}
                            disabled={!onLike}
                            className={`pressable group/action flex min-h-11 min-w-[3.75rem] items-center justify-center gap-1.5 rounded-full px-2 disabled:cursor-default disabled:opacity-50 ${isLiked ? 'text-primary' : 'text-muted-foreground hover:bg-cinema-cyan/[0.08] hover:text-cinema-cyan'}`}
                        >
                            <motion.div
                                key={isLiked ? "liked" : "unliked"}
                                initial={{ scale: 1 }}
                                animate={{ scale: isLiked ? [1, 1.45, 0.92, 1] : 1 }}
                                transition={{ duration: 0.28 }}
                            >
                                <Heart className={`h-[18px] w-[18px] ${isLiked ? "fill-current" : ""}`} aria-hidden="true" />
                            </motion.div>
                            <span className="min-w-4 text-center text-xs font-extrabold tabular-nums">{stats.likes}</span>
                        </button>

                        {onClick && (
                            <button
                                type="button"
                                aria-label={`Open ${movie ? 'review' : isPrediction ? 'prediction' : 'Dialog'} details`}
                                title="Open details"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    onClick();
                                }}
                                className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                                <ChevronRight className="h-[18px] w-[18px]" aria-hidden="true" />
                            </button>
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
        </>
    );
}
