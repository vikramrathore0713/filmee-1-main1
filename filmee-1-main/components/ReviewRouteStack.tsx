import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useNavigationType, type Location } from 'react-router-dom';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import ReviewDetailPage from '../pages/ReviewDetailPage';
import type { Review } from '../types';
import { getReviewPath } from '../utils/reviewLinks';
import { getOriginalPostForAction } from '../utils/postOwnership';
import { getDocumentScrollPosition, lockDocumentScroll, unlockDocumentScroll } from './ui';
import { restoreNavigationScroll } from '../utils/restoreNavigationScroll';
import { ReviewNavigationContext } from './ReviewNavigation';
import '../src/styles/review-navigation.css';

// History state from another document must use the normal deep-link route.
const session = Math.random().toString(36).slice(2);
const easing = [0.32, 0.72, 0, 1] as const;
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
    const reduceMotion = useReducedMotion();
    const [layer, setLayer] = useState<Layer | null>(null);
    const surface = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLElement | null>(null);
    const gesture = useRef<{ x: number; y: number; time: number; dragging: boolean } | null>(null);
    const settle = useRef<ReturnType<typeof animate> | null>(null);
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
        lockDocumentScroll({ fixBody: false });
        const scroll = layer!.scroll;
        return () => {
            unlockDocumentScroll();
            if ((window.history.state?.key ?? 'default') === layer!.background.key) restoreNavigationScroll(scroll);
        };
    }, [active]);

    useLayoutEffect(() => {
        if (!layer) return;
        settle.current?.stop();
        if (!layer.closing) {
            surface.current?.focus({ preventScroll: true });
        }
        settle.current = animate(progress, layer.closing ? 0 : 1, {
            duration: reduceMotion ? 0 : 0.25,
            ease: easing,
            onComplete: () => {
                if (!layer.closing) return;
                setLayer(null);
                // Unlock/restore first; focus must not scroll the retained feed.
                requestAnimationFrame(() => trigger.current?.isConnected && trigger.current.focus({ preventScroll: true }));
            },
        });
        return () => { settle.current?.stop(); };
    }, [layer?.location.key, layer?.closing, progress, reduceMotion]);

    return <ReviewNavigationContext.Provider value={context}>
        {children(layer?.background ?? location)}
        {layer && <motion.div
            ref={surface}
            className="review-route-layer"
            style={{ x }}
            data-review-route-layer
            data-phase={layer.closing ? 'closing' : 'open'}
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
            <div className="review-route-scroll" data-modal-scroll>
                <ReviewDetailPage key={layer.location.pathname} requestedReviewId={decodeURIComponent(layer.location.pathname.slice('/review/'.length))}
                    initialReview={layer.review} onBack={close} />
            </div>
            <div className="review-back-edge" aria-hidden="true" data-review-back-edge
                onTouchStart={event => {
                    if (layer.closing || progress.get() < 0.999 || document.querySelector('[role="dialog"]:not([data-review-route-layer])')) return;
                    const touch = event.touches[0];
                    if (event.touches.length !== 1) return;
                    gesture.current = { x: touch.clientX, y: touch.clientY, time: performance.now(), dragging: false };
                    settle.current?.stop();
                }}
                onTouchMove={event => {
                    const start = gesture.current;
                    if (!start || event.touches.length !== 1) return;
                    const touch = event.touches[0];
                    const dx = touch.clientX - start.x, dy = Math.abs(touch.clientY - start.y);
                    if (!start.dragging && dy > 8 && dy > dx) { gesture.current = null; return; }
                    if (dx > 6 || start.dragging) {
                        start.dragging = true;
                        // The narrow edge owns only a horizontal back gesture.
                        if (event.cancelable) event.preventDefault();
                        progress.set(1 - Math.min(1, Math.max(0, dx / window.innerWidth)));
                    }
                }}
                onTouchEnd={() => {
                    const start = gesture.current;
                    gesture.current = null;
                    if (!start?.dragging) return;
                    const distance = (1 - progress.get()) * window.innerWidth;
                    if (progress.get() < 0.65 || (distance > 35 && distance / (performance.now() - start.time) > 0.5)) close();
                    else settle.current = animate(progress, 1, { duration: reduceMotion ? 0 : 0.25, ease: easing });
                }}
                onTouchCancel={() => {
                    gesture.current = null;
                    settle.current = animate(progress, 1, { duration: reduceMotion ? 0 : 0.25, ease: easing });
                }}
            />
        </motion.div>}
    </ReviewNavigationContext.Provider>;
}
