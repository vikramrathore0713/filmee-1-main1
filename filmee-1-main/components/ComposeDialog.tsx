import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertCircle,
    Clapperboard,
    Image as ImageIcon,
    Loader2,
    Pause,
    Play,
    Video as VideoIcon,
    X,
} from 'lucide-react';
import { Button, Modal, ModalContent } from './ui';
import { DEFAULT_AVATAR, mockDb } from '../mockDb';
import { Dialog, MovieTag, User } from '../types';
import { MovieTagAutocomplete } from './MovieTagAutocomplete';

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
    dialogToEdit?: Dialog | null;
}

export function ComposeDialog({ isOpen, onClose, onSubmit, dialogToEdit }: ComposeDialogProps) {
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

    const [movieTags, setMovieTags] = useState<MovieTag[]>([]);
    const [showMovieAutocomplete, setShowMovieAutocomplete] = useState(false);
    const [movieSearchQuery, setMovieSearchQuery] = useState('');
    const [tagStartPosition, setTagStartPosition] = useState<number | null>(null);

    const hasContent = useMemo(
        () => Boolean(text.trim() || imageFile || imagePreview || videoFile || videoPreview),
        [imageFile, imagePreview, text, videoFile, videoPreview],
    );

    useEffect(() => {
        if (!isOpen) return;

        setError('');
        setIsPlaying(false);
        setImageFile(null);
        setVideoFile(null);
        setVideoDuration(0);
        setShowMovieAutocomplete(false);
        setMovieSearchQuery('');
        setTagStartPosition(null);

        if (dialogToEdit) {
            setText(dialogToEdit.text);
            setImagePreview(dialogToEdit.imageUrl || null);
            setVideoPreview(dialogToEdit.videoUrl || null);
            setTrimStart(dialogToEdit.videoStartTime || 0);
            setTrimEnd(dialogToEdit.videoEndTime || 0);
            setMovieTags(dialogToEdit.movieTags || []);
        } else {
            setText('');
            setImagePreview(null);
            setVideoPreview(null);
            setTrimStart(0);
            setTrimEnd(0);
            setMovieTags([]);
        }

        let isActive = true;
        setCurrentUser(mockDb.currentUser);
        mockDb.getMe()
            .then((user) => {
                if (isActive) setCurrentUser(user);
            })
            .catch((userError) => console.error('Failed to load composer identity', userError));

        const focusFrame = requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
        return () => {
            isActive = false;
            cancelAnimationFrame(focusFrame);
        };
    }, [dialogToEdit, isOpen]);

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

    const handleRequestClose = () => {
        if (!isUploading) onClose();
    };

    const handleTextChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
        const newText = event.target.value;
        const cursorPos = event.target.selectionStart || 0;
        setText(newText);
        clearError();

        const textBeforeCursor = newText.substring(0, cursorPos);
        const hashMatch = textBeforeCursor.match(/#([a-zA-Z0-9\s]*)$/);

        if (hashMatch) {
            const fullQuery = hashMatch[1];
            const query = fullQuery.trim();
            const firstWord = fullQuery.split(/\s+/)[0]?.toLowerCase() || '';
            const alreadyTagged = movieTags.some((tag) => tag.tagName === firstWord);

            if (query.length >= 2 && !alreadyTagged) {
                setMovieSearchQuery(query);
                setTagStartPosition(textBeforeCursor.lastIndexOf('#'));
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
            const displayTitle = movie.year ? `${movie.title} (${movie.year})` : movie.title;
            const newText = `${beforeTag}${displayTitle} ${afterTag}`;

            setText(newText);
            const updatedMovie = { ...movie, displayTitle };
            if (!movieTags.find((tag) => tag.id === movie.id)) {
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
        const insertion = `${needsLeadingSpace ? ' ' : ''}#`;
        const newText = `${text.slice(0, selectionStart)}${insertion}${text.slice(selectionEnd)}`;
        const nextCursor = selectionStart + insertion.length;

        setText(newText);
        clearError();
        requestAnimationFrame(() => {
            textarea?.focus({ preventScroll: true });
            textarea?.setSelectionRange(nextCursor, nextCursor);
        });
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
        if (!hasContent || isUploading) return;

        setIsUploading(true);
        setError('');
        try {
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
            if (fileInputRef.current) fileInputRef.current.value = '';
            if (videoInputRef.current) videoInputRef.current.value = '';
            onClose();
        } catch (submitError) {
            console.error('Error posting dialog:', submitError);
            setError(dialogToEdit
                ? 'Your changes could not be saved. Please try again.'
                : 'Your dialog could not be posted. Please try again.');
        } finally {
            setIsUploading(false);
        }
    };

    const avatarSrc = currentUser?.profileImageUrl || DEFAULT_AVATAR;
    const displayName = currentUser?.displayName || dialogToEdit?.user || 'You';
    const username = currentUser?.username || dialogToEdit?.username;
    const submitLabel = dialogToEdit ? 'Update' : 'Post';
    const submittingLabel = dialogToEdit ? 'Updating dialog' : 'Posting dialog';

    return (
        <Modal
            isOpen={isOpen}
            onClose={handleRequestClose}
            ariaLabel={dialogToEdit ? 'Edit dialog' : 'New dialog'}
            className="conversation-composer-panel h-full w-full"
            backdropClassName="conversation-composer-backdrop"
            fullScreen
        >
            <ModalContent className="conversation-composer-surface flex h-full max-h-full min-h-0 w-full max-w-none flex-col rounded-none border-0 bg-card sm:h-auto sm:max-w-2xl sm:rounded-2xl sm:border">
                <form id="dialog-compose-form" onSubmit={handleSubmit} aria-busy={isUploading} className="flex min-h-0 flex-1 flex-col">
                    <header className="conversation-composer-header flex shrink-0 items-center gap-3 border-b border-border/80 bg-card/95 backdrop-blur-xl">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={handleRequestClose}
                            disabled={isUploading}
                            className="h-10 shrink-0 rounded-full px-3 text-sm font-bold text-foreground"
                        >
                            Cancel
                        </Button>
                        <span className="min-w-0 flex-1" aria-hidden="true" />
                        <Button
                            type="submit"
                            disabled={!hasContent || isUploading}
                            aria-label={isUploading ? submittingLabel : `${submitLabel} dialog`}
                            className="h-10 min-w-[4.75rem] shrink-0 rounded-full px-5 font-extrabold"
                        >
                            {isUploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : submitLabel}
                        </Button>
                    </header>

                    <div className="conversation-composer-body min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 sm:py-5">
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
                                        autoFocus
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
                                    Add one photo or video. Use <span className="font-bold text-foreground">#</span> to tag a movie or series.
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
                            <div className="relative mt-4 overflow-hidden rounded-2xl border border-border bg-muted sm:ml-[3.25rem]">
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
                                <div className="relative overflow-hidden rounded-2xl border border-border bg-black">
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

                                <div className="mt-3 rounded-2xl border border-border bg-surface p-4">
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

                            <input
                                type="file"
                                ref={videoInputRef}
                                className="hidden"
                                accept="video/*"
                                onChange={handleVideoChange}
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => videoInputRef.current?.click()}
                                disabled={isUploading}
                                title="Add video"
                                aria-label="Add video"
                                className="text-foreground hover:text-primary"
                            >
                                <VideoIcon className="h-5 w-5" aria-hidden="true" />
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
                </form>
            </ModalContent>
        </Modal>
    );
}
