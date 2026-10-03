import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { keepTextareaCaretVisible } from '../utils/textareaCaret';

export function useTextareaCaretVisibility(ref: RefObject<HTMLTextAreaElement | null>, text: string) {
    const frame = useRef<number | null>(null);
    const revealRequested = useRef(false);
    const schedule = useCallback(() => {
        if (frame.current !== null) cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
            frame.current = null;
            if (ref.current) keepTextareaCaretVisible(ref.current, revealRequested.current);
            revealRequested.current = false;
        });
    }, [ref]);
    const reveal = useCallback(() => {
        revealRequested.current = true;
        schedule();
    }, [schedule]);
    useLayoutEffect(schedule, [schedule, text]);
    useEffect(() => {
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
        };
    }, [ref, reveal, schedule]);
    return { schedule, reveal };
}
