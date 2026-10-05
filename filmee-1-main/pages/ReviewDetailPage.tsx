import React, { useEffect, useState } from 'react';
import { ArrowLeft, Film, RefreshCw } from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ReviewDetail } from '../components/ReviewDetail';
import { Button } from '../components/ui';
import { mockDb } from '../mockDb';
import type { Review } from '../types';
import { navigateBackOrHome } from '../utils/navigation';
import { getCanonicalReviewId } from '../utils/reviewLinks';
import { getOriginalPostForAction } from '../utils/postOwnership';
import { withDeadline } from '../utils/asyncRequest';
import { useScrollDiagnosticState } from '../components/ScrollDiagnostics';

type LoadState = 'loading' | 'ready' | 'unavailable';

function ReviewPageHeader({ onBack }: { onBack: () => void }) {
    return (
        <header className="sticky top-0 z-20 border-b border-border/60 bg-card/92 backdrop-blur-xl">
            <div className="mx-auto grid min-h-14 w-full max-w-3xl grid-cols-[2.75rem_1fr_2.75rem] items-center px-3 pt-[var(--safe-area-top)] sm:px-5">
                <Button variant="ghost" size="icon" onClick={onBack} aria-label="Go back" className="h-11 w-11 border-transparent bg-transparent shadow-none">
                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                </Button>
                <div className="flex items-center justify-center gap-1.5" role="img" aria-label="Filmee">
                    <img src="/filmee-mark.svg" alt="" width="24" height="24" className="h-6 w-6" />
                    <span className="text-[11px] font-black tracking-[0.18em] text-foreground">FILMEE</span>
                </div>
                <span aria-hidden="true" />
            </div>
        </header>
    );
}

interface ReviewDetailPageProps {
    requestedReviewId?: string;
    initialReview?: Review;
    onBack?: () => void;
}

export default function ReviewDetailPage({ requestedReviewId, initialReview, onBack }: ReviewDetailPageProps = {}) {
    const { reviewId: paramReviewId = '' } = useParams<{ reviewId: string }>();
    const reviewId = requestedReviewId ?? paramReviewId;
    const location = useLocation();
    const candidate = initialReview ?? (location.state?.reviewSeed as Review | undefined);
    const seed = candidate && getCanonicalReviewId(candidate) === reviewId ? candidate : null;
    const navigate = useNavigate();
    const [review, setReview] = useState<Review | null>(seed);
    const [loadState, setLoadState] = useState<LoadState>(seed ? 'ready' : 'loading');
    const [retryKey, setRetryKey] = useState(0);
    useScrollDiagnosticState('ReviewDetailPage', () => ({ reviewId, detailKey: reviewId, loadedReviewId: review?.id,
        seeded: Boolean(seed), loadState, retryKey, routeKey: location.key, routePath: location.pathname }));

    const handleBack = () => {
        if (onBack) { onBack(); return; }
        navigateBackOrHome(navigate, mockDb.currentUser ? '/home' : '/');
    };

    useEffect(() => {
        let cancelled = false;
        const controller = new AbortController();

        if (!reviewId.trim()) {
            setReview(null);
            setLoadState('unavailable');
            return () => {
                cancelled = true;
            };
        }

        // The tapped feed already has the primary review. Secondary reads happen
        // inside ReviewDetail; they must never clear this visible content.
        if (seed) {
            setReview(seed);
            setLoadState('ready');
            return () => { controller.abort(); };
        }

        setLoadState('loading');
        setReview(null);

        void withDeadline(mockDb.getReview(reviewId), { signal: controller.signal, timeoutMs: 12_000 }).then((loadedReview) => {
            if (cancelled) return;
            if (!loadedReview) {
                setLoadState('unavailable');
                return;
            }

            const canonicalId = getCanonicalReviewId(loadedReview);
            if (canonicalId !== reviewId) {
                navigate(`/review/${encodeURIComponent(canonicalId)}`, {
                    replace: true,
                    state: location.state?.reviewNavigation ? {
                        ...location.state,
                        reviewNavigation: { ...location.state.reviewNavigation, review: getOriginalPostForAction(loadedReview) },
                    } : location.state,
                });
                return;
            }

            setReview(loadedReview);
            setLoadState('ready');
        }).catch(() => {
            if (!cancelled) setLoadState('unavailable');
        });

        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [navigate, retryKey, reviewId, seed]);

    useEffect(() => {
        const previousTitle = document.title;
        document.title = review
            ? `${review.userDisplayName} on ${review.movieTitle} · FILMEE`
            : 'Review · FILMEE';
        return () => {
            document.title = previousTitle;
        };
    }, [review]);

    if (loadState === 'ready' && review) {
        return (
            <ReviewDetail
                isOpen
                onClose={handleBack}
                review={review}
                presentation="page"
            />
        );
    }

    return (
        <div className="review-detail-experience min-h-dvh bg-background text-foreground">
            <ReviewPageHeader onBack={handleBack} />
            <main className="mx-auto w-full max-w-3xl px-5 py-12 sm:py-20">
                {loadState === 'loading' ? (
                    <div role="status" aria-live="polite" className="mx-auto max-w-xl animate-pulse motion-reduce:animate-none">
                        <span className="sr-only">Loading review</span>
                        <div className="h-40 rounded-3xl bg-muted/75" />
                        <div className="mt-6 flex items-center gap-3">
                            <div className="h-11 w-11 rounded-full bg-muted" />
                            <div className="space-y-2">
                                <div className="h-3 w-32 rounded-full bg-muted" />
                                <div className="h-2.5 w-44 rounded-full bg-muted/75" />
                            </div>
                        </div>
                        <div className="mt-8 space-y-3">
                            <div className="h-4 w-full rounded-full bg-muted" />
                            <div className="h-4 w-[94%] rounded-full bg-muted" />
                            <div className="h-4 w-[78%] rounded-full bg-muted" />
                        </div>
                    </div>
                ) : (
                    <section className="mx-auto max-w-md text-center" aria-labelledby="review-unavailable-title">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-card text-muted-foreground shadow-sm">
                            <Film className="h-6 w-6" aria-hidden="true" />
                        </div>
                        <h1 id="review-unavailable-title" className="mt-5 text-2xl font-extrabold tracking-[-0.04em]">Review unavailable</h1>
                        <p className="mt-2 text-sm leading-6 text-muted-foreground">This review may have been removed, or the link may no longer be available.</p>
                        <div className="mt-6 flex justify-center gap-2">
                            <Button variant="outline" onClick={handleBack} className="min-h-11 rounded-xl px-4">Go back</Button>
                            <Button onClick={() => setRetryKey((key) => key + 1)} className="min-h-11 gap-2 rounded-xl px-4">
                                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                                Try again
                            </Button>
                        </div>
                    </section>
                )}
            </main>
        </div>
    );
}
