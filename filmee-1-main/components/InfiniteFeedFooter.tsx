import { useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';

interface InfiniteFeedFooterProps {
    hasMore: boolean;
    loading: boolean;
    error: boolean;
    itemCount: number;
    onLoad: () => void;
}

// Start before the last card so the next batch can arrive while someone reads.
const PREFETCH_DISTANCE = 1200;

export function InfiniteFeedFooter({ hasMore, loading, error, itemCount, onLoad }: InfiniteFeedFooterProps) {
    const sentinelRef = useRef<HTMLDivElement>(null);
    const [nearEnd, setNearEnd] = useState(false);

    useEffect(() => {
        const sentinel = sentinelRef.current;
        if (!sentinel || !hasMore) return;

        if (typeof IntersectionObserver !== 'undefined') {
            const observer = new IntersectionObserver(([entry]) => {
                setNearEnd(entry.isIntersecting);
            }, { rootMargin: `${PREFETCH_DISTANCE}px 0px` });
            observer.observe(sentinel);
            return () => observer.disconnect();
        }

        const checkPosition = () => {
            const rect = sentinel.getBoundingClientRect();
            setNearEnd(rect.top <= window.innerHeight + PREFETCH_DISTANCE && rect.bottom >= -PREFETCH_DISTANCE);
        };
        checkPosition();
        window.addEventListener('scroll', checkPosition, { passive: true });
        window.addEventListener('resize', checkPosition);
        return () => {
            window.removeEventListener('scroll', checkPosition);
            window.removeEventListener('resize', checkPosition);
        };
    }, [hasMore, itemCount]);

    useEffect(() => {
        if (!nearEnd || !hasMore || loading || error) return;
        // Appending cards can move the footer away before the observer reports
        // its next entry. Check its current position before starting another page.
        const rect = sentinelRef.current?.getBoundingClientRect();
        if (rect && rect.top <= window.innerHeight + PREFETCH_DISTANCE && rect.bottom >= -PREFETCH_DISTANCE) onLoad();
    }, [nearEnd, hasMore, loading, error, itemCount, onLoad]);

    return (
        <div ref={sentinelRef} className="flex min-h-20 items-center justify-center border-t border-white/10 px-5 py-5">
            {loading ? (
                <div role="status" aria-label="Loading older activity">
                    <LoaderCircle className="h-6 w-6 animate-spin text-[#bba8e6]" aria-hidden="true" />
                    <span className="sr-only">Loading older activity</span>
                </div>
            ) : error ? (
                <div className="text-center text-sm text-[#aaa3ae]">
                    <p>Couldn’t load older posts.</p>
                    <button type="button" onClick={onLoad} className="mt-1 min-h-11 px-4 font-semibold text-[#c8b7ed]">
                        Retry
                    </button>
                </div>
            ) : !hasMore && itemCount > 0 ? (
                <p className="text-sm text-[#aaa3ae]">You’ve reached the first post.</p>
            ) : null}
        </div>
    );
}
