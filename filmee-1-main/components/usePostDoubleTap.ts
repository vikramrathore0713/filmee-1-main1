import { useEffect, useRef, type MouseEvent } from 'react';

const DOUBLE_TAP_WINDOW = 420;
const DOUBLE_TAP_RADIUS = 72;

/** Keep single-tap navigation, but reserve a short window for double-tap liking. */
export function usePostDoubleTap(onDoubleTap: (event: MouseEvent<HTMLElement>) => void) {
    const pending = useRef<{ timer: number; x: number; y: number; onSingleTap: () => void } | null>(null);

    const cancelPendingTap = () => {
        if (pending.current) window.clearTimeout(pending.current.timer);
        pending.current = null;
    };

    useEffect(() => cancelPendingTap, []);

    // The second pointer-down happens before its click. Extend the first tap
    // at that moment so its navigation cannot fire while the finger is still
    // completing a valid double tap.
    const holdPendingTap = () => {
        const current = pending.current;
        if (!current) return;
        window.clearTimeout(current.timer);
        current.timer = window.setTimeout(() => {
            if (pending.current !== current) return;
            pending.current = null;
            current.onSingleTap();
        }, DOUBLE_TAP_WINDOW);
    };

    const handleTap = (event: MouseEvent<HTMLElement>, onSingleTap: () => void) => {
        // Keyboard and assistive-technology activation remains immediate.
        if (event.detail === 0) {
            cancelPendingTap();
            onSingleTap();
            return;
        }

        // Browsers mark the second click even when it lands near the edge of
        // our timing window. Prefer that native signal so navigation can
        // never win over a recognized double tap.
        if (event.detail >= 2) {
            cancelPendingTap();
            onDoubleTap(event);
            return;
        }

        const previous = pending.current;
        if (previous && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) <= DOUBLE_TAP_RADIUS) {
            cancelPendingTap();
            onDoubleTap(event);
            return;
        }

        cancelPendingTap();
        pending.current = {
            x: event.clientX,
            y: event.clientY,
            onSingleTap,
            timer: window.setTimeout(() => {
                pending.current = null;
                onSingleTap();
            }, DOUBLE_TAP_WINDOW),
        };
    };

    return { handleTap, cancelPendingTap, holdPendingTap };
}
