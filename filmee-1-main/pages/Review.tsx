import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, ArrowLeft, Check, CheckCircle2, Loader2 } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { Logo } from '../components/Logo';
import { ReviewComposerSurface } from '../components/ReviewComposerSurface';
import { Button } from '../components/ui';
import { DEFAULT_AVATAR, mockDb } from '../mockDb';
import { Movie, Review as ReviewType, User } from '../types';
import { draftStore } from '../utils/draftStore';
import { navigateBackOrHome } from '../utils/navigation';

type ReviewDraft = {
    rating: number;
    text: string;
    isSpoiler: boolean;
};

type SubmitState = 'idle' | 'submitting' | 'success' | 'error';

const getDraftKey = (movie: Movie) => `review:${movie.media_type === 'tv' ? 'tv' : 'movie'}:${movie.id}`;

const readDraft = (key: string): ReviewDraft | null => {
    try {
        const parsed = draftStore.read<Partial<ReviewDraft>>(key);
        if (!parsed || typeof parsed.text !== 'string') return null;

        return {
            text: parsed.text.slice(0, 3000),
            rating: typeof parsed.rating === 'number' && parsed.rating >= 1 && parsed.rating <= 4 ? parsed.rating : 0,
            isSpoiler: parsed.isSpoiler === true,
        };
    } catch {
        return null;
    }
};

const removeDraft = (key: string | null) => {
    if (!key) return;
    try {
        draftStore.remove(key);
    } catch {
        // Storage can be unavailable in privacy-restricted browsers.
    }
};

export default function Review() {
    const navigate = useNavigate();
    const location = useLocation();
    const movie = location.state?.movie as Movie | undefined;
    const reviewToEdit = location.state?.reviewToEdit as ReviewType | undefined;
    const prefersReducedMotion = useReducedMotion();
    const draftKey = !reviewToEdit && movie ? getDraftKey(movie) : null;
    const [restoredDraft] = useState<ReviewDraft | null>(() => draftKey ? readDraft(draftKey) : null);

    const [text, setText] = useState(reviewToEdit?.text || restoredDraft?.text || '');
    const [rating, setRating] = useState(reviewToEdit?.rating || restoredDraft?.rating || 0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [currentUser, setCurrentUser] = useState<User | null>(null);
    const [isSpoiler, setIsSpoiler] = useState(reviewToEdit?.isSpoiler || restoredDraft?.isSpoiler || false);
    const [submitState, setSubmitState] = useState<SubmitState>('idle');
    const [errorMessage, setErrorMessage] = useState('');
    const [showDraftRecovered, setShowDraftRecovered] = useState(Boolean(restoredDraft));
    const [showDiscardConfirmation, setShowDiscardConfirmation] = useState(false);
    const submissionLockRef = useRef(false);
    const successTimerRef = useRef<number | null>(null);

    const isDirty = reviewToEdit
        ? text !== (reviewToEdit.text || '')
            || rating !== (reviewToEdit.rating || 0)
            || isSpoiler !== Boolean(reviewToEdit.isSpoiler)
        : Boolean(text || rating || isSpoiler);

    useLayoutEffect(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }, []);

    useEffect(() => {
        if (!movie && !reviewToEdit) {
            navigate('/home');
            return;
        }

        const fetchUser = async () => {
            try {
                const user = await mockDb.getMe();
                setCurrentUser(user);
            } catch (error) {
                console.error('Failed to fetch user', error);
            }
        };
        fetchUser();
    }, [movie, reviewToEdit, navigate]);

    useEffect(() => {
        if (!draftKey || submitState === 'success') return;

        try {
            if (!text && rating === 0 && !isSpoiler) {
                draftStore.remove(draftKey);
            } else {
                draftStore.write(draftKey, { text, rating, isSpoiler } satisfies ReviewDraft);
            }
        } catch {
            // Draft recovery is an enhancement and must never block reviewing.
        }
    }, [draftKey, isSpoiler, rating, submitState, text]);

    useEffect(() => {
        if (!isDirty || isSubmitting) return;

        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isDirty, isSubmitting]);

    useEffect(() => () => {
        if (successTimerRef.current !== null) window.clearTimeout(successTimerRef.current);
    }, []);

    const clearTransientStatus = () => {
        if (submitState === 'error') {
            setSubmitState('idle');
            setErrorMessage('');
        }
        setShowDraftRecovered(false);
    };

    const handleRatingChange = (nextRating: number) => {
        clearTransientStatus();
        setRating(nextRating);
    };

    const handleTextChange = (nextText: string) => {
        clearTransientStatus();
        setText(nextText);
    };

    const handleSpoilerChange = (nextIsSpoiler: boolean) => {
        clearTransientStatus();
        setIsSpoiler(nextIsSpoiler);
    };

    const handleRequestClose = () => {
        if (isSubmitting) return;
        if (isDirty) {
            setShowDiscardConfirmation(true);
            return;
        }
        navigateBackOrHome(navigate);
    };

    const handleDiscard = () => {
        removeDraft(draftKey);
        navigateBackOrHome(navigate);
    };

    const handleSubmit = async () => {
        if (submissionLockRef.current) return;
        if (rating === 0) {
            setSubmitState('error');
            setErrorMessage('Choose the verdict that best matches your experience.');
            return;
        }
        if (!text.trim()) {
            setSubmitState('error');
            setErrorMessage('Add a few words about what stayed with you.');
            return;
        }

        submissionLockRef.current = true;
        setIsSubmitting(true);
        setSubmitState('submitting');
        setErrorMessage('');
        setShowDraftRecovered(false);
        try {
            if (reviewToEdit) {
                await mockDb.updateReview(
                    reviewToEdit.id,
                    text,
                    rating,
                    movie?.backdrop || reviewToEdit.movieBackdrop || '',
                    movie?.media_type === 'tv' || reviewToEdit.mediaType === 'tv' ? 'tv' : 'movie',
                    isSpoiler,
                );
            } else if (movie) {
                await mockDb.addReview({
                    movieId: movie.id,
                    movieTitle: movie.title,
                    moviePoster: movie.poster || '',
                    movieBackdrop: movie.backdrop || '',
                    movieYear: movie.year,
                    mediaType: movie.media_type === 'tv' ? 'tv' : 'movie',
                    rating,
                    text,
                    userId: '',
                    userDisplayName: '',
                    userUsername: '',
                    isSpoiler,
                });
            }
        } catch (error) {
            console.error('Failed to post review', error);
            submissionLockRef.current = false;
            setIsSubmitting(false);
            setSubmitState('error');
            setErrorMessage('Your review could not be saved. Your draft is safe—please try again.');
            return;
        }

        removeDraft(draftKey);
        setSubmitState('success');
        await new Promise<void>((resolve) => {
            successTimerRef.current = window.setTimeout(resolve, prefersReducedMotion ? 450 : 750);
        });
        navigateBackOrHome(navigate);
    };

    const displayMovie = reviewToEdit
        ? {
            title: reviewToEdit.movieTitle,
            year: reviewToEdit.movieYear,
            poster: reviewToEdit.moviePoster,
            backdrop: reviewToEdit.movieBackdrop || movie?.backdrop,
        }
        : movie
            ? {
                title: movie.title,
                year: movie.year,
                poster: movie.poster,
                backdrop: movie.backdrop,
            }
            : null;

    if (!displayMovie) return null;

    const avatarSrc = currentUser?.profileImageUrl || reviewToEdit?.userAvatar || DEFAULT_AVATAR;
    const canSubmit = rating > 0 && Boolean(text.trim()) && !isSubmitting;
    const actionLabel = submitState === 'success'
        ? (reviewToEdit ? 'Changes saved' : 'Review posted')
        : submitState === 'submitting'
            ? (reviewToEdit ? 'Updating…' : 'Posting…')
            : rating === 0
                ? 'Choose a verdict'
                : !text.trim()
                    ? 'Add your take'
                    : reviewToEdit ? 'Update review' : 'Post review';
    const statusNotice = submitState === 'error'
        ? { tone: 'error' as const, message: errorMessage }
        : submitState === 'success'
            ? { tone: 'success' as const, message: reviewToEdit ? 'Your changes are saved.' : 'Your review is live.' }
            : showDraftRecovered
                ? { tone: 'recovered' as const, message: 'Your session draft was recovered.' }
                : null;

    return (
        <div className="relative isolate flex h-dvh min-h-[100svh] flex-col overflow-x-clip overflow-y-hidden bg-background text-foreground">
            {displayMovie.backdrop && (
                <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
                    <img src={displayMovie.backdrop} alt="" className="h-[65vh] w-full object-cover opacity-[0.16] blur-[1px] dark:opacity-[0.22]" />
                    <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(8,13,24,0.1)_0%,var(--background)_62%)]" />
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_0%,rgba(34,211,238,0.08),transparent_38%)]" />
                </div>
            )}

            <header className="sticky top-0 z-30 shrink-0 border-b border-border/80 bg-background/80 backdrop-blur-2xl">
                <div className="mx-auto grid min-h-14 w-full max-w-[72rem] grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 sm:min-h-16 sm:gap-3 sm:px-5">
                    <button
                        type="button"
                        onClick={handleRequestClose}
                        disabled={isSubmitting}
                        className="pressable -ml-1 flex min-h-11 w-fit items-center gap-2 rounded-xl px-2.5 text-sm font-bold text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label="Cancel and go back"
                    >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden sm:inline">Cancel</span>
                    </button>

                    <div className="flex items-center justify-center">
                        <h1 className="sr-only">{reviewToEdit ? `Refine your review of ${displayMovie.title}` : `Review ${displayMovie.title}`}</h1>
                        <Logo size="h-8" compact />
                    </div>

                    <Button
                        type="button"
                        onClick={handleSubmit}
                        variant="primary"
                        disabled={!canSubmit}
                        aria-label={actionLabel}
                        className={`h-11 min-w-[8.25rem] justify-self-end rounded-xl px-3 sm:min-w-[9.5rem] sm:px-4 ${submitState === 'success' ? '!bg-emerald-500 !text-slate-950' : ''}`}
                    >
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.span
                                key={actionLabel}
                                initial={prefersReducedMotion ? false : { opacity: 0, y: 5 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -5 }}
                                transition={{ duration: prefersReducedMotion ? 0 : 0.14 }}
                                className="flex items-center justify-center whitespace-nowrap text-xs sm:text-sm"
                            >
                                {submitState === 'submitting' ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                                ) : submitState === 'success' ? (
                                    <CheckCircle2 className="mr-2 h-4 w-4" aria-hidden="true" />
                                ) : (
                                    <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
                                )}
                                {actionLabel}
                            </motion.span>
                        </AnimatePresence>
                    </Button>
                </div>
            </header>

            <main className="relative mx-auto min-h-0 w-full max-w-[72rem] flex-1 overflow-y-auto overscroll-contain px-3 pb-[calc(4.5rem+env(safe-area-inset-bottom))] pt-1.5 sm:px-5 sm:pt-3 lg:pb-6 lg:pt-5">
                <AnimatePresence initial={false}>
                    {statusNotice && (
                        <motion.div
                            initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                            role={statusNotice.tone === 'error' ? 'alert' : 'status'}
                            aria-live={statusNotice.tone === 'error' ? 'assertive' : 'polite'}
                            className={`mb-2 flex min-h-11 items-center gap-2.5 rounded-xl border px-3 py-2 text-sm font-bold shadow-sm sm:mb-3 ${statusNotice.tone === 'error'
                                ? 'border-red-400/35 bg-red-500/10 text-red-200'
                                : statusNotice.tone === 'success'
                                    ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
                                    : 'border-cinema-cyan/30 bg-cinema-cyan/[0.08] text-foreground'
                                }`}
                        >
                            {statusNotice.tone === 'error'
                                ? <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                                : <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
                            <span>{statusNotice.message}</span>
                        </motion.div>
                    )}
                </AnimatePresence>
                <ReviewComposerSurface
                    movie={displayMovie}
                    rating={rating}
                    onRatingChange={handleRatingChange}
                    text={text}
                    onTextChange={handleTextChange}
                    isSpoiler={isSpoiler}
                    onSpoilerChange={handleSpoilerChange}
                    avatarSrc={avatarSrc}
                    displayName={currentUser?.displayName || reviewToEdit?.userDisplayName}
                    username={currentUser?.username || reviewToEdit?.userUsername}
                    disabled={isSubmitting}
                />
            </main>

            <ConfirmationModal
                isOpen={showDiscardConfirmation}
                onClose={() => setShowDiscardConfirmation(false)}
                onConfirm={handleDiscard}
                title={reviewToEdit ? 'Discard your changes?' : 'Discard this draft?'}
                message={reviewToEdit
                    ? 'Your unsaved edits will be lost and the published review will stay unchanged.'
                    : 'Your review draft will be removed from this session.'}
                confirmText="Discard"
                cancelText="Keep writing"
                isDestructive
            />
        </div>
    );
}
