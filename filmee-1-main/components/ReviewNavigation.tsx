import { createContext, useCallback, useContext } from 'react';
import { useNavigate, type Location, type NavigationType } from 'react-router-dom';
import type { MotionValue } from 'framer-motion';
import type { Review } from '../types';
import { getReviewPath, getCanonicalReviewId } from '../utils/reviewLinks';
import { seedReviewForOpen, getCachedReview } from '../utils/reviewDetailCache';
import { markReviewStage } from '../utils/reviewOpenPerformance';
import { prepareReviewDetail } from './useReviewPrefetch';

export interface ReviewNavigationValue {
    active: boolean;
    progress: MotionValue<number>;
    open: (review: Review | string) => void;
    navigationType?: NavigationType;
    previousLocation?: Location;
    nextLocation?: Location;
}

export const ReviewOpenContext = createContext<((review: Review | string) => void) | null>(null);

export const ReviewNavigationContext = createContext<ReviewNavigationValue | null>(null);
export const useReviewNavigation = () => useContext(ReviewNavigationContext);

/** Hand the card's complete review to the destination in the navigation transaction. */
export function useOpenReview() {
    const open = useContext(ReviewOpenContext);
    const navigate = useNavigate();
    return useCallback((review: Review | string) => {
        prepareReviewDetail();
        if (typeof review !== 'string') review = seedReviewForOpen(review);
        markReviewStage(typeof review === 'string' ? review : getCanonicalReviewId(review), 'navigationStart');
        if (open) open(review);
        else navigate(typeof review === 'string' ? `/review/${encodeURIComponent(review)}` : getReviewPath(review), {
            state: { reviewSeed: typeof review === 'string' ? getCachedReview(review) : review },
        });
    }, [navigate, open]);
}
