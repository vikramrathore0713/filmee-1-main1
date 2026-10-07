import { useLayoutEffect, useRef, type RefObject } from 'react';
import { isNavigationSwipeStart, navigationSwipeDirection, ownsHorizontalInteraction } from '../utils/navigationSwipe';

/** Native non-passive listeners can cancel browser horizontal navigation without blocking reading. */
export function useNavigationSwipe(surface: RefObject<HTMLElement | null>, options: {
    enabled: boolean;
    canNavigate: (direction: 'back' | 'forward') => boolean;
    navigate: (direction: 'back' | 'forward') => void;
    onDrag?: (direction: 'back' | 'forward', distance: number) => void;
    onCancel?: () => void;
}) {
    const current = useRef(options);
    useLayoutEffect(() => { current.current = options; });
    useLayoutEffect(() => {
        const node = surface.current?.closest<HTMLElement>('.app-shell') ?? surface.current;
        if (!node) return;
        let gesture: { x: number; y: number; eligible: boolean; direction?: 'back' | 'forward'; lastX: number; lastTime: number; velocity: number } | null = null;
        const start = (event: TouchEvent) => {
            if (gesture) current.current.onCancel?.();
            gesture = null;
            if (!current.current.enabled || event.touches.length !== 1
                || (window.visualViewport?.scale ?? 1) > 1.01
                || document.querySelector('[role="dialog"]') || window.getSelection()?.type === 'Range'
                || ownsHorizontalInteraction(event.target, node)) return;
            const point = event.touches[0];
            gesture = { x: point.clientX, y: point.clientY, eligible: isNavigationSwipeStart(point.clientX, innerWidth),
                lastX: point.clientX, lastTime: performance.now(), velocity: 0 };
        };
        const move = (event: TouchEvent) => {
            if (!gesture) return;
            if (!current.current.enabled || event.touches.length !== 1 || window.getSelection()?.type === 'Range') {
                gesture = null; current.current.onCancel?.(); return;
            }
            const point = event.touches[0];
            const dx = point.clientX - gesture.x, dy = point.clientY - gesture.y;
            if (!gesture.direction) {
                const direction = navigationSwipeDirection(dx, dy);
                if (direction === 'native' || !event.cancelable) { gesture = null; return; }
                if (direction === 'pending') return;
                gesture.direction = direction;
            }
            if (event.cancelable) event.preventDefault();
            const now = performance.now(), elapsed = now - gesture.lastTime;
            if (elapsed > 0) gesture.velocity = (point.clientX - gesture.lastX) / elapsed;
            gesture.lastX = point.clientX;
            gesture.lastTime = now;
            if (gesture.eligible && current.current.canNavigate(gesture.direction)) {
                current.current.onDrag?.(gesture.direction, dx * (gesture.direction === 'back' ? 1 : -1));
            }
        };
        const end = (event: TouchEvent) => {
            const swipe = gesture;
            gesture = null;
            if (!swipe?.direction) return;
            if (event.cancelable) event.preventDefault();
            if (!current.current.enabled || event.touches.length || !swipe.eligible || !current.current.canNavigate(swipe.direction)) {
                current.current.onCancel?.(); return;
            }
            const sign = swipe.direction === 'back' ? 1 : -1;
            const distance = (swipe.lastX - swipe.x) * sign;
            const velocity = performance.now() - swipe.lastTime < 80 ? swipe.velocity * sign : 0;
            if (distance > innerWidth * 0.35 || distance > 35 && velocity > 0.5) current.current.navigate(swipe.direction);
            else current.current.onCancel?.();
        };
        const cancel = () => { gesture = null; current.current.onCancel?.(); };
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
    }, [surface]);
}
