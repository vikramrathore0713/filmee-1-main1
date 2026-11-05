import { queueReviewSave } from '../services/reviewSaveQueue';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, Check, CheckCircle2, Loader2, X } from 'lucide-react';
import { DEFAULT_AVATAR, mockDb, TMDB_BACKDROP_BASE } from '../mockDb';
import { fetchTMDB } from '../services/tmdbService';
import { Movie, Review, ReviewRatingMode, User } from '../types';
import { isValidReviewRating } from '../utils/reviewRating';
import { ReviewComposerSurface } from './ReviewComposerSurface';
import { ConfirmationModal } from './ConfirmationModal';
import { Logo } from './Logo';
import { Button, Modal, ModalContent } from './ui';
import { draftStore } from '../utils/draftStore';

type ReviewDraft = {
    rating: number;
    ratingMode?: ReviewRatingMode;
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
            rating: isValidReviewRating(parsed.rating, parsed.ratingMode) ? parsed.rating : 0,
            ratingMode: parsed.ratingMode === 'stars' ? 'stars' : 'reaction',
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

interface ReviewDialogProps {
    isOpen: boolean;
    onClose: () => void;
    movie: Movie;
    existingReview?: Review;
    onReviewPosted: () => void;
}

export function ReviewDialog({ isOpen, onClose, movie, existingReview, onReviewPosted }: ReviewDialogProps) {
    const prefersReducedMotion = useReducedMotion();
    const draftKey = existingReview ? `review-edit:${existingReview.id}` : getDraftKey(movie);
    const [rating, setRating] = useState(0);
    const [ratingMode, setRatingMode] = useState<ReviewRatingMode>('reaction');
    const [text, setText] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [movieBackdrop, setMovieBackdrop] = useState<string>(movie.backdrop || '');
    const [currentMediaType, setCurrentMediaType] = useState<'movie' | 'tv'>(
        existingReview?.mediaType || (movie.media_type === 'tv' ? 'tv' : 'movie'),
    );
    const [isSpoiler, setIsSpoiler] = useState(false);
    const [currentUser, setCurrentUser] = useState<User | null>(null);
    const [submitState, setSubmitState] = useState<SubmitState>('idle');
    const [errorMessage, setErrorMessage] = useState('');
    const [showDraftRecovered, setShowDraftRecovered] = useState(false);
    const [showDiscardConfirmation, setShowDiscardConfirmation] = useState(false);
    const [initializedDraftKey, setInitializedDraftKey] = useState<string | null>(null);
    const submissionLockRef = useRef(false);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    const isDirty = existingReview
        ? text !== (existingReview.text || '')
            || rating !== (existingReview.rating || 0)
            || ratingMode !== (existingReview.ratingMode || 'reaction')
            || isSpoiler !== Boolean(existingReview.isSpoiler)
        : Boolean(text || rating || isSpoiler);

    const handleRequestClose = useCallback(() => {
        if (submissionLockRef.current) return;
        if (isDirty) {
            setShowDiscardConfirmation(true);
            return;
        }
        onCloseRef.current();
    }, [isDirty]);

    useEffect(() => {
        if (!isOpen) return;

        let ignoreAsyncResponse = false;
        const knownMediaType = existingReview?.mediaType || (movie.media_type === 'tv' ? 'tv' : 'movie');
        const suppliedBackdrop = existingReview?.movieBackdrop || movie.backdrop || '';
        const restoredDraft = draftKey ? readDraft(draftKey) : null;

        submissionLockRef.current = false;
        setIsSubmitting(false);
        setSubmitState('idle');
        setErrorMessage('');
        setShowDiscardConfirmation(false);
        setRating(restoredDraft?.rating ?? existingReview?.rating ?? 0);
        setRatingMode(restoredDraft?.ratingMode ?? existingReview?.ratingMode ?? 'reaction');
        setText(restoredDraft?.text ?? existingReview?.text ?? '');
        setMovieBackdrop(suppliedBackdrop);
        setCurrentMediaType(knownMediaType);
        setIsSpoiler(restoredDraft?.isSpoiler ?? existingReview?.isSpoiler ?? false);
        setCurrentUser(null);
        setShowDraftRecovered(Boolean(restoredDraft));
        setInitializedDraftKey(draftKey);

        mockDb.getMe()
            .then((user) => {
                if (!ignoreAsyncResponse) setCurrentUser(user);
            })
            .catch((error) => {
                if (!ignoreAsyncResponse) console.error('Failed to fetch user', error);
            });

        if (!suppliedBackdrop) {
            fetchTMDB(`/${knownMediaType}/${movie.id}`)
                .then((data) => {
                    if (!ignoreAsyncResponse && data.backdrop_path) {
                        setMovieBackdrop(`${TMDB_BACKDROP_BASE}${data.backdrop_path}`);
                    }
                })
                .catch((error) => {
                    if (!ignoreAsyncResponse) console.error('Failed to fetch backdrop', error);
                });
        }

        return () => {
            ignoreAsyncResponse = true;
        };
    }, [
        isOpen,
        movie.id,
        movie.backdrop,
        movie.media_type,
        existingReview?.id,
        existingReview?.rating,
        existingReview?.ratingMode,
        existingReview?.text,
        existingReview?.movieBackdrop,
        existingReview?.mediaType,
        existingReview?.isSpoiler,
        draftKey,
    ]);

    useEffect(() => {
        if (!isOpen || !draftKey || initializedDraftKey !== draftKey || submitState === 'success') return;
        try {
            if ((existingReview && !isDirty) || (!text && rating === 0 && !isSpoiler)) {
                draftStore.remove(draftKey);
            } else {
                draftStore.write(draftKey, { text, rating, ratingMode, isSpoiler } satisfies ReviewDraft);
            }
        } catch {
            // Draft recovery is an enhancement and must never block reviewing.
        }
    }, [draftKey, initializedDraftKey, isOpen, isSpoiler, rating, ratingMode, submitState, text, isDirty, existingReview]);

    const clearTransientStatus = () => {
        if (submitState === 'error') {
            setSubmitState('idle');
            setErrorMessage('');
        }
        setShowDraftRecovered(false);
    };

    const handleRatingChange = (nextRating: number, mode: ReviewRatingMode = 'reaction') => {
        clearTransientStatus();
        setRating(nextRating);
        setRatingMode(mode);
    };

    const handleTextChange = (nextText: string) => {
        clearTransientStatus();
        setText(nextText);
    };

    const handleSpoilerChange = (nextIsSpoiler: boolean) => {
        clearTransientStatus();
        setIsSpoiler(nextIsSpoiler);
    };

    const handleDiscard = () => {
        removeDraft(draftKey);
        setInitializedDraftKey(null);
        onCloseRef.current();
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (submissionLockRef.current) return;
        if (!isValidReviewRating(rating, ratingMode)) {
            setSubmitState('error');
            setErrorMessage('Choose a Filmee reaction or star rating.');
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
            if (existingReview) {
                await queueReviewSave(onQueued => mockDb.updateReview(existingReview.id, text, rating, movieBackdrop, currentMediaType, isSpoiler, ratingMode,
                    { existingReview, onQueued }), { movieId: movie.id, mediaType: currentMediaType, isEdit: true, onCommitted: onReviewPosted });
            } else {
                await queueReviewSave(onQueued => mockDb.addReview({
                    movieId: movie.id,
                    movieTitle: movie.title,
                    moviePoster: movie.poster || '',
                    movieBackdrop,
                    movieYear: movie.year,
                    mediaType: currentMediaType,
                    rating,
                    ratingMode,
                    text,
                    userId: '',
                    userDisplayName: '',
                    userUsername: '',
                    isSpoiler,
                }, { onQueued }), { movieId: movie.id, mediaType: currentMediaType, isEdit: false, onCommitted: onReviewPosted });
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
        onCloseRef.current();
    };

    const avatarSrc = currentUser?.profileImageUrl || existingReview?.userAvatar || DEFAULT_AVATAR;
    const canSubmit = isValidReviewRating(rating, ratingMode) && Boolean(text.trim()) && !isSubmitting;
    const actionLabel = submitState === 'success'
        ? (existingReview ? 'Changes saved' : 'Review posted')
        : submitState === 'submitting'
            ? (existingReview ? 'Updating…' : 'Posting…')
            : rating === 0
                ? 'Choose a rating'
                : !text.trim()
                    ? 'Add your take'
                    : existingReview ? 'Update review' : 'Post review';
    const statusNotice = submitState === 'error'
        ? { tone: 'error' as const, message: errorMessage }
        : submitState === 'success'
            ? { tone: 'success' as const, message: existingReview ? 'Your changes are saved.' : 'Your review is live.' }
            : showDraftRecovered
                ? { tone: 'recovered' as const, message: 'Your session draft was recovered.' }
                : null;

    return (
        <>
            <Modal
            isOpen={isOpen}
            onClose={handleRequestClose}
            ariaLabel={existingReview ? 'Refine your review' : `Review ${movie.title}`}
            className="flex h-full w-full items-end justify-center sm:items-center sm:p-5"
            fullScreen
        >
                <ModalContent className="flex h-[100dvh] max-h-none w-full max-w-none flex-col rounded-none border-x-0 border-b-0 border-cinema-blue/20 bg-card sm:h-auto sm:max-h-[94vh] sm:max-w-3xl sm:rounded-2xl sm:border">
                    <div className="flex min-h-0 flex-1 flex-col">
                    <header className="relative z-10 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border bg-card/90 px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur-2xl sm:px-5 sm:py-3">
                        <div aria-hidden="true" />
                        <div className="flex items-center justify-center">
                            <h3 className="sr-only">{existingReview ? `Refine your review of ${movie.title}` : `Review ${movie.title}`}</h3>
                            <Logo size="h-8" compact />
                        </div>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={handleRequestClose}
                            disabled={isSubmitting}
                            aria-label="Close review editor"
                            className="pressable h-11 w-11 shrink-0 justify-self-end text-muted-foreground hover:text-foreground"
                        >
                            <X className="h-5 w-5" aria-hidden="true" />
                        </Button>
                    </header>

                    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background/45 px-2 py-2 sm:px-5 sm:py-5">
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
                                movie={{
                                    title: movie.title,
                                    year: movie.year,
                                    poster: movie.poster,
                                    backdrop: movieBackdrop,
                                }}
                                rating={rating}
                                ratingMode={ratingMode}
                                onRatingChange={handleRatingChange}
                                text={text}
                                onTextChange={handleTextChange}
                                isSpoiler={isSpoiler}
                                onSpoilerChange={handleSpoilerChange}
                                avatarSrc={avatarSrc}
                                displayName={currentUser?.displayName || existingReview?.userDisplayName}
                                username={currentUser?.username || existingReview?.userUsername}
                                mode="dialog"
                                disabled={isSubmitting}
                            />
                        </div>

                        <div className="z-20 flex shrink-0 items-center justify-between gap-4 border-t border-border bg-card/95 px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 backdrop-blur-2xl sm:px-5 sm:pb-4 sm:pt-3">
                            <p className="hidden text-xs font-bold text-muted-foreground sm:block">
                                {rating === 0 ? 'Choose a rating to continue' : text.trim() ? 'Ready when you are.' : 'Add your perspective to continue'}
                            </p>
                            <Button
                                type="submit"
                                variant="primary"
                                disabled={!canSubmit}
                                aria-label={actionLabel}
                                className={`pressable h-11 w-full rounded-xl px-7 font-extrabold sm:ml-auto sm:h-12 sm:w-auto sm:min-w-[10.5rem] ${submitState === 'success' ? '!bg-emerald-500 !text-slate-950' : ''}`}
                            >
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.span
                                        key={actionLabel}
                                        initial={prefersReducedMotion ? false : { opacity: 0, y: 5 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={prefersReducedMotion ? undefined : { opacity: 0, y: -5 }}
                                        transition={{ duration: prefersReducedMotion ? 0 : 0.14 }}
                                        className="flex items-center justify-center whitespace-nowrap"
                                    >
                                        {submitState === 'submitting' ? (
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                                        ) : submitState === 'success' ? (
                                            <CheckCircle2 className="mr-2 h-4 w-4" aria-hidden="true" />
                                        ) : (
                                            <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                                        )}
                                        {actionLabel}
                                    </motion.span>
                                </AnimatePresence>
                            </Button>
                        </div>
                    </form>
                    </div>
                </ModalContent>
            </Modal>
            <ConfirmationModal
                isOpen={showDiscardConfirmation}
                onClose={() => setShowDiscardConfirmation(false)}
                onConfirm={handleDiscard}
                title={existingReview ? 'Discard your changes?' : 'Discard this draft?'}
                message={existingReview
                    ? 'Your unsaved edits will be lost and the published review will stay unchanged.'
                    : 'Your review draft will be removed from this session.'}
                confirmText="Discard"
                cancelText="Keep writing"
                isDestructive
            />
        </>
    );
}
