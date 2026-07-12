import React, { useCallback, useEffect, useRef, useState } from "react";
import { Film, Pause, Play } from "lucide-react";
import { useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import type { ShowcaseMovie } from "../services/movieCatalogService";

interface LandingPosterRailProps {
  movies: ShowcaseMovie[];
  isLoading: boolean;
  speedPixelsPerSecond?: number;
}

interface PointerGesture {
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  startScrollLeft: number;
  moved: boolean;
}

const MOVE_THRESHOLD = 7;
const INTERACTION_PAUSE_MS = 8_000;
const DEFAULT_SPEED_PX_PER_SECOND = 30;

function PosterArtwork({
  movie,
  eager,
  decorative = false,
}: {
  movie: ShowcaseMovie;
  eager: boolean;
  decorative?: boolean;
}) {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    return (
      <span className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#1b2536] to-[#0e1522] px-3 text-center text-[#aeb8c8]">
        <Film className="h-7 w-7 text-[#8f83ff]" aria-hidden="true" />
        <span className="line-clamp-2 text-[9px] font-bold uppercase tracking-[0.12em]">
          {movie.title}
        </span>
      </span>
    );
  }

  return (
    <img
      src={movie.poster}
      alt={decorative ? "" : `${movie.title} poster`}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      onError={() => setHasError(true)}
      className="h-full w-full select-none object-cover"
    />
  );
}

interface FilmSequenceProps {
  movies: ShowcaseMovie[];
  duplicate?: boolean;
  sequenceRef?: React.Ref<HTMLDivElement>;
  onPosterClick: (event: React.MouseEvent, movie: ShowcaseMovie) => void;
}

function FilmSequence({
  movies,
  duplicate = false,
  sequenceRef,
  onPosterClick,
}: FilmSequenceProps) {
  return (
    <div
      ref={sequenceRef}
      aria-hidden={duplicate || undefined}
      className="flex h-full shrink-0 items-center gap-2.5 pr-2.5 lg:gap-4 lg:pr-4"
    >
      {movies.map((movie, index) => (
        <button
          key={`${duplicate ? "duplicate" : "original"}-${movie.id}`}
          type="button"
          tabIndex={duplicate ? -1 : 0}
          onClick={(event) => onPosterClick(event, movie)}
          aria-label={duplicate ? undefined : `Open ${movie.title}`}
          className="group relative aspect-[2/3] h-auto w-[clamp(8.25rem,37vw,10rem)] shrink-0 overflow-hidden rounded-xl bg-[#111827] text-left shadow-[0_16px_38px_rgba(0,0,0,0.34)] outline-none ring-1 ring-white/[0.1] transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-[0_20px_44px_rgba(0,0,0,0.42)] focus-visible:ring-2 focus-visible:ring-[#9d93ff] lg:w-[clamp(10.5rem,13vw,12.75rem)] lg:rounded-2xl [@media(max-height:700px)]:w-[6.75rem]"
        >
          <PosterArtwork
            movie={movie}
            eager={!duplicate && index < 3}
            decorative={duplicate}
          />
          <span
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-white/[0.045]"
            aria-hidden="true"
          />
        </button>
      ))}
    </div>
  );
}

export function LandingPosterRail({
  movies,
  isLoading,
  speedPixelsPerSecond = DEFAULT_SPEED_PX_PER_SECOND,
}: LandingPosterRailProps) {
  const navigate = useNavigate();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const railRef = useRef<HTMLDivElement>(null);
  const sequenceRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<PointerGesture | null>(null);
  const suppressClickUntilRef = useRef(0);
  const cooldownTimerRef = useRef<number | undefined>(undefined);
  const [userPaused, setUserPaused] = useState(false);
  const [interactionCoolingDown, setInteractionCoolingDown] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const [pointerActive, setPointerActive] = useState(false);
  const [pageVisible, setPageVisible] = useState(
    () => typeof document === "undefined" || document.visibilityState === "visible",
  );
  const isCuratedFallback = movies.length > 0 && movies.every((movie) => movie.isFallback);
  const movieSequenceKey = movies.map((movie) => movie.id).join(":");

  const clearInteractionCooldown = useCallback(() => {
    if (cooldownTimerRef.current !== undefined) {
      window.clearTimeout(cooldownTimerRef.current);
      cooldownTimerRef.current = undefined;
    }
    setInteractionCoolingDown(false);
  }, []);

  const startInteractionCooldown = useCallback(() => {
    if (cooldownTimerRef.current !== undefined) {
      window.clearTimeout(cooldownTimerRef.current);
    }
    setInteractionCoolingDown(true);
    cooldownTimerRef.current = window.setTimeout(() => {
      cooldownTimerRef.current = undefined;
      setInteractionCoolingDown(false);
    }, INTERACTION_PAUSE_MS);
  }, []);

  useEffect(() => clearInteractionCooldown, [clearInteractionCooldown]);

  useEffect(() => {
    const handleVisibilityChange = () => setPageVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  useEffect(() => {
    if (railRef.current) railRef.current.scrollLeft = 0;
  }, [movieSequenceKey]);

  const autoMovePaused =
    isLoading ||
    movies.length === 0 ||
    userPaused ||
    prefersReducedMotion ||
    !pageVisible ||
    isHovering ||
    hasFocus ||
    pointerActive ||
    interactionCoolingDown;

  useEffect(() => {
    if (autoMovePaused) return;

    const rail = railRef.current;
    if (!rail) return;

    let animationFrame = 0;
    let previousTime = performance.now();

    const moveFilmStrip = (currentTime: number) => {
      const sequenceWidth = sequenceRef.current?.offsetWidth ?? 0;
      const elapsed = Math.min(currentTime - previousTime, 100);
      previousTime = currentTime;

      if (sequenceWidth > 0) {
        let nextScrollLeft = rail.scrollLeft + (elapsed / 1000) * speedPixelsPerSecond;
        if (nextScrollLeft >= sequenceWidth) nextScrollLeft %= sequenceWidth;
        rail.scrollLeft = nextScrollLeft;
      }

      animationFrame = window.requestAnimationFrame(moveFilmStrip);
    };

    animationFrame = window.requestAnimationFrame(moveFilmStrip);
    return () => window.cancelAnimationFrame(animationFrame);
  }, [autoMovePaused, speedPixelsPerSecond]);

  const normalizeLoopPosition = () => {
    const rail = railRef.current;
    const sequenceWidth = sequenceRef.current?.offsetWidth ?? 0;
    if (!rail || sequenceWidth <= 0 || rail.scrollLeft < sequenceWidth) return;
    rail.scrollLeft %= sequenceWidth;
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;

    setPointerActive(true);
    gestureRef.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      startScrollLeft: event.currentTarget.scrollLeft,
      moved: false,
    };

    // Touch and pen remain native; pointer capture adds desktop click-and-drag.
    if (event.pointerType === "mouse") {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;

    if (!gesture.moved && Math.hypot(deltaX, deltaY) > MOVE_THRESHOLD) {
      gesture.moved = true;
    }

    if (gesture.pointerType !== "mouse" || Math.abs(deltaX) <= Math.abs(deltaY)) return;
    event.preventDefault();
    event.currentTarget.scrollLeft = gesture.startScrollLeft - deltaX;
  };

  const finishPointerGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;

    if (gesture.moved) suppressClickUntilRef.current = performance.now() + 350;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    gestureRef.current = null;
    setPointerActive(false);
    startInteractionCooldown();
  };

  const handlePosterClick = (event: React.MouseEvent, movie: ShowcaseMovie) => {
    if (performance.now() < suppressClickUntilRef.current) {
      event.preventDefault();
      return;
    }
    navigate(`/movie/${movie.id}`);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;

    const rail = railRef.current;
    const sequenceWidth = sequenceRef.current?.offsetWidth ?? 0;
    if (!rail || sequenceWidth <= 0) return;

    event.preventDefault();
    startInteractionCooldown();
    const direction = event.key === "ArrowLeft" ? -1 : 1;
    const distance = Math.max(132, rail.clientWidth * 0.42);
    let target = rail.scrollLeft + direction * distance;
    if (target < 0) target = Math.max(0, sequenceWidth + target);
    if (target >= sequenceWidth) target %= sequenceWidth;
    rail.scrollTo({ left: target, behavior: "smooth" });
  };

  const toggleUserPause = () => {
    setUserPaused((currentlyPaused) => {
      if (currentlyPaused) clearInteractionCooldown();
      return !currentlyPaused;
    });
  };

  return (
    <section
      className="order-1 relative mx-auto h-[14.25rem] w-full min-w-0 lg:order-2 lg:h-[min(58vh,35rem)] lg:max-w-[48rem] [@media(max-height:700px)]:h-[10.75rem]"
      aria-label={
        isCuratedFallback
          ? "A selection of films on Filmee"
          : "Current and upcoming films on Filmee"
      }
    >
      <p id="landing-poster-instructions" className="sr-only">
        The film strip moves automatically. Swipe, scroll, drag, or use the arrow keys to browse.
        Select a poster to open its movie page.
      </p>

      <div
        ref={railRef}
        role="region"
        aria-label={isCuratedFallback ? "Movie poster film strip" : "Recent and upcoming movies"}
        aria-describedby="landing-poster-instructions"
        aria-busy={isLoading}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onFocusCapture={() => setHasFocus(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setHasFocus(false);
            startInteractionCooldown();
          }
        }}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setIsHovering(true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") {
            setIsHovering(false);
            startInteractionCooldown();
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointerGesture}
        onPointerCancel={finishPointerGesture}
        onWheel={startInteractionCooldown}
        onScroll={normalizeLoopPosition}
        className="no-scrollbar flex h-full w-full items-center overflow-x-auto overscroll-x-contain px-0.5 py-1 outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-[#8f83ff]/70 lg:px-2 lg:py-4"
        style={{
          WebkitOverflowScrolling: "touch",
          touchAction: "pan-x pan-y pinch-zoom",
        }}
      >
        {isLoading ? (
          <div className="flex h-full shrink-0 items-center gap-2.5 pr-2.5 lg:gap-4 lg:pr-4">
            {Array.from({ length: 5 }, (_, index) => (
              <div
                key={index}
                aria-hidden="true"
                className="aspect-[2/3] h-auto w-[clamp(8.25rem,37vw,10rem)] shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.045] shadow-[0_14px_34px_rgba(0,0,0,0.26)] lg:w-[clamp(10.5rem,13vw,12.75rem)] lg:rounded-2xl [@media(max-height:700px)]:w-[6.75rem]"
              >
                <div className="h-full w-full animate-pulse bg-gradient-to-br from-white/[0.09] via-white/[0.035] to-transparent motion-reduce:animate-none" />
              </div>
            ))}
          </div>
        ) : movies.length > 0 ? (
          <>
            <FilmSequence
              movies={movies}
              sequenceRef={sequenceRef}
              onPosterClick={handlePosterClick}
            />
            <FilmSequence movies={movies} duplicate onPosterClick={handlePosterClick} />
          </>
        ) : (
          <div className="flex h-full w-full items-center justify-center px-8 text-center text-sm font-semibold text-[#9aa6b8]">
            The movie showcase is taking a moment to load.
          </div>
        )}
      </div>

      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-7 bg-gradient-to-r from-[#090f1b] via-[#090f1b]/55 to-transparent sm:w-10 lg:w-14"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-7 bg-gradient-to-l from-[#090f1b] via-[#090f1b]/55 to-transparent sm:w-10 lg:w-14"
        aria-hidden="true"
      />

      {!isLoading && movies.length > 0 && (
        <button
          type="button"
          onClick={toggleUserPause}
          disabled={prefersReducedMotion}
          aria-pressed={userPaused}
          aria-label={
            prefersReducedMotion
              ? "Automatic poster movement is disabled by your reduced motion preference"
              : userPaused
                ? "Resume automatic poster movement"
                : "Pause automatic poster movement"
          }
          title={
            prefersReducedMotion
              ? "Automatic movement is off"
              : userPaused
                ? "Play film strip"
                : "Pause film strip"
          }
          className="pressable absolute bottom-2 right-2 z-20 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-[#080d18]/90 text-[#f5f1e8] shadow-[0_8px_24px_rgba(0,0,0,0.36)] backdrop-blur-md transition-colors hover:border-white/30 hover:bg-[#111a2a] disabled:cursor-default disabled:opacity-55 lg:bottom-5 lg:right-5"
        >
          {userPaused || prefersReducedMotion ? (
            <Play className="h-4 w-4 translate-x-px" aria-hidden="true" />
          ) : (
            <Pause className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      )}

      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {isLoading
          ? "Loading current films"
          : movies.length > 0
            ? `${movies.length} films available to browse`
            : "No films available"}
      </span>
    </section>
  );
}
