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
import { ReviewNavigationContext } from './ReviewNavigation';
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
    const x = useTransform(progress, value => `${(1 - value) * 100}%`);
    const dim = useTransform(progress, value => value * 0.075);
    const edgeDepth = useTransform(progress, value => value);
    const reduceMotion = useReducedMotion();
    const [layer, setLayer] = useState<Layer | null>(null);
    const [phase, setPhase] = useState<'opening' | 'open' | 'dragging' | 'settling'>('opening');
    const surface = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLElement | null>(null);
    const gesture = useRef<{ x: number; y: number; lastX: number; lastTime: number; velocity: number; dragging: boolean } | null>(null);
    const releaseVelocity = useRef(0);
    const settle = useRef<ReturnType<typeof animate> | null>(null);
    const scrollRestore = useRef<(() => void) | undefined>(undefined);
    const state = location.state?.reviewNavigation as { session: string; background: Location; review?: Review } | undefined;
    const incoming = state?.session === session && /^\/review\/[^/]+$/.test(location.pathname)
        && !/^\/review\/[^/]+$/.test(state.background.pathname) ? state : null;

    // Adjust before committing: neither the original route nor the exiting
    // detail may disappear for a render between a history change and an effect.
    if (incoming && layer?.location.key !== location.key) {
        setLayer({ location, background: incoming.background, review: incoming.review, closing: false, scroll: getDocumentScrollPosition() });
    } else if (layer && !incoming && !layer.closing) {
        setLayer({ ...layer, closing: true });
    } else if (layer?.closing && incoming) {
        setLayer({ ...layer, closing: false });
    }

    const open = useCallback((review: Review | string) => {
        if (layer) return;
        trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        navigate(typeof review === 'string' ? `/review/${encodeURIComponent(review)}` : getReviewPath(review), {
            state: { reviewNavigation: { session, background: location, review: typeof review === 'string' ? undefined : getOriginalPostForAction(review) } },
        });
    }, [layer, location, navigate]);
    const close = useCallback(() => {
        if (!layer || layer.closing) return;
        navigate(-1);
    }, [layer, navigate]);
    const active = Boolean(layer);
    const context = useMemo(() => ({ active, progress, open, navigationType }), [active, progress, open, navigationType]);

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
            unlockDocumentScroll();
            if ((window.history.state?.key ?? 'default') === layer!.background.key) {
                scrollRestore.current = restoreNavigationScroll(scroll, { untilInteraction: true });
            }
        };
    }, [active]);

    useLayoutEffect(() => () => { scrollRestore.current?.(); }, []);

    useLayoutEffect(() => {
        if (!layer) return;
        settle.current?.stop();
        if (!layer.closing) {
            setPhase('opening');
            surface.current?.focus({ preventScroll: true });
        }
        settle.current = animate(progress, layer.closing ? 0 : 1, {
            ...reviewSettle(progress.get(), layer.closing ? 0 : 1, reduceMotion, releaseVelocity.current),
            onComplete: () => {
                if (!layer.closing) { setPhase('open'); return; }
                setLayer(null);
                // Unlock/restore first; focus must not scroll the retained feed.
                requestAnimationFrame(() => trigger.current?.isConnected && trigger.current.focus({ preventScroll: true }));
            },
        });
        releaseVelocity.current = 0;
        return () => { settle.current?.stop(); };
    }, [layer?.location.key, layer?.closing, progress, reduceMotion]);

    const cancelSwipe = () => {
        const velocity = gesture.current?.velocity ?? 0;
        gesture.current = null;
        settle.current?.stop();
        setPhase('settling');
        settle.current = animate(progress, 1, {
            ...reviewSettle(progress.get(), 1, reduceMotion, -velocity / window.innerWidth),
            onComplete: () => setPhase('open'),
        });
    };

    return <ReviewNavigationContext.Provider value={context}>
        {children(layer?.background ?? location)}
        {layer && <motion.div className="review-background-dim" style={{ opacity: dim }} aria-hidden="true" data-review-depth />}
        {layer && <motion.div
            ref={surface}
            className="review-route-layer"
            style={{ x }}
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
            <div className="review-back-edge" aria-hidden="true" data-review-back-edge
                onTouchStart={event => {
                    if (event.touches.length !== 1) { if (gesture.current) cancelSwipe(); return; }
                    if (layer.closing || phase !== 'open' || document.querySelector('[role="dialog"]:not([data-review-route-layer])')) return;
                    const touch = event.touches[0];
                    gesture.current = { x: touch.clientX, y: touch.clientY, lastX: touch.clientX, lastTime: performance.now(), velocity: 0, dragging: false };
                    settle.current?.stop();
                }}
                onTouchMove={event => {
                    const start = gesture.current;
                    if (!start) return;
                    if (event.touches.length !== 1) { cancelSwipe(); return; }
                    const touch = event.touches[0];
                    const dx = touch.clientX - start.x, dy = Math.abs(touch.clientY - start.y);
                    if (!start.dragging && dy > 8 && dy > dx) { cancelSwipe(); return; }
                    if (dx > 6 || start.dragging) {
                        if (!start.dragging) setPhase('dragging');
                        start.dragging = true;
                        const now = performance.now();
                        const elapsed = now - start.lastTime;
                        if (elapsed > 0) start.velocity = (touch.clientX - start.lastX) / elapsed * 1000;
                        start.lastX = touch.clientX;
                        start.lastTime = now;
                        // The narrow edge owns only a horizontal back gesture.
                        if (event.cancelable) event.preventDefault();
                        progress.set(1 - Math.min(1, Math.max(0, dx / window.innerWidth)));
                    }
                }}
                onTouchEnd={event => {
                    if (event.touches.length > 0) { if (gesture.current) cancelSwipe(); return; }
                    const start = gesture.current;
                    if (!start?.dragging) { gesture.current = null; return; }
                    const distance = (1 - progress.get()) * window.innerWidth;
                    const velocity = performance.now() - start.lastTime < 80 ? start.velocity : 0;
                    if (progress.get() < 0.65 || (distance > 35 && velocity > 500)) {
                        gesture.current = null;
                        releaseVelocity.current = -velocity / window.innerWidth;
                        close();
                    } else cancelSwipe();
                }}
                onTouchCancel={() => {
                    if (gesture.current) cancelSwipe();
                }}
            />
        </motion.div>}
    </ReviewNavigationContext.Provider>;
}
