import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useNavigationType, type Location } from 'react-router-dom';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import ReviewDetailPage from '../pages/ReviewDetailPage';
import type { Review } from '../types';
import { getReviewPath } from '../utils/reviewLinks';
import { getOriginalPostForAction } from '../utils/postOwnership';
import { getDocumentScrollPosition, lockDocumentScroll, unlockDocumentScroll } from './ui';
import { restoreNavigationScroll } from '../utils/restoreNavigationScroll';
import { reviewSettle } from '../utils/reviewMotion';
import { isNavigationSwipeStart, navigationSwipeDirection, ownsHorizontalInteraction } from '../utils/navigationSwipe';
import { ReviewNavigationContext, ReviewOpenContext } from './ReviewNavigation';
import { useScrollDiagnosticState } from './ScrollDiagnostics';
import { recordScrollDiagnostic } from '../utils/scrollDiagnostics';
import { getCachedReview } from '../utils/reviewDetailCache';
import '../src/styles/review-navigation.css';

// History state from another document must use the normal deep-link route.
const session = Math.random().toString(36).slice(2);
interface Layer {
    location: Location;
    background: Location;
    review?: Review;
    closing: boolean;
    scroll: number;
}

/** Keep the original route tree alive, including its router location, through the entire POP. */
export function ReviewRouteStack({ children }: { children: (location: Location) => ReactNode }) {
    const location = useLocation();
    const navigate = useNavigate();
    const navigationType = useNavigationType();
    const progress = useMotionValue(0);
    const travel = useMotionValue(14);
    const x = useTransform(() => (1 - progress.get()) * travel.get());
    const opacity = useTransform(() => travel.get() > 14 ? 1 : 0.94 + progress.get() * 0.06);
    const dim = useTransform(progress, value => value * 0.075);
    const edgeDepth = useTransform(progress, value => value);
    const reduceMotion = useReducedMotion();
    const [layer, setLayer] = useState<Layer | null>(null);
    const [phase, setPhase] = useState<'opening' | 'open' | 'dragging' | 'settling'>('opening');
    const surface = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLElement | null>(null);
    const gesture = useRef<{ x: number; y: number; lastX: number; lastTime: number; velocity: number; dragging: boolean; middle: boolean; direction?: 'back' | 'forward' } | null>(null);
    const releaseVelocity = useRef(0);
    const backRequested = useRef<string | null>(null);
    const swipeBackRequested = useRef(false);
    const settle = useRef<ReturnType<typeof animate> | null>(null);
    const scrollRestore = useRef<(() => void) | undefined>(undefined);
    const state = location.state?.reviewNavigation as { session: string; background: Location; review?: Review } | undefined;
    const incoming = state?.session === session && /^\/review\/[^/]+$/.test(location.pathname)
        && !/^\/review\/[^/]+$/.test(state.background.pathname) ? state : null;
    const visited = useRef({ entries: [location], index: 0 });
    const timeline = visited.current;
    if (timeline.entries[timeline.index]?.key !== location.key) {
        const index = timeline.entries.findIndex(entry => entry.key === location.key);
        if (navigationType === 'POP' && index >= 0) timeline.index = index;
        else if (navigationType === 'PUSH') {
            timeline.entries = [...timeline.entries.slice(0, timeline.index + 1), location];
            timeline.index++;
        } else if (navigationType === 'REPLACE') timeline.entries[timeline.index] = location;
        else { timeline.entries = [location]; timeline.index = 0; }
    }
    const previousLocation = timeline.entries[timeline.index - 1];
    const nextLocation = timeline.entries[timeline.index + 1];

    // Adjust before committing: neither the original route nor the exiting
    // detail may disappear for a render between a history change and an effect.
    if (incoming && layer?.location.key !== location.key) {
        setLayer({ location, background: incoming.background, review: incoming.review, closing: false, scroll: getDocumentScrollPosition() });
    } else if (layer && !incoming && !layer.closing) {
        // Ordinary POP reveals the retained feed in this commit. Reversing the
        // push leaves a translucent, shifted review frame before its removal.
        setLayer(swipeBackRequested.current ? { ...layer, closing: true } : null);
    } else if (layer?.closing && incoming) {
        setLayer({ ...layer, closing: false });
    }

    const currentNavigation = useRef({ layer, location, navigate });
    currentNavigation.current = { layer, location, navigate };
    const open = useCallback((review: Review | string) => {
        const { layer, location, navigate } = currentNavigation.current;
        recordScrollDiagnostic('REVIEW_OPEN_REQUEST', () => ({ reviewId: typeof review === 'string' ? review : review.id,
            backgroundKey: location.key, layerActive: Boolean(layer), stack: new Error().stack }));
        if (layer) return;
        trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        navigate(typeof review === 'string' ? `/review/${encodeURIComponent(review)}` : getReviewPath(review), {
            state: { reviewNavigation: { session, background: location, review: typeof review === 'string' ? getCachedReview(review) ?? undefined : getOriginalPostForAction(review) } },
        });
    }, []);
    const close = useCallback((fromSwipe = false) => {
        recordScrollDiagnostic('REVIEW_CLOSE_REQUEST', () => ({ reviewId: layer?.review?.id, layerKey: layer?.location.key,
            backgroundKey: layer?.background.key, savedScroll: layer?.scroll, closing: layer?.closing, stack: new Error().stack }));
        // WebKit can commit native history before React receives the POP. A
        // trailing gesture/button callback must not traverse a second entry.
        if (!layer || layer.closing || backRequested.current === layer.location.key
            || (window.history.state?.key ?? 'default') !== layer.location.key) return;
        backRequested.current = layer.location.key;
        swipeBackRequested.current = fromSwipe;
        navigate(-1);
    }, [layer, navigate]);
    const active = Boolean(layer);
    const context = useMemo(() => ({ active, progress, open, navigationType, previousLocation, nextLocation }),
        [active, progress, open, navigationType, previousLocation, nextLocation]);
    useScrollDiagnosticState('ReviewRouteStack', () => ({ pathname: location.pathname, routeKey: location.key,
        backgroundPath: layer?.background.pathname, backgroundKey: layer?.background.key, activeReviewId: layer?.review?.id,
        savedScroll: layer?.scroll, closing: layer?.closing, active, phase }));

    useLayoutEffect(() => {
        const previous = window.history.scrollRestoration;
        window.history.scrollRestoration = 'manual';
        return () => { window.history.scrollRestoration = previous; };
    }, []);

    useLayoutEffect(() => {
        if (!active) return;
        scrollRestore.current?.();
        scrollRestore.current = undefined;
        lockDocumentScroll({ fixBody: false });
        const scroll = layer!.scroll;
        return () => {
            unlockDocumentScroll({ restoreOnlyIfMoved: true });
            if ((window.history.state?.key ?? 'default') === layer!.background.key) {
                scrollRestore.current = restoreNavigationScroll(scroll, { untilInteraction: true });
            }
        };
    }, [active]);

    useLayoutEffect(() => {
        if (active) return;
        swipeBackRequested.current = false;
        // The layer and background inertness are already removed. Focus is part
        // of the same pre-paint handoff, never a later animation-frame callback.
        if (trigger.current?.isConnected) trigger.current.focus({ preventScroll: true });
        trigger.current = null;
    }, [active]);

    useLayoutEffect(() => () => { scrollRestore.current?.(); }, []);
    useLayoutEffect(() => { gesture.current = null; }, [layer?.location.key]);

    useLayoutEffect(() => {
        if (!layer) return;
        settle.current?.stop();
        if (!layer.closing) {
            backRequested.current = null;
            swipeBackRequested.current = false;
            travel.set(14);
            progress.set(0);
            setPhase('opening');
            surface.current?.focus({ preventScroll: true });
        }
        const safety = window.setTimeout(() => {
            progress.set(layer.closing ? 0 : 1);
            if (layer.closing) setLayer(null); else setPhase('open');
        }, reduceMotion ? 0 : 500);
        const complete = () => {
            clearTimeout(safety);
            if (!layer.closing) { setPhase('open'); return; }
            setLayer(null);
        };
        let nativeTransition: Animation | undefined;
        if (!reduceMotion && travel.get() <= 14 && surface.current?.animate) {
            // Browser compositor owns the ordinary push/Back. A busy JS frame
            // cannot strand or stall the review's transform/opacity animation.
            progress.set(layer.closing ? 0 : 1);
            nativeTransition = surface.current.animate(layer.closing ? [
                { transform: 'translateX(0px)', opacity: 1 },
                { transform: 'translateX(14px)', opacity: 0.94 },
            ] : [
                { transform: 'translateX(14px)', opacity: 0.94 },
                { transform: 'translateX(0px)', opacity: 1 },
            ], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
            nativeTransition.onfinish = complete;
        } else {
            // Interactive swipe Back retains its full-width finger coordinate.
            settle.current = animate(progress, layer.closing ? 0 : 1, {
                ...(travel.get() <= 14
                    ? { duration: reduceMotion ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] as const }
                    : reviewSettle(progress.get(), layer.closing ? 0 : 1, reduceMotion, releaseVelocity.current)),
                onComplete: complete,
            });
        }
        releaseVelocity.current = 0;
        return () => { clearTimeout(safety); nativeTransition?.cancel(); settle.current?.stop(); };
    }, [layer?.location.key, layer?.closing, progress, reduceMotion]);

    const cancelSwipe = useCallback(() => {
        const velocity = gesture.current?.velocity ?? 0;
        const dragging = gesture.current?.dragging;
        gesture.current = null;
        if (!dragging) return;
        if (!layer || layer.closing || (window.history.state?.key ?? 'default') !== layer.location.key) return;
        settle.current?.stop();
        setPhase('settling');
        settle.current = animate(progress, 1, {
            ...reviewSettle(progress.get(), 1, reduceMotion, -velocity / window.innerWidth),
            onComplete: () => { travel.set(14); setPhase('open'); },
        });
    }, [layer, progress, reduceMotion]);

    useLayoutEffect(() => {
        const node = surface.current;
        if (!node || !layer) return;
        const currentEntry = () => (window.history.state?.key ?? 'default') === layer.location.key;
        const start = (event: TouchEvent) => {
            if (event.touches.length !== 1) { if (gesture.current) cancelSwipe(); return; }
            if (layer.closing || phase !== 'open' || !currentEntry()
                || (window.visualViewport?.scale ?? 1) > 1.01
                || document.querySelector('[role="dialog"]:not([data-review-route-layer])')) return;
            // Native form/media gestures and an existing text selection retain
            // their own horizontal interaction. Ordinary buttons still tap.
            const target = event.target;
            if (ownsHorizontalInteraction(target, node)) return;
            if (window.getSelection()?.type === 'Range') return;
            const touch = event.touches[0];
            gesture.current = { x: touch.clientX, y: touch.clientY, lastX: touch.clientX, lastTime: performance.now(), velocity: 0,
                dragging: false, middle: isNavigationSwipeStart(touch.clientX, innerWidth) };
            recordScrollDiagnostic('REVIEW_GESTURE_START', { x: touch.clientX, y: touch.clientY });
            settle.current?.stop();
        };
        const move = (event: TouchEvent) => {
            const initial = gesture.current;
            if (!initial) return;
            if (!currentEntry() || layer.closing) return;
            if (event.touches.length !== 1) { cancelSwipe(); return; }
            const touch = event.touches[0];
            const dx = touch.clientX - initial.x, dy = touch.clientY - initial.y;
            if (!initial.dragging && window.getSelection()?.type === 'Range') { gesture.current = null; return; }
            if (!initial.direction) {
                const direction = navigationSwipeDirection(dx, dy);
                recordScrollDiagnostic('REVIEW_GESTURE_CLASSIFICATION', { dx, dy, direction, cancelable: event.cancelable });
                // Once the browser owns scrolling, never turn a later/coalesced
                // move into navigation. Retiring the gesture locks it as native.
                if (direction === 'native' || !event.cancelable) { gesture.current = null; return; }
                if (direction === 'pending') return;
                initial.direction = direction;
            }
            if (event.cancelable) event.preventDefault();
            if (!initial.middle) return;
            if (initial.direction === 'back') {
                if (!initial.dragging) { travel.set(window.innerWidth); setPhase('dragging'); }
                initial.dragging = true;
            }
            const now = performance.now();
            const elapsed = now - initial.lastTime;
            if (elapsed > 0) initial.velocity = (touch.clientX - initial.lastX) / elapsed * 1000;
            initial.lastX = touch.clientX;
            initial.lastTime = now;
            if (initial.direction === 'back') progress.set(1 - Math.min(1, Math.max(0, dx / window.innerWidth)));
        };
        const end = (event: TouchEvent) => {
            if (event.touches.length > 0) { if (gesture.current) cancelSwipe(); return; }
            const initial = gesture.current;
            if (!initial?.direction) { gesture.current = null; return; }
            // A completed pan must not become a compatibility click on Home or
            // a control after the outgoing surface disappears.
            if (event.cancelable) event.preventDefault();
            if (!currentEntry() || layer.closing) { gesture.current = null; return; }
            if (!initial.middle) { gesture.current = null; return; }
            if (initial.direction === 'forward') {
                gesture.current = null;
                const distance = initial.x - initial.lastX;
                const velocity = performance.now() - initial.lastTime < 80 ? -initial.velocity : 0;
                if (nextLocation && (distance > innerWidth * 0.35 || distance > 35 && velocity > 500)) navigate(1);
                return;
            }
            const distance = (1 - progress.get()) * window.innerWidth;
            const velocity = performance.now() - initial.lastTime < 80 ? initial.velocity : 0;
            recordScrollDiagnostic('REVIEW_GESTURE_RELEASE', { distance, velocity, progress: progress.get(),
                committed: progress.get() < 0.65 || (distance > 35 && velocity > 500) });
            if (progress.get() < 0.65 || (distance > 35 && velocity > 500)) {
                gesture.current = null;
                releaseVelocity.current = -velocity / window.innerWidth;
                close(true);
            } else cancelSwipe();
        };
        const cancel = () => { if (gesture.current) cancelSwipe(); };
        node.addEventListener('touchstart', start, { passive: true });
        node.addEventListener('touchmove', move, { passive: false });
        node.addEventListener('touchend', end, { passive: false });
        node.addEventListener('touchcancel', cancel, { passive: true });
        return () => {
            node.removeEventListener('touchstart', start);
            node.removeEventListener('touchmove', move);
            node.removeEventListener('touchend', end);
            node.removeEventListener('touchcancel', cancel);
        };
    }, [layer, phase, progress, close, cancelSwipe, navigate, nextLocation]);

    return <ReviewOpenContext.Provider value={open}><ReviewNavigationContext.Provider value={context}>
        {children(layer?.background ?? location)}
        {layer && <motion.div className="review-background-dim" style={{ opacity: dim }} aria-hidden="true" data-review-depth />}
        {layer && <motion.div
            ref={surface}
            className="review-route-layer"
            style={{ x, opacity }}
            data-review-route-layer
            data-phase={layer.closing ? 'closing' : phase}
            data-modal-scroll
            role="dialog"
            aria-modal="true"
            aria-label="Review"
            tabIndex={-1}
            onKeyDown={event => {
                if (event.key === 'Escape' && !document.querySelector('[role="dialog"]:not([data-review-route-layer])')) close();
                if (event.key === 'Tab') {
                    const buttons = surface.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, textarea, [tabindex="0"]');
                    if (!buttons?.length) return;
                    const first = buttons[0], last = buttons[buttons.length - 1];
                    if (event.shiftKey && (document.activeElement === first || document.activeElement === surface.current)) {
                        event.preventDefault(); last.focus();
                    } else if (!event.shiftKey && document.activeElement === last) {
                        event.preventDefault(); first.focus();
                    }
                }
            }}
        >
            <motion.div className="review-route-edge-shadow" style={{ opacity: edgeDepth }} aria-hidden="true" data-review-shadow />
            <div className="review-route-scroll" data-modal-scroll>
                <ReviewDetailPage key={layer.location.pathname} requestedReviewId={decodeURIComponent(layer.location.pathname.slice('/review/'.length))}
                    initialReview={layer.review} onBack={close} />
            </div>
        </motion.div>}
    </ReviewNavigationContext.Provider></ReviewOpenContext.Provider>;
}
