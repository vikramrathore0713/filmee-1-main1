// Match Full Review's scroll-versus-tap tolerance.
export const PRESS_MOVE_TOLERANCE = 8;

const selector = '[data-poster-pressable]';
const controls = 'button, a, input, textarea, select, [role="button"], [contenteditable="true"]';

/** Visual feedback only: native clicks and existing carousel/navigation handlers still own activation. */
export function installPosterPressFeedback(doc: Document) {
    const win = doc.defaultView!;
    let gesture: { element: HTMLElement; id: number; x: number; y: number; cancelled: boolean; ended: boolean; bounds: DOMRect } | null = null;
    let releaseFrame: number | null = null;
    const clearVisual = () => gesture?.element.removeAttribute('data-poster-pressed');
    const reset = () => {
        if (releaseFrame !== null) win.cancelAnimationFrame(releaseFrame);
        releaseFrame = null;
        clearVisual();
        gesture = null;
    };
    const cancel = () => {
        clearVisual();
        if (gesture) gesture.cancelled = true;
    };
    const surface = (target: EventTarget | null) => {
        if (!(target instanceof win.Element)) return null;
        const element = target.closest<HTMLElement>(selector);
        if (!element || element.matches(':disabled, [aria-disabled="true"]')) return null;
        const control = target.closest(controls);
        return control && control !== element ? null : element;
    };
    const down = (event: PointerEvent) => {
        reset();
        if (event.button !== 0 || event.isPrimary === false) return;
        const element = surface(event.target);
        if (!element) return;
        gesture = { element, id: event.pointerId, x: event.clientX, y: event.clientY, cancelled: false, ended: false, bounds: element.getBoundingClientRect() };
        // Touch already has implicit capture. Keep desktop edge taps on the same
        // button as it shrinks; carousel drag handlers may still transfer capture.
        if (event.pointerType !== 'touch') {
            try { element.setPointerCapture?.(event.pointerId); } catch { /* Synthetic/non-active pointer. */ }
        }
        // Direct DOM acknowledgement avoids waiting for a React render or navigation.
        element.setAttribute('data-poster-pressed', 'true');
    };
    const move = (event: PointerEvent) => {
        if (gesture && !gesture.ended && event.pointerId === gesture.id &&
            Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > PRESS_MOVE_TOLERANCE) cancel();
    };
    const release = () => {
        if (!gesture) return;
        if (releaseFrame !== null) win.cancelAnimationFrame(releaseFrame);
        releaseFrame = win.requestAnimationFrame(() => {
            clearVisual();
            releaseFrame = null;
        });
    };
    const up = (event: PointerEvent) => {
        if (gesture?.id === event.pointerId) { gesture.ended = true; release(); }
    };
    const pointerCancel = (event: PointerEvent) => { if (gesture?.id === event.pointerId) cancel(); };
    const leave = (event: PointerEvent) => {
        if (gesture && !gesture.ended && event.pointerId === gesture.id && event.target instanceof win.Node &&
            gesture.element.contains(event.target) &&
            (!(event.relatedTarget instanceof win.Node) || !gesture.element.contains(event.relatedTarget)) &&
            // Scaling must not cancel a stationary press near the original edge.
            (event.clientX < gesture.bounds.left || event.clientX > gesture.bounds.right ||
             event.clientY < gesture.bounds.top || event.clientY > gesture.bounds.bottom)) cancel();
    };
    const click = (event: MouseEvent) => {
        const element = surface(event.target);
        // Browsers already cancel touch-scroll clicks; also reject desktop drag-release clicks.
        if (event.detail > 0 && element && gesture?.element === element && gesture.cancelled) {
            event.preventDefault();
            event.stopPropagation();
        }
        release();
    };
    const keyDown = (event: KeyboardEvent) => {
        if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
        const element = surface(event.target);
        if (!element) return;
        reset();
        gesture = { element, id: -1, x: 0, y: 0, cancelled: false, ended: false, bounds: element.getBoundingClientRect() };
        element.setAttribute('data-poster-pressed', 'true');
    };
    const keyUp = (event: KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') release(); };
    doc.addEventListener('pointerdown', down, true);
    doc.addEventListener('pointermove', move, { capture: true, passive: true });
    doc.addEventListener('pointerup', up, true);
    doc.addEventListener('pointercancel', pointerCancel, true);
    doc.addEventListener('pointerout', leave, true);
    doc.addEventListener('scroll', cancel, { capture: true, passive: true });
    doc.addEventListener('click', click, true);
    doc.addEventListener('keydown', keyDown, true);
    doc.addEventListener('keyup', keyUp, true);
    doc.addEventListener('contextmenu', cancel, true);
    doc.addEventListener('visibilitychange', reset);
    win.addEventListener('blur', reset);
    return () => {
        reset();
        doc.removeEventListener('pointerdown', down, true);
        doc.removeEventListener('pointermove', move, true);
        doc.removeEventListener('pointerup', up, true);
        doc.removeEventListener('pointercancel', pointerCancel, true);
        doc.removeEventListener('pointerout', leave, true);
        doc.removeEventListener('scroll', cancel, true);
        doc.removeEventListener('click', click, true);
        doc.removeEventListener('keydown', keyDown, true);
        doc.removeEventListener('keyup', keyUp, true);
        doc.removeEventListener('contextmenu', cancel, true);
        doc.removeEventListener('visibilitychange', reset);
        win.removeEventListener('blur', reset);
    };
}
