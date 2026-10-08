import React, { useCallback, useEffect, useRef, useState } from "react";
import { Film } from "lucide-react";
import { useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import type { ShowcaseMovie } from "../services/movieCatalogService";
import { openTitle } from '../utils/titleNavigation';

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
const TOUCH_PAUSE_MS = 2_500;
const RESIZE_PAUSE_MS = 600;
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
      <span className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#211e29] to-[#100f14] px-3 text-center text-[#aaa3b5]">
        <Film className="h-7 w-7 text-[#b8a4ff]" aria-hidden="true" />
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
          data-poster-pressable
          onClick={(event) => onPosterClick(event, movie)}
          aria-label={duplicate ? undefined : `Open ${movie.title}`}
          className="landing-poster-card group relative aspect-[2/3] h-auto w-[clamp(8.25rem,37vw,10rem)] shrink-0 overflow-hidden rounded-[0.9rem] bg-[#17151c] text-left shadow-[0_12px_28px_rgba(0,0,0,0.3)] outline-none ring-1 ring-white/[0.09] transition-[box-shadow,transform,ring-color] duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_38px_rgba(0,0,0,0.4)] hover:ring-[#b8a4ff]/35 focus-visible:ring-2 focus-visible:ring-[#b8a4ff] lg:w-[clamp(10.5rem,12vw,12rem)] lg:rounded-[1.1rem] [@media(max-height:700px)]:w-[6.75rem] [@media(max-height:540px)]:!w-[5.5rem]"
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
  // Framer's hook may report its initial value one render late in some WebViews.
  // Read the native query as well so autoplay never starts for reduced-motion users.
  const prefersReducedMotion = Boolean(useReducedMotion()) || (
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const railRef = useRef<HTMLDivElement>(null);
  const sequenceRef = useRef<HTMLDivElement>(null);
  const sequenceWidthRef = useRef(0);
  const positionRef = useRef(0);
  const gestureRef = useRef<PointerGesture | null>(null);
  const suppressClickUntilRef = useRef(0);
  const cooldownTimerRef = useRef<number | undefined>(undefined);
  const [interactionCoolingDown, setInteractionCoolingDown] = useState(false);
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

  const startInteractionCooldown = useCallback((duration = INTERACTION_PAUSE_MS) => {
    if (cooldownTimerRef.current !== undefined) {
      window.clearTimeout(cooldownTimerRef.current);
    }
    setInteractionCoolingDown(true);
    cooldownTimerRef.current = window.setTimeout(() => {
      cooldownTimerRef.current = undefined;
      setInteractionCoolingDown(false);
    }, duration);
  }, []);

  useEffect(() => clearInteractionCooldown, [clearInteractionCooldown]);

  useEffect(() => {
    const handleVisibilityChange = () => setPageVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  useEffect(() => {
    // A background catalog refresh must not visibly snap the strip back to zero.
    // Keep the current position and let the resize measurement normalize it.
    positionRef.current = railRef.current?.scrollLeft ?? positionRef.current;
  }, [movieSequenceKey]);

  useEffect(() => {
    const rail = railRef.current;
    const sequence = sequenceRef.current;
    if (!rail || !sequence) return;

    const updateMeasurements = () => {
      const nextWidth = sequence.getBoundingClientRect().width;
      if (nextWidth <= 0) return;

      sequenceWidthRef.current = nextWidth;
      positionRef.current = rail.scrollLeft % nextWidth;
      rail.scrollLeft = positionRef.current;
      startInteractionCooldown(RESIZE_PAUSE_MS);
    };

    updateMeasurements();
    if (typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(updateMeasurements);
    observer.observe(sequence);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [movieSequenceKey, startInteractionCooldown]);

  const autoMovePaused =
    movies.length === 0 ||
    !pageVisible ||
    interactionCoolingDown ||
    prefersReducedMotion;

  useEffect(() => {
    if (autoMovePaused) return;

    const rail = railRef.current;
    if (!rail) return;

    let animationFrame = 0;
    let previousTime = performance.now();

    const moveFilmStrip = (currentTime: number) => {
      const sequenceWidth = sequenceWidthRef.current;
      const elapsed = Math.min(currentTime - previousTime, 100);
      previousTime = currentTime;

      if (sequenceWidth > 0) {
        positionRef.current =
          (positionRef.current + (elapsed / 1000) * speedPixelsPerSecond) % sequenceWidth;
        rail.scrollLeft = positionRef.current;
      }

      animationFrame = window.requestAnimationFrame(moveFilmStrip);
    };

    animationFrame = window.requestAnimationFrame(moveFilmStrip);
    return () => window.cancelAnimationFrame(animationFrame);
  }, [autoMovePaused, speedPixelsPerSecond]);

  const normalizeLoopPosition = () => {
    const rail = railRef.current;
    const sequenceWidth = sequenceWidthRef.current;
    if (!rail || sequenceWidth <= 0 || !interactionCoolingDown) return;

    positionRef.current = Math.max(0, rail.scrollLeft) % sequenceWidth;
    if (rail.scrollLeft >= sequenceWidth) rail.scrollLeft = positionRef.current;
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;

    startInteractionCooldown(event.pointerType === "touch" ? TOUCH_PAUSE_MS : INTERACTION_PAUSE_MS);
    gestureRef.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      startScrollLeft: event.currentTarget.scrollLeft,
      moved: false,
    };

    // Keep a normal poster press as a native button click. Desktop pointer capture
    // begins only after the movement threshold is crossed below; capturing here
    // retargets the click to the rail in Chromium and makes posters look inert.
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;

    if (!gesture.moved && Math.hypot(deltaX, deltaY) > MOVE_THRESHOLD) {
      gesture.moved = true;
      if (
        gesture.pointerType === "mouse" &&
        !event.currentTarget.hasPointerCapture(event.pointerId)
      ) {
        event.currentTarget.setPointerCapture(event.pointerId);
      }
    }

    if (gesture.pointerType !== "mouse" || Math.abs(deltaX) <= Math.abs(deltaY)) return;
    event.preventDefault();
    const sequenceWidth = sequenceWidthRef.current;
    let nextPosition = gesture.startScrollLeft - deltaX;
    if (sequenceWidth > 0) {
      while (nextPosition < 0) nextPosition += sequenceWidth;
      nextPosition %= sequenceWidth;
    }
    positionRef.current = nextPosition;
    event.currentTarget.scrollLeft = nextPosition;
  };

  const finishPointerGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;

    if (gesture.moved) suppressClickUntilRef.current = performance.now() + 350;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    gestureRef.current = null;
    startInteractionCooldown(gesture.pointerType === "touch" ? TOUCH_PAUSE_MS : INTERACTION_PAUSE_MS);
  };

  const handlePosterClick = (event: React.MouseEvent, movie: ShowcaseMovie) => {
    if (performance.now() < suppressClickUntilRef.current) {
      event.preventDefault();
      return;
    }
    openTitle(navigate, { id: String(movie.id), title: movie.title, poster: movie.poster,
      backdrop: movie.backdrop, release_date: movie.releaseDate, media_type: 'movie' });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;

    const rail = railRef.current;
    const sequenceWidth = sequenceWidthRef.current;
    if (!rail || sequenceWidth <= 0) return;

    event.preventDefault();
    startInteractionCooldown();
    const direction = event.key === "ArrowLeft" ? -1 : 1;
    const distance = Math.max(132, rail.clientWidth * 0.42);
    let target = rail.scrollLeft + direction * distance;
    if (target < 0) target = Math.max(0, sequenceWidth + target);
    if (target >= sequenceWidth) target %= sequenceWidth;
    positionRef.current = target;
    rail.scrollTo({ left: target, behavior: "smooth" });
  };

  return (
    <section
      className="landing-poster-rail order-1 relative mx-auto h-[14.25rem] w-full min-w-0 lg:order-2 lg:h-[min(55vh,32rem)] lg:max-w-[48rem] [@media(max-height:700px)]:h-[10.75rem] [@media(max-height:540px)]:!h-[8.75rem]"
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
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointerGesture}
        onPointerCancel={finishPointerGesture}
        onWheel={() => startInteractionCooldown()}
        onScroll={normalizeLoopPosition}
        className="no-scrollbar flex h-full w-full items-center overflow-x-auto overscroll-x-contain px-0.5 py-1 outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-[#b8a4ff]/70 lg:px-2 lg:py-4"
        style={{
          WebkitOverflowScrolling: "touch",
          touchAction: "pan-x pan-y pinch-zoom",
        }}
      >
        {movies.length > 0 ? (
          <>
            <FilmSequence
              movies={movies}
              sequenceRef={sequenceRef}
              onPosterClick={handlePosterClick}
            />
            <FilmSequence movies={movies} duplicate onPosterClick={handlePosterClick} />
          </>
        ) : isLoading ? (
          <div className="flex h-full shrink-0 items-center gap-2.5 pr-2.5 lg:gap-4 lg:pr-4">
            {Array.from({ length: 5 }, (_, index) => (
              <div
                key={index}
                aria-hidden="true"
                className="landing-poster-card aspect-[2/3] h-auto w-[clamp(8.25rem,37vw,10rem)] shrink-0 overflow-hidden rounded-[0.9rem] border border-white/[0.07] bg-white/[0.04] shadow-[0_12px_28px_rgba(0,0,0,0.24)] lg:w-[clamp(10.5rem,12vw,12rem)] lg:rounded-[1.1rem] [@media(max-height:700px)]:w-[6.75rem] [@media(max-height:540px)]:!w-[5.5rem]"
              >
                <div className="h-full w-full animate-pulse bg-gradient-to-br from-white/[0.09] via-white/[0.035] to-transparent motion-reduce:animate-none" />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center px-8 text-center text-sm font-semibold text-[#aaa3b5]">
            The movie showcase is taking a moment to load.
          </div>
        )}
      </div>

      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-7 bg-gradient-to-r from-[#0b0a0f] via-[#0b0a0f]/55 to-transparent sm:w-10 lg:w-14"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-7 bg-gradient-to-l from-[#0b0a0f] via-[#0b0a0f]/55 to-transparent sm:w-10 lg:w-14"
        aria-hidden="true"
      />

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
