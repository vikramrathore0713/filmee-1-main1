import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Loader2 } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ReviewComposerSurface } from '../components/ReviewComposerSurface';
import { Button } from '../components/ui';
import { DEFAULT_AVATAR, mockDb } from '../mockDb';
import { Movie, Review as ReviewType, User } from '../types';

export default function Review() {
    const navigate = useNavigate();
    const location = useLocation();
    const movie = location.state?.movie as Movie | undefined;
    const reviewToEdit = location.state?.reviewToEdit as ReviewType | undefined;

    const [text, setText] = useState(reviewToEdit?.text || '');
    const [rating, setRating] = useState(reviewToEdit?.rating || 0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [currentUser, setCurrentUser] = useState<User | null>(null);
    const [isSpoiler, setIsSpoiler] = useState(reviewToEdit?.isSpoiler || false);
    const submissionLockRef = useRef(false);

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

    const handleSubmit = async () => {
        if (rating === 0 || !text.trim() || submissionLockRef.current) return;

        submissionLockRef.current = true;
        setIsSubmitting(true);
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
            alert('Failed to post review. Please try again.');
            submissionLockRef.current = false;
            setIsSubmitting(false);
            return;
        }

        navigate(-1);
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
    const actionLabel = reviewToEdit ? 'Update' : 'Post';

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
                        onClick={() => navigate(-1)}
                        disabled={isSubmitting}
                        className="pressable -ml-1 flex min-h-11 w-fit items-center gap-2 rounded-xl px-2.5 text-sm font-bold text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label="Cancel and go back"
                    >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden sm:inline">Cancel</span>
                    </button>

                    <div className="text-center">
                        <p className="section-eyebrow mb-1 hidden sm:block">Review studio</p>
                        <h1 className="text-sm font-extrabold text-foreground sm:text-base">{reviewToEdit ? 'Refine your review' : 'Share your take'}</h1>
                    </div>

                    <Button
                        type="button"
                        onClick={handleSubmit}
                        variant="primary"
                        disabled={!canSubmit}
                        className="h-11 justify-self-end rounded-xl px-3 sm:min-w-[6.5rem] sm:px-4"
                    >
                        {isSubmitting ? (
                            <>
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                                <span className="hidden sm:inline">{reviewToEdit ? 'Updating' : 'Posting'}</span>
                            </>
                        ) : (
                            <>
                                <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
                                {actionLabel}
                            </>
                        )}
                    </Button>
                </div>
            </header>

            <main className="relative mx-auto min-h-0 w-full max-w-[72rem] flex-1 overflow-y-auto overscroll-contain px-3 pb-[calc(4.5rem+env(safe-area-inset-bottom))] pt-1.5 sm:px-5 sm:pt-3 lg:pb-6 lg:pt-5">
                <ReviewComposerSurface
                    movie={displayMovie}
                    rating={rating}
                    onRatingChange={setRating}
                    text={text}
                    onTextChange={setText}
                    isSpoiler={isSpoiler}
                    onSpoilerChange={setIsSpoiler}
                    avatarSrc={avatarSrc}
                    displayName={currentUser?.displayName || reviewToEdit?.userDisplayName}
                    username={currentUser?.username || reviewToEdit?.userUsername}
                    disabled={isSubmitting}
                />
            </main>
        </div>
    );
}
