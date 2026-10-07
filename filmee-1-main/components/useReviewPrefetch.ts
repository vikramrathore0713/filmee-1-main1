import { useEffect, useRef, type RefObject } from 'react';
import type { Review } from '../types';
import { primeReview } from '../utils/reviewDetailCache';

let routePreparation: Promise<unknown> | undefined;
export function prepareReviewDetail() {
    // The core shell stays eager, so even the first tap never waits for a chunk.
    // This also warms the route when used by a separately bundled entry/host.
    routePreparation ??= import('../pages/ReviewDetailPage').catch(() => { routePreparation = undefined; });
}
const approaching = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | undefined;

export function useReviewPrefetch(ref: RefObject<HTMLElement | null>, review?: Review) {
    const latest = useRef(review);
    latest.current = review;
    const prepare = () => {
        if (!latest.current) return;
        primeReview(latest.current);
        prepareReviewDetail();
    };
    useEffect(() => {
        const node = ref.current;
        if (!node || !review || typeof IntersectionObserver === 'undefined') return;
        observer ??= new IntersectionObserver(entries => {
            for (const entry of entries) if (entry.isIntersecting) {
                approaching.get(entry.target)?.();
                observer?.unobserve(entry.target);
                approaching.delete(entry.target);
            }
        }, { rootMargin: '160px 0px' });
        approaching.set(node, prepare);
        observer.observe(node);
        return () => { observer?.unobserve(node); approaching.delete(node); };
    }, [review?.id]);
    return prepare;
}
