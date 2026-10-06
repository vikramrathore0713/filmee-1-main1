import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

const DOUBLE_TAP_WINDOW = 650;
const DOUBLE_TAP_RADIUS = 72;
const SCROLL_THRESHOLD = 10;

/** Keep single-tap navigation, but reserve a short window for double-tap liking. */
export function usePostDoubleTap(onDoubleTap: (event: MouseEvent<HTMLElement>) => void) {
    const pending = useRef<{ timer: number; x: number; y: number; scrollX: number; scrollY: number; onSingleTap: () => void } | null>(null);
    const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
    const stopWatchingScroll = useRef<(() => void) | null>(null);

    const cancelPendingTap = () => {
        if (pending.current) window.clearTimeout(pending.current.timer);
        pending.current = null;
        stopWatchingScroll.current?.();
        stopWatchingScroll.current = null;
    };

    useEffect(() => cancelPendingTap, []);

    const watchPendingScroll = () => {
        // Only the tapped card needs scroll cancellation; idle cards do no work.
        const onScroll = () => {
            const current = pending.current;
            if (current && (window.scrollX !== current.scrollX || window.scrollY !== current.scrollY)) cancelPendingTap();
        };
        window.addEventListener('scroll', onScroll, true);
        stopWatchingScroll.current = () => window.removeEventListener('scroll', onScroll, true);
    };

    // The second pointer-down happens before its click. Extend the first tap
    // at that moment so its navigation cannot fire while the finger is still
    // completing a valid double tap.
    const holdPendingTap = (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0 || event.isPrimary === false) {
            cancelPendingTap();
            pointer.current = null;
            return;
        }
        pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        const current = pending.current;
        if (!current) return;
        if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > DOUBLE_TAP_RADIUS) {
            cancelPendingTap();
            return;
        }
        window.clearTimeout(current.timer);
        current.timer = window.setTimeout(() => {
            if (pending.current !== current) return;
            cancelPendingTap();
            current.onSingleTap();
        }, DOUBLE_TAP_WINDOW);
    };

    const movePointer = (event: PointerEvent<HTMLElement>) => {
        const start = pointer.current;
        if (start && (event.pointerId !== start.id || Math.hypot(event.clientX - start.x, event.clientY - start.y) > SCROLL_THRESHOLD)) {
            pointer.current = null;
            cancelPendingTap();
        }
    };

    const releasePointer = () => { pointer.current = null; };

    const cancelPointer = () => {
        releasePointer();
        cancelPendingTap();
    };

    const handleTap = (event: MouseEvent<HTMLElement>, onSingleTap: () => void) => {
        // Keyboard and assistive-technology activation remains immediate.
        if (event.detail === 0) {
            cancelPendingTap();
            onSingleTap();
            return;
        }

        // Touch browsers can report detail=1 for both taps. Match the card's
        // pending tap rather than relying on the browser's dblclick interval.
        const previous = pending.current;
        if (previous && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) <= DOUBLE_TAP_RADIUS) {
            cancelPendingTap();
            onDoubleTap(event);
            return;
        }

        cancelPendingTap();
        watchPendingScroll();
        pending.current = {
            x: event.clientX,
            y: event.clientY,
            scrollX: window.scrollX,
            scrollY: window.scrollY,
            onSingleTap,
            timer: window.setTimeout(() => {
                cancelPendingTap();
                onSingleTap();
            }, DOUBLE_TAP_WINDOW),
        };
    };

    return { handleTap, cancelPendingTap, holdPendingTap, movePointer, releasePointer, cancelPointer };
}
