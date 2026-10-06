import type { Review } from '../types';
import { fetchTMDB } from '../services/tmdbService';
import { getReviewVerdictOption } from './reviewVerdict';
import { getReviewRatingAccent } from './reviewRating';
import { drawReviewShareLayout, getReviewSharePageCount } from './reviewShareLayout';

export type ReviewShareFormat = 'square' | 'story' | 'landscape';
export type ReviewShareTheme = 'dark' | 'light';

export function getReviewShareTheme(): ReviewShareTheme {
    return document.documentElement.classList.contains('light') ? 'light' : 'dark';
}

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
export type ReviewShareArtworkSource = { backdrop?: string; poster?: string };
export type ReviewShareArtworkByFormat = Record<ReviewShareFormat, ReviewShareArtworkSource>;

type TmdbImage = {
    file_path?: string;
    width?: number;
    height?: number;
    vote_average?: number;
    iso_639_1?: string | null;
};

type TmdbImagesResponse = {
    backdrops?: TmdbImage[];
    posters?: TmdbImage[];
};

const IMAGE_LOAD_TIMEOUT_MS = 7_000;
const MAX_SHARE_IMAGE_BYTES = 8 * 1024 * 1024;
const artworkRequestCache = new Map<string, Promise<ReviewShareArtworkByFormat>>();

function tmdbFilePath(source?: string) {
    if (!source) return '';
    const match = source.match(/(?:image\.tmdb\.org\/t\/p\/(?:[^/]+))?(\/[a-zA-Z0-9_-]+\.(?:avif|jpe?g|png|webp))(?:\?.*)?$/i);
    return match?.[1] || '';
}

function rankImages(images: TmdbImage[], orientation: 'backdrop' | 'poster') {
    return images
        .filter((image): image is TmdbImage & { file_path: string } => Boolean(image.file_path))
        .filter((image) => {
            if (!image.width || !image.height) return true;
            const ratio = image.width / image.height;
            return orientation === 'backdrop' ? ratio > 1.15 : ratio < 1.15;
        })
        .sort((a, b) => {
            const languageScore = (image: TmdbImage) => image.iso_639_1 == null ? 2 : image.iso_639_1 === 'en' ? 1 : 0;
            const resolution = (image: TmdbImage) => (image.width || 0) * (image.height || 0);
            return languageScore(b) - languageScore(a)
                || (b.vote_average || 0) - (a.vote_average || 0)
                || resolution(b) - resolution(a);
        });
}

function uniqueSources(primary: string | undefined, images: TmdbImage[], size: 'w1280' | 'w780') {
    const sources: string[] = [];
    const seen = new Set<string>();
    const add = (source?: string) => {
        if (!source) return;
        const key = tmdbFilePath(source) || source;
        if (seen.has(key)) return;
        seen.add(key);
        sources.push(source);
    };
    add(primary);
    images.forEach((image) => add(image.file_path ? `https://image.tmdb.org/t/p/${size}${image.file_path}` : undefined));
    return sources;
}

export function chooseReviewShareArtworkSources(
    review: Review,
    images: TmdbImagesResponse = {},
): ReviewShareArtworkByFormat {
    const backdrops = uniqueSources(review.movieBackdrop, rankImages(images.backdrops || [], 'backdrop'), 'w1280');
    const posters = uniqueSources(review.moviePoster, rankImages(images.posters || [], 'poster'), 'w780');
    const wideBackdrop = backdrops[0];
    const squareBackdrop = backdrops.find((source) => (tmdbFilePath(source) || source) !== (tmdbFilePath(wideBackdrop) || wideBackdrop)) || wideBackdrop;
    const storyPoster = posters[0];

    return {
        landscape: { backdrop: wideBackdrop, poster: posters[0] },
        square: { backdrop: squareBackdrop, poster: posters[1] || posters[0] },
        story: { backdrop: backdrops[2] || squareBackdrop, poster: storyPoster },
    };
}

export function getReviewShareArtworkSources(review: Review): Promise<ReviewShareArtworkByFormat> {
    const fallback = chooseReviewShareArtworkSources(review);
    if (!/^\d+$/.test(review.movieId)) return Promise.resolve(fallback);

    const mediaType = review.mediaType === 'tv' ? 'tv' : 'movie';
    const cacheKey = `${mediaType}:${review.movieId}:${review.movieBackdrop || ''}:${review.moviePoster || ''}`;
    const cached = artworkRequestCache.get(cacheKey);
    if (cached) return cached;

    const request = fetchTMDB(`/${mediaType}/${review.movieId}/images`, { include_image_language: 'en,null' })
        .then((response: TmdbImagesResponse) => chooseReviewShareArtworkSources(review, response))
        .catch(() => fallback);
    artworkRequestCache.set(cacheKey, request);
    return request;
}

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
    if (image.complete) {
        if (image.naturalWidth > 0) return;
        // decode() may reject after the error event already fired.
        throw new Error('Image could not be loaded.');
    }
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

async function loadFirstImage(sources: Array<string | undefined>, options: ImageLoadOptions = {}) {
    const attempted = new Set<string>();
    for (const source of sources) {
        if (!source || attempted.has(source)) continue;
        attempted.add(source);
        const loaded = await loadImage(source, options);
        if (loaded) return loaded;
    }
    return null;
}

async function renderReviewShareImages({
    review,
    format,
    url,
    artwork,
    theme = getReviewShareTheme(),
    allPages = false,
}: {
    review: Review;
    format: ReviewShareFormat;
    url: string;
    artwork?: ReviewShareArtworkSource;
    theme?: ReviewShareTheme;
    allPages?: boolean;
}): Promise<Blob[]> {
    const dimensions = REVIEW_SHARE_FORMATS[format];
    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image creation is unavailable on this device.');

    await Promise.all([
        document.fonts?.load?.('450 54px Manrope'),
        document.fonts?.load?.('800 42px Manrope'),
        document.fonts?.load?.('600 28px Manrope'),
        document.fonts?.load?.('700 28px Manrope'),
        document.fonts?.load?.('900 20px Manrope'),
        document.fonts?.ready,
    ].filter(Boolean));
    const verdict = review.ratingMode === 'stars' ? null : getReviewVerdictOption(review.rating);
    const accent = getReviewRatingAccent(review.rating, review.ratingMode);
    const verdictLabel = verdict?.label || '';
    const [posterAsset, avatarAsset, markAsset] = await Promise.all([
        loadFirstImage([review.moviePoster, artwork?.poster, review.movieBackdrop, artwork?.backdrop], { tmdbArtwork: true }),
        loadImage(review.userAvatar),
        loadImage('/filmee-mark.svg'),
    ]);

    void url;

    try {
        const count = allPages ? getReviewSharePageCount(context, review, format, verdictLabel) : 1;
        const blobs: Blob[] = [];
        for (let page = 0; page < count; page++) {
            drawReviewShareLayout(context, review, format, accent, verdictLabel, {
                poster: posterAsset?.image || null,
                avatar: avatarAsset?.image || null,
                mark: markAsset?.image || null,
            }, theme, page);
            blobs.push(await new Promise<Blob>((resolve, reject) => {
                canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Image creation failed.')), 'image/png', 0.96);
            }));
        }
        return blobs;
    } finally {
        posterAsset?.release();
        avatarAsset?.release();
        markAsset?.release();
    }
}

type ReviewShareImageOptions = Omit<Parameters<typeof renderReviewShareImages>[0], 'allPages'>;

/** Single-page exports remain available to callers that only need the first image. */
export async function createReviewShareImage(options: ReviewShareImageOptions): Promise<Blob> {
    return (await renderReviewShareImages(options))[0];
}

/** Full wide reviews are paginated at a readable size; other formats remain one image. */
export function createReviewShareImages(options: ReviewShareImageOptions): Promise<Blob[]> {
    return renderReviewShareImages({ ...options, allPages: true });
}

export function reviewShareFileName(review: Review, format: ReviewShareFormat, page?: number) {
    const safeMovie = review.movieTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'movie';
    return `filmee-${safeMovie}-${format}${page ? `-${page}` : ''}.png`;
}
