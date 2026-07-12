import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Flame,
    ImageOff,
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
}

interface LiquidCarouselProps {
    movies: CarouselMovie[];
    showTrendingLabel?: boolean;
    isLoading?: boolean;
    error?: boolean;
    onRetry?: () => void;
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
                className="cinema-surface relative h-[8.5rem] w-full overflow-hidden rounded-[1.4rem] border border-border/70 p-2"
                role="status"
                aria-live="polite"
                aria-label="Loading trending movies"
            >
                <div className="flex h-full animate-pulse items-center gap-3 rounded-[1.05rem] bg-muted/25 p-2.5">
                    <div className="aspect-[2/3] h-full rounded-xl bg-foreground/10" />
                    <div className="min-w-0 flex-1 space-y-2.5">
                        <div className="h-2.5 w-24 rounded-full bg-foreground/10" />
                        <div className="h-4 w-2/3 rounded-full bg-foreground/10" />
                        <div className="h-3 w-32 rounded-full bg-foreground/10" />
                    </div>
                    <div className="h-20 w-11 rounded-xl bg-foreground/10" />
                </div>
            </div>
        );
    }

    if (error || movies.length === 0) {
        return (
            <div
                className="cinema-surface flex h-[8.5rem] w-full items-center justify-between gap-4 overflow-hidden rounded-[1.4rem] border border-border/70 px-5"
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
        ? Math.round(currentMovie.rating * 10)
        : null;

    const handleMovieClick = (event: React.MouseEvent<HTMLButtonElement>) => {
        if (suppressClickRef.current) {
            event.preventDefault();
            suppressClickRef.current = false;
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
            className="cinema-surface group relative h-[8.5rem] w-full overflow-hidden rounded-[1.4rem] border border-border/70 bg-card p-2 shadow-[0_18px_45px_-32px_rgba(76,29,149,0.65)]"
            role="region"
            aria-roledescription="carousel"
            aria-label={showTrendingLabel ? "Trending movies" : "Movie carousel"}
            onKeyDown={handleKeyDown}
        >
            {hasBackdrop && (
                <motion.img
                    key={`backdrop-${movieKey}`}
                    src={backdropSource}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-[0.16] saturate-75"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 0.16 }}
                    transition={{ duration: 0.28 }}
                    onError={handleBackdropError}
                />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background via-background/90 to-background/65" aria-hidden="true" />
            <div className="pointer-events-none absolute inset-x-16 bottom-0 h-px bg-gradient-to-r from-transparent via-primary/45 to-transparent" aria-hidden="true" />

            <motion.button
                type="button"
                aria-label={`Open ${currentMovie.title}`}
                className="pressable relative z-10 flex h-full w-full items-center gap-3 rounded-[1.05rem] p-2.5 text-left outline-none [touch-action:pan-y] hover:bg-muted/35 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:gap-4 sm:pr-[3.75rem] [@media(pointer:coarse)]:!pr-2.5"
                onClick={handleMovieClick}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={(event) => finishPointerGesture(event)}
                onPointerCancel={(event) => finishPointerGesture(event, true)}
                whileTap={{ scale: 0.992 }}
            >
                <motion.div
                    key={`poster-${movieKey}`}
                    initial={{ opacity: 0, x: 10, scale: 0.96 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    transition={{ type: "spring", stiffness: 320, damping: 29 }}
                    className="poster-depth relative aspect-[2/3] h-full shrink-0 overflow-hidden rounded-xl border border-white/10 bg-muted shadow-lg"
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
                        <div className="grid h-full w-full place-items-center text-muted-foreground">
                            <ImageOff className="h-5 w-5" aria-hidden="true" />
                        </div>
                    )}
                </motion.div>

                <motion.div
                    key={`info-${movieKey}`}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.22, delay: 0.03 }}
                    className="min-w-0 flex-1"
                >
                    <div className="mb-1 flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.16em] text-muted-foreground sm:text-[10px]">
                        {showTrendingLabel ? (
                            <Flame className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
                        ) : (
                            <CalendarDays className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                        )}
                        {showTrendingLabel ? "Trending now" : "Coming soon"}
                    </div>
                    <span className="block truncate text-sm font-black tracking-[-0.02em] text-foreground sm:text-base">
                        {currentMovie.title}
                    </span>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-semibold text-muted-foreground sm:text-[11px]">
                        {currentMovie.year && <span>{currentMovie.year}</span>}
                        {compactDate && <span>{compactDate}</span>}
                        <span aria-label={`Movie ${activeIndex + 1} of ${movies.length}`}>
                            {activeIndex + 1} / {movies.length}
                        </span>
                    </div>
                    {score !== null && (
                        <div className="mt-2 inline-flex items-center rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-1 text-[9px] font-black tracking-[0.04em] text-emerald-500 sm:text-[10px]" aria-label={`Movie score ${score} percent`}>
                            <span>{score}%</span>
                        </div>
                    )}
                </motion.div>
            </motion.button>

            <div className="absolute inset-y-2 right-2 z-20 hidden w-11 flex-col justify-center gap-1 sm:flex [@media(pointer:coarse)]:!hidden">
                <button
                    type="button"
                    className="pressable grid h-11 w-11 place-items-center rounded-xl border border-border/80 bg-background/80 text-muted-foreground shadow-sm backdrop-blur-md hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-default disabled:opacity-35"
                    aria-label="Previous movie"
                    onClick={handlePrevious}
                    disabled={movies.length < 2}
                >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                    type="button"
                    className="pressable grid h-11 w-11 place-items-center rounded-xl border border-border/80 bg-background/80 text-muted-foreground shadow-sm backdrop-blur-md hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-default disabled:opacity-35"
                    aria-label="Next movie"
                    onClick={handleNext}
                    disabled={movies.length < 2}
                >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
            </div>

            <span className="sr-only" aria-live="polite">
                {currentMovie.title}, movie {activeIndex + 1} of {movies.length}
            </span>
        </div>
    );
}
