import type { Review } from '../types';
import { fetchTMDB } from '../services/tmdbService';
import { getReviewVerdictOption } from './reviewVerdict';
import { getReviewRatingAccent } from './reviewRating';
import { createLayoutPlan, drawReviewShareLayout, reviewFitsShareFormat } from './reviewShareLayout';
import { getPosterGlow } from './posterGlow';
import { tmdbArtworkRequest } from '../shared/tmdbArtwork.js';
import { limitedImageBytes } from '../shared/limitedImage';
import { recordArtworkDiagnostic } from './artworkDiagnostics';

export type ReviewShareFormat = 'square' | 'portrait' | 'story' | 'landscape';
export type ReviewShareTheme = 'dark' | 'light';

export function getReviewShareTheme(): ReviewShareTheme {
    // Export cards keep the Filmee near-black treatment in either app theme.
    return 'dark';
}

export const REVIEW_SHARE_FORMATS: Record<ReviewShareFormat, {
    label: string;
    detail: string;
    width: number;
    height: number;
}> = {
    square: { label: 'Square', detail: '1:1', width: 1080, height: 1080 },
    portrait: { label: 'Portrait', detail: '4:5', width: 1080, height: 1350 },
    story: { label: 'Story', detail: '9:16', width: 1080, height: 1920 },
    landscape: { label: 'Landscape', detail: '4:3', width: 2400, height: 1800 },
};

type LoadedImage = { image: HTMLImageElement; source: string; release: () => void };
type ImageLoadOptions = { tmdbArtwork?: boolean; tmdbSize?: 'w780' | 'w1280' };
export type ReviewShareArtworkSource = { backdrop?: string; poster?: string; metadataUnavailable?: boolean };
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
    const primaryBackdrop = backdrops[0];
    const squareBackdrop = backdrops[1] || primaryBackdrop;
    const primaryPoster = posters[0];

    return {
        square: { backdrop: squareBackdrop, poster: posters[1] || posters[0] },
        portrait: { backdrop: primaryBackdrop, poster: primaryPoster },
        story: { backdrop: primaryBackdrop, poster: primaryPoster },
        landscape: { backdrop: primaryBackdrop, poster: primaryPoster },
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
        .catch(() => {
            artworkRequestCache.delete(cacheKey);
            return Object.fromEntries(Object.entries(fallback).map(([format, source]) => [format, { ...source, metadataUnavailable: true }])) as ReviewShareArtworkByFormat;
        });
    artworkRequestCache.set(cacheKey, request);
    return request;
}

function resolveImageSource(source: string, options: ImageLoadOptions) {
    // Legacy uploads are stored inline on profiles and review snapshots. They
    // are valid canvas sources too; keep the same byte limit as fetched images.
    if (/^data:/i.test(source)) {
        const comma = source.indexOf(',');
        if (comma < 0 || !/^data:image\/(?:jpeg|png|webp|gif|avif);base64$/i.test(source.slice(0, comma))
            || source.length - comma - 1 > Math.ceil(MAX_SHARE_IMAGE_BYTES / 3) * 4
            || !/^[A-Za-z0-9+/]+={0,2}$/.test(source.slice(comma + 1))) {
            throw new Error('Unsupported image source.');
        }
        return source;
    }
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

async function loadResolvedImage(source: string, route: 'filmee' | 'tmdb' | 'other'): Promise<LoadedImage | null> {
    let objectUrl: string | null = null, isLoaded = false, timedOut = false;
    let stage: 'network' | 'decode' = 'network';
    const controller = new AbortController();
    let timeoutId: number;
    const deadline = new Promise<never>((_, reject) => {
        timeoutId = window.setTimeout(() => {
            timedOut = true; controller.abort(); reject(new DOMException('Artwork timed out', 'TimeoutError'));
        }, IMAGE_LOAD_TIMEOUT_MS);
    });
    try {
        return await Promise.race([deadline, (async () => {
            const response = await fetch(source, { mode: 'cors', signal: controller.signal });
            if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            if (!response.ok) { recordArtworkDiagnostic({ route, result: 'http', status: response.status }); return null; }
            const bytes = await limitedImageBytes(response, MAX_SHARE_IMAGE_BYTES);
            if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            const blob = new Blob([bytes as BlobPart], { type: response.headers.get('content-type') || '' });
            stage = 'decode';
            objectUrl = URL.createObjectURL(blob);
            const image = new Image(); image.decoding = 'async'; image.src = objectUrl;
            await decodeImage(image);
            if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            isLoaded = true;
            recordArtworkDiagnostic({ route, result: 'loaded' });
            const loadedUrl = objectUrl;
            return { image, source, release: () => URL.revokeObjectURL(loadedUrl) };
        })()]);
    } catch (error) {
        recordArtworkDiagnostic({ route, result: timedOut ? 'timeout' : (error as Error)?.message === 'Image too large' ? 'size' : stage });
        return null;
    } finally {
        window.clearTimeout(timeoutId!);
        if (!isLoaded && objectUrl) URL.revokeObjectURL(objectUrl);
    }
}

export async function loadImage(source?: string, options: ImageLoadOptions = {}): Promise<LoadedImage | null> {
    if (!source) return null;
    const artwork = options.tmdbArtwork ? tmdbArtworkRequest(source) : null;
    if (artwork) {
        const size = options.tmdbSize || artwork.size;
        const query = new URLSearchParams({ image: artwork.path, size });
        const local = await loadResolvedImage(`/api/tmdb?${query}`, 'filmee');
        if (local) return local;
        // Keep a public-CDN fallback for an unavailable Filmee edge/function.
        return loadResolvedImage(`https://image.tmdb.org/t/p/${size}${artwork.path}`, 'tmdb');
    }
    try { return await loadResolvedImage(resolveImageSource(source, options), 'other'); }
    catch { return null; }
}

export async function loadFirstImage(sources: Array<string | undefined>, options: ImageLoadOptions = {}) {
    const attempted = new Set<string>();
    for (const source of sources) {
        if (!source || attempted.has(source)) continue;
        attempted.add(source);
        const loaded = await loadImage(source, options);
        if (loaded) return loaded;
    }
    return null;
}

export async function loadShareFonts() {
    await Promise.all([
        document.fonts?.load?.('450 42px Manrope'),
        document.fonts?.load?.('750 28px Manrope'),
        document.fonts?.load?.('800 58px Manrope'),
        document.fonts?.load?.('900 25px Manrope'),
        document.fonts?.ready,
    ].filter(Boolean));
}

/** Selects the smallest readable canvas using the exact layout and loaded FILMEE font. */
export async function getAutomaticReviewShareFormat(review: Review): Promise<ReviewShareFormat> {
    await loadShareFonts();
    const wordCount = review.text.trim().split(/\s+/).filter(Boolean).length;
    if (wordCount > 100) return 'story';
    const canvas = document.createElement('canvas');
    canvas.width = REVIEW_SHARE_FORMATS.square.width;
    canvas.height = REVIEW_SHARE_FORMATS.square.height;
    const context = canvas.getContext('2d');
    if (!context) return 'story';
    const verdictLabel = review.ratingMode === 'stars' ? '' : getReviewVerdictOption(review.rating)?.label || '';
    return reviewFitsShareFormat(context, review, 'square', verdictLabel) ? 'square' : 'story';
}

export type SharePlans = Map<string, ReturnType<typeof createLayoutPlan>>;

async function renderReviewShareImage({
    plans, onUnavailable,
    review,
    format,
    url,
    artwork,
    theme = getReviewShareTheme(),
}: {
    review: Review;
    format: ReviewShareFormat;
    url: string;
    artwork?: ReviewShareArtworkSource;
    theme?: ReviewShareTheme;
    plans?: SharePlans;
    onUnavailable?: (formats: ReviewShareFormat[]) => void;
}): Promise<Blob> {
    const dimensions = REVIEW_SHARE_FORMATS[format];
    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image creation is unavailable on this device.');

    await loadShareFonts();
    const verdict = review.ratingMode === 'stars' ? null : getReviewVerdictOption(review.rating);
    const accent = getReviewRatingAccent(review.rating, review.ratingMode);
    const verdictLabel = verdict?.label || '';
    const posters = [review.moviePoster, artwork?.poster];
    const backdrops = [review.movieBackdrop, artwork?.backdrop];
    const posterSources = format === 'story' && !posters.some(Boolean) ? backdrops : posters;
    const [posterAsset, avatarAsset, markAsset] = await Promise.all([
        loadFirstImage(posterSources, { tmdbArtwork: true, tmdbSize: format === 'landscape' ? 'w1280' : undefined }),
        loadImage(review.userAvatar),
        loadImage('/filmee-mark.svg'),
    ]);

    void url;

    try {
        const missingPoster = posterSources.some(Boolean) && !posterAsset;
        if (missingPoster || (artwork?.metadataUnavailable && !posterSources.some(Boolean))) {
            throw new Error('Movie artwork couldn’t load. Please try again.');
        }
        const assets = {
            poster: posterAsset?.image || null,
            avatar: avatarAsset?.image || null,
            mark: markAsset?.image || null,
        };
        const glow = format === 'portrait' ? null : getPosterGlow(assets.poster, posterAsset?.source);
        if (format !== 'story' && !assets.mark) throw new Error('FILMEE logo could not load.');
        // Reuse the loaded poster and font metrics. No additional export canvases
        // or image downloads are needed to check the remaining formats.
        const aspect = assets.poster ? assets.poster.naturalWidth / assets.poster.naturalHeight : 0;
        const measure = (choice: ReviewShareFormat) => {
            const key = `${choice}:${aspect}`;
            if (plans?.has(key)) return plans.get(key)!;
            context.save();
            try {
                const result = createLayoutPlan(context, review, choice, verdictLabel, false, aspect, REVIEW_SHARE_FORMATS[choice]);
                plans?.set(key, result);
                return result;
            } finally { context.restore(); }
        };
        const selected = measure(format);
        if (onUnavailable) {
            const choices = Object.keys(REVIEW_SHARE_FORMATS) as ReviewShareFormat[];
            onUnavailable(choices.filter(choice => !(choice === format ? selected : measure(choice))));
        }
        drawReviewShareLayout(context, review, format, accent, verdictLabel, assets, theme, glow, selected, posterAsset?.source);
        return await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Image creation failed.')), 'image/png', 0.96);
        });
    } finally {
        posterAsset?.release();
        avatarAsset?.release();
        markAsset?.release();
        canvas.width = canvas.height = 0;
    }
}

type ReviewShareImageOptions = Parameters<typeof renderReviewShareImage>[0];

export async function createReviewShareImage(options: ReviewShareImageOptions): Promise<Blob> {
    return renderReviewShareImage(options);
}

export function reviewShareFileName(review: Review, format: ReviewShareFormat, page?: number) {
    const safeMovie = review.movieTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'movie';
    return `filmee-${safeMovie}-${format}${page ? `-${page}` : ''}.png`;
}
