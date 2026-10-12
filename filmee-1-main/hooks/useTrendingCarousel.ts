import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import useEmblaCarousel from 'embla-carousel-react';
import Autoplay from 'embla-carousel-autoplay';

/** Embla owns all movement. React observes settled selections, never drag frames. */
export function useTrendingCarousel(count: number, unavailable: boolean) {
    const reducedMotion = useReducedMotion();
    const autoplay = useMemo(() => Autoplay({
        delay: 3800,
        playOnInit: false,
        stopOnInteraction: true,
        stopOnFocusIn: true,
    }), []);
    const plugins = useMemo(() => [autoplay], [autoplay]);
    const [viewportRef, api] = useEmblaCarousel({
        loop: count > 1,
        watchDrag: count > 1,
        dragFree: false,
        skipSnaps: false,
        duration: reducedMotion ? 0 : 25,
    }, plugins);
    const [activeIndex, setActiveIndex] = useState(0);
    const [autoplayRunning, setAutoplayRunning] = useState(false);
    const [manuallyPaused, setManuallyPaused] = useState(false);
    const [hovered, setHovered] = useState(false);
    const [inView, setInView] = useState(false);
    const [pageVisible, setPageVisible] = useState(() => typeof document === 'undefined' || !document.hidden);
    const manualPauseRef = useRef(false);
    const focusAfterSettleRef = useRef(false);
    const eligible = count > 1 && !unavailable && !reducedMotion
        && !manuallyPaused && !hovered && inView && pageVisible;
    const eligibleRef = useRef(eligible);
    eligibleRef.current = eligible;

    const pauseForUser = useCallback(() => {
        // This is an interaction policy, not a timer-based cooldown. Data refresh,
        // pointer-up, visibility changes and synthetic hover cannot restart it.
        if (api) autoplay.stop();
        if (manualPauseRef.current) return;
        manualPauseRef.current = true;
        setManuallyPaused(true);
    }, [api, autoplay]);

    useEffect(() => {
        if (!api) return;
        const observeSelection = () => {
            const selected = api.selectedScrollSnap();
            setActiveIndex(selected);
            if (focusAfterSettleRef.current) {
                focusAfterSettleRef.current = false;
                api.slideNodes()[selected]?.focus({ preventScroll: true });
            }
        };
        const pointerDown = () => {
            focusAfterSettleRef.current = false;
            pauseForUser();
        };
        const play = () => setAutoplayRunning(true);
        const stop = () => setAutoplayRunning(false);
        const reInit = () => {
            observeSelection();
            if (eligibleRef.current && !manualPauseRef.current) autoplay.play();
        };
        observeSelection();
        api.on('settle', observeSelection).on('slideFocus', observeSelection)
            .on('reInit', reInit).on('pointerDown', pointerDown)
            .on('autoplay:play', play).on('autoplay:stop', stop);
        return () => {
            api.off('settle', observeSelection).off('slideFocus', observeSelection)
                .off('reInit', reInit).off('pointerDown', pointerDown)
                .off('autoplay:play', play).off('autoplay:stop', stop);
        };
    }, [api, autoplay, pauseForUser]);

    useEffect(() => {
        const visibility = () => setPageVisible(!document.hidden);
        document.addEventListener('visibilitychange', visibility);
        return () => document.removeEventListener('visibilitychange', visibility);
    }, []);

    useEffect(() => {
        if (!api) return;
        if (typeof IntersectionObserver === 'undefined') { setInView(true); return; }
        const observer = new IntersectionObserver(([entry]) => {
            setInView(entry.isIntersecting && entry.intersectionRatio >= 0.25);
        }, { threshold: [0, 0.25] });
        observer.observe(api.rootNode());
        return () => observer.disconnect();
    }, [api]);

    useEffect(() => {
        if (!api) return;
        if (eligible && !manualPauseRef.current) autoplay.play();
        else autoplay.stop();
    }, [api, autoplay, eligible]);

    const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (!api || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
        event.preventDefault();
        pauseForUser();
        focusAfterSettleRef.current = !reducedMotion;
        if (event.key === 'ArrowLeft') api.scrollPrev(Boolean(reducedMotion));
        else api.scrollNext(Boolean(reducedMotion));
        if (reducedMotion) {
            // A zero-duration engine command settles before it emits selection.
            const selected = api.selectedScrollSnap();
            setActiveIndex(selected);
            api.slideNodes()[selected]?.focus({ preventScroll: true });
        }
    };

    return {
        viewportRef,
        activeIndex: Math.min(activeIndex, Math.max(0, count - 1)),
        autoplayRunning,
        bindings: {
            onKeyDown,
            onPointerDownCapture: pauseForUser,
            onFocusCapture: pauseForUser,
            onWheelCapture: pauseForUser,
            onPointerEnter: (event: React.PointerEvent) => { if (event.pointerType === 'mouse') setHovered(true); },
            onPointerLeave: (event: React.PointerEvent) => { if (event.pointerType === 'mouse') setHovered(false); },
        },
    };
}
