import { useCallback, useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Button } from './ui';
import { useScrollDiagnosticState } from './ScrollDiagnostics';

interface ActivityFeedLoaderProps {
    onLoadMore: () => void | Promise<void>;
    progressKey: string | number;
    paused?: boolean;
}

/** Load ahead of the viewport, one batch at a time, until the parent reaches the end. */
export function ActivityFeedLoader({ onLoadMore, progressKey, paused = false }: ActivityFeedLoaderProps) {
    const sentinelRef = useRef<HTMLDivElement>(null);
    const callbackRef = useRef(onLoadMore);
    const pausedRef = useRef(paused);
    const pendingRef = useRef(false);
    const mountedRef = useRef(false);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const supportsObserver = typeof IntersectionObserver !== 'undefined';
    useScrollDiagnosticState('FeedLoader', () => ({ progressKey, busy, failed, paused, supportsObserver }));
    callbackRef.current = onLoadMore;
    pausedRef.current = paused;

    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);

    const loadMore = useCallback(async () => {
        if (pendingRef.current || pausedRef.current || !mountedRef.current) return;
        pendingRef.current = true;
        setBusy(true);
        setFailed(false);
        try {
            await callbackRef.current();
        } catch {
            if (mountedRef.current) setFailed(true);
        } finally {
            pendingRef.current = false;
            if (mountedRef.current) setBusy(false);
        }
    }, []);

    useEffect(() => {
        if (!supportsObserver || busy || failed || paused || !sentinelRef.current) return;
        let active = true;
        const observer = new IntersectionObserver(entries => {
            if (active && entries.some(entry => entry.isIntersecting)) void loadMore();
        }, { rootMargin: '800px 0px' });
        observer.observe(sentinelRef.current);
        return () => { active = false; observer.disconnect(); };
        // Re-observe each new boundary, including a short page that still fits
        // inside the viewport. IntersectionObserver otherwise won't fire again.
    }, [supportsObserver, busy, failed, paused, progressKey, loadMore]);

    return (
        <div ref={sentinelRef} data-activity-loader className="flex min-h-14 items-center justify-center gap-3 py-3 text-sm text-muted-foreground">
            {busy ? (
                <span role="status" className="inline-flex items-center gap-2">
                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Loading activity…
                </span>
            ) : paused ? <span role="status">Reconnect to load more activity.</span> : failed ? (
                <>
                    <span role="status">Couldn’t load more activity.</span>
                    <Button variant="outline" size="sm" onClick={() => void loadMore()}>Retry loading activity</Button>
                </>
            ) : !supportsObserver ? (
                <Button variant="outline" onClick={() => void loadMore()}>Load more activity</Button>
            ) : null}
        </div>
    );
}
