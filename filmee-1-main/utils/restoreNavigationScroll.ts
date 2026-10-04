/** Browser gesture/focus cleanup may restore its own scroll after React's POP. */
export function restoreNavigationScroll(top: number) {
    const url = window.location.href;
    const key = window.history.state?.key;
    let cancelled = false;
    const cancel = () => { cancelled = true; };
    const restore = () => {
        if (cancelled || url !== window.location.href || key !== window.history.state?.key) return;
        if (Math.abs(window.scrollY - top) <= 1) return;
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
        if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) cancel();
    };
    window.addEventListener('wheel', cancel, { passive: true });
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('keydown', keydown);
    window.addEventListener('scroll', restore, { passive: true });
    restore();
    requestAnimationFrame(() => requestAnimationFrame(restore));
    const timeout = window.setTimeout(() => {
        restore();
        window.removeEventListener('wheel', cancel);
        window.removeEventListener('touchstart', start);
        window.removeEventListener('touchmove', move);
        window.removeEventListener('keydown', keydown);
        window.removeEventListener('scroll', restore);
    }, 300);
    return () => {
        cancelled = true;
        clearTimeout(timeout);
        window.removeEventListener('wheel', cancel);
        window.removeEventListener('touchstart', start);
        window.removeEventListener('touchmove', move);
        window.removeEventListener('keydown', keydown);
        window.removeEventListener('scroll', restore);
    };
}
