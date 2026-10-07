import { useLayoutEffect, useRef, type RefObject } from 'react';
import { isNavigationSwipeStart, navigationSwipeDirection, ownsHorizontalInteraction } from '../utils/navigationSwipe';

type Direction = 'back' | 'forward';

/** Own the whole touch lifetime, even if Safari retargets its release or a child stops bubbling. */
export function useNavigationSwipe(surface: RefObject<HTMLElement | null>, options: {
    enabled: boolean;
    canNavigate: (direction: Direction) => boolean;
    navigate: (direction: Direction, velocity: number) => void;
    /** Regrab a cancelled slide at its current position instead of jumping to zero. */
    onStart?: () => number;
    onDrag?: (direction: Direction, distance: number, velocity: number) => void;
    onCancel?: (interrupted?: boolean, reading?: boolean) => void;
}) {
    const current = useRef(options);
    useLayoutEffect(() => { current.current = options; });
    useLayoutEffect(() => {
        const node = surface.current?.closest<HTMLElement>('.app-shell') ?? surface.current;
        if (!node) return;
        let gesture: { id: number; x: number; y: number; offset: number; eligible: boolean; locked: boolean;
            direction?: Direction; lastX: number; lastTime: number; velocity: number } | null = null;
        let pointerRelease = 0;
        let suppressClickUntil = 0;
        const cancel = () => {
            if (!gesture) return;
            gesture = null;
            current.current.onCancel?.();
        };
        const interrupt = () => { gesture = null; current.current.onCancel?.(true); };
        const start = (event: TouchEvent) => {
            cancel();
            suppressClickUntil = 0;
            if (!current.current.enabled || event.touches.length !== 1
                || !(event.target instanceof Node) || !node.contains(event.target)
                || (window.visualViewport?.scale ?? 1) > 1.01
                || document.querySelector('[role="dialog"]') || window.getSelection()?.type === 'Range'
                || ownsHorizontalInteraction(event.target, node)) return;
            const point = event.touches[0];
            const eligible = isNavigationSwipeStart(point.clientX, innerWidth);
            const offset = eligible ? current.current.onStart?.() ?? 0 : 0;
            gesture = { id: point.identifier, x: point.clientX, y: point.clientY, eligible, offset, locked: false,
                lastX: point.clientX, lastTime: performance.now(), velocity: 0 };
        };
        const update = (x: number) => {
            if (!gesture || x === gesture.lastX) return;
            const now = performance.now(), elapsed = now - gesture.lastTime;
            if (elapsed > 0) gesture.velocity = (x - gesture.lastX) / elapsed;
            gesture.lastX = x;
            gesture.lastTime = now;
        };
        const move = (event: TouchEvent) => {
            if (!gesture) return;
            if (!current.current.enabled || event.touches.length !== 1 || window.getSelection()?.type === 'Range') { cancel(); return; }
            const point = Array.from(event.touches).find(touch => touch.identifier === gesture!.id);
            if (!point) { cancel(); return; }
            const dx = point.clientX - gesture.x, dy = point.clientY - gesture.y;
            if (!gesture.locked) {
                const direction = navigationSwipeDirection(dx, dy);
                if (direction === 'native' || !event.cancelable) { gesture = null; current.current.onCancel?.(true, true); return; }
                if (direction === 'pending') return;
                gesture.locked = true;
                gesture.direction = direction;
            }
            if (event.cancelable) event.preventDefault();
            suppressClickUntil = performance.now() + 400;
            update(point.clientX);
            const distance = dx + gesture.offset;
            // Crossing the start point changes the destination without stranding the old page.
            if (Math.abs(distance) >= 20) gesture.direction = distance > 0 ? 'back' : 'forward';
            const sign = gesture.direction === 'back' ? 1 : -1;
            if (gesture.eligible && current.current.canNavigate(gesture.direction!)) {
                current.current.onDrag?.(gesture.direction!, Math.max(0, distance * sign), gesture.velocity * sign);
            }
        };
        const finish = () => {
            const swipe = gesture;
            gesture = null;
            if (!swipe) return;
            const signedDistance = swipe.lastX - swipe.x + swipe.offset;
            if (swipe.locked && Math.abs(signedDistance) >= 20) {
                const finalDirection = signedDistance > 0 ? 'back' : 'forward';
                if (swipe.eligible && finalDirection !== swipe.direction && current.current.canNavigate(finalDirection)) {
                    current.current.onDrag?.(finalDirection, Math.abs(signedDistance), swipe.velocity * (finalDirection === 'back' ? 1 : -1));
                }
                swipe.direction = finalDirection;
            }
            if (!swipe.locked || !swipe.direction || !swipe.eligible || !current.current.enabled
                || !current.current.canNavigate(swipe.direction)) { current.current.onCancel?.(); return; }
            const sign = swipe.direction === 'back' ? 1 : -1;
            const distance = signedDistance * sign;
            const velocity = performance.now() - swipe.lastTime < 80 ? swipe.velocity * sign : 0;
            if (distance > innerWidth * 0.35 || distance > 35 && velocity > 0.5) current.current.navigate(swipe.direction, velocity);
            else current.current.onCancel?.();
        };
        const end = (event: TouchEvent) => {
            if (!gesture) return;
            if (event.touches.length) { cancel(); return; }
            const point = Array.from(event.changedTouches).find(touch => touch.identifier === gesture!.id);
            if (!point) return;
            update(point.clientX);
            if (gesture.locked && event.cancelable) event.preventDefault();
            finish();
        };
        const pointerEnd = (event: PointerEvent) => {
            if (event.pointerType !== 'touch' || !gesture) return;
            clearTimeout(pointerRelease);
            // Touchend normally follows pointerup. Use this only if it never arrives.
            const active = gesture;
            pointerRelease = window.setTimeout(() => {
                if (gesture !== active) return;
                update(event.clientX);
                finish();
            }, 0);
        };
        const pointerCancel = (event: PointerEvent) => { if (event.pointerType === 'touch') cancel(); };
        const pointerStart = (event: PointerEvent) => { if (event.pointerType !== 'touch') { suppressClickUntil = 0; cancel(); } };
        const visibility = () => { if (document.hidden) interrupt(); };
        const click = (event: MouseEvent) => {
            if (event.detail && performance.now() < suppressClickUntil) {
                suppressClickUntil = 0;
                event.preventDefault(); event.stopImmediatePropagation();
            }
        };
        // Capture survives transformed/inert layers, portals, and releases outside the shell.
        window.addEventListener('touchstart', start, {passive: true, capture: true});
        window.addEventListener('touchmove', move, {passive: false, capture: true});
        window.addEventListener('touchend', end, {passive: false, capture: true});
        window.addEventListener('touchcancel', cancel, {passive: true, capture: true});
        window.addEventListener('pointerup', pointerEnd, true);
        window.addEventListener('pointercancel', pointerCancel, true);
        window.addEventListener('pointerdown', pointerStart, true);
        window.addEventListener('click', click, true);
        window.addEventListener('blur', interrupt);
        window.addEventListener('pagehide', interrupt);
        window.addEventListener('resize', interrupt);
        document.addEventListener('visibilitychange', visibility);
        return () => {
            clearTimeout(pointerRelease);
            window.removeEventListener('touchstart', start, true);
            window.removeEventListener('touchmove', move, true);
            window.removeEventListener('touchend', end, true);
            window.removeEventListener('touchcancel', cancel, true);
            window.removeEventListener('pointerup', pointerEnd, true);
            window.removeEventListener('pointercancel', pointerCancel, true);
            window.removeEventListener('pointerdown', pointerStart, true);
            window.removeEventListener('click', click, true);
            window.removeEventListener('blur', interrupt);
            window.removeEventListener('pagehide', interrupt);
            window.removeEventListener('resize', interrupt);
            document.removeEventListener('visibilitychange', visibility);
        };
    }, [surface]);
}
