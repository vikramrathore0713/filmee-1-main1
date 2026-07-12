import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { DEFAULT_AVATAR, mockDb, TMDB_BACKDROP_BASE } from '../mockDb';
import { fetchTMDB } from '../services/tmdbService';
import { Movie, Review, User } from '../types';
import { ReviewComposerSurface } from './ReviewComposerSurface';
import { Button, Modal, ModalContent } from './ui';

interface ReviewDialogProps {
    isOpen: boolean;
    onClose: () => void;
    movie: Movie;
    existingReview?: Review;
    onReviewPosted: () => void;
}

export function ReviewDialog({ isOpen, onClose, movie, existingReview, onReviewPosted }: ReviewDialogProps) {
    const [rating, setRating] = useState(0);
    const [text, setText] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [movieBackdrop, setMovieBackdrop] = useState<string>(movie.backdrop || '');
    const [currentMediaType, setCurrentMediaType] = useState<'movie' | 'tv'>(
        existingReview?.mediaType || (movie.media_type === 'tv' ? 'tv' : 'movie'),
    );
    const [isSpoiler, setIsSpoiler] = useState(false);
    const [currentUser, setCurrentUser] = useState<User | null>(null);
    const submissionLockRef = useRef(false);
    const dialogRef = useRef<HTMLDivElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const previouslyFocusedRef = useRef<HTMLElement | null>(null);
    const onCloseRef = useRef(onClose);
    const titleId = useId();
    onCloseRef.current = onClose;

    const handleRequestClose = useCallback(() => {
        if (submissionLockRef.current) return;
        onCloseRef.current();
    }, []);

    useEffect(() => {
        if (!isOpen) return;

        let ignoreAsyncResponse = false;
        const knownMediaType = existingReview?.mediaType || (movie.media_type === 'tv' ? 'tv' : 'movie');
        const suppliedBackdrop = existingReview?.movieBackdrop || movie.backdrop || '';

        submissionLockRef.current = false;
        setIsSubmitting(false);
        setRating(existingReview?.rating || 0);
        setText(existingReview?.text || '');
        setMovieBackdrop(suppliedBackdrop);
        setCurrentMediaType(knownMediaType);
        setIsSpoiler(existingReview?.isSpoiler || false);
        setCurrentUser(null);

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
        existingReview?.text,
        existingReview?.movieBackdrop,
        existingReview?.mediaType,
        existingReview?.isSpoiler,
    ]);

    useEffect(() => {
        if (!isOpen) return;

        previouslyFocusedRef.current = document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;

        const focusFrame = window.requestAnimationFrame(() => {
            closeButtonRef.current?.focus({ preventScroll: true });
        });

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                handleRequestClose();
                return;
            }

            if (event.key !== 'Tab' || !dialogRef.current) return;

            const focusable: HTMLElement[] = [];
            dialogRef.current.querySelectorAll<HTMLElement>(
                'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
            ).forEach((element) => {
                if (element.getClientRects().length > 0) focusable.push(element);
            });

            if (focusable.length === 0) {
                event.preventDefault();
                return;
            }

            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const activeElement = document.activeElement;

            if (event.shiftKey && (activeElement === first || !dialogRef.current.contains(activeElement))) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && (activeElement === last || !dialogRef.current.contains(activeElement))) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', handleKeyDown, true);
        return () => {
            window.cancelAnimationFrame(focusFrame);
            document.removeEventListener('keydown', handleKeyDown, true);
            previouslyFocusedRef.current?.focus({ preventScroll: true });
        };
    }, [isOpen, handleRequestClose]);

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (submissionLockRef.current) return;
        if (rating === 0) {
            alert('Please select a rating');
            return;
        }
        if (!text.trim()) {
            alert('Please write a review');
            return;
        }

        submissionLockRef.current = true;
        setIsSubmitting(true);
        try {
            if (existingReview) {
                await mockDb.updateReview(existingReview.id, text, rating, movieBackdrop, currentMediaType, isSpoiler);
            } else {
                await mockDb.addReview({
                    movieId: movie.id,
                    movieTitle: movie.title,
                    moviePoster: movie.poster || '',
                    movieBackdrop,
                    movieYear: movie.year,
                    mediaType: currentMediaType,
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
            alert('Failed to post review. Please try again.');
            submissionLockRef.current = false;
            setIsSubmitting(false);
            return;
        }

        try {
            onReviewPosted();
        } catch (error) {
            console.error('Review was saved, but the feed could not refresh', error);
        }
        onCloseRef.current();
    };

    const avatarSrc = currentUser?.profileImageUrl || existingReview?.userAvatar || DEFAULT_AVATAR;
    const canSubmit = rating > 0 && Boolean(text.trim()) && !isSubmitting;

    return (
        <Modal isOpen={isOpen} onClose={handleRequestClose} className="flex h-full w-full items-end justify-center sm:items-center sm:p-5" fullScreen>
                <ModalContent className="flex h-[100dvh] max-h-none w-full max-w-none flex-col rounded-none border-x-0 border-b-0 border-cinema-blue/20 bg-card sm:h-auto sm:max-h-[94vh] sm:max-w-3xl sm:rounded-2xl sm:border">
                    <div
                        ref={dialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={titleId}
                        className="flex min-h-0 flex-1 flex-col"
                    >
                    <header className="relative z-10 flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card/90 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] backdrop-blur-2xl sm:px-5 sm:py-3">
                        <div className="min-w-0">
                            <span className="section-eyebrow !text-cinema-cyan">Review studio</span>
                            <h3 id={titleId} className="mt-1 truncate text-lg font-extrabold text-foreground">
                                {existingReview ? 'Refine your review' : 'Share your take'}
                            </h3>
                        </div>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={handleRequestClose}
                            disabled={isSubmitting}
                            ref={closeButtonRef}
                            aria-label="Close review editor"
                            className="pressable h-11 w-11 shrink-0 text-muted-foreground hover:text-foreground"
                        >
                            <X className="h-5 w-5" aria-hidden="true" />
                        </Button>
                    </header>

                    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
                        <div className="min-h-0 flex-1 overflow-y-auto bg-background/45 px-3 py-4 sm:px-5 sm:py-5">
                            <ReviewComposerSurface
                                movie={{
                                    title: movie.title,
                                    year: movie.year,
                                    poster: movie.poster,
                                    backdrop: movieBackdrop,
                                }}
                                rating={rating}
                                onRatingChange={setRating}
                                text={text}
                                onTextChange={setText}
                                isSpoiler={isSpoiler}
                                onSpoilerChange={setIsSpoiler}
                                avatarSrc={avatarSrc}
                                displayName={currentUser?.displayName || existingReview?.userDisplayName}
                                username={currentUser?.username || existingReview?.userUsername}
                                mode="dialog"
                                disabled={isSubmitting}
                            />
                        </div>

                        <div className="z-20 flex shrink-0 items-center justify-between gap-4 border-t border-border bg-card/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-2xl sm:px-5 sm:pb-4">
                            <p className="hidden text-xs font-bold text-muted-foreground sm:block">
                                {rating === 0 ? 'Choose a verdict to continue' : text.trim() ? 'Ready when you are.' : 'Add your perspective to continue'}
                            </p>
                            <Button
                                type="submit"
                                variant="primary"
                                disabled={!canSubmit}
                                className="pressable h-12 w-full rounded-xl px-7 font-extrabold sm:ml-auto sm:w-auto sm:min-w-[10.5rem]"
                            >
                                {isSubmitting ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                                        {existingReview ? 'Updating...' : 'Posting...'}
                                    </>
                                ) : (
                                    <>
                                        <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                                        {existingReview ? 'Update Review' : 'Post Review'}
                                    </>
                                )}
                            </Button>
                        </div>
                    </form>
                    </div>
                </ModalContent>
            </Modal>
    );
}
