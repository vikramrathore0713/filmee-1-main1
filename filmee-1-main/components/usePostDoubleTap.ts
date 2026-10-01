import { useEffect, useRef, type MouseEvent } from 'react';

const DOUBLE_TAP_WINDOW = 300;

/** Keep single-tap navigation, but reserve a short window for double-tap liking. */
export function usePostDoubleTap(onDoubleTap: (event: MouseEvent<HTMLElement>) => void) {
    const pending = useRef<{ timer: number; x: number; y: number } | null>(null);

    const cancelPendingTap = () => {
        if (pending.current) window.clearTimeout(pending.current.timer);
        pending.current = null;
    };

    useEffect(() => cancelPendingTap, []);

    const handleTap = (event: MouseEvent<HTMLElement>, onSingleTap: () => void) => {
        // Keyboard and assistive-technology activation remains immediate.
        if (event.detail === 0) {
            cancelPendingTap();
            onSingleTap();
            return;
        }

        const previous = pending.current;
        if (previous && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 48) {
            cancelPendingTap();
            onDoubleTap(event);
            return;
        }

        cancelPendingTap();
        pending.current = {
            x: event.clientX,
            y: event.clientY,
            timer: window.setTimeout(() => {
                pending.current = null;
                onSingleTap();
            }, DOUBLE_TAP_WINDOW),
        };
    };

    return { handleTap, cancelPendingTap };
}
