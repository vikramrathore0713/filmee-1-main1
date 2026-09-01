import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Image as ImageIcon, Loader2, Monitor, Send, Smartphone, X } from 'lucide-react';
import type { Review } from '../types';
import { getCanonicalReviewId } from '../utils/reviewLinks';
import {
    createReviewShareImage,
    REVIEW_SHARE_FORMATS,
    reviewShareFileName,
    type ReviewShareFormat,
} from '../utils/reviewShareCard';
import { getReviewVerdictOption } from '../utils/reviewVerdict';
import { Button, Modal, ModalContent } from './ui';
import { VerdictTag } from './VerdictTag';

interface ReviewShareSheetProps {
    isOpen: boolean;
    onClose: () => void;
    review: Review;
    isSpoilerRevealed: boolean;
}

type ShareStatus = 'idle' | 'working' | 'shared' | 'saved' | 'copied' | 'error';

const FORMAT_ICONS: Record<ReviewShareFormat, React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }>> = {
    portrait: ImageIcon,
    story: Smartphone,
    landscape: Monitor,
};

const PREVIEW_LINE_LIMITS: Record<ReviewShareFormat, { lines: number; fallbackCharacters: number }> = {
    portrait: { lines: 5, fallbackCharacters: 180 },
    story: { lines: 6, fallbackCharacters: 230 },
    landscape: { lines: 4, fallbackCharacters: 280 },
};

function isLikelyPreviewTruncated(text: string, format: ReviewShareFormat) {
    const limits = PREVIEW_LINE_LIMITS[format];
    return Array.from(text).length > limits.fallbackCharacters
        || text.replace(/\r/g, '').split('\n').length > limits.lines;
}

function saveBlob(blob: Blob, fileName: string) {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Some installed mobile browsers begin a download asynchronously.
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
}

function isAppleMobileDevice() {
    const navigatorWithPlatform = navigator as Navigator & { userAgentData?: { platform?: string } };
    const platform = navigatorWithPlatform.userAgentData?.platform || navigator.platform || '';
    return /iPad|iPhone|iPod/.test(navigator.userAgent)
        || (/Mac/.test(platform) && navigator.maxTouchPoints > 1);
}

export function ReviewShareSheet({ isOpen, onClose, review, isSpoilerRevealed }: ReviewShareSheetProps) {
    const [format, setFormat] = useState<ReviewShareFormat>('portrait');
    const [status, setStatus] = useState<ShareStatus>('idle');
    const [errorMessage, setErrorMessage] = useState('');
    const [failedArtwork, setFailedArtwork] = useState<Set<string>>(() => new Set());
    const [isAvatarFailed, setIsAvatarFailed] = useState(false);
    const [isMarkFailed, setIsMarkFailed] = useState(false);
    const [isPreviewTruncated, setIsPreviewTruncated] = useState(false);
    const previewCopyRef = useRef<HTMLParagraphElement>(null);
    const imageActionLockRef = useRef(false);
    const verdict = getReviewVerdictOption(review.rating);

    const canonicalUrl = useMemo(
        () => `${window.location.origin}/review/${getCanonicalReviewId(review)}`,
        [review],
    );
    const shareableReview = useMemo<Review>(() => (
        review.isSpoiler && !isSpoilerRevealed
            ? {
                ...review,
                text: `${review.userDisplayName} marked this review as containing spoilers. Open it on FILMEE when you're ready.`,
            }
            : review
    ), [isSpoilerRevealed, review]);

    useEffect(() => {
        if (!isOpen) {
            setStatus('idle');
            setErrorMessage('');
        }
    }, [isOpen]);

    useEffect(() => {
        setFailedArtwork(new Set());
        setIsAvatarFailed(false);
        setIsMarkFailed(false);
    }, [review.id, review.movieBackdrop, review.moviePoster, review.userAvatar]);

    const handleImageAction = async (action: 'share' | 'save') => {
        if (imageActionLockRef.current || status === 'working') return;
        imageActionLockRef.current = true;
        setStatus('working');
        setErrorMessage('');

        try {
            const blob = await createReviewShareImage({ review: shareableReview, format, url: canonicalUrl });
            const fileName = reviewShareFileName(review, format);
            const file = new File([blob], fileName, { type: 'image/png' });
            const canShareFile = typeof navigator.share === 'function'
                && (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] }));

            // iOS Home Screen apps cannot reliably honor an anchor's download
            // attribute. Its native file sheet includes Save Image, so use it
            // for the save action while preserving a direct download elsewhere.
            if (canShareFile && (action === 'share' || isAppleMobileDevice())) {
                await navigator.share({
                    title: action === 'share'
                        ? `${review.userDisplayName}'s review of ${review.movieTitle}`
                        : `FILMEE review image — ${review.movieTitle}`,
                    ...(action === 'share'
                        ? { text: `A FILMEE review of ${review.movieTitle}`, url: canonicalUrl }
                        : {}),
                    files: [file],
                });
                setStatus(action === 'share' ? 'shared' : 'saved');
                return;
            }

            saveBlob(blob, fileName);
            setStatus('saved');
        } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') {
                setStatus('idle');
                return;
            }
            setStatus('error');
            setErrorMessage(error instanceof Error ? error.message : 'The share image could not be created.');
        } finally {
            imageActionLockRef.current = false;
        }
    };

    const handleCopyLink = async () => {
        try {
            await navigator.clipboard.writeText(canonicalUrl);
            setStatus('copied');
        } catch {
            setStatus('error');
            setErrorMessage('The review link could not be copied on this device.');
        }
    };

    const previewAspect = format === 'portrait'
        ? 'aspect-[4/5] max-w-[16rem]'
        : format === 'story'
            ? 'aspect-[9/16] max-w-[12rem]'
            : 'aspect-video max-w-[24rem]';
    const previewCopyLines = format === 'story' ? 'line-clamp-6' : format === 'landscape' ? 'line-clamp-4' : 'line-clamp-5';
    const artworkCandidates = format === 'landscape'
        ? [review.movieBackdrop, review.moviePoster]
        : [review.moviePoster, review.movieBackdrop];
    const previewArtwork = artworkCandidates.find((source): source is string => Boolean(source && !failedArtwork.has(source)));
    const movieInitial = review.movieTitle.trim().charAt(0).toUpperCase() || 'F';
    const successMessage = status === 'shared'
        ? 'Review card shared'
        : status === 'saved'
            ? 'Review card saved'
            : status === 'copied'
                ? 'Review link copied'
                : '';

    useEffect(() => {
        const copy = previewCopyRef.current;
        const updateTruncation = () => {
            const measuredTruncation = Boolean(copy && copy.clientHeight > 0 && copy.scrollHeight > copy.clientHeight + 1);
            setIsPreviewTruncated(measuredTruncation || isLikelyPreviewTruncated(shareableReview.text, format));
        };

        updateTruncation();
        if (!copy || typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(updateTruncation);
        observer.observe(copy);
        return () => observer.disconnect();
    }, [format, isOpen, shareableReview.text]);

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            ariaLabel="Share review"
            className="flex h-full w-full items-end justify-center sm:items-center sm:p-5"
        >
            <ModalContent className="flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[1.75rem] border border-border/70 bg-card shadow-[0_-24px_80px_rgba(0,0,0,0.22)] sm:rounded-[1.75rem]">
                <header className="flex shrink-0 items-center justify-between border-b border-border/65 px-4 pb-3 pt-4 sm:px-5">
                    <div>
                        <span className="section-eyebrow">FILMEE studio</span>
                        <h2 className="mt-1.5 text-lg font-extrabold tracking-[-0.03em] text-foreground">Share this review</h2>
                    </div>
                    <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close share options" className="h-11 w-11 rounded-full border-transparent bg-transparent shadow-none">
                        <X className="h-5 w-5" aria-hidden="true" />
                    </Button>
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5" data-modal-scroll>
                    <div
                        className={`review-share-preview relative mx-auto w-full overflow-hidden rounded-[1.35rem] border border-white/10 bg-[#090b10] text-white shadow-[0_20px_54px_rgba(0,0,0,0.3)] ${previewAspect}`}
                        role="region"
                        aria-label={`${REVIEW_SHARE_FORMATS[format].label} share card preview`}
                    >
                        <div
                            data-review-share-artwork-fallback
                            className="absolute inset-0 flex items-center justify-center overflow-hidden bg-[#090b10]"
                            style={{
                                background: `radial-gradient(circle at 78% 14%, ${verdict?.accent || '#8b5cf6'}55, transparent 46%), linear-gradient(145deg, ${verdict?.accent || '#8b5cf6'}42, #111522 46%, #07090e)`,
                            }}
                            aria-hidden="true"
                        >
                            <span className="select-none text-[10rem] font-black leading-none text-white/[0.055]">{movieInitial}</span>
                        </div>
                        {previewArtwork && (
                            <img
                                src={previewArtwork}
                                alt=""
                                data-review-share-preview-artwork
                                onError={() => setFailedArtwork((current) => new Set(current).add(previewArtwork))}
                                className="absolute inset-0 h-full w-full object-cover brightness-[0.76] saturate-[0.84]"
                            />
                        )}
                        <div
                            className="absolute inset-0"
                            style={{
                                '--share-accent': verdict?.accent || '#8b5cf6',
                                background: format === 'landscape'
                                    ? 'linear-gradient(90deg, rgba(3,5,9,0.72) 0%, rgba(3,5,9,0.48) 48%, rgba(3,5,9,0.7) 100%)'
                                    : 'radial-gradient(ellipse 84% 48% at 100% 18%, rgba(2,4,8,0.84) 0%, rgba(2,4,8,0.58) 38%, transparent 76%), radial-gradient(ellipse 62% 34% at 0% 100%, rgba(2,4,8,0.78) 0%, rgba(2,4,8,0.5) 42%, transparent 82%), linear-gradient(to bottom, rgba(3,5,9,0.3), rgba(3,5,9,0.18) 42%, rgba(3,5,9,0.72))',
                            } as React.CSSProperties}
                        />
                        <div className="relative h-full">
                            <div className="absolute left-5 top-5 flex items-center gap-2">
                                {!isMarkFailed ? (
                                    <img src="/filmee-mark.svg" alt="" onError={() => setIsMarkFailed(true)} className="h-6 w-6" />
                                ) : (
                                    <span className="relative h-6 w-6" aria-hidden="true">
                                        <span className="absolute right-0 top-0 h-3.5 w-3.5 rounded-[3px] bg-white/95" />
                                        <span className="absolute bottom-0 left-0 h-3.5 w-3.5 rounded-[3px] bg-[#9d82f1]" />
                                    </span>
                                )}
                                <span className="text-[11px] font-black tracking-[0.17em]">FILMEE</span>
                            </div>

                            <div className={`absolute bottom-5 left-5 min-w-0 ${format === 'landscape' ? 'w-[38%]' : 'w-[39%]'}`}>
                                <span className={`${format === 'landscape' ? 'text-[16px]' : 'text-[14px]'} block line-clamp-3 font-extrabold leading-[1.12] tracking-[-0.03em] [overflow-wrap:anywhere]`}>{review.movieTitle}</span>
                                {review.movieYear && <span className="mt-1.5 block text-[8px] font-semibold text-white/55">{review.movieYear}</span>}
                                <div className="mt-2 h-6 origin-left scale-[0.82]"><VerdictTag rating={review.rating} variant="feed" /></div>
                            </div>

                            <div className={`absolute right-5 min-w-0 ${format === 'landscape' ? 'top-[18%] w-[51%]' : 'top-[19%] w-[58%]'}`}>
                                <div className="flex min-w-0 items-center gap-2 text-[11px] font-bold">
                                    <span className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-white/10" aria-hidden="true">
                                        <span>{review.userDisplayName.charAt(0).toUpperCase()}</span>
                                        {review.userAvatar && !isAvatarFailed && (
                                            <img src={review.userAvatar} alt="" onError={() => setIsAvatarFailed(true)} className="absolute inset-0 h-full w-full object-cover" />
                                        )}
                                    </span>
                                    <span className="min-w-0 leading-tight">
                                        <span className="block truncate font-extrabold">{review.userDisplayName}</span>
                                        <span className="mt-0.5 block truncate text-[8px] font-semibold text-white/50">@{review.userUsername}</span>
                                    </span>
                                </div>
                                <div className="relative mt-3 border-l border-white/16 pl-3">
                                    <span className="absolute -left-px top-0 h-7 w-px" style={{ backgroundColor: verdict?.accent || '#8b5cf6' }} aria-hidden="true" />
                                    <p
                                        ref={previewCopyRef}
                                        data-review-share-preview-copy
                                        className={`whitespace-pre-wrap text-[12px] font-semibold leading-[1.45] tracking-[-0.01em] text-white/95 [overflow-wrap:anywhere] ${previewCopyLines}`}
                                    >
                                        {shareableReview.text}
                                    </p>
                                    {isPreviewTruncated && (
                                        <span className="mt-2 flex items-center gap-1.5 text-[6px] font-black uppercase tracking-[0.11em] text-white/58">
                                            <span className="h-1 w-1 rounded-full" style={{ backgroundColor: verdict?.accent || '#8b5cf6' }} aria-hidden="true" />
                                            Full review on FILMEE
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    <fieldset className="mt-5">
                        <legend className="text-xs font-extrabold text-foreground">Choose a format</legend>
                        <div className="mt-2 grid grid-cols-3 gap-2">
                            {(Object.keys(REVIEW_SHARE_FORMATS) as ReviewShareFormat[]).map((option) => {
                                const details = REVIEW_SHARE_FORMATS[option];
                                const Icon = FORMAT_ICONS[option];
                                const isSelected = format === option;
                                return (
                                    <button
                                        key={option}
                                        type="button"
                                        role="radio"
                                        aria-checked={isSelected}
                                        onClick={() => setFormat(option)}
                                        className={`pressable flex min-h-[4.25rem] flex-col items-center justify-center rounded-2xl border px-2 transition-colors ${isSelected ? 'border-primary/45 bg-primary/10 text-foreground' : 'border-border/75 bg-muted/35 text-muted-foreground hover:bg-muted/65 hover:text-foreground'}`}
                                    >
                                        <Icon className="h-4 w-4" aria-hidden="true" />
                                        <span className="mt-1 text-xs font-extrabold">{details.label}</span>
                                        <span className="text-[9px] font-bold opacity-65">{details.detail}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </fieldset>
                </div>

                <footer className="shrink-0 border-t border-border/65 bg-card px-4 pb-[calc(0.85rem+env(safe-area-inset-bottom))] pt-3 sm:px-5 sm:pb-4">
                    <div className="grid grid-cols-[1fr_auto] gap-2">
                        <Button onClick={() => handleImageAction('share')} disabled={status === 'working'} className="min-h-12 gap-2 rounded-xl">
                            {status === 'working' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : status === 'shared' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                            {status === 'working' ? 'Creating card' : 'Share image'}
                        </Button>
                        <Button variant="outline" size="icon" onClick={() => handleImageAction('save')} disabled={status === 'working'} aria-label="Save review image" className="h-12 w-12 rounded-xl">
                            <Download className="h-4 w-4" aria-hidden="true" />
                        </Button>
                    </div>
                    <button type="button" onClick={handleCopyLink} className="pressable mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-xs font-extrabold text-muted-foreground hover:bg-muted/55 hover:text-foreground">
                        {status === 'copied' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                        {status === 'copied' ? 'Link copied' : 'Copy review link'}
                    </button>
                    {successMessage && <p role="status" aria-live="polite" className="sr-only">{successMessage}</p>}
                    {status === 'error' && <p role="alert" className="mt-2 text-center text-xs font-semibold text-rose-600 dark:text-rose-400">{errorMessage}</p>}
                </footer>
            </ModalContent>
        </Modal>
    );
}
