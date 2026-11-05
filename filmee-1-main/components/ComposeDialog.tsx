import { queueReviewSave } from '../services/reviewSaveQueue';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
    AlertCircle,
    ArrowLeft,
    ChevronRight,
    Clapperboard,
    MessageSquareText,
    Image as ImageIcon,
    Loader2,
    Pause,
    Play,
    Send,
    X,
} from 'lucide-react';
import { Button, Modal, ModalContent } from './ui';
import { DEFAULT_AVATAR, mockDb, TMDB_BACKDROP_BASE, TMDB_IMAGE_BASE } from '../mockDb';
import { Dialog, Movie, MovieTag, Review, ReviewRatingMode, User } from '../types';
import { isValidReviewRating } from '../utils/reviewRating';
import { MovieTagAutocomplete } from './MovieTagAutocomplete';
import { ReviewComposerSurface } from './ReviewComposerSurface';
import { fetchTMDB } from '../services/tmdbService';
import { ComposerScreenStack } from './ComposerScreenStack';
import { draftStore } from '../utils/draftStore';

interface DialogVideoData {
    videoUrl: string | null;
    videoStartTime?: number;
    videoEndTime?: number;
}

interface ComposeDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (
        text: string,
        id?: string,
        imageUrl?: string | null,
        videoData?: DialogVideoData,
        movieTags?: MovieTag[],
    ) => void | Promise<void>;
    onReviewPosted?: () => void | Promise<void>;
    dialogToEdit?: Dialog | null;
    manageModalHistory?: boolean;
    initialKind?: ComposeKind;
}

type ComposeKind = 'dialog' | 'review';

interface ComposeDraft {
    composeKind: ComposeKind | null;
    text: string;
    movieTags: MovieTag[];
    reviewMovie: Movie | null;
    reviewMovieQuery: string;
    reviewRating: number;
    reviewRatingMode?: ReviewRatingMode;
    reviewText: string;
    reviewIsSpoiler: boolean;
}

const COMPOSE_DRAFT_KEY = 'compose:new';

export function ComposeDialog({ isOpen, onClose, onSubmit, onReviewPosted, dialogToEdit, manageModalHistory = true, initialKind }: ComposeDialogProps) {
    const prefersReducedMotion = useReducedMotion();
    const generatedHistoryId = useId();
    // Adopt our entry after a refresh so Cancel removes it before route Back.
    const historyIdRef = useRef<string>(window.history.state?.__filmeeComposer?.id ?? generatedHistoryId);
    const historyId = historyIdRef.current;
    const navigationBusyRef = useRef(false);
    const ownsComposerEntryRef = useRef(false);
    const pendingCloseRef = useRef(false);
    const [navigationViewport, setNavigationViewport] = useState<React.CSSProperties>();
    const idleViewportRef = useRef<React.CSSProperties | undefined>(undefined);
    const surfaceRef = useRef<HTMLFormElement>(null);
    const [composeKind, setComposeKind] = useState<ComposeKind | null>(() => dialogToEdit ? 'dialog' : initialKind || draftStore.read<ComposeDraft>(COMPOSE_DRAFT_KEY)?.composeKind || null);
    const [text, setText] = useState('');
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [videoFile, setVideoFile] = useState<File | null>(null);
    const [videoPreview, setVideoPreview] = useState<string | null>(null);
    const [videoDuration, setVideoDuration] = useState(0);
    const [trimStart, setTrimStart] = useState(0);
    const [trimEnd, setTrimEnd] = useState(0);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [error, setError] = useState('');
    const [currentUser, setCurrentUser] = useState<User | null>(mockDb.currentUser);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const videoInputRef = useRef<HTMLInputElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const dialogChoiceRef = useRef<HTMLButtonElement>(null);
    const reviewMovieKeyRef = useRef<string | null>(null);
    const completedReviewLookupRef = useRef<string | null>(null);
    const submissionLockRef = useRef(false);

    const [movieTags, setMovieTags] = useState<MovieTag[]>([]);
    const [showMovieAutocomplete, setShowMovieAutocomplete] = useState(false);
    const [movieSearchQuery, setMovieSearchQuery] = useState('');
    const [tagStartPosition, setTagStartPosition] = useState<number | null>(null);
    const [reviewMovieQuery, setReviewMovieQuery] = useState('');
    const [reviewMovie, setReviewMovie] = useState<Movie | null>(null);
    const [reviewRating, setReviewRating] = useState(0);
    const [reviewRatingMode, setReviewRatingMode] = useState<ReviewRatingMode>('reaction');
    const [reviewText, setReviewText] = useState('');
    const [reviewIsSpoiler, setReviewIsSpoiler] = useState(false);
    const [existingReview, setExistingReview] = useState<Review | null>(null);
    const [reviewLookupPending, setReviewLookupPending] = useState(false);

    const hasContent = useMemo(
        () => Boolean(text.trim() || imageFile || imagePreview || videoFile || videoPreview),
        [imageFile, imagePreview, text, videoFile, videoPreview],
    );
    const canSubmit = composeKind === 'review'
        ? Boolean(reviewMovie && !reviewLookupPending && isValidReviewRating(reviewRating, reviewRatingMode) && reviewText.trim())
        : composeKind === 'dialog' && hasContent;

    useEffect(() => {
        if (!isOpen) return;

        const recoveredDraft = dialogToEdit ? null : draftStore.read<ComposeDraft>(COMPOSE_DRAFT_KEY);

        setError('');
        setIsPlaying(false);
        setImageFile(null);
        setVideoFile(null);
        setVideoDuration(0);
        setShowMovieAutocomplete(false);
        setMovieSearchQuery('');
        setTagStartPosition(null);
        setComposeKind(dialogToEdit ? 'dialog' : initialKind || recoveredDraft?.composeKind || null);
        setReviewMovieQuery(recoveredDraft?.reviewMovieQuery || '');
        setReviewMovie(recoveredDraft?.reviewMovie || null);
        setReviewRating(isValidReviewRating(recoveredDraft?.reviewRating, recoveredDraft?.reviewRatingMode) ? recoveredDraft.reviewRating : 0);
        setReviewRatingMode(recoveredDraft?.reviewRatingMode || 'reaction');
        setReviewText(recoveredDraft?.reviewText || '');
        setReviewIsSpoiler(recoveredDraft?.reviewIsSpoiler || false);
        setExistingReview(null);
        completedReviewLookupRef.current = null;
        setReviewLookupPending(false);

        if (dialogToEdit) {
            setText(dialogToEdit.text);
            setImagePreview(dialogToEdit.imageUrl || null);
            setVideoPreview(dialogToEdit.videoUrl || null);
            setTrimStart(dialogToEdit.videoStartTime || 0);
            setTrimEnd(dialogToEdit.videoEndTime || 0);
            setMovieTags(dialogToEdit.movieTags || []);
        } else {
            setText(recoveredDraft?.text || '');
            setImagePreview(null);
            setVideoPreview(null);
            setTrimStart(0);
            setTrimEnd(0);
            setMovieTags(recoveredDraft?.movieTags || []);
        }

        let isActive = true;
        setCurrentUser(mockDb.currentUser);
        mockDb.getMe()
            .then((user) => {
                if (isActive) setCurrentUser(user);
            })
            .catch((userError) => console.error('Failed to load composer identity', userError));

        navigationBusyRef.current = false;
        ownsComposerEntryRef.current = window.history.state?.__filmeeComposer?.id === historyId;
        setNavigationViewport(undefined);
        pendingCloseRef.current = false;
        const rootStyle = getComputedStyle(document.documentElement);
        idleViewportRef.current = {
            top: parseFloat(rootStyle.getPropertyValue('--visual-viewport-offset-top')) || 0,
            height: parseFloat(rootStyle.getPropertyValue('--visual-viewport-height')) || window.innerHeight,
        };
        return () => { isActive = false; };
    }, [dialogToEdit, initialKind, isOpen]);

    useEffect(() => {
        if (!isOpen || dialogToEdit || isUploading) return;

        const hasDraftContent = Boolean(
            text.trim()
            || movieTags.length
            || reviewMovie
            || reviewMovieQuery.trim()
            || reviewRating
            || reviewText.trim()
            || reviewIsSpoiler,
        );
        if (!hasDraftContent) {
            draftStore.remove(COMPOSE_DRAFT_KEY);
            return;
        }

        draftStore.write<ComposeDraft>(COMPOSE_DRAFT_KEY, {
            composeKind,
            text: text.slice(0, 3000),
            movieTags,
            reviewMovie,
            reviewMovieQuery,
            reviewRating,
            reviewRatingMode,
            reviewText: reviewText.slice(0, 3000),
            reviewIsSpoiler,
        });
    }, [
        composeKind,
        dialogToEdit,
        isOpen,
        isUploading,
        movieTags,
        reviewIsSpoiler,
        reviewMovie,
        reviewMovieQuery,
        reviewRating,
        reviewRatingMode,
        reviewText,
        text,
    ]);

    useEffect(() => {
        if (!isOpen) return;
        const resizeFrame = requestAnimationFrame(() => {
            const textarea = textareaRef.current;
            if (!textarea) return;
            textarea.style.height = '0px';
            textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 168), 340)}px`;
        });
        return () => cancelAnimationFrame(resizeFrame);
    }, [isOpen, text]);

    useEffect(() => {
        if (!videoPreview?.startsWith('blob:')) return;
        return () => URL.revokeObjectURL(videoPreview);
    }, [videoPreview]);

    const clearError = () => {
        if (error) setError('');
    };

    const freezeNavigationViewport = (returning = false) => {
        const viewport = surfaceRef.current?.closest('.modal-viewport');
        const rect = viewport?.getBoundingClientRect();
        const measured = rect ? { top: rect.top, height: rect.height } : undefined;
        if (!returning) idleViewportRef.current = measured;
        setNavigationViewport(returning ? idleViewportRef.current ?? measured : measured);
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && focused.matches('input, textarea, [contenteditable]')) focused.blur();
    };

    const closeComposer = () => {
        if (pendingCloseRef.current) return;
        if (!manageModalHistory && window.history.state?.__filmeeComposer?.id === historyId) {
            // Remove the inner navigation entry before the modal/route's own Back.
            pendingCloseRef.current = true;
            window.history.back();
        } else onClose();
    };

    const handleRequestClose = () => {
        if (!submissionLockRef.current && !isUploading) closeComposer();
    };

    useEffect(() => {
        if (!isOpen) return;
        const handlePop = (event: PopStateEvent) => {
            const entry = event.state?.__filmeeComposer;
            if (entry?.id === historyId && (entry.kind === 'review' || entry.kind === 'dialog')) {
                ownsComposerEntryRef.current = true;
                navigationBusyRef.current = true;
                freezeNavigationViewport();
                setComposeKind(entry.kind);
            } else if (ownsComposerEntryRef.current) {
                if (submissionLockRef.current && !pendingCloseRef.current) {
                    window.history.pushState({ ...event.state, __filmeeComposer: { id: historyId, kind: composeKind } }, document.title);
                    return;
                }
                ownsComposerEntryRef.current = false;
                navigationBusyRef.current = true;
                freezeNavigationViewport(true);
                setComposeKind(null);
            }
            if (pendingCloseRef.current) {
                pendingCloseRef.current = false;
                onClose();
            }
        };
        window.addEventListener('popstate', handlePop);
        return () => window.removeEventListener('popstate', handlePop);
    }, [isOpen, historyId, onClose, composeKind]);

    const handleTextChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
        const newText = event.target.value;
        const cursorPos = event.target.selectionStart || 0;
        setText(newText);
        clearError();

        const textBeforeCursor = newText.substring(0, cursorPos);
        const hashMatch = textBeforeCursor.match(/@([a-zA-Z0-9\s]*)$/);

        if (hashMatch) {
            const fullQuery = hashMatch[1];
            const query = fullQuery.trim();
            const firstWord = fullQuery.split(/\s+/)[0]?.toLowerCase() || '';
            const alreadyTagged = movieTags.some((tag) => tag.tagName === firstWord);

            if (query.length >= 2 && !alreadyTagged) {
                setMovieSearchQuery(query);
                setTagStartPosition(textBeforeCursor.lastIndexOf('@'));
                setShowMovieAutocomplete(true);
            } else {
                setShowMovieAutocomplete(false);
                setMovieSearchQuery('');
            }
        } else {
            setShowMovieAutocomplete(false);
            setMovieSearchQuery('');
            setTagStartPosition(null);
        }
    };

    const handleMovieSelect = (movie: MovieTag) => {
        if (tagStartPosition !== null) {
            const beforeTag = text.substring(0, tagStartPosition);
            const cursorPos = textareaRef.current?.selectionStart || text.length;
            const afterTag = text.substring(cursorPos);
            // `@` opens title search, but the structured title itself is stored as
            // plain text. This keeps it distinct from real @username mentions.
            const displayTitle = movie.year ? `${movie.title} (${movie.year})` : movie.title;
            const newText = `${beforeTag}${displayTitle} ${afterTag}`;

            setText(newText);
            const updatedMovie = { ...movie, displayTitle };
            if (!movieTags.find((tag) => tag.id === movie.id && tag.media_type === movie.media_type)) {
                setMovieTags((currentTags) => [...currentTags, updatedMovie]);
            }
        }

        setShowMovieAutocomplete(false);
        setMovieSearchQuery('');
        setTagStartPosition(null);
        requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
    };

    const insertMovieTagTrigger = () => {
        const textarea = textareaRef.current;
        const selectionStart = textarea?.selectionStart ?? text.length;
        const selectionEnd = textarea?.selectionEnd ?? selectionStart;
        const needsLeadingSpace = selectionStart > 0 && !/\s/.test(text.charAt(selectionStart - 1));
        const insertion = `${needsLeadingSpace ? ' ' : ''}@`;
        const newText = `${text.slice(0, selectionStart)}${insertion}${text.slice(selectionEnd)}`;
        const nextCursor = selectionStart + insertion.length;

        setText(newText);
        clearError();
        requestAnimationFrame(() => {
            textarea?.focus({ preventScroll: true });
            textarea?.setSelectionRange(nextCursor, nextCursor);
        });
    };

    const handleReviewMovieSelect = (tag: MovieTag) => {
        const selectedKey = `${tag.media_type}:${tag.id}`;
        reviewMovieKeyRef.current = selectedKey;
        const selectedMovie: Movie = {
            id: tag.id,
            title: tag.title,
            year: tag.year ? Number.parseInt(tag.year, 10) : undefined,
            poster: tag.poster,
            media_type: tag.media_type,
        };

        setReviewMovie(selectedMovie);
        setReviewMovieQuery('');
        setExistingReview(null);
        clearError();

        const viewerId = currentUser?.id || mockDb.currentUser?.id;
        if (viewerId) {
            setReviewLookupPending(true);
            void mockDb.getUserReviewForMovie(viewerId, tag.id, tag.media_type)
                .then((review) => {
                    if (reviewMovieKeyRef.current !== selectedKey) return;
                    completedReviewLookupRef.current = selectedKey;
                    if (!review) return;
                    setExistingReview(review);
                    setReviewRating(review.rating);
                    setReviewRatingMode(review.ratingMode || 'reaction');
                    setReviewText(review.text);
                    setReviewIsSpoiler(Boolean(review.isSpoiler));
                })
                .catch((reviewError) => console.error('Failed to check for an existing review', reviewError))
                .finally(() => {
                    if (reviewMovieKeyRef.current === selectedKey) setReviewLookupPending(false);
                });
        } else {
            setReviewLookupPending(false);
        }

        void fetchTMDB(`/${tag.media_type}/${tag.id}`)
            .then((details) => {
                setReviewMovie((current) => {
                    if (!current || current.id !== tag.id || current.media_type !== tag.media_type) return current;
                    const releaseDate = details.release_date || details.first_air_date;
                    return {
                        ...current,
                        title: details.title || details.name || current.title,
                        year: releaseDate ? Number.parseInt(releaseDate.slice(0, 4), 10) : current.year,
                        poster: details.poster_path ? `${TMDB_IMAGE_BASE}${details.poster_path}` : current.poster,
                        backdrop: details.backdrop_path ? `${TMDB_BACKDROP_BASE}${details.backdrop_path}` : current.backdrop,
                    };
                });
            })
            .catch((movieError) => console.error('Failed to load selected title details', movieError));
    };

    const returnToChoice = () => {
        if (dialogToEdit || submissionLockRef.current || isUploading) return;
        navigationBusyRef.current = true;
        freezeNavigationViewport(true);
        setComposeKind(null);
        setError('');
        if (window.history.state?.__filmeeComposer?.id === historyId) window.history.back();
    };

    const chooseComposeKind = (kind: ComposeKind) => {
        if (navigationBusyRef.current || composeKind || pendingCloseRef.current) return;
        navigationBusyRef.current = true;
        freezeNavigationViewport();
        window.history.pushState({ ...window.history.state, __filmeeComposer: { id: historyId, kind } }, document.title);
        ownsComposerEntryRef.current = true;
        setComposeKind(kind);
        setError('');
    };

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        videoRef.current?.pause();
        setIsPlaying(false);
        setImageFile(file);
        setVideoFile(null);
        setVideoPreview(null);
        setVideoDuration(0);
        setTrimStart(0);
        setTrimEnd(0);
        if (videoInputRef.current) videoInputRef.current.value = '';
        clearError();

        const reader = new FileReader();
        reader.onloadend = () => setImagePreview(reader.result as string);
        reader.readAsDataURL(file);
    };

    const handleVideoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        videoRef.current?.pause();
        setIsPlaying(false);
        setVideoFile(file);
        setImageFile(null);
        setImagePreview(null);
        setVideoDuration(0);
        setTrimStart(0);
        setTrimEnd(0);
        if (fileInputRef.current) fileInputRef.current.value = '';
        clearError();
        setVideoPreview(URL.createObjectURL(file));
    };

    const handleVideoMetadata = () => {
        if (!videoRef.current) return;
        const duration = videoRef.current.duration;
        setVideoDuration(duration);
        setTrimStart((currentStart) => Math.min(currentStart, Math.max(0, duration - 0.1)));
        setTrimEnd((currentEnd) => currentEnd > 0
            ? Math.min(currentEnd, duration)
            : Math.min(duration, 60));
    };

    const togglePlay = () => {
        const video = videoRef.current;
        if (!video) return;

        if (isPlaying) {
            video.pause();
            setIsPlaying(false);
            return;
        }

        if (video.currentTime < trimStart || video.currentTime >= trimEnd) {
            video.currentTime = trimStart;
        }
        void video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    };

    const handleTimeUpdate = () => {
        const video = videoRef.current;
        if (!video || video.currentTime < trimEnd) return;
        video.pause();
        video.currentTime = trimStart;
        setIsPlaying(false);
    };

    const formatTime = (seconds: number) => {
        const safeSeconds = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
        const minutes = Math.floor(safeSeconds / 60);
        const remainingSeconds = Math.floor(safeSeconds % 60);
        return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
    };

    const removeMedia = () => {
        videoRef.current?.pause();
        setIsPlaying(false);
        setImageFile(null);
        setImagePreview(null);
        setVideoFile(null);
        setVideoPreview(null);
        setVideoDuration(0);
        setTrimStart(0);
        setTrimEnd(0);
        clearError();
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (videoInputRef.current) videoInputRef.current.value = '';
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!canSubmit || submissionLockRef.current || isUploading || !composeKind) return;

        submissionLockRef.current = true;
        setIsUploading(true);
        setError('');
        try {
            if (composeKind === 'review') {
                if (!reviewMovie) return;
                const mediaType = reviewMovie.media_type === 'tv' ? 'tv' : 'movie';
                // Reuse the completed selection lookup. Restored drafts still
                // need their first lookup to avoid creating a duplicate review.
                const lookupKey = `${mediaType}:${reviewMovie.id}`;
                const viewerId = currentUser?.id || mockDb.currentUser?.id;
                const matchingReview = existingReview || (completedReviewLookupRef.current === lookupKey ? null
                    : viewerId ? await mockDb.getUserReviewForMovie(viewerId, reviewMovie.id, mediaType) : null);
                const onCommitted = () => {
                    void Promise.resolve(onReviewPosted?.()).catch((refreshError) => {
                        console.error('Review was saved, but the surrounding view could not refresh', refreshError);
                    });
                };

                if (matchingReview && (matchingReview.mediaType || 'movie') === mediaType) {
                    await queueReviewSave(onQueued => mockDb.updateReview(
                        matchingReview.id,
                        reviewText.trim(),
                        reviewRating,
                        reviewMovie.backdrop,
                        mediaType,
                        reviewIsSpoiler,
                        reviewRatingMode,
                        { existingReview: matchingReview, onQueued },
                    ), { movieId: reviewMovie.id, mediaType, isEdit: true, onCommitted });
                } else {
                    await queueReviewSave(onQueued => mockDb.addReview({
                        movieId: reviewMovie.id,
                        movieTitle: reviewMovie.title,
                        moviePoster: reviewMovie.poster || '',
                        movieBackdrop: reviewMovie.backdrop,
                        movieYear: reviewMovie.year,
                        mediaType,
                        rating: reviewRating,
                        ratingMode: reviewRatingMode,
                        text: reviewText.trim(),
                        userId: '',
                        userDisplayName: '',
                        userUsername: '',
                        isSpoiler: reviewIsSpoiler,
                    }, { onQueued }), { movieId: reviewMovie.id, mediaType, isEdit: false, onCommitted });
                }
                setReviewMovie(null);
                setReviewMovieQuery('');
                setReviewRating(0);
                setReviewRatingMode('reaction');
                setReviewText('');
                setReviewIsSpoiler(false);
                draftStore.remove(COMPOSE_DRAFT_KEY);
                closeComposer();
                return;
            }

            let imageUrl = dialogToEdit?.imageUrl;
            let videoUrl = dialogToEdit?.videoUrl;

            if (imageFile) {
                const sanitizedName = imageFile.name.replace(/[^a-zA-Z0-9.]/g, '_');
                const path = `dialogs/${Date.now()}_${sanitizedName}`;
                imageUrl = await mockDb.uploadImage(imageFile, path);
                videoUrl = undefined;
            } else if (!imagePreview && dialogToEdit?.imageUrl) {
                imageUrl = undefined;
            }

            if (videoFile) {
                const sanitizedName = videoFile.name.replace(/[^a-zA-Z0-9.]/g, '_');
                const path = `dialogs/videos/${Date.now()}_${sanitizedName}`;
                videoUrl = await mockDb.uploadImage(videoFile, path);
                imageUrl = undefined;
            } else if (!videoPreview && dialogToEdit?.videoUrl) {
                videoUrl = undefined;
            }

            const videoData: DialogVideoData = videoUrl ? {
                videoUrl,
                videoStartTime: trimStart,
                videoEndTime: trimEnd,
            } : {
                videoUrl: null,
                videoStartTime: undefined,
                videoEndTime: undefined,
            };

            await onSubmit(text, dialogToEdit?.id, imageUrl ?? null, videoData, movieTags);

            setText('');
            setImageFile(null);
            setImagePreview(null);
            setVideoFile(null);
            setVideoPreview(null);
            setMovieTags([]);
            if (!dialogToEdit) draftStore.remove(COMPOSE_DRAFT_KEY);
            if (fileInputRef.current) fileInputRef.current.value = '';
            if (videoInputRef.current) videoInputRef.current.value = '';
            closeComposer();
        } catch (submitError) {
            console.error(`Error posting ${composeKind}:`, submitError);
            setError(composeKind === 'review'
                ? 'Your review could not be posted. Your writing is still here - please try again.'
                : dialogToEdit
                    ? 'Your changes could not be saved. Please try again.'
                    : 'Your dialog could not be posted. Please try again.');
        } finally {
            submissionLockRef.current = false;
            setIsUploading(false);
        }
    };

    const avatarSrc = currentUser?.profileImageUrl || DEFAULT_AVATAR;
    const displayName = currentUser?.displayName || dialogToEdit?.user || 'You';
    const username = currentUser?.username || dialogToEdit?.username;
    const submitLabel = dialogToEdit ? 'Update' : composeKind === 'review' ? existingReview ? 'Update review' : 'Post review' : 'Post';
    const submittingLabel = dialogToEdit ? 'Updating dialog' : composeKind === 'review' ? existingReview ? 'Updating review' : 'Posting review' : 'Posting dialog';

    const renderHeader = (kind: ComposeKind | null) => (
                    <header className="conversation-composer-header relative flex shrink-0 items-center gap-3 border-b border-border/80 bg-card/95 backdrop-blur-xl">
                        {kind && !dialogToEdit && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={returnToChoice}
                                disabled={isUploading}
                                className="h-10 w-10 shrink-0 rounded-[10px] text-foreground"
                                aria-label="Back to post type"
                            >
                                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={handleRequestClose}
                            disabled={isUploading}
                            className="h-10 shrink-0 rounded-[10px] px-3 text-sm font-bold text-foreground"
                        >
                            Cancel
                        </Button>
                        {kind === null && (
                            <h2 className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-[0.9375rem] font-extrabold tracking-[-0.015em] text-foreground">
                                Create
                            </h2>
                        )}
                        <span className="min-w-0 flex-1" aria-hidden="true" />
                        {kind && (
                            <Button
                                type="submit"
                                disabled={!canSubmit || isUploading}
                                aria-label={isUploading ? submittingLabel : dialogToEdit ? 'Update dialog' : kind === 'review' ? existingReview ? 'Update review' : 'Post review' : 'Post dialog'}
                            className="h-10 min-w-[4.75rem] shrink-0 gap-2 rounded-[10px] px-5 font-extrabold"
                            >
                                {isUploading
                                    ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                    : <><Send className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />{submitLabel}</>}
                            </Button>
                        )}
                    </header>

    );

    return (
        <Modal
            isOpen={isOpen}
            onClose={handleRequestClose}
            manageHistory={manageModalHistory}
            ariaLabel={dialogToEdit ? 'Edit dialog' : composeKind === 'review' ? 'New review' : composeKind === 'dialog' ? 'New dialog' : 'Create a post'}
            className="conversation-composer-panel h-full w-full"
            backdropClassName="conversation-composer-backdrop"
            viewportStyle={navigationViewport}
            collapseHistoryEntries
            closeDisabled={isUploading}
            fullScreen
        >
            <ModalContent className="conversation-composer-surface flex h-full max-h-full min-h-0 w-full max-w-none flex-col rounded-none border-0 bg-card">
                <form ref={surfaceRef} id="dialog-compose-form" onSubmit={handleSubmit} aria-busy={isUploading} className="flex min-h-0 flex-1 flex-col">
                    <ComposerScreenStack active={composeKind} onSettled={() => {
                        navigationBusyRef.current = false;
                        setNavigationViewport(undefined);
                    }} choice={<>
                        {renderHeader(null)}
                        <div data-modal-scroll
                            className="conversation-composer-body flex min-h-0 flex-1 items-start justify-center overflow-y-auto px-4 py-7"
                        >
                            <div className="w-full max-w-[35rem]">
                                <div className="mb-5 px-1">
                                    <p className="text-lg font-extrabold tracking-[-0.025em] text-foreground">What would you like to share?</p>
                                    <p className="mt-1 text-sm leading-5 text-muted-foreground">Choose a format. You can return here without losing your draft.</p>
                                </div>
                                <div className="compose-kind-options grid grid-cols-1 gap-3" role="group" aria-label="Choose post type">
                                    <motion.button
                                        ref={dialogChoiceRef}
                                        type="button"
                                        onClick={() => chooseComposeKind('dialog')}
                                        aria-labelledby="compose-dialog-option-title"
                                        aria-describedby="compose-dialog-option-description"
                                        whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                                        whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                                        transition={{ duration: 0.1, ease: 'easeOut' }}
                                        className="group flex min-h-[5.5rem] w-full items-center gap-3 rounded-[14px] border border-border bg-surface px-3.5 py-3 text-left outline-none transition-colors hover:border-foreground/25 hover:bg-muted/35 focus-visible:border-foreground/40 focus-visible:ring-2 focus-visible:ring-primary/20"
                                    >
                                        <span className="grid h-11 w-11 shrink-0 place-items-center text-foreground transition-transform group-hover:scale-105">
                                            <MessageSquareText className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span id="compose-dialog-option-title" className="block text-[0.9375rem] font-extrabold tracking-[-0.015em] text-foreground">Dialog</span>
                                            <span id="compose-dialog-option-description" className="mt-0.5 block text-[0.8125rem] font-medium leading-[1.125rem] text-muted-foreground">Share a thought or start a conversation</span>
                                        </span>
                                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" aria-hidden="true" />
                                    </motion.button>
                                    <motion.button
                                        type="button"
                                        onClick={() => chooseComposeKind('review')}
                                        aria-labelledby="compose-review-option-title"
                                        aria-describedby="compose-review-option-description"
                                        whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                                        whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                                        transition={{ duration: 0.1, ease: 'easeOut' }}
                                        className="group flex min-h-[5.5rem] w-full items-center gap-3 rounded-[14px] border border-border bg-surface px-3.5 py-3 text-left outline-none transition-colors hover:border-foreground/25 hover:bg-muted/35 focus-visible:border-foreground/40 focus-visible:ring-2 focus-visible:ring-primary/20"
                                    >
                                        <span className="grid h-11 w-11 shrink-0 place-items-center text-foreground transition-transform group-hover:scale-105">
                                            <Clapperboard className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span id="compose-review-option-title" className="block text-[0.9375rem] font-extrabold tracking-[-0.015em] text-foreground">Review</span>
                                            <span id="compose-review-option-description" className="mt-0.5 block text-[0.8125rem] font-medium leading-[1.125rem] text-muted-foreground">Choose a title and add your verdict</span>
                                        </span>
                                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" aria-hidden="true" />
                                    </motion.button>
                                </div>
                            </div>
                        </div>
                    </>} composer={kind => <>
                        {renderHeader(kind)}
                        {kind === 'review' ? (
                        <div data-modal-scroll
                            className="conversation-composer-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3"
                        >
                            {!reviewMovie ? (
                                <div className="review-title-chooser mx-auto flex min-h-[14rem] w-full max-w-md flex-col justify-start pt-5">
                                    <label htmlFor="review-title-search" className="mb-2 text-sm font-extrabold text-foreground">
                                        Movie or series
                                    </label>
                                    <div className="relative">
                                        <input
                                            id="review-title-search"
                                            type="search"
                                            value={reviewMovieQuery ? `@${reviewMovieQuery}` : ''}
                                            onChange={(event) => {
                                                setReviewMovieQuery(event.target.value.replace(/^@/, ''));
                                                clearError();
                                            }}
                                    placeholder="Search a movie or series"
                                            aria-label="Search for a movie or series to review"
                                            autoComplete="off"
                                            disabled={isUploading}
                                            className="h-14 w-full rounded-[10px] border border-border bg-surface px-4 text-base font-semibold text-foreground outline-none transition focus:border-primary/50 focus:ring-2 focus:ring-primary/20"
                                        />
                                        <MovieTagAutocomplete
                                            query={reviewMovieQuery.trim()}
                                            onSelect={handleReviewMovieSelect}
                                            onClose={() => setReviewMovieQuery('')}
                                        />
                                    </div>
                                    <p className="mt-3 text-xs leading-5 text-muted-foreground">A review is connected to one title so people can find it from that movie or series.</p>
                                </div>
                            ) : (
                                <div className="mx-auto w-full">
                                    <div className="mb-3 flex justify-end">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            onClick={() => {
                                                reviewMovieKeyRef.current = null;
                                                setReviewMovie(null);
                                                setReviewMovieQuery('');
                                                setExistingReview(null);
                                                setReviewLookupPending(false);
                                                setReviewRating(0);
                                                setReviewText('');
                                                setReviewIsSpoiler(false);
                                                clearError();
                                            }}
                                            disabled={isUploading}
                                            className="h-9 rounded-full px-3 text-xs font-bold text-muted-foreground"
                                            aria-label="Choose a different movie or series"
                                        >
                                            Change title
                                        </Button>
                                    </div>
                                    <ReviewComposerSurface
                                        movie={reviewMovie}
                                        rating={reviewRating}
                                        ratingMode={reviewRatingMode}
                                        onRatingChange={(rating, mode = 'reaction') => {
                                            setReviewRating(rating);
                                            setReviewRatingMode(mode);
                                            clearError();
                                        }}
                                        text={reviewText}
                                        onTextChange={(nextText) => {
                                            setReviewText(nextText);
                                            clearError();
                                        }}
                                        isSpoiler={reviewIsSpoiler}
                                        onSpoilerChange={(isSpoiler) => {
                                            setReviewIsSpoiler(isSpoiler);
                                            clearError();
                                        }}
                                        avatarSrc={avatarSrc}
                                        displayName={displayName}
                                        username={username}
                                        mode="dialog"
                                        disabled={isUploading || reviewLookupPending}
                                    />
                                    {reviewLookupPending && (
                                        <p role="status" className="mt-3 text-center text-xs font-semibold text-muted-foreground">Checking your existing review...</p>
                                    )}
                                    {existingReview && !reviewLookupPending && (
                                        <p role="status" className="mt-3 text-center text-xs font-semibold text-muted-foreground">You already reviewed this title. Posting will update that review.</p>
                                    )}
                                    {error && (
                                        <p id="review-compose-error" role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2.5 text-sm font-semibold text-red-500">
                                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                                            {error}
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>
                    ) : (
                        <div
                            className="flex min-h-0 flex-1 flex-col"
                        >
                    <div data-modal-scroll className="conversation-composer-body min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 sm:py-5">
                        <div className="flex gap-3">
                            <img
                                src={avatarSrc}
                                alt=""
                                className="h-10 w-10 shrink-0 rounded-full border border-border bg-muted object-cover"
                            />
                            <div className="min-w-0 flex-1">
                                <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm leading-5">
                                    <span className="truncate font-extrabold text-foreground">{displayName}</span>
                                    {username && <span className="truncate text-muted-foreground">@{username}</span>}
                                </div>

                                <div className="relative mt-2">
                                    <textarea
                                        ref={textareaRef}
                                        value={text}
                                        onChange={handleTextChange}
                                        onKeyDown={(event) => {
                                            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                                                event.preventDefault();
                                                event.currentTarget.form?.requestSubmit();
                                            }
                                        }}
                                        placeholder="What are you watching, thinking, or predicting?"
                                        aria-label="Post text"
                                        aria-describedby={error ? 'dialog-compose-error' : 'dialog-compose-hint'}
                                        aria-invalid={Boolean(error)}
                                        readOnly={isUploading}
                                        className="block min-h-[10.5rem] w-full resize-none overflow-y-auto border-0 bg-transparent p-0 text-xl leading-8 text-foreground outline-none placeholder:text-muted-foreground/65 focus:ring-0 read-only:cursor-wait"
                                    />

                                    {showMovieAutocomplete && (
                                        <MovieTagAutocomplete
                                            query={movieSearchQuery}
                                            onSelect={handleMovieSelect}
                                            onClose={() => setShowMovieAutocomplete(false)}
                                        />
                                    )}
                                </div>

                                <p id="dialog-compose-hint" className="mt-2 text-xs leading-5 text-muted-foreground">
                                    Add one photo. Use <span className="font-bold text-foreground">@</span> to tag a movie or series.
                                </p>

                                {movieTags.length > 0 && (
                                    <div className="mt-3 flex flex-wrap gap-2" aria-label="Tagged titles">
                                        {movieTags.map((tag) => (
                                            <span key={`${tag.media_type}-${tag.id}`} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-bold text-foreground">
                                                <Clapperboard className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                                                <span className="truncate">{tag.title}{tag.year ? ` (${tag.year})` : ''}</span>
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        {imagePreview && (
                            <div className="relative mt-4 overflow-hidden rounded-[14px] border border-border bg-muted sm:ml-[3.25rem]">
                                <img src={imagePreview} alt="Post preview" className="max-h-[48vh] w-full object-contain" />
                                <button
                                    type="button"
                                    aria-label="Remove image"
                                    onClick={removeMedia}
                                    disabled={isUploading}
                                    className="pressable absolute right-2.5 top-2.5 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white shadow-sm hover:bg-black/85 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30 disabled:opacity-50"
                                >
                                    <X className="h-5 w-5" aria-hidden="true" />
                                </button>
                            </div>
                        )}

                        {videoPreview && (
                            <div className="mt-4 sm:ml-[3.25rem]">
                                <div className="relative overflow-hidden rounded-[14px] border border-border bg-black">
                                    <video
                                        ref={videoRef}
                                        src={videoPreview}
                                        className="max-h-[45vh] w-full object-contain"
                                        onLoadedMetadata={handleVideoMetadata}
                                        onTimeUpdate={handleTimeUpdate}
                                        onEnded={() => setIsPlaying(false)}
                                        playsInline
                                    />
                                    <button
                                        type="button"
                                        aria-label="Remove video"
                                        onClick={removeMedia}
                                        disabled={isUploading}
                                        className="pressable absolute right-2.5 top-2.5 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white shadow-sm hover:bg-black/85 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30 disabled:opacity-50"
                                    >
                                        <X className="h-5 w-5" aria-hidden="true" />
                                    </button>
                                    {!isPlaying && (
                                        <button
                                            type="button"
                                            aria-label="Play video preview"
                                            className="absolute inset-0 flex items-center justify-center bg-black/15 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-white/35"
                                            onClick={togglePlay}
                                        >
                                            <span className="pressable flex h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white shadow-lg">
                                                <Play className="h-6 w-6 translate-x-0.5 fill-current" aria-hidden="true" />
                                            </span>
                                        </button>
                                    )}
                                </div>

                                <div className="mt-3 rounded-[14px] border border-border bg-surface p-4">
                                    <div className="mb-4 flex items-center justify-between gap-3">
                                        <div>
                                            <p className="text-sm font-extrabold text-foreground">Choose clip</p>
                                            <p className="mt-0.5 text-xs text-muted-foreground">Up to 60 seconds</p>
                                        </div>
                                        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-bold tabular-nums text-foreground">
                                            {formatTime(trimEnd - trimStart)} selected
                                        </span>
                                    </div>

                                    <div className="flex items-start gap-3">
                                        <button
                                            type="button"
                                            aria-label={isPlaying ? 'Pause video preview' : 'Play video preview'}
                                            onClick={togglePlay}
                                            className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-foreground hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15"
                                        >
                                            {isPlaying
                                                ? <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                                                : <Play className="h-4 w-4 translate-x-px fill-current" aria-hidden="true" />}
                                        </button>

                                        <div className="min-w-0 flex-1 space-y-3">
                                            <label className="grid grid-cols-[2.75rem_1fr_3rem] items-center gap-2 text-xs font-bold text-muted-foreground">
                                                <span>Start</span>
                                                <input
                                                    type="range"
                                                    aria-label="Video trim start"
                                                    min="0"
                                                    max={videoDuration}
                                                    step="0.1"
                                                    value={trimStart}
                                                    disabled={!videoDuration || isUploading}
                                                    onChange={(event) => {
                                                        const value = Number.parseFloat(event.target.value);
                                                        if (value >= trimEnd) return;
                                                        setTrimStart(value);
                                                        if (trimEnd - value > 60) setTrimEnd(value + 60);
                                                        if (videoRef.current) videoRef.current.currentTime = value;
                                                    }}
                                                    className="h-5 w-full cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                                                />
                                                <span className="text-right tabular-nums text-foreground">{formatTime(trimStart)}</span>
                                            </label>
                                            <label className="grid grid-cols-[2.75rem_1fr_3rem] items-center gap-2 text-xs font-bold text-muted-foreground">
                                                <span>End</span>
                                                <input
                                                    type="range"
                                                    aria-label="Video trim end"
                                                    min="0"
                                                    max={videoDuration}
                                                    step="0.1"
                                                    value={trimEnd}
                                                    disabled={!videoDuration || isUploading}
                                                    onChange={(event) => {
                                                        const value = Number.parseFloat(event.target.value);
                                                        if (value <= trimStart) return;
                                                        setTrimEnd(Math.min(value, trimStart + 60));
                                                    }}
                                                    className="h-5 w-full cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                                                />
                                                <span className="text-right tabular-nums text-foreground">{formatTime(trimEnd)}</span>
                                            </label>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {error && (
                            <p id="dialog-compose-error" role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2.5 text-sm font-semibold text-red-500 sm:ml-[3.25rem]">
                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                                {error}
                            </p>
                        )}
                    </div>

                    <div className="shrink-0 border-t border-border bg-card/95 px-3 pb-[calc(0.625rem+env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-xl sm:px-5 sm:pb-3">
                        <div className="flex items-center gap-1">
                            <input
                                type="file"
                                ref={fileInputRef}
                                className="hidden"
                                accept="image/*"
                                onChange={handleFileChange}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isUploading}
                                title="Add photo"
                                aria-label="Add photo"
                                className="text-foreground hover:text-primary"
                            >
                                <ImageIcon className="h-5 w-5" aria-hidden="true" />
                            </Button>

                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={insertMovieTagTrigger}
                                disabled={isUploading}
                                title="Tag a movie or series"
                                aria-label="Tag a movie or series"
                                className="text-foreground hover:text-primary"
                            >
                                <Clapperboard className="h-5 w-5" aria-hidden="true" />
                            </Button>

                            <span className="ml-auto hidden text-xs font-semibold text-muted-foreground sm:block">
                                {dialogToEdit ? 'Editing your dialog' : 'Share it with the community'}
                            </span>
                        </div>
                    </div>
                        </div>
                    )}
                        </>}
                    />
                </form>
            </ModalContent>
        </Modal>
    );
}
