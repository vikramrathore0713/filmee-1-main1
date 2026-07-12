import React, { useState, useEffect, useRef } from 'react';
import { X, Image as ImageIcon, Loader2, Video as VideoIcon, Play, Pause } from 'lucide-react';
import { Modal, ModalContent, Button } from './ui';
import { mockDb } from '../mockDb';
import { MovieTag } from '../types';
import { MovieTagAutocomplete, normalizeMovieTag } from './MovieTagAutocomplete';

export function ComposeDialog({ isOpen, onClose, onSubmit, dialogToEdit }: any) {
    const [text, setText] = useState('');
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [videoFile, setVideoFile] = useState<File | null>(null);
    const [videoPreview, setVideoPreview] = useState<string | null>(null);
    const [videoDuration, setVideoDuration] = useState<number>(0);
    const [trimStart, setTrimStart] = useState<number>(0);
    const [trimEnd, setTrimEnd] = useState<number>(0);
    const [isPlaying, setIsPlaying] = useState(false);

    const [isUploading, setIsUploading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const videoInputRef = useRef<HTMLInputElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // Movie tagging state
    const [movieTags, setMovieTags] = useState<MovieTag[]>([]);
    const [showMovieAutocomplete, setShowMovieAutocomplete] = useState(false);
    const [movieSearchQuery, setMovieSearchQuery] = useState('');
    const [tagStartPosition, setTagStartPosition] = useState<number | null>(null);

    useEffect(() => {
        if (dialogToEdit) {
            setText(dialogToEdit.text);
            setImagePreview(dialogToEdit.imageUrl || null);
            setVideoPreview(dialogToEdit.videoUrl || null);
            setTrimStart(dialogToEdit.videoStartTime || 0);
            setTrimEnd(dialogToEdit.videoEndTime || 0);
        } else {
            setText('');
            setImageFile(null);
            setImagePreview(null);
            setVideoFile(null);
            setVideoPreview(null);
            setVideoDuration(0);
            setTrimStart(0);
            setTrimEnd(0);
            setMovieTags([]);
            setShowMovieAutocomplete(false);
            setMovieSearchQuery('');
        }
    }, [dialogToEdit, isOpen]);

    // Detect #movie tagging while typing (# allows spaces for movie search)
    const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const newText = e.target.value;
        const cursorPos = e.target.selectionStart || 0;
        setText(newText);

        // Look for # followed by text (can include spaces for movie search)
        const textBeforeCursor = newText.substring(0, cursorPos);
        // Match # followed by any characters until the cursor (allows spaces)
        const hashMatch = textBeforeCursor.match(/#([a-zA-Z0-9\s]*)$/);

        if (hashMatch) {
            const fullQuery = hashMatch[1];
            const query = fullQuery.trim();

            // Get the first "word" (no spaces) after # to check against existing tags
            const firstWord = fullQuery.split(/\s+/)[0]?.toLowerCase() || '';

            // Check if the first word matches any already-selected movie tag
            const alreadyTagged = movieTags.some(tag => tag.tagName === firstWord);

            // Only show autocomplete if:
            // 1. Query is at least 2 chars
            // 2. The first word doesn't match an existing tag (meaning user is typing something new)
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

    // Handle movie selection from autocomplete
    const handleMovieSelect = (movie: MovieTag) => {
        if (tagStartPosition !== null) {
            // Replace #query with the actual movie title (no hashtag displayed)
            const beforeTag = text.substring(0, tagStartPosition);
            const cursorPos = textareaRef.current?.selectionStart || text.length;
            const afterTag = text.substring(cursorPos);

            // Format: "Movie Title (Year)" - this will be displayed in the tweet
            const displayTitle = movie.year ? `${movie.title} (${movie.year})` : movie.title;
            const newText = `${beforeTag}${displayTitle} ${afterTag}`;

            setText(newText);

            // Update the movie tag with displayTitle for matching in MentionText
            const updatedMovie = { ...movie, displayTitle };

            // Add to movie tags if not already present
            if (!movieTags.find(t => t.id === movie.id)) {
                setMovieTags([...movieTags, updatedMovie]);
            }
        }

        setShowMovieAutocomplete(false);
        setMovieSearchQuery('');
        setTagStartPosition(null);

        // Re-focus textarea
        textareaRef.current?.focus();
    };


    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setImageFile(file);
            setVideoFile(null);
            setVideoPreview(null);
            const reader = new FileReader();
            reader.onloadend = () => {
                setImagePreview(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setVideoFile(file);
            setImageFile(null);
            setImagePreview(null);

            const url = URL.createObjectURL(file);
            setVideoPreview(url);

            // Reset trim
            setTrimStart(0);
            setTrimEnd(0); // Will be set when metadata loads
        }
    };

    const handleVideoMetadata = () => {
        if (videoRef.current) {
            const duration = videoRef.current.duration;
            setVideoDuration(duration);
            setTrimStart(0);
            // Default to max 60s or full duration
            setTrimEnd(Math.min(duration, 60));
        }
    };

    const togglePlay = () => {
        if (videoRef.current) {
            if (isPlaying) {
                videoRef.current.pause();
            } else {
                videoRef.current.play();
            }
            setIsPlaying(!isPlaying);
        }
    };

    const handleTimeUpdate = () => {
        if (videoRef.current) {
            if (videoRef.current.currentTime >= trimEnd) {
                videoRef.current.pause();
                videoRef.current.currentTime = trimStart;
                setIsPlaying(false);
            }
        }
    };

    const formatTime = (seconds: number) => {
        const m = Math.floor(seconds / 60);
        const s = Math.floor(seconds % 60);
        return `${m}:${s.toString().padStart(2, '0')}`;
    };

    const removeMedia = () => {
        setImageFile(null);
        setImagePreview(null);
        setVideoFile(null);
        setVideoPreview(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        if (videoInputRef.current) videoInputRef.current.value = "";
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!text.trim() && !imageFile && !imagePreview && !videoFile && !videoPreview) return;

        setIsUploading(true);
        try {
            let imageUrl = dialogToEdit?.imageUrl;
            let videoUrl = dialogToEdit?.videoUrl;

            if (imageFile) {
                // Upload image
                const sanitizedName = imageFile.name.replace(/[^a-zA-Z0-9.]/g, "_");
                const path = `dialogs/${Date.now()}_${sanitizedName}`;
                imageUrl = await mockDb.uploadImage(imageFile, path);
                videoUrl = null; // Clear video if image uploaded
            } else if (!imagePreview && dialogToEdit?.imageUrl) {
                // Image was removed
                imageUrl = null;
            }

            if (videoFile) {
                // Upload video (mock)
                const sanitizedName = videoFile.name.replace(/[^a-zA-Z0-9.]/g, "_");
                const path = `dialogs/videos/${Date.now()}_${sanitizedName}`;
                // Using uploadImage for now as it just returns a URL
                videoUrl = await mockDb.uploadImage(videoFile, path);
                imageUrl = null; // Clear image if video uploaded
            } else if (!videoPreview && dialogToEdit?.videoUrl) {
                videoUrl = null;
            }

            // Pass video metadata
            const videoData = videoUrl ? {
                videoUrl,
                videoStartTime: trimStart,
                videoEndTime: trimEnd
            } : {
                videoUrl: null,
                videoStartTime: undefined,
                videoEndTime: undefined
            };

            await onSubmit(text, dialogToEdit?.id, imageUrl, videoData, movieTags);

            // Reset
            setText('');
            setImageFile(null);
            setImagePreview(null);
            setVideoFile(null);
            setVideoPreview(null);
            setMovieTags([]);

            // Fix: Reset file input so user can re-upload same file if needed
            if (fileInputRef.current) fileInputRef.current.value = "";
            if (videoInputRef.current) videoInputRef.current.value = "";

            // Close modal after success
            onClose();

        } catch (error) {
            console.error("Error posting dialog:", error);
            alert("Failed to post. Please try again.");
        } finally {
            setIsUploading(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} className="flex h-full w-full items-end justify-center sm:items-center sm:p-6" fullScreen>
            <ModalContent className="flex h-[100dvh] max-h-none w-full max-w-none flex-col rounded-none border-x-0 border-b-0 border-cinema-blue/20 bg-card sm:h-auto sm:max-h-[92vh] sm:max-w-2xl sm:rounded-xl sm:border">
                <div className="relative flex shrink-0 items-center justify-between gap-3 border-b border-cinema-blue/15 bg-surface-raised px-4 py-3 sm:px-5">
                    <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close composer" className="pressable h-11 w-11 text-foreground">
                        <X className="h-5 w-5" aria-hidden="true" />
                    </Button>
                    <div className="min-w-0 flex-1 text-center">
                        <span className="section-eyebrow !text-cinema-cyan/80">Filmee Dialog</span>
                        <h3 className="truncate text-lg font-extrabold text-foreground">{dialogToEdit ? 'Edit your post' : 'Share with film lovers'}</h3>
                    </div>
                    <Button
                        type="button"
                        onClick={handleSubmit}
                        disabled={(!text.trim() && !imageFile && !imagePreview && !videoFile && !videoPreview) || isUploading}
                        className="pressable h-11 min-w-[82px] rounded-lg bg-primary px-5 font-extrabold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                    >
                        {isUploading ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Uploading" /> : (dialogToEdit ? 'Update' : 'Post')}
                    </Button>
                </div>

                <div className="flex-1 overflow-y-auto bg-background/25 px-4 py-5 sm:px-6 sm:py-6">
                    <div className="relative rounded-xl border border-cinema-blue/15 bg-surface-raised/70 p-4 sm:p-5">
                        <textarea
                            ref={textareaRef}
                            value={text}
                            onChange={handleTextChange}
                            placeholder="What are you watching, thinking, or predicting?"
                            aria-label="Post text"
                            className="min-h-[190px] w-full resize-none border-0 bg-transparent p-0 text-lg leading-8 text-foreground outline-none placeholder:text-muted-foreground/65 focus:ring-0 sm:text-xl"
                            autoFocus
                        />

                        <div className="mt-3 flex items-center justify-between gap-4 border-t border-border/70 pt-3 text-[11px] font-bold text-muted-foreground">
                            <span>Type <span className="text-cinema-cyan">#</span> to tag a movie or series</span>
                            <span className="tabular-nums text-cinema-blue/75">{text.length} chars</span>
                        </div>

                        {/* Movie Tag Autocomplete */}
                        {showMovieAutocomplete && (
                            <MovieTagAutocomplete
                                query={movieSearchQuery}
                                onSelect={handleMovieSelect}
                                onClose={() => setShowMovieAutocomplete(false)}
                            />
                        )}
                    </div>

                    {imagePreview && (
                        <div className="relative mt-5 inline-block max-w-full overflow-hidden rounded-xl border border-border bg-muted">
                            <img src={imagePreview} alt="Post preview" className="max-h-[50vh] max-w-full object-contain" />
                            <button type="button" aria-label="Remove image" onClick={removeMedia} className="pressable absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white hover:bg-black/80">
                                <X className="h-5 w-5" aria-hidden="true" />
                            </button>
                        </div>
                    )}

                    {videoPreview && (
                        <div className="mt-5 w-full">
                            <div className="relative overflow-hidden rounded-xl border border-border bg-black">
                                <video
                                    ref={videoRef}
                                    src={videoPreview}
                                    className="max-h-[50vh] w-full object-contain"
                                    onLoadedMetadata={handleVideoMetadata}
                                    onTimeUpdate={handleTimeUpdate}
                                    onEnded={() => setIsPlaying(false)}
                                />
                                <button type="button" aria-label="Remove video" onClick={removeMedia} className="pressable absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white hover:bg-black/80">
                                    <X className="h-5 w-5" aria-hidden="true" />
                                </button>

                                {/* Play Button Overlay */}
                                {!isPlaying && (
                                    <button type="button" aria-label="Play video preview" className="absolute inset-0 flex w-full items-center justify-center bg-black/20" onClick={togglePlay}>
                                        <span className="pressable flex h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white">
                                            <Play className="h-7 w-7 translate-x-0.5 fill-current" aria-hidden="true" />
                                        </span>
                                    </button>
                                )}
                            </div>

                            {/* Trimmer UI */}
                            <div className="mt-4 rounded-xl border border-border bg-surface/70 p-4">
                                <div className="mb-3 flex items-center justify-between gap-3 text-xs font-bold text-muted-foreground">
                                    <span>Trim video <span className="font-medium opacity-70">· max 60s</span></span>
                                    <span className="font-extrabold text-foreground">{formatTime(trimEnd - trimStart)} selected</span>
                                </div>

                                <div className="flex items-center gap-3">
                                    <button
                                        type="button"
                                        aria-label={isPlaying ? 'Pause video preview' : 'Play video preview'}
                                        onClick={togglePlay}
                                        className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-primary hover:bg-primary/20"
                                    >
                                        {isPlaying ? <Pause className="h-4 w-4 fill-current" aria-hidden="true" /> : <Play className="h-4 w-4 translate-x-px fill-current" aria-hidden="true" />}
                                    </button>

                                    <div className="flex-1 flex flex-col gap-2">
                                        <div className="relative h-11 overflow-hidden rounded-xl border border-border bg-muted">
                                            {/* Timeline track */}
                                            <div className="absolute inset-0 flex items-center px-2">
                                                <div className="h-1 w-full rounded-full bg-muted-foreground/25"></div>
                                            </div>

                                            {/* Selected Range */}
                                            {videoDuration > 0 && (
                                                <div
                                                    className="absolute bottom-0 top-0 border-x-2 border-primary bg-primary/20"
                                                    style={{
                                                        left: `${(trimStart / videoDuration) * 100}%`,
                                                        width: `${((trimEnd - trimStart) / videoDuration) * 100}%`
                                                    }}
                                                ></div>
                                            )}

                                            {/* Inputs */}
                                            <input
                                                type="range"
                                                aria-label="Video trim start"
                                                min="0"
                                                max={videoDuration}
                                                step="0.1"
                                                value={trimStart}
                                                onChange={(e) => {
                                                    const val = parseFloat(e.target.value);
                                                    if (val < trimEnd) {
                                                        setTrimStart(val);
                                                        // Enforce max 60s
                                                        if (trimEnd - val > 60) {
                                                            setTrimEnd(val + 60);
                                                        }
                                                        if (videoRef.current) videoRef.current.currentTime = val;
                                                    }
                                                }}
                                                className="absolute inset-0 w-full opacity-0 cursor-pointer z-10"
                                            />
                                            <input
                                                type="range"
                                                aria-label="Video trim end"
                                                min="0"
                                                max={videoDuration}
                                                step="0.1"
                                                value={trimEnd}
                                                onChange={(e) => {
                                                    const val = parseFloat(e.target.value);
                                                    if (val > trimStart) {
                                                        // Enforce max 60s
                                                        if (val - trimStart <= 60) {
                                                            setTrimEnd(val);
                                                        } else {
                                                            setTrimEnd(trimStart + 60);
                                                        }
                                                    }
                                                }}
                                                className="absolute inset-0 w-full opacity-0 cursor-pointer z-10"
                                            />
                                        </div>

                                        <div className="flex justify-between font-mono text-xs font-bold text-muted-foreground">
                                            <span>{formatTime(trimStart)}</span>
                                            <span>{formatTime(trimEnd)}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                <div className="z-50 shrink-0 border-t border-cinema-blue/15 bg-surface-raised px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-4">
                    <div className="flex items-center gap-2">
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
                            className="pressable h-11 rounded-lg border border-cinema-cyan/20 bg-cinema-cyan/[0.07] px-4 text-cinema-cyan hover:bg-cinema-cyan/10"
                            onClick={() => fileInputRef.current?.click()}
                            title="Add Image"
                            aria-label="Add photo"
                        >
                            <ImageIcon className="h-5 w-5" aria-hidden="true" />
                            <span className="text-sm font-extrabold">Photo</span>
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
                            className="pressable h-11 rounded-lg border border-primary/20 bg-primary/[0.07] px-4 text-primary hover:bg-primary/10"
                            onClick={() => videoInputRef.current?.click()}
                            title="Add Video"
                            aria-label="Add video"
                        >
                            <VideoIcon className="h-5 w-5" aria-hidden="true" />
                            <span className="text-sm font-extrabold">Video</span>
                        </Button>
                        <span className="ml-auto hidden text-xs font-semibold text-muted-foreground sm:block">One photo or video per post</span>
                    </div>
                </div>
            </ModalContent>
        </Modal>
    );
}
