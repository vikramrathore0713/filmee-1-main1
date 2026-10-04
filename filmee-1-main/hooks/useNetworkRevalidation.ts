import { useEffect, useRef } from 'react';
import { useRouteVisible, useRouteVisibleRef } from '../components/RouteVisibility';

/** Retry a page's existing reads without recreating its DOM, state or drafts. */
export function useNetworkRevalidation(revalidate: () => void | (() => void)) {
    const visible = useRouteVisible();
    const visibleRef = useRouteVisibleRef();
    const latest = useRef(revalidate);
    latest.current = revalidate;
    const pending = useRef(false);
    const cleanup = useRef<(() => void) | undefined>(undefined);
    const run = () => {
        pending.current = false;
        cleanup.current?.();
        cleanup.current = latest.current() || undefined;
    };

    useEffect(() => {
        const restored = () => {
            pending.current = true;
            if (visibleRef.current) run();
        };
        window.addEventListener('filmee:network-restored', restored);
        return () => {
            window.removeEventListener('filmee:network-restored', restored);
            cleanup.current?.();
        };
    }, []);

    // A retained hidden page refreshes when next visited, with its last loaded
    // content still visible during the request.
    useEffect(() => { if (visible && pending.current) run(); }, [visible]);
}
