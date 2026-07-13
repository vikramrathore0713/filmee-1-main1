import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
    ChevronLeft,
    ChevronRight,
    ImageOff,
    MessageCircle,
    RotateCcw,
} from "lucide-react";

export interface CarouselMovie {
    id: string | number;
    title: string;
    year?: number;
    rating?: number;
    description?: string;
    image?: string;
    poster?: string;
    backdrop?: string;
    releaseDate?: string;
    media_type?: string;
    filmeeReviewCount?: number;
    filmeeReviewerAvatars?: string[];
}

export interface LiquidCarouselProps {
    movies: CarouselMovie[];
    showTrendingLabel?: boolean;
    isLoading?: boolean;
    error?: boolean;
    onRetry?: () => void;
    onMovieClick?: (movie: CarouselMovie) => void;
}

interface PointerGesture {
    pointerId: number;
    startX: number;
    startY: number;
    dragged: boolean;
}

const DRAG_THRESHOLD = 8;
const SWIPE_THRESHOLD = 46;

const getCompactDate = (dateString?: string): string | null => {
    if (!dateString) return null;

    const ymdMatch = dateString.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const date = ymdMatch
        ? new Date(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]))
        : new Date(dateString);

    if (Number.isNaN(date.getTime())) return null;

    return new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
    }).format(date);
};

export function LiquidCarousel({
    movies,
    showTrendingLabel = false,
    isLoading = false,
    error = false,
    onRetry,
    onMovieClick,
}: LiquidCarouselProps) {
    const navigate = useNavigate();
    const [currentIndex, setCurrentIndex] = useState(0);
    const [posterAttempts, setPosterAttempts] = useState<Record<string, number>>({});
    const [failedBackdrops, setFailedBackdrops] = useState<Set<string>>(() => new Set());
    const gestureRef = useRef<PointerGesture | null>(null);
    const suppressClickRef = useRef(false);
    const suppressResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        setCurrentIndex((index) => {
            if (movies.length === 0) return 0;
            return Math.min(index, movies.length - 1);
        });
    }, [movies.length]);

    useEffect(() => () => {
        if (suppressResetTimerRef.current) clearTimeout(suppressResetTimerRef.current);
    }, []);

    const handleNext = () => {
        if (movies.length < 2) return;
        setCurrentIndex((index) => (index + 1) % movies.length);
    };

    const handlePrevious = () => {
        if (movies.length < 2) return;
        setCurrentIndex((index) => (index - 1 + movies.length) % movies.length);
    };

    const markClickAsSuppressed = () => {
        suppressClickRef.current = true;
        if (suppressResetTimerRef.current) clearTimeout(suppressResetTimerRef.current);
        suppressResetTimerRef.current = setTimeout(() => {
            suppressClickRef.current = false;
        }, 250);
    };

    const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
        if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;

        suppressClickRef.current = false;
        gestureRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            dragged: false,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
        const gesture = gestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) return;

        const deltaX = event.clientX - gesture.startX;
        const deltaY = event.clientY - gesture.startY;
        if (Math.abs(deltaX) >= DRAG_THRESHOLD && Math.abs(deltaX) > Math.abs(deltaY)) {
            gesture.dragged = true;
        }
    };

    const finishPointerGesture = (event: React.PointerEvent<HTMLButtonElement>, cancelled = false) => {
        const gesture = gestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) return;

        const deltaX = event.clientX - gesture.startX;
        const deltaY = event.clientY - gesture.startY;
        const isHorizontalGesture = Math.abs(deltaX) > Math.abs(deltaY);
        const dragged = gesture.dragged || (isHorizontalGesture && Math.abs(deltaX) >= DRAG_THRESHOLD);

        if (dragged) markClickAsSuppressed();
        if (!cancelled && isHorizontalGesture && Math.abs(deltaX) >= SWIPE_THRESHOLD) {
            if (deltaX < 0) handleNext();
            else handlePrevious();
        }

        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
        gestureRef.current = null;
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key === "ArrowLeft") {
            event.preventDefault();
            handlePrevious();
        } else if (event.key === "ArrowRight") {
            event.preventDefault();
            handleNext();
        }
    };

    if (isLoading) {
        return (
            <div
                className="relative h-[10.75rem] w-full overflow-hidden sm:h-[11.5rem]"
                role="status"
                aria-live="polite"
                aria-label="Loading trending movies"
            >
                <div className="cinema-surface flex h-full w-full animate-pulse items-end gap-3 overflow-hidden rounded-[1.4rem] border border-border/70 p-4">
                    <div className="aspect-[2/3] w-[4.25rem] shrink-0 rounded-xl bg-foreground/10" />
                    <div className="min-w-0 flex-1 space-y-2.5 pb-1">
                        <div className="h-2.5 w-24 rounded-full bg-foreground/10" />
                        <div className="h-4 w-2/3 rounded-full bg-foreground/10" />
                        <div className="h-3 w-32 rounded-full bg-foreground/10" />
                    </div>
                </div>
            </div>
        );
    }

    if (error || movies.length === 0) {
        return (
            <div
                className="cinema-surface flex h-[10.75rem] w-full items-center justify-between gap-4 overflow-hidden rounded-[1.4rem] border border-border/70 px-5 sm:h-[11.5rem]"
                role="alert"
            >
                <div className="min-w-0">
                    <p className="text-sm font-extrabold text-foreground">Trending movies are off-screen.</p>
                    <p className="mt-1 text-xs font-medium text-muted-foreground">Reconnect to load today&apos;s picks.</p>
                </div>
                {onRetry && (
                    <button
                        type="button"
                        className="pressable flex h-11 shrink-0 items-center gap-2 rounded-xl border border-border bg-background/80 px-3 text-xs font-bold text-foreground hover:bg-muted"
                        onClick={onRetry}
                    >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Retry
                    </button>
                )}
            </div>
        );
    }

    // Effects run after render, so guard synchronously when a refreshed result
    // set is shorter than the previous one.
    const activeIndex = Math.min(currentIndex, movies.length - 1);
    const currentMovie = movies[activeIndex];
    const movieKey = String(currentMovie.id);
    const posterCandidates = Array.from(new Set(
        [currentMovie.poster, currentMovie.image, currentMovie.backdrop]
            .filter((source): source is string => Boolean(source)),
    ));
    const posterAttempt = posterAttempts[movieKey] ?? 0;
    const posterSource = posterCandidates[posterAttempt];
    const backdropSource = currentMovie.backdrop || currentMovie.poster || currentMovie.image;
    const hasBackdrop = Boolean(backdropSource) && !failedBackdrops.has(movieKey);
    const compactDate = getCompactDate(currentMovie.releaseDate);
    const score = currentMovie.rating && currentMovie.rating > 0
        ? Math.min(100, Math.round(currentMovie.rating <= 10 ? currentMovie.rating * 10 : currentMovie.rating))
        : null;
    const filmeeReviewCount = Math.max(0, currentMovie.filmeeReviewCount ?? 0);
    const filmeeReviewerAvatars = (currentMovie.filmeeReviewerAvatars ?? [])
        .filter(Boolean)
        .slice(0, 3);

    const handleMovieClick = (event: React.MouseEvent<HTMLButtonElement>) => {
        if (suppressClickRef.current) {
            event.preventDefault();
            suppressClickRef.current = false;
            return;
        }

        if (onMovieClick) {
            onMovieClick(currentMovie);
            return;
        }

        const isTv = currentMovie.media_type === "tv";
        navigate(`/${isTv ? "tv" : "movie"}/${currentMovie.id}`);
    };

    const handlePosterError = () => {
        setPosterAttempts((attempts) => ({
            ...attempts,
            [movieKey]: (attempts[movieKey] ?? 0) + 1,
        }));
    };

    const handleBackdropError = () => {
        setFailedBackdrops((failed) => {
            const next = new Set(failed);
            next.add(movieKey);
            return next;
        });
    };

    return (
        <div
            className="group relative h-[10.75rem] w-full overflow-hidden sm:h-[11.5rem]"
            role="region"
            aria-roledescription="carousel"
            aria-label={showTrendingLabel ? "Trending movies" : "Movie carousel"}
            onKeyDown={handleKeyDown}
        >
            <motion.button
                type="button"
                aria-label={`Open ${currentMovie.title}`}
                className="pressable relative z-10 h-full w-full overflow-hidden rounded-[1.4rem] border border-white/10 bg-card text-left shadow-[0_24px_60px_-32px_rgba(15,23,42,0.85)] outline-none [touch-action:pan-y] focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                onClick={handleMovieClick}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={(event) => finishPointerGesture(event)}
                onPointerCancel={(event) => finishPointerGesture(event, true)}
                whileTap={{ scale: 0.992 }}
            >
                {hasBackdrop && (
                    <motion.img
                        key={`backdrop-${movieKey}`}
                        src={backdropSource}
                        alt=""
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 right-0 h-full w-[68%] object-cover opacity-95 saturate-[0.9]"
                        initial={{ opacity: 0, scale: 1.025 }}
                        animate={{ opacity: 0.95, scale: 1 }}
                        transition={{ duration: 0.38, ease: "easeOut" }}
                        onError={() => handleBackdropError()}
                    />
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-card via-card/90 to-card/10" aria-hidden="true" />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-card/95 via-transparent to-black/15" aria-hidden="true" />

                <motion.div
                    key={`info-${movieKey}`}
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.28, delay: 0.02 }}
                    className="absolute inset-x-3.5 bottom-3.5 z-10 flex items-end gap-3 sm:inset-x-4 sm:bottom-4 sm:gap-4"
                >
                    <motion.div
                        key={`poster-${movieKey}`}
                        initial={{ opacity: 0, y: 8, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ type: "spring", stiffness: 320, damping: 29 }}
                        className="poster-depth relative aspect-[2/3] w-[4.25rem] shrink-0 overflow-hidden rounded-[0.7rem] border border-white/15 bg-muted shadow-xl sm:w-[4.5rem]"
                    >
                        {posterSource ? (
                            <img
                                src={posterSource}
                                alt=""
                                className="h-full w-full object-cover"
                                loading="lazy"
                                draggable={false}
                                onError={handlePosterError}
                            />
                        ) : (
                            <span className="grid h-full w-full place-items-center text-muted-foreground">
                                <ImageOff className="h-5 w-5" aria-hidden="true" />
                            </span>
                        )}
                    </motion.div>

                    <div className="min-w-0 max-w-[calc(100%-5rem)] flex-1 pb-0.5 sm:max-w-[calc(100%-5.5rem)]">
                        <span className="block line-clamp-2 text-[1.05rem] font-black leading-[1.08] tracking-[-0.025em] text-foreground sm:text-xl">
                            {currentMovie.title}
                        </span>

                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-muted-foreground sm:text-[11px]">
                            {currentMovie.year && <span>{currentMovie.year}</span>}
                            {!currentMovie.year && compactDate && <span>{compactDate}</span>}
                            {score !== null && (
                                <span className="inline-flex items-center rounded-full border border-emerald-400/25 bg-emerald-400/12 px-2 py-0.5 font-black tabular-nums text-emerald-500" aria-label={`Movie score ${score} percent`}>
                                    {score}%
                                </span>
                            )}
                        </div>

                        {currentMovie.description && filmeeReviewCount === 0 && (
                            <p className="mt-1.5 line-clamp-2 max-w-[15rem] text-[10px] font-medium leading-4 text-muted-foreground sm:max-w-sm sm:text-[11px]">
                                {currentMovie.description}
                            </p>
                        )}

                        {filmeeReviewCount > 0 && (
                            <div className="mt-2 flex min-w-0 items-center gap-2 text-[10px] font-bold text-foreground/80 sm:text-[11px]">
                                {filmeeReviewerAvatars.length > 0 ? (
                                    <span className="flex shrink-0 -space-x-1.5" aria-hidden="true">
                                        {filmeeReviewerAvatars.map((avatar, index) => (
                                            <img
                                                key={`${avatar}-${index}`}
                                                src={avatar}
                                                alt=""
                                                className="h-5 w-5 rounded-full border-2 border-card bg-muted object-cover"
                                                loading="lazy"
                                                onError={(event) => { event.currentTarget.hidden = true; }}
                                            />
                                        ))}
                                    </span>
                                ) : (
                                    <MessageCircle className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                                )}
                                <span className="truncate">
                                    {filmeeReviewCount} Filmee {filmeeReviewCount === 1 ? "review" : "reviews"}
                                </span>
                            </div>
                        )}
                    </div>
                </motion.div>
            </motion.button>

            <div className="absolute bottom-4 right-4 z-20 hidden items-center gap-2 sm:flex [@media(pointer:coarse)]:!hidden">
                <button
                    type="button"
                    className="pressable grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-black/35 text-white/85 shadow-sm backdrop-blur-md hover:bg-black/55 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-default disabled:opacity-35"
                    aria-label="Previous movie"
                    onClick={handlePrevious}
                    disabled={movies.length < 2}
                >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                    type="button"
                    className="pressable grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-black/35 text-white/85 shadow-sm backdrop-blur-md hover:bg-black/55 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-default disabled:opacity-35"
                    aria-label="Next movie"
                    onClick={handleNext}
                    disabled={movies.length < 2}
                >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
            </div>

            <span className="sr-only" aria-live="polite" aria-label={`Movie ${activeIndex + 1} of ${movies.length}`}>
                {currentMovie.title}, movie {activeIndex + 1} of {movies.length}
            </span>
        </div>
    );
}
