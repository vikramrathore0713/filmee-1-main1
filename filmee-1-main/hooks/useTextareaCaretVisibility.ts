import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { keepTextareaCaretVisible } from '../utils/textareaCaret';

export function useTextareaCaretVisibility(ref: RefObject<HTMLTextAreaElement | null>, text: string, enabled = true) {
    const frame = useRef<number | null>(null);
    const revealRequested = useRef(false);
    const schedule = useCallback(() => {
        if (!enabled) return;
        if (frame.current !== null) cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
            frame.current = null;
            if (ref.current) keepTextareaCaretVisible(ref.current, revealRequested.current);
            revealRequested.current = false;
        });
    }, [enabled, ref]);
    const reveal = useCallback(() => {
        if (!enabled) return;
        revealRequested.current = true;
        schedule();
    }, [enabled, schedule]);
    useLayoutEffect(schedule, [schedule, text]);
    useEffect(() => {
        if (!enabled) return;
        const viewport = window.visualViewport;
        window.addEventListener('resize', reveal);
        viewport?.addEventListener('resize', reveal);
        viewport?.addEventListener('scroll', schedule);
        const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : undefined;
        if (ref.current) observer?.observe(ref.current);
        return () => {
            window.removeEventListener('resize', reveal);
            viewport?.removeEventListener('resize', reveal);
            viewport?.removeEventListener('scroll', schedule);
            observer?.disconnect();
            if (frame.current !== null) cancelAnimationFrame(frame.current);
            frame.current = null;
            revealRequested.current = false;
        };
    }, [enabled, ref, reveal, schedule]);
    return { schedule, reveal };
}
