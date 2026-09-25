import type { Review } from '../types';
import { getReviewVerdictOption } from './reviewVerdict';
import { drawReviewShareLayout } from './reviewShareLayout';

export type ReviewShareFormat = 'square' | 'story' | 'landscape';

export const REVIEW_SHARE_FORMATS: Record<ReviewShareFormat, {
    label: string;
    detail: string;
    width: number;
    height: number;
}> = {
    square: { label: 'Square', detail: '1:1', width: 1080, height: 1080 },
    story: { label: 'Story', detail: '9:16', width: 1080, height: 1920 },
    landscape: { label: 'Wide', detail: '16:9', width: 1600, height: 900 },
};

type LoadedImage = { image: HTMLImageElement; release: () => void };
type ImageLoadOptions = { tmdbArtwork?: boolean };

const IMAGE_LOAD_TIMEOUT_MS = 7_000;
const MAX_SHARE_IMAGE_BYTES = 8 * 1024 * 1024;

function resolveImageSource(source: string, options: ImageLoadOptions) {
    // Older reviews may contain only the TMDB file path. Browser previews can
    // still render those paths in some contexts, but canvas export cannot.
    if (options.tmdbArtwork && /^\/[a-zA-Z0-9_-]+\.(?:avif|jpe?g|png|webp)$/i.test(source)) {
        return `https://image.tmdb.org/t/p/w780${source}`;
    }
    const resolved = new URL(source, window.location.origin);
    const isLocalAsset = resolved.origin === window.location.origin;
    if (!isLocalAsset && resolved.protocol !== 'https:') {
        throw new Error('Unsupported image source.');
    }
    return resolved.toString();
}

async function waitForImage(image: HTMLImageElement) {
    if (image.complete && image.naturalWidth > 0) return;
    await new Promise<void>((resolve, reject) => {
        image.addEventListener('load', () => resolve(), { once: true });
        image.addEventListener('error', () => reject(new Error('Image could not be loaded.')), { once: true });
    });
}

async function decodeImage(image: HTMLImageElement) {
    // Safari versions used by installed PWAs can reject or omit decode() even
    // after the image loaded. Falling back to load prevents a valid poster
    // from being discarded during canvas export.
    if (typeof image.decode === 'function') {
        try {
            await image.decode();
            return;
        } catch {
            // Continue to the broadly supported load-event path.
        }
    }
    await waitForImage(image);
}

async function loadImage(source?: string, options: ImageLoadOptions = {}): Promise<LoadedImage | null> {
    if (!source) return null;
    let objectUrl: string | null = null;
    let isLoaded = false;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), IMAGE_LOAD_TIMEOUT_MS);
    try {
        const resolvedSource = resolveImageSource(source, options);
        const response = await fetch(resolvedSource, { mode: 'cors', signal: controller.signal });
        if (!response.ok) return null;
        const contentLength = Number(response.headers.get('content-length') || 0);
        if (Number.isFinite(contentLength) && contentLength > MAX_SHARE_IMAGE_BYTES) return null;
        const blob = await response.blob();
        if (blob.size > MAX_SHARE_IMAGE_BYTES) return null;
        objectUrl = URL.createObjectURL(blob);
        const image = new Image();
        image.decoding = 'async';
        image.src = objectUrl;
        await decodeImage(image);
        isLoaded = true;
        return { image, release: () => URL.revokeObjectURL(objectUrl) };
    } catch {
        return null;
    } finally {
        window.clearTimeout(timeoutId);
        if (!isLoaded && objectUrl) URL.revokeObjectURL(objectUrl);
    }
}

export async function createReviewShareImage({
    review,
    format,
    url,
}: {
    review: Review;
    format: ReviewShareFormat;
    url: string;
}): Promise<Blob> {
    const dimensions = REVIEW_SHARE_FORMATS[format];
    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image creation is unavailable on this device.');

    await Promise.all([
        document.fonts?.load?.('450 54px Manrope'),
        document.fonts?.load?.('500 42px Manrope'),
        document.fonts?.load?.('600 28px Manrope'),
        document.fonts?.load?.('700 24px Manrope'),
        document.fonts?.load?.('900 20px Manrope'),
        document.fonts?.ready,
    ].filter(Boolean));
    const verdict = getReviewVerdictOption(review.rating);
    const accent = verdict?.accent || '#8b5cf6';
    const verdictLabel = verdict?.label || '';
    const [backdropAsset, posterAsset, markAsset] = await Promise.all([
        loadImage(review.movieBackdrop, { tmdbArtwork: true }),
        loadImage(review.moviePoster, { tmdbArtwork: true }),
        loadImage('/filmee-mark.svg'),
    ]);

    void url;

    try {
        drawReviewShareLayout(context, review, format, accent, verdictLabel, {
            backdrop: backdropAsset?.image || null,
            poster: posterAsset?.image || null,
            mark: markAsset?.image || null,
        });

        return await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Image creation failed.')), 'image/png', 0.96);
        });
    } finally {
        backdropAsset?.release();
        posterAsset?.release();
        markAsset?.release();
    }
}

export function reviewShareFileName(review: Review, format: ReviewShareFormat) {
    const safeMovie = review.movieTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'movie';
    return `filmee-${safeMovie}-${format}.png`;
}
