import { createContext, useCallback, useContext } from 'react';
import { useNavigate, type Location, type NavigationType } from 'react-router-dom';
import type { MotionValue } from 'framer-motion';
import type { Review } from '../types';
import { getReviewPath } from '../utils/reviewLinks';

export interface ReviewNavigationValue {
    active: boolean;
    progress: MotionValue<number>;
    open: (review: Review | string) => void;
    navigationType?: NavigationType;
    previousLocation?: Location;
    nextLocation?: Location;
}

export const ReviewNavigationContext = createContext<ReviewNavigationValue | null>(null);
export const useReviewNavigation = () => useContext(ReviewNavigationContext);

/** Hand the card's complete review to the destination in the navigation transaction. */
export function useOpenReview() {
    const navigation = useReviewNavigation();
    const navigate = useNavigate();
    return useCallback((review: Review | string) => {
        if (navigation) navigation.open(review);
        else navigate(typeof review === 'string' ? `/review/${encodeURIComponent(review)}` : getReviewPath(review), {
            state: typeof review === 'string' ? undefined : { reviewSeed: review },
        });
    }, [navigate, navigation]);
}
