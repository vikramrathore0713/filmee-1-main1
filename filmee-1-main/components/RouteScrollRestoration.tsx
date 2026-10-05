import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { getDocumentScrollPosition, isDocumentScrollLocked } from './ui';
import { recordScrollDiagnostic } from '../utils/scrollDiagnostics';

const entryPositions = new Map<string, number>();
const pagePositions = new Map<string, number>();
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

interface ActivePage {
    entry: string;
    page: string;
    position: number;
}

function scrollInstantly(top: number) {
    const root = document.documentElement;
    const previousBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo({ top, left: 0, behavior: 'auto' });
    root.style.scrollBehavior = previousBehavior;
}

/** Remember both history entries (Back/Forward) and pages (primary navigation). */
export function RouteScrollRestoration({ scope = 'guest' }: { scope?: string }) {
    const location = useLocation();
    const navigationType = useNavigationType();
    const entry = `${scope}:${location.key}`;
    const page = `${scope}:${location.pathname}${location.search}${location.hash}`;
    const activePage = useRef<ActivePage | null>(null);
    const restoring = useRef(false);

    useEffect(() => {
        const previous = window.history.scrollRestoration;
        window.history.scrollRestoration = 'manual';
        return () => { window.history.scrollRestoration = previous; };
    }, []);

    useEffect(() => {
        const capture = () => {
            const active = activePage.current;
            if (!active || restoring.current || isDocumentScrollLocked()) return;
            active.position = getDocumentScrollPosition();
            entryPositions.set(active.entry, active.position);
            pagePositions.set(active.page, active.position);
        };
        window.addEventListener('scroll', capture, { passive: true });
        return () => window.removeEventListener('scroll', capture);
    }, []);

    useLayoutEffect(() => {
        const previous = activePage.current;
        // Only the router entry or URL starts a restoration. Modal sentinels
        // retain both, so their POP events never rerun this effect.
        if (previous) {
            entryPositions.set(previous.entry, previous.position);
            pagePositions.set(previous.page, previous.position);
        }

        // A new history key alone is not a page change. Legacy duplicate tab
        // entries, state-only replacements and modal history must not rewind
        // the still-mounted page to an older entry's scroll position.
        if (previous?.page === page) {
            const position = isDocumentScrollLocked() ? previous.position : getDocumentScrollPosition();
            activePage.current = { entry, page, position };
            entryPositions.set(entry, position);
            pagePositions.set(page, position);
            restoring.current = false;
            recordScrollDiagnostic('ROUTE_HISTORY_SAME_PAGE', { entry, page, position, previous, navigationType });
            return;
        }

        const target = (navigationType === 'POP' ? entryPositions.get(entry) : undefined)
            ?? pagePositions.get(page) ?? 0;
        recordScrollDiagnostic('ROUTE_RESTORE_EFFECT', { entry, page, target, previous, navigationType, locked: isDocumentScrollLocked() });
        activePage.current = { entry, page, position: target };
        restoring.current = target > 0;
        let frame = 0;
        let observer: ResizeObserver | undefined;
        let timeout = 0;
        let disposed = false;

        const stop = () => {
            restoring.current = false;
            disposed = true;
            window.cancelAnimationFrame(frame);
            window.clearTimeout(timeout);
            observer?.disconnect();
            window.removeEventListener('resize', schedule);
            window.removeEventListener('wheel', cancelOnIntent);
            window.removeEventListener('touchmove', cancelOnIntent);
            window.removeEventListener('keydown', cancelOnKey);
        };
        const attempt = () => {
            if (disposed || isDocumentScrollLocked()) return;
            scrollInstantly(target);
            if (Math.abs(window.scrollY - target) <= 1) stop();
        };
        function schedule() {
            if (disposed) return;
            window.cancelAnimationFrame(frame);
            frame = window.requestAnimationFrame(attempt);
        }
        function cancelOnIntent() {
            if (isDocumentScrollLocked()) return;
            stop();
            rememberVisiblePosition();
        }
        function rememberVisiblePosition() {
            const active = activePage.current;
            if (!active || isDocumentScrollLocked()) return;
            active.position = getDocumentScrollPosition();
            entryPositions.set(active.entry, active.position);
            pagePositions.set(active.page, active.position);
        }
        function cancelOnKey(event: KeyboardEvent) {
            if (SCROLL_KEYS.has(event.key) && !(event.target instanceof Element
                && event.target.closest('input, textarea, [contenteditable="true"]'))) cancelOnIntent();
        }

        if (target > 0) {
            // Suspense, cached feeds and remote details often render a short
            // placeholder first. Retry when content grows instead of saving the
            // browser's clamped position as the user's last place.
            if (typeof ResizeObserver !== 'undefined') {
                observer = new ResizeObserver(schedule);
                observer.observe(document.getElementById('main-content') ?? document.body);
            }
            window.addEventListener('resize', schedule);
            window.addEventListener('wheel', cancelOnIntent, { passive: true });
            window.addEventListener('touchmove', cancelOnIntent, { passive: true });
            window.addEventListener('keydown', cancelOnKey);
            timeout = window.setTimeout(() => { stop(); rememberVisiblePosition(); }, 15_000);
        }
        attempt();
        if (target === 0) stop();
        // A new page still begins at the top; an existing page resumes where it
        // was left, regardless of whether it was reached by Back or a nav tab.
        return stop;
    }, [entry, page]);

    return null;
}
