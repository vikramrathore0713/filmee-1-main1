import { useEffect, useRef, type PointerEvent, type RefObject } from 'react';
import '../src/styles/review-card-press.css';

/** Pointer-down feedback without taking ownership of scrolling or child controls. */
export function useReviewCardPress(ref: RefObject<HTMLElement | null>, enabled: boolean) {
    const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
    const releaseFrame = useRef<number | null>(null);
    const release = () => {
        if (releaseFrame.current !== null) cancelAnimationFrame(releaseFrame.current);
        releaseFrame.current = null;
        pointer.current = null;
        ref.current?.removeAttribute('data-review-pressed');
    };
    useEffect(() => release, [enabled]);

    return {
        'data-review-pressable': enabled || undefined,
        onPointerDownCapture: (event: PointerEvent<HTMLElement>) => {
            if (!enabled || event.button !== 0 || event.isPrimary === false) return;
            if ((event.target as Element).closest('button, a, input, textarea, select, video, [role="button"], [role="menu"], [contenteditable="true"]')) return;
            release();
            pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            event.currentTarget.setAttribute('data-review-pressed', 'true');
        },
        onPointerMove: (event: PointerEvent<HTMLElement>) => {
            const start = pointer.current;
            if (start && (event.pointerId !== start.id || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8)) release();
        },
        onPointerUp: () => {
            // The confirmed click navigates in this same event turn. Release
            // overlaps the push; it never delays the navigation transaction.
            if (pointer.current) releaseFrame.current = requestAnimationFrame(release);
        },
        onPointerCancel: release,
        onPointerLeave: release,
        onClickCapture: release,
    };
}
