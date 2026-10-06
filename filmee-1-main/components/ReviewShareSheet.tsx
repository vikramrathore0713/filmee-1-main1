import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, Download, Image as ImageIcon, Loader2, Monitor, Send, Smartphone, X } from 'lucide-react';
import type { Review } from '../types';
import { getCanonicalReviewId } from '../utils/reviewLinks';
import {
    createReviewShareImages,
    getReviewShareArtworkSources,
    getReviewShareTheme,
    REVIEW_SHARE_FORMATS,
    reviewShareFileName,
    type ReviewShareArtworkByFormat,
    type ReviewShareFormat,
} from '../utils/reviewShareCard';
import { createReviewShareArchive } from '../utils/reviewShareArchive';
import { Button, Modal, ModalContent } from './ui';
import '../src/styles/review-share.css';

interface ReviewShareSheetProps {
    isOpen: boolean;
    onClose: () => void;
    onAfterClose?: () => void;
    review: Review;
    isSpoilerRevealed: boolean;
}

type ShareStatus = 'idle' | 'working' | 'shared' | 'saved' | 'saved-page' | 'copied' | 'error';

const FORMAT_ICONS: Record<ReviewShareFormat, React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }>> = {
    square: ImageIcon,
    story: Smartphone,
    landscape: Monitor,
};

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

export function ReviewShareSheet({ isOpen, onClose, onAfterClose, review, isSpoilerRevealed }: ReviewShareSheetProps) {
    const [theme, setTheme] = useState(getReviewShareTheme);
    const [format, setFormat] = useState<ReviewShareFormat>('story');
    const [status, setStatus] = useState<ShareStatus>('idle');
    const [errorMessage, setErrorMessage] = useState('');
    const [previewUrls, setPreviewUrls] = useState<string[]>([]);
    const [pageIndex, setPageIndex] = useState(0);
    const previewUrl = previewUrls[pageIndex] || '';
    const pageCount = previewUrls.length;
    const [previewError, setPreviewError] = useState(false);
    const [artworkByFormat, setArtworkByFormat] = useState<ReviewShareArtworkByFormat | null>(null);
    const imageActionLockRef = useRef(false);

    useEffect(() => {
        if (!isOpen) return;
        const syncTheme = () => setTheme(getReviewShareTheme());
        syncTheme();
        const observer = new MutationObserver(syncTheme);
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, [isOpen]);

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
            setArtworkByFormat(null);
        }
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return undefined;
        let cancelled = false;
        setArtworkByFormat(null);
        void getReviewShareArtworkSources(shareableReview).then((artwork) => {
            if (!cancelled) setArtworkByFormat(artwork);
        });
        return () => {
            cancelled = true;
        };
    }, [isOpen, shareableReview]);

    useEffect(() => {
        if (!isOpen || !artworkByFormat) return undefined;
        let cancelled = false;
        let objectUrls: string[] = [];
        setPreviewUrls([]);
        setPageIndex(0);
        setPreviewError(false);
        createReviewShareImages({
            review: shareableReview,
            format,
            theme,
            url: canonicalUrl,
            artwork: artworkByFormat[format],
        }).then((blobs) => {
            if (cancelled) return;
            objectUrls = blobs.map(blob => URL.createObjectURL(blob));
            setPreviewUrls(objectUrls);
        }).catch(() => { if (!cancelled) setPreviewError(true); });
        return () => {
            cancelled = true;
            objectUrls.forEach(url => URL.revokeObjectURL(url));
        };
    }, [artworkByFormat, canonicalUrl, format, isOpen, shareableReview, theme]);

    const handleImageAction = async (action: 'share' | 'save' | 'save-page') => {
        if (imageActionLockRef.current || status === 'working') return;
        imageActionLockRef.current = true;
        setStatus('working');
        setErrorMessage('');

        try {
            const artwork = artworkByFormat || await getReviewShareArtworkSources(shareableReview);
            const blobs = await createReviewShareImages({
                review: shareableReview,
                format,
                theme: getReviewShareTheme(),
                url: canonicalUrl,
                artwork: artwork[format],
            });
            const allFiles = blobs.map((blob, index) => new File([blob],
                reviewShareFileName(review, format, blobs.length > 1 ? index + 1 : undefined), { type: 'image/png' }));
            const files = action === 'save-page' ? [allFiles[Math.min(pageIndex, allFiles.length - 1)]] : allFiles;
            const canShare = (items: File[]) => typeof navigator.share === 'function'
                && (typeof navigator.canShare !== 'function' || navigator.canShare({ files: items }));
            const nativeSave = isAppleMobileDevice();
            if (canShare(files) && (action === 'share' || nativeSave)) {
                await navigator.share({
                    title: action === 'share'
                        ? `${review.userDisplayName}'s review of ${review.movieTitle}`
                        : `FILMEE review image — ${review.movieTitle}`,
                    ...(action === 'share'
                        ? { text: `A FILMEE review of ${review.movieTitle}`, url: canonicalUrl }
                        : {}),
                    files,
                });
                setStatus(action === 'share' ? 'shared' : action === 'save-page' ? 'saved-page' : 'saved');
                return;
            }

            if (files.length > 1) {
                const archive = await createReviewShareArchive(files);
                const archiveName = reviewShareFileName(review, format).replace(/\.png$/, '.zip');
                const archiveFile = new File([archive], archiveName, { type: archive.type });
                if (nativeSave && canShare([archiveFile])) {
                    await navigator.share({ title: `FILMEE review images — ${review.movieTitle}`, files: [archiveFile] });
                } else saveBlob(archive, archiveName);
            } else saveBlob(files[0], files[0].name);
            setStatus(action === 'save-page' ? 'saved-page' : 'saved');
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

    const previewAspect = format === 'square'
        ? 'aspect-square max-w-[18rem]'
        : format === 'story'
            ? 'aspect-[9/16] max-w-[12rem]'
            : 'aspect-video max-w-[24rem]';
    const successMessage = status === 'shared'
        ? (pageCount > 1 ? 'Review images shared' : 'Review card shared')
        : status === 'saved'
            ? (pageCount > 1 ? 'Review images saved' : 'Review card saved')
            : status === 'saved-page'
                ? 'Review image saved'
            : status === 'copied'
                ? 'Review link copied'
                : '';

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            onAfterClose={onAfterClose}
            ariaLabel="Share review"
            className="review-share-dialog w-full max-w-xl"
        >
            <ModalContent className="review-share-sheet flex w-full flex-col overflow-hidden rounded-[1.75rem] border border-border/70 bg-card shadow-[0_24px_80px_rgba(0,0,0,0.3)]">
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
                    <div className={`review-share-preview relative mx-auto w-full overflow-hidden rounded-[1.35rem] border border-border bg-background shadow-[0_20px_54px_rgba(0,0,0,0.15)] ${previewAspect}`} role="region" aria-label={`${REVIEW_SHARE_FORMATS[format].label} share card preview`}>
                        {previewUrl ? <img src={previewUrl} alt="Preview of the review image" className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center text-muted-foreground">{previewError ? <span className="px-5 text-center text-xs">Preview unavailable</span> : <Loader2 className="h-6 w-6 animate-spin" aria-label="Creating preview" />}</div>}
                    </div>

                    {pageCount > 1 && <div className="mx-auto mt-3 max-w-sm">
                        <div className="flex items-center justify-between gap-3" aria-label="Review image pages">
                            <Button variant="ghost" size="icon" aria-label="Previous review image" disabled={pageIndex === 0}
                                onClick={() => setPageIndex(index => Math.max(0, index - 1))} className="h-11 w-11">
                                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            <span className="text-xs font-bold text-foreground" aria-live="polite">Image {pageIndex + 1} of {pageCount}</span>
                            <Button variant="ghost" size="icon" aria-label="Next review image" disabled={pageIndex === pageCount - 1}
                                onClick={() => setPageIndex(index => Math.min(pageCount - 1, index + 1))} className="h-11 w-11">
                                <ChevronRight className="h-4 w-4" aria-hidden="true" />
                            </Button>
                        </div>
                        <p className="text-center text-[11px] leading-5 text-muted-foreground">Your full review spans {pageCount} images to keep the text readable. Share them together, download a ZIP, or save one image at a time.</p>
                        <button type="button" disabled={status === 'working'} onClick={() => handleImageAction('save-page')}
                            className="pressable mt-1 min-h-11 w-full rounded-xl text-xs font-bold text-foreground hover:bg-muted/55">
                            Save this image
                        </button>
                    </div>}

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
                    <p className="mx-auto mt-3 max-w-md text-center text-[11px] leading-5 text-muted-foreground">Two-ticket contest: share your review, then send the published Twitter post link to <a href="https://x.com/iamharryghai" target="_blank" rel="noopener noreferrer" className="font-bold text-foreground underline underline-offset-2">@iamharryghai</a> for approval. Only reviews published October 31–December 10, 2026 qualify.</p>
                </div>

                <footer className="shrink-0 border-t border-border/65 bg-card px-4 pb-3 pt-3 sm:px-5 sm:pb-4">
                    <div className="grid grid-cols-[1fr_auto] gap-2">
                        <Button onClick={() => handleImageAction('share')} disabled={status === 'working' || !artworkByFormat} className="min-h-12 gap-2 rounded-xl">
                            {status === 'working' || !artworkByFormat ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : status === 'shared' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                            {status === 'working' || !artworkByFormat ? 'Preparing artwork' : pageCount > 1 ? 'Share images' : 'Share image'}
                        </Button>
                        <Button variant="outline" size="icon" onClick={() => handleImageAction('save')} disabled={status === 'working' || !artworkByFormat} aria-label={pageCount > 1 ? 'Save all review images' : 'Save review image'} className="h-12 w-12 rounded-xl">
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
