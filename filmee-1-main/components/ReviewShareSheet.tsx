import { isRaffleMovie } from '../utils/leaderboardContest';
import { Link } from 'react-router-dom';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Image as ImageIcon, Loader2, RectangleHorizontal, RectangleVertical, Send, Smartphone, Sparkles, X } from 'lucide-react';
import type { Review } from '../types';
import { getCanonicalReviewId } from '../utils/reviewLinks';
import { resolveReviewShareAuthor } from '../services/reviewShareAuthor';
import {
    createReviewShareImage,
    getAutomaticReviewShareFormat,
    getReviewShareArtworkSources,
    getReviewShareTheme,
    REVIEW_SHARE_FORMATS,
    reviewShareFileName,
    type ReviewShareArtworkByFormat,
    type ReviewShareFormat,
} from '../utils/reviewShareCard';
import { Button, Modal, ModalContent } from './ui';
import '../src/styles/review-share.css';
import {sharePreparedImage} from '../utils/imageShareActions';

interface ReviewShareSheetProps {
    isOpen: boolean;
    onClose: () => void;
    onAfterClose?: () => void;
    review: Review;
    isSpoilerRevealed: boolean;
}

type ShareStatus = 'idle' | 'working' | 'shared' | 'saved' | 'copied' | 'error';

const FORMAT_ICONS: Record<ReviewShareFormat, React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }>> = {
    square: ImageIcon,
    portrait: RectangleVertical,
    story: Smartphone,
    landscape: RectangleHorizontal,
    'landscape-4-3': RectangleHorizontal,
};

async function trackImage(event: 'review_image_generated' | 'review_image_downloaded' | 'review_image_shared' | 'review_image_save_sheet', format: ReviewShareFormat) {
    if (!import.meta.env.PROD || !navigator.onLine) return;
    try {
        const { loadAnalytics } = await import('../src/firebase');
        const analytics = await loadAnalytics();
        if (analytics) {
            const { logEvent } = await import('firebase/analytics');
            logEvent(analytics, event, { share_format: format === 'landscape-4-3' ? '4:3' : REVIEW_SHARE_FORMATS[format].detail });
        }
    } catch { /* Sharing remains available without analytics. */ }
}

export function ReviewShareSheet({ isOpen, onClose, onAfterClose, review, isSpoilerRevealed }: ReviewShareSheetProps) {
    const [theme, setTheme] = useState(getReviewShareTheme);
    const [format, setFormat] = useState<ReviewShareFormat>('square');
    const [automaticFormat, setAutomaticFormat] = useState<ReviewShareFormat | null>(null);
    const [status, setStatus] = useState<ShareStatus>('idle');
    const [errorMessage, setErrorMessage] = useState('');
    const [previewUrl, setPreviewUrl] = useState('');
    const [previewError, setPreviewError] = useState<'fit' | 'artwork' | null>(null);
    const manualSelection = useRef(false);
    const landscape = useRef<{ review: Review; image: Promise<Blob> } | null>(null);
    const [previewAttempt, setPreviewAttempt] = useState(0);
    const [preparedImage, setPreparedImage] = useState<{ review: Review; format: ReviewShareFormat; theme: ReturnType<typeof getReviewShareTheme>; blob: Blob } | null>(null);
    const [artworkByFormat, setArtworkByFormat] = useState<ReviewShareArtworkByFormat | null>(null);
    const [preparedShare, setPreparedShare] = useState<{ source: Review; review: Review } | null>(null);
    const imageActionLockRef = useRef(false);

    useEffect(() => {
        if (!isOpen) return;
        const syncTheme = () => setTheme(getReviewShareTheme());
        syncTheme();
        const observer = new MutationObserver(syncTheme);
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, [isOpen]);

    const canonicalUrl = useMemo(() => `${window.location.origin}/review/${getCanonicalReviewId(review)}`, [review]);
    const shareableReview = useMemo<Review>(() => (
        review.isSpoiler && !isSpoilerRevealed
            ? { ...review, text: `${review.userDisplayName} marked this review as containing spoilers. Open it on FILMEE when you're ready.` }
            : review
    ), [isSpoilerRevealed, review]);
    const preparedReview = preparedShare?.source === shareableReview ? preparedShare.review : null;
    const readyImage = preparedImage?.review === preparedReview && preparedImage?.format === format && preparedImage?.theme === theme ? preparedImage.blob : null;

    useEffect(() => {
        manualSelection.current = false;
        landscape.current = null;
        if (!isOpen) {
            setStatus('idle');
            setErrorMessage('');
            setArtworkByFormat(null);
            setAutomaticFormat(null);
            setPreparedShare(null);
            return;
        }
        let cancelled = false;
        void Promise.all([
            getReviewShareArtworkSources(shareableReview),
            getAutomaticReviewShareFormat(shareableReview).catch(() => 'story' as const),
            resolveReviewShareAuthor(shareableReview),
        ]).then(([artwork, selectedFormat, resolvedReview]) => {
            if (cancelled) return;
            setArtworkByFormat(artwork);
            setAutomaticFormat(selectedFormat);
            if (!manualSelection.current) setFormat(selectedFormat);
            setPreparedShare({ source: shareableReview, review: resolvedReview });
        });
        return () => { cancelled = true; };
    }, [isOpen, shareableReview]);

    useEffect(() => {
        setPreviewUrl('');
        setPreparedImage(null);
        setPreviewError(null);
        if (!isOpen || !artworkByFormat || !preparedReview) return undefined;
        let cancelled = false;
        let objectUrl = '';
        void (async () => {
            const sources = previewAttempt ? await getReviewShareArtworkSources(preparedReview) : artworkByFormat;
            if (cancelled) return null;
            if (format === 'landscape-4-3' && landscape.current?.review === preparedReview) return landscape.current.image;
            const image = createReviewShareImage({ review: preparedReview, format, theme, url: canonicalUrl, artwork: sources[format] });
            if (format === 'landscape-4-3') {
                // Keep one PNG (including in-flight work) while comparing formats in this sheet.
                landscape.current = { review: preparedReview, image };
                void image.catch(() => {
                    if (landscape.current?.image === image) landscape.current = null;
                });
            }
            void image.then(() => trackImage('review_image_generated', format), () => {});
            return image;
        })().then((blob) => {
            if (cancelled || !blob) return;
            objectUrl = URL.createObjectURL(blob);
            setPreviewUrl(objectUrl);
            setPreparedImage({ review: preparedReview, format, theme, blob });
        }).catch(error => {
            if (!cancelled) setPreviewError(format === 'landscape-4-3' && error instanceof RangeError ? 'fit' : 'artwork');
        });
        return () => {
            cancelled = true;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [artworkByFormat, canonicalUrl, format, isOpen, preparedReview, theme, previewAttempt]);

    const handleImageAction = async (action: 'share' | 'save') => {
        if (imageActionLockRef.current || status === 'working' || !preparedReview || !readyImage) return;
        imageActionLockRef.current = true;
        setStatus('working');
        setErrorMessage('');
        try {
            const file = new File([readyImage], reviewShareFileName(review, format), { type: 'image/png' });
            const result = await sharePreparedImage(file, {
                save: action === 'save',
                title: action === 'share' ? `${review.userDisplayName}'s review of ${review.movieTitle}` : `FILMEE review image — ${review.movieTitle}`,
                text: `A FILMEE review of ${review.movieTitle}${isRaffleMovie(review) ? ' @filmeeweb' : ''}`,
                url: canonicalUrl,
            });
            void trackImage(result === 'downloaded' ? 'review_image_downloaded'
                : result === 'save-sheet' ? 'review_image_save_sheet' : 'review_image_shared', format);
            setStatus(result === 'downloaded' || action === 'save' ? 'saved' : 'shared');
        } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') setStatus('idle');
            else {
                setStatus('error');
                setErrorMessage(error instanceof Error ? error.message : 'The share image could not be created.');
            }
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

    const previewAspect = {
        square: 'aspect-square max-w-[18rem]', portrait: 'aspect-[4/5] max-w-[16rem]',
        'landscape-4-3': 'aspect-[4/3] max-w-[26rem]',
        story: 'aspect-[9/16] max-w-[12rem]', landscape: 'aspect-[16/9] max-w-[20rem]',
    }[format];
    const successMessage = status === 'shared' ? 'Review card shared' : status === 'saved' ? 'Review card saved' : status === 'copied' ? 'Review link copied' : '';

    return (
        <Modal isOpen={isOpen} onClose={onClose} onAfterClose={onAfterClose} ariaLabel="Share review" className="review-share-dialog w-full max-w-xl">
            <ModalContent className="review-share-sheet flex w-full flex-col overflow-hidden rounded-[1.75rem] border border-border/70 bg-card shadow-[0_24px_80px_rgba(0,0,0,0.3)]">
                <header className="flex shrink-0 items-center justify-between border-b border-border/65 px-4 pb-3 pt-4 sm:px-5">
                    <div>
                        <span className="section-eyebrow">FILMEE studio</span>
                        <h2 className="mt-1.5 text-lg font-extrabold tracking-[-0.03em] text-foreground">Share this review</h2>
                    </div>
                    <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close share options" className="h-11 w-11 rounded-full border-transparent bg-transparent shadow-none"><X className="h-5 w-5" aria-hidden="true" /></Button>
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5" data-modal-scroll>
                    <div className={`review-share-preview relative mx-auto w-full overflow-hidden rounded-[1.35rem] border border-border bg-background shadow-[0_20px_54px_rgba(0,0,0,0.15)] ${previewAspect}`} role="region" aria-label={`${REVIEW_SHARE_FORMATS[format].label} share card preview`}>
                        {previewUrl
                            ? <img src={previewUrl} alt="Preview of the FILMEE review image" className="h-full w-full object-contain" />
                            : <div className="flex h-full items-center justify-center text-muted-foreground">{previewError ? <span className="px-5 text-center text-xs">Preview unavailable</span> : <Loader2 className="h-6 w-6 animate-spin" aria-label="Creating preview" />}</div>}
                    </div>

                    {previewError === 'fit' && <p role="alert" className="mt-3 text-center text-sm text-muted-foreground">
                        This review won’t fit in 4:3 at a readable size. Try the Story format.
                    </p>}
                    {previewError === 'artwork' && <div role="alert" className="mt-3 text-center text-sm text-muted-foreground">
                        <p>Movie artwork couldn’t load. Check your connection, then try again.</p>
                        <button type="button" className="mt-2 min-h-11 rounded-xl px-4 font-bold text-primary" onClick={() => { setStatus('idle'); setErrorMessage(''); setPreviewAttempt(attempt => attempt + 1); }}>Try again</button>
                    </div>}

                    <fieldset className="mt-5">
                        <legend className="text-xs font-extrabold text-foreground">Choose a format</legend>
                        {automaticFormat && <p className="mt-1 flex items-center gap-1.5 text-[11px] leading-5 text-muted-foreground"><Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />{REVIEW_SHARE_FORMATS[automaticFormat].label} was selected from the rendered review length.</p>}
                        <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Review image format">
                            {(Object.keys(REVIEW_SHARE_FORMATS) as ReviewShareFormat[]).map((option) => {
                                const details = REVIEW_SHARE_FORMATS[option];
                                const Icon = FORMAT_ICONS[option];
                                const isSelected = format === option;
                                const isUnavailable = option === 'square' && automaticFormat === 'story';
                                return (
                                    <button key={option} type="button" role="radio" aria-checked={isSelected} disabled={isUnavailable} onClick={() => { manualSelection.current = option !== 'square'; setFormat(option); setStatus('idle'); }}
                                        className={`${option === 'landscape-4-3' ? 'col-span-2' : ''} pressable flex min-h-[4.25rem] flex-col items-center justify-center rounded-2xl border px-2 transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${isSelected ? 'border-primary/45 bg-primary/10 text-foreground' : 'border-border/75 bg-muted/35 text-muted-foreground hover:bg-muted/65 hover:text-foreground'}`}>
                                        <Icon className="h-4 w-4" aria-hidden="true" />
                                        <span className="mt-1 text-xs font-extrabold">{details.label}</span>
                                        <span className="text-[9px] font-bold opacity-65">{isUnavailable ? 'Review needs Story' : `${details.detail} · ${details.width} × ${details.height}`}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </fieldset>
                    {isRaffleMovie(review) && <div className="mx-auto mt-3 max-w-md text-center text-[11px] leading-5 text-muted-foreground">
                        <p>₹1,000 BMS Gift Card raffle · November 4–30, 2026, EST. Follow <a href="https://x.com/filmeeweb" target="_blank" rel="noopener noreferrer" className="font-bold underline">@filmeeweb on X</a>, then post this card on your X timeline with its review link and tag @filmeeweb. Send the published X link to <Link to="/profile/teamfilmee" onClick={onClose} className="font-bold underline">@teamfilmee on Filmee</Link> for verification.</p>
                        <a className="mt-2 inline-flex min-h-11 items-center font-bold underline" href={`https://x.com/intent/post?${new URLSearchParams({ text: 'My Ramayana review on Filmee @filmeeweb', url: canonicalUrl })}`} target="_blank" rel="noopener noreferrer">Write X post with review link</a>
                        <p>Save the review image above and attach it to your X post. Opening X does not verify your entry.</p>
                    </div>}
                </div>

                <footer className="shrink-0 border-t border-border/65 bg-card px-4 pb-3 pt-3 sm:px-5 sm:pb-4">
                    <div className="grid grid-cols-[1fr_auto] gap-2">
                        <Button onClick={() => handleImageAction('share')} disabled={status === 'working' || !readyImage} className="min-h-12 gap-2 rounded-xl">
                            {previewError ? <ImageIcon className="h-4 w-4" aria-hidden="true" /> : status === 'working' || !readyImage ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : status === 'shared' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                            {previewError === 'fit' ? 'Choose another format' : previewError ? 'Artwork unavailable' : status === 'working' || !readyImage ? 'Preparing artwork' : 'Share image'}
                        </Button>
                        <Button variant="outline" size="icon" onClick={() => handleImageAction('save')} disabled={status === 'working' || !readyImage} aria-label="Save review image" className="h-12 w-12 rounded-xl"><Download className="h-4 w-4" aria-hidden="true" /></Button>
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
