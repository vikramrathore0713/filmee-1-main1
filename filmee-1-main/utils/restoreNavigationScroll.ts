import { recordScrollDiagnostic } from './scrollDiagnostics';

interface ScrollRestoreOptions {
    /** A native Back gesture can finish its viewport cleanup after any fixed timer. */
    untilInteraction?: boolean;
}

/** Browser gesture/focus cleanup may restore its own scroll after React's POP. */
export function restoreNavigationScroll(top: number, { untilInteraction = false }: ScrollRestoreOptions = {}) {
    recordScrollDiagnostic('RESTORE_GUARD_START', () => ({ top, untilInteraction, stack: new Error().stack }));
    const url = window.location.href;
    const key = window.history.state?.key;
    let cancelled = false;
    let timeout = 0;
    let frame = 0;
    let nextFrame = 0;
    const cancel = () => {
        if (cancelled) return;
        recordScrollDiagnostic('RESTORE_GUARD_STOP', () => ({ top, stack: new Error().stack }));
        cancelled = true;
        clearTimeout(timeout);
        cancelAnimationFrame(frame);
        cancelAnimationFrame(nextFrame);
        window.removeEventListener('wheel', cancel);
        window.removeEventListener('touchstart', start);
        window.removeEventListener('touchmove', move);
        window.removeEventListener('keydown', keydown);
        window.removeEventListener('scroll', restore, untilInteraction);
        window.removeEventListener('pointerdown', pointerdown);
        window.removeEventListener('click', cancel);
        window.removeEventListener('popstate', cancel);
        window.removeEventListener('pagehide', cancel);
    };
    const restore = () => {
        if (cancelled) return;
        if (url !== window.location.href || key !== window.history.state?.key) { cancel(); return; }
        if (Math.abs(window.scrollY - top) <= 1) return;
        recordScrollDiagnostic('RESTORE_GUARD_SCROLL', { top });
        window.scrollTo({ top, left: 0, behavior: 'instant' });
    };
    // A new vertical scroll wins over restoration. Finishing a horizontal Back
    // gesture is not a request to move the feed.
    let touch: { x: number; y: number } | undefined;
    const start = (event: TouchEvent) => {
        touch = event.touches[0] && { x: event.touches[0].clientX, y: event.touches[0].clientY };
    };
    const move = (event: TouchEvent) => {
        const point = event.touches[0];
        if (touch && point && Math.abs(point.clientY - touch.y) > Math.abs(point.clientX - touch.x)) cancel();
    };
    const keydown = (event: KeyboardEvent) => {
        const editable = event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"]');
        if (!event.defaultPrevented && ((untilInteraction && event.key === 'Tab')
            || (!editable && ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)))) cancel();
    };
    // Mouse/scrollbar intent and a newly committed tap may intentionally move
    // the feed. Touch-down alone can still be horizontal; wait for vertical
    // movement or its confirmed click.
    const pointerdown = (event: PointerEvent) => { if (event.pointerType !== 'touch') cancel(); };
    window.addEventListener('wheel', cancel, { passive: true });
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('keydown', keydown);
    // Correct a browser reset before the feed's bubble listeners persist zero
    // as the member's new position.
    window.addEventListener('scroll', restore, { passive: true, capture: untilInteraction });
    if (untilInteraction) {
        window.addEventListener('pointerdown', pointerdown, { passive: true });
        window.addEventListener('click', cancel);
        window.addEventListener('popstate', cancel);
        window.addEventListener('pagehide', cancel);
    }
    restore();
    frame = requestAnimationFrame(() => { nextFrame = requestAnimationFrame(restore); });
    if (!untilInteraction) timeout = window.setTimeout(() => { restore(); cancel(); }, 300);
    return cancel;
}
