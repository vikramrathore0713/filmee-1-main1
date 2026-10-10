import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { ImageOff, RotateCcw } from "lucide-react";
import { ImageWithFallback } from './ImageWithFallback';
import { openTitle } from '../utils/titleNavigation';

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
    isUpcoming?: boolean;
    media_type?: string;
    filmeeReviewCount?: number;
    filmeeReviewerAvatars?: string[];
    interestCount?: number;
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
    captureTarget: HTMLElement;
    startX: number;
    startY: number;
    startIndex: number;
    width: number;
    startOffset: number;
    dragged: boolean;
    axis: "pending" | "horizontal" | "vertical";
}

const DRAG_THRESHOLD = 8;
const SWIPE_THRESHOLD = 46;
const REEL_ADVANCE_MS = 3800;
const SPROCKET_HOLES = Array.from({ length: 32 }, (_, index) => index);

function FilmSprocketRail({ edge }: { edge: "top" | "bottom" }) {
    return (
        <span
            className={`filmstrip-rail pointer-events-none absolute inset-x-0 z-20 flex h-[7px] items-center justify-around overflow-hidden bg-[#0b0f19] ${edge === "top" ? "top-0" : "bottom-0"}`}
            aria-hidden="true"
        >
            {SPROCKET_HOLES.map((hole) => (
                <span key={`${edge}-${hole}`} className="h-[3px] w-1.5 shrink-0 rounded-[1px] bg-white/35" />
            ))}
        </span>
    );
}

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

const getMovieScore = (rating?: number): number | null => {
    if (typeof rating !== "number" || rating <= 0) return null;
    return Math.min(100, Math.round(rating <= 10 ? rating * 10 : rating));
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
    // The two hidden end slides let the reel wrap one frame at a time.
    const [currentIndex, setCurrentIndex] = useState(1);
    const [dragOffset, setDragOffset] = useState(0);
    const [isResettingLoop, setIsResettingLoop] = useState(false);
    const [posterAttempts, setPosterAttempts] = useState<Record<string, number>>({});
    const [isHovered, setIsHovered] = useState(false);
    const [isMovieFocused, setIsMovieFocused] = useState(false);
    const [isPointerEngaged, setIsPointerEngaged] = useState(false);
    const [isPageVisible, setIsPageVisible] = useState(() => typeof document === "undefined" || document.visibilityState === "visible");
    const [isInView, setIsInView] = useState(true);
    const prefersReducedMotion = useReducedMotion();
    const regionRef = useRef<HTMLDivElement | null>(null);
    const trackRef = useRef<HTMLDivElement | null>(null);
    const gestureRef = useRef<PointerGesture | null>(null);
    const suppressClickRef = useRef(false);
    const suppressResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        setCurrentIndex((index) => {
            return Math.max(1, Math.min(index, movies.length));
        });
    }, [movies.length]);

    useEffect(() => {
        if (!isResettingLoop) return;
        const frame = requestAnimationFrame(() => setIsResettingLoop(false));
        return () => cancelAnimationFrame(frame);
    }, [isResettingLoop]);

    const settleLoop = () => {
        if (movies.length < 2 || (currentIndex !== 0 && currentIndex !== movies.length + 1)) return;
        setIsResettingLoop(true);
        setCurrentIndex(currentIndex === 0 ? movies.length : 1);
    };

    // Reduced motion has no transitionend event, but still supports manual wrapping.
    useEffect(() => {
        if (prefersReducedMotion) settleLoop();
    }, [currentIndex, movies.length, prefersReducedMotion]);

    useEffect(() => () => {
        if (suppressResetTimerRef.current) clearTimeout(suppressResetTimerRef.current);
    }, []);

    useEffect(() => {
        const handleVisibilityChange = () => setIsPageVisible(document.visibilityState === "visible");
        document.addEventListener("visibilitychange", handleVisibilityChange);
        return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
    }, []);

    useEffect(() => {
        if (typeof IntersectionObserver === "undefined" || !regionRef.current || isLoading || error || movies.length === 0) return;

        const observer = new IntersectionObserver(([entry]) => {
            setIsInView(entry.isIntersecting && entry.intersectionRatio >= 0.25);
        }, { threshold: [0, 0.25] });
        observer.observe(regionRef.current);
        return () => observer.disconnect();
    }, [error, isLoading, movies.length]);

    useEffect(() => {
        if (!isMovieFocused || isPointerEngaged) return;
        const activeSlide = regionRef.current?.querySelector<HTMLButtonElement>('button[aria-hidden="false"]');
        // Keyboard activation must follow the current film, including a loop rebase.
        if (activeSlide && document.activeElement !== activeSlide) activeSlide.focus({ preventScroll: true });
    }, [currentIndex, isMovieFocused, isPointerEngaged]);

    const isInteractionPaused = isHovered || isMovieFocused || isPointerEngaged;
    const isAutoplayRunning = movies.length > 1
        && !isLoading
        && !error
        && !prefersReducedMotion
        && !isInteractionPaused
        && isPageVisible
        && isInView;

    useEffect(() => {
        if (!isAutoplayRunning) return;

        const timer = window.setTimeout(() => {
            if (gestureRef.current) return;
            setCurrentIndex((index) => index >= movies.length + 1 ? 2 : index + 1);
        }, REEL_ADVANCE_MS);
        return () => window.clearTimeout(timer);
    }, [currentIndex, isAutoplayRunning, movies.length]);

    const handleNext = () => {
        if (movies.length < 2) return;
        setCurrentIndex((index) => index >= movies.length + 1 ? 2 : index + 1);
    };

    const handlePrevious = () => {
        if (movies.length < 2) return;
        setCurrentIndex((index) => index <= 0 ? movies.length - 1 : index - 1);
    };

    const markClickAsSuppressed = () => {
        suppressClickRef.current = true;
        if (suppressResetTimerRef.current) clearTimeout(suppressResetTimerRef.current);
        suppressResetTimerRef.current = setTimeout(() => {
            suppressClickRef.current = false;
        }, 250);
    };

    const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        if (gestureRef.current || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;

        const width = trackRef.current?.getBoundingClientRect().width || 320;
        let physicalIndex = movies.length > 1 ? currentIndex : 0;
        let startOffset = 0;
        if (trackRef.current && typeof DOMMatrixReadOnly !== "undefined") {
            const position = new DOMMatrixReadOnly(getComputedStyle(trackRef.current).transform).m41;
            // Autoplay updates its destination index before that film is visible.
            // Anchor to the film under the finger, not the pending destination;
            // otherwise a right swipe merely returns to the film already on screen.
            physicalIndex = movies.length > 1 ? Math.max(0, Math.min(movies.length + 1, Math.round(-position / width))) : 0;
            startOffset = position + physicalIndex * width;
        }
        // Rebase a visible loop copy without changing its visual position.
        const startIndex = movies.length > 1
            ? physicalIndex === 0 ? movies.length : physicalIndex === movies.length + 1 ? 1 : physicalIndex
            : 0;
        setCurrentIndex(startIndex);
        setDragOffset(startOffset);
        // A touch must not acquire desktop hover/focus pauses after it ends.
        if (event.pointerType !== "mouse") {
            setIsHovered(false);
            setIsMovieFocused(false);
        }
        setIsPointerEngaged(true);
        suppressClickRef.current = false;
        // Capture on the stable button, rather than an artwork/text child that
        // can disappear during a loop rebase. Exposed strip edges use the region.
        // Keeping button capture also preserves the browser's native movie click.
        const captureTarget = event.target instanceof Element
            ? event.target.closest<HTMLElement>('.filmstrip-slide') ?? event.currentTarget
            : event.currentTarget;
        gestureRef.current = {
            pointerId: event.pointerId,
            captureTarget,
            startX: event.clientX,
            startY: event.clientY,
            startIndex,
            width,
            startOffset,
            dragged: false,
            axis: "pending",
        };
        try { captureTarget.setPointerCapture?.(event.pointerId); } catch { /* Synthetic or already cancelled pointer. */ }
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        const gesture = gestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) return;

        const deltaX = event.clientX - gesture.startX;
        const deltaY = event.clientY - gesture.startY;
        if (gesture.axis === "pending" && Math.max(Math.abs(deltaX), Math.abs(deltaY)) >= DRAG_THRESHOLD) {
            gesture.axis = Math.abs(deltaX) > Math.abs(deltaY) ? "horizontal" : "vertical";
        }
        if (gesture.axis === "horizontal") {
            gesture.dragged = true;
            // Keep a single swipe on the adjacent film, including at either loop edge.
            if (movies.length > 1) setDragOffset(Math.max(-gesture.width, Math.min(gesture.width, gesture.startOffset + deltaX)));
        }
    };

    const finishPointerGesture = (event: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
        const gesture = gestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) return;

        const deltaX = event.clientX - gesture.startX;
        const deltaY = event.clientY - gesture.startY;
        const isHorizontalGesture = gesture.axis !== "vertical" && Math.abs(deltaX) > Math.abs(deltaY);
        const dragged = gesture.dragged || (isHorizontalGesture && Math.abs(deltaX) >= DRAG_THRESHOLD);

        if (dragged) markClickAsSuppressed();
        if (!cancelled && movies.length > 1 && isHorizontalGesture && Math.abs(deltaX) >= SWIPE_THRESHOLD) {
            setCurrentIndex(Math.max(0, Math.min(movies.length + 1, gesture.startIndex + (deltaX < 0 ? 1 : -1))));
        }

        // Clear ownership before releasePointerCapture can fire lostcapture.
        gestureRef.current = null;
        if (gesture.captureTarget.hasPointerCapture?.(event.pointerId)) {
            gesture.captureTarget.releasePointerCapture(event.pointerId);
        }
        setDragOffset(0);
        setIsPointerEngaged(false);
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
                className="filmstrip-carousel relative h-[5.5rem] w-full overflow-hidden rounded-2xl border border-black/20 bg-card sm:h-24"
                role="status"
                aria-live="polite"
                aria-label="Loading trending movies"
            >
                <FilmSprocketRail edge="top" />
                <FilmSprocketRail edge="bottom" />
                <div className="flex h-full animate-pulse motion-reduce:animate-none items-center gap-3 px-3 py-[0.65rem] sm:py-[0.7rem]">
                    <div className="h-[3.75rem] w-10 shrink-0 rounded-md bg-foreground/10 sm:h-[4.25rem] sm:w-[2.85rem]" />
                    <div className="min-w-0 flex-1 space-y-2">
                        <div className="h-2 w-20 rounded-full bg-foreground/10" />
                        <div className="h-3.5 w-3/5 rounded-full bg-foreground/10" />
                        <div className="h-2.5 w-32 rounded-full bg-foreground/10" />
                    </div>
                    <div className="h-8 w-10 rounded-md bg-foreground/10" />
                </div>
            </div>
        );
    }

    if (error || movies.length === 0) {
        return (
            <div
                className="filmstrip-carousel relative flex h-[5.5rem] w-full items-center justify-between gap-4 overflow-hidden rounded-2xl border border-black/20 bg-card px-4 py-[0.65rem] sm:h-24 sm:py-[0.7rem]"
                role="alert"
            >
                <FilmSprocketRail edge="top" />
                <FilmSprocketRail edge="bottom" />
                <div className="min-w-0">
                    <p className="text-sm font-extrabold tracking-[-0.015em] text-foreground">Trending movies are off-screen.</p>
                    <p className="mt-1 text-xs font-semibold text-muted-foreground">Reconnect to load today&apos;s picks.</p>
                </div>
                {onRetry && (
                    <button
                        type="button"
                        className="pressable relative z-30 flex h-11 shrink-0 items-center gap-2 rounded-xl border border-border bg-background/80 px-3 text-xs font-bold text-foreground hover:bg-muted"
                        onClick={onRetry}
                    >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Retry
                    </button>
                )}
            </div>
        );
    }

    // Effects run after render, so guard synchronously when refreshed results
    // contain fewer movies than the previous result set.
    const reelIndex = movies.length > 1 ? Math.min(currentIndex, movies.length + 1) : 0;
    const activeIndex = movies.length > 1 ? ((reelIndex - 1) % movies.length + movies.length) % movies.length : 0;
    const reelMovies = movies.length > 1 ? [movies[movies.length - 1], ...movies, movies[0]] : movies;
    const currentMovie = movies[activeIndex];

    const handleMovieClick = (event: React.MouseEvent<HTMLButtonElement>, movie: CarouselMovie) => {
        if (suppressClickRef.current) {
            event.preventDefault();
            suppressClickRef.current = false;
            return;
        }

        if (onMovieClick) {
            onMovieClick(movie);
            return;
        }

        openTitle(navigate, { id: String(movie.id), title: movie.title, poster: movie.poster || '',
            backdrop: movie.backdrop, year: movie.year, release_date: movie.releaseDate,
            media_type: movie.media_type === 'tv' ? 'tv' : 'movie' });
    };

    const handlePosterError = (movieKey: string, failedAttempt: number) => {
        setPosterAttempts((attempts) => {
            // Both loop copies can fail the same source in one render.
            if ((attempts[movieKey] ?? 0) !== failedAttempt) return attempts;
            return { ...attempts, [movieKey]: failedAttempt + 1 };
        });
    };

    return (
        <div
            ref={regionRef}
            className="filmstrip-carousel group relative isolate h-[5.5rem] w-full overflow-hidden rounded-2xl border border-black/20 bg-card shadow-[0_8px_24px_rgba(0,0,0,0.09)] sm:h-24"
            role="region"
            aria-roledescription="carousel"
            aria-label={showTrendingLabel ? "Trending movies" : "Movie carousel"}
            data-autoplay={isAutoplayRunning ? "running" : "paused"}
            data-navigation-swipe-ignore
            style={{ touchAction: "pan-y pinch-zoom" }}
            onKeyDown={handleKeyDown}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(event) => finishPointerGesture(event)}
            onPointerCancel={(event) => finishPointerGesture(event, true)}
            onLostPointerCapture={(event) => {
                if (event.target === gestureRef.current?.captureTarget) finishPointerGesture(event, true);
            }}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") setIsHovered(true); }}
            onPointerLeave={(event) => { if (event.pointerType === "mouse") setIsHovered(false); }}
        >
            <div
                ref={trackRef}
                className="filmstrip-track absolute inset-y-0 left-0 flex w-full"
                style={{
                    transform: `translateX(calc(-${reelIndex * 100}% + ${dragOffset}px))`,
                    transition: isPointerEngaged || isResettingLoop || prefersReducedMotion
                        ? "none" : "transform 380ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
                onTransitionEnd={(event) => { if (event.target === event.currentTarget) settleLoop(); }}
            >
                {reelMovies.map((movie, reelPosition) => {
                    const index = movies.length > 1 ? (reelPosition - 1 + movies.length) % movies.length : 0;
                    const movieKey = String(movie.id);
                    const posterCandidates = Array.from(new Set(
                        [movie.poster, movie.image, movie.backdrop]
                            .filter((source): source is string => Boolean(source)),
                    ));
                    const posterSource = posterCandidates[posterAttempts[movieKey] ?? 0];
                    const backdropSource = movie.backdrop || movie.image || posterSource;
                    const compactDate = getCompactDate(movie.releaseDate);
                    const releaseMeta = movie.isUpcoming ? compactDate : movie.year ? String(movie.year) : compactDate;
                    const score = movie.isUpcoming ? null : getMovieScore(movie.rating);
                    const filmeeReviewCount = Math.max(0, movie.filmeeReviewCount ?? 0);
                    const isActive = reelPosition === reelIndex;
                    const isNeighbor = movies.length > 1 && Math.abs(reelPosition - reelIndex) === 1;

                    return (
                        <motion.button
                            key={`${movieKey}-${reelPosition}`}
                            type="button"
                            aria-label={`Open ${movie.title}`}
                            aria-hidden={!isActive}
                            tabIndex={isActive ? 0 : -1}
                            data-poster-pressable
                            style={{ touchAction: "pan-y pinch-zoom", userSelect: "none" }}
                            className="filmstrip-slide pressable relative h-full w-full shrink-0 overflow-hidden bg-card px-3 py-[0.65rem] text-left outline-none [touch-action:pan-y] hover:bg-muted/[0.16] focus-visible:z-30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:py-[0.7rem]"
                            onClick={(event) => handleMovieClick(event, movie)}
                            onFocus={() => { if (!gestureRef.current) setIsMovieFocused(true); }}
                            onBlur={() => setIsMovieFocused(false)}
                        >
                            {(isActive || (isPointerEngaged && isNeighbor)) && backdropSource && (
                                <span className="filmstrip-backdrop" aria-hidden="true">
                                    <ImageWithFallback
                                        src={backdropSource}
                                        fallbackSrc={posterSource !== backdropSource ? posterSource : undefined}
                                        alt=""
                                        fallbackIcon="film"
                                        className="filmstrip-backdrop-image"
                                        sizes="(min-width: 1024px) 384px, 100vw"
                                        loading="eager"
                                        draggable={false}
                                    />
                                </span>
                            )}
                            <FilmSprocketRail edge="top" />
                            <FilmSprocketRail edge="bottom" />

                            <span className="relative z-10 flex h-full min-w-0 items-center gap-3">
                                <span className="filmstrip-poster relative h-[3.75rem] w-10 shrink-0 overflow-hidden rounded-md border border-border/80 bg-muted shadow-[0_6px_14px_rgba(0,0,0,0.2)] sm:h-[4.25rem] sm:w-[2.85rem]">
                                    {posterSource ? (
                                        <img
                                            src={posterSource}
                                            alt=""
                                            className="h-full w-full object-cover"
                                            loading={index < 2 ? "eager" : "lazy"}
                                            draggable={false}
                                            onError={() => handlePosterError(movieKey, posterAttempts[movieKey] ?? 0)}
                                        />
                                    ) : (
                                        <span className="grid h-full w-full place-items-center text-muted-foreground">
                                            <ImageOff className="h-4 w-4" aria-hidden="true" />
                                        </span>
                                    )}
                                </span>

                                <span className="min-w-0 flex-1">
                                    <span className="filmstrip-kicker flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.13em] text-primary/90 sm:text-[10px]">
                                        <span>{movie.isUpcoming ? 'Upcoming' : 'Trending'}</span>
                                        {movies.length > 1 && (
                                            <>
                                                <span className="h-0.5 w-0.5 rounded-full bg-muted-foreground/55" aria-hidden="true" />
                                                <span className="tabular-nums text-muted-foreground/75">{index + 1}/{movies.length}</span>
                                            </>
                                        )}
                                    </span>
                                    <span className="filmstrip-title mt-1 block truncate text-[15px] font-black leading-tight tracking-[-0.025em] text-foreground sm:text-base">
                                        {movie.title}
                                    </span>
                                    <span className="filmstrip-meta mt-1 flex min-w-0 items-center gap-1.5 truncate text-[11px] font-bold text-muted-foreground">
                                        {releaseMeta && (movie.isUpcoming ? (
                                            <span className="shrink-0">Releases <time dateTime={movie.releaseDate}>{releaseMeta}</time></span>
                                        ) : <span className="shrink-0">{releaseMeta}</span>)}
                                        {releaseMeta && filmeeReviewCount > 0 && <span aria-hidden="true">{`\u00B7`}</span>}
                                        {filmeeReviewCount > 0 && (
                                            <span className="filmstrip-reviews truncate text-primary/80">
                                                {filmeeReviewCount} Filmee {filmeeReviewCount === 1 ? "review" : "reviews"}
                                            </span>
                                        )}
                                    </span>
                                </span>

                                {movie.isUpcoming && Boolean(movie.interestCount) ? (
                                    <span className="filmstrip-interest shrink-0 rounded-md border border-border bg-muted px-2 py-1.5 text-center text-[10px] font-bold tabular-nums text-primary sm:text-[11px]">
                                        {movie.interestCount!.toLocaleString()}<span className="block text-[8px]">Interested</span>
                                    </span>
                                ) : score !== null && (
                                    <span
                                        className="filmstrip-score min-w-10 shrink-0 rounded-md border border-white/10 bg-[#0b0f19] px-1.5 py-1.5 text-center text-[10px] font-black tabular-nums text-white shadow-sm sm:text-[11px]"
                                        aria-label={`Viewer score ${score} percent`}
                                    >
                                        {score}%
                                    </span>
                                )}
                            </span>
                        </motion.button>
                    );
                })}
            </div>

            <span className="sr-only" aria-live={isAutoplayRunning ? "off" : "polite"} aria-label={`Movie ${activeIndex + 1} of ${movies.length}`}>
                {currentMovie.title}, movie {activeIndex + 1} of {movies.length}
            </span>
        </div>
    );
}
