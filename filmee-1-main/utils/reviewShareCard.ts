import type { Review } from '../types';
import { getReviewVerdictOption } from './reviewVerdict';

export type ReviewShareFormat = 'portrait' | 'story' | 'landscape';

export const REVIEW_SHARE_FORMATS: Record<ReviewShareFormat, {
    label: string;
    detail: string;
    width: number;
    height: number;
}> = {
    portrait: { label: 'Feed', detail: '4:5', width: 1080, height: 1350 },
    story: { label: 'Story', detail: '9:16', width: 1080, height: 1920 },
    landscape: { label: 'Wide', detail: '16:9', width: 1600, height: 900 },
};

type LoadedImage = { image: HTMLImageElement; release: () => void };
type ImageLoadOptions = { tmdbArtwork?: boolean };

const FONT_STACK = '"Manrope", "Inter", system-ui, -apple-system, "Segoe UI", sans-serif';
const IMAGE_LOAD_TIMEOUT_MS = 7_000;
const MAX_SHARE_IMAGE_BYTES = 8 * 1024 * 1024;

function rgba(hex: string, alpha: number) {
    const clean = hex.replace('#', '');
    const value = Number.parseInt(clean.length === 3
        ? clean.split('').map((character) => character + character).join('')
        : clean, 16);
    const red = (value >> 16) & 255;
    const green = (value >> 8) & 255;
    const blue = value & 255;
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
    const safeRadius = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + safeRadius, y);
    context.arcTo(x + width, y, x + width, y + height, safeRadius);
    context.arcTo(x + width, y + height, x, y + height, safeRadius);
    context.arcTo(x, y + height, x, y, safeRadius);
    context.arcTo(x, y, x + width, y, safeRadius);
    context.closePath();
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

function drawImageCover(
    context: CanvasRenderingContext2D,
    image: HTMLImageElement,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
) {
    const imageRatio = image.naturalWidth / image.naturalHeight;
    const targetRatio = width / height;
    const sourceWidth = imageRatio > targetRatio ? image.naturalHeight * targetRatio : image.naturalWidth;
    const sourceHeight = imageRatio > targetRatio ? image.naturalHeight : image.naturalWidth / targetRatio;
    const sourceX = (image.naturalWidth - sourceWidth) / 2;
    const sourceY = (image.naturalHeight - sourceHeight) / 2;

    context.save();
    roundedRect(context, x, y, width, height, radius);
    context.clip();
    context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
    context.restore();
}

function drawImageContain(
    context: CanvasRenderingContext2D,
    image: HTMLImageElement,
    x: number,
    y: number,
    width: number,
    height: number,
) {
    const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
    const renderedWidth = image.naturalWidth * scale;
    const renderedHeight = image.naturalHeight * scale;
    context.drawImage(
        image,
        x + (width - renderedWidth) / 2,
        y + (height - renderedHeight) / 2,
        renderedWidth,
        renderedHeight,
    );
}

function drawPosterFallback(
    context: CanvasRenderingContext2D,
    title: string,
    accent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
) {
    const gradient = context.createLinearGradient(x, y, x + width, y + height);
    gradient.addColorStop(0, rgba(accent, 0.42));
    gradient.addColorStop(1, '#151927');
    context.fillStyle = gradient;
    roundedRect(context, x, y, width, height, radius);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,0.76)';
    context.font = `800 ${Math.round(width * 0.28)}px ${FONT_STACK}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(title.trim().charAt(0).toUpperCase() || 'F', x + width / 2, y + height / 2);
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
}

function initials(name: string) {
    return name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase() || 'F';
}

function drawAvatar(
    context: CanvasRenderingContext2D,
    image: HTMLImageElement | null,
    name: string,
    accent: string,
    x: number,
    y: number,
    size: number,
) {
    context.save();
    context.beginPath();
    context.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    context.clip();
    if (image) {
        const sourceSize = Math.min(image.naturalWidth, image.naturalHeight);
        context.drawImage(
            image,
            (image.naturalWidth - sourceSize) / 2,
            (image.naturalHeight - sourceSize) / 2,
            sourceSize,
            sourceSize,
            x,
            y,
            size,
            size,
        );
    } else {
        context.fillStyle = rgba(accent, 0.24);
        context.fillRect(x, y, size, size);
        context.fillStyle = '#f7f5ff';
        context.font = `800 ${Math.round(size * 0.35)}px ${FONT_STACK}`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(initials(name), x + size / 2, y + size / 2 + 1);
        context.textAlign = 'left';
        context.textBaseline = 'alphabetic';
    }
    context.restore();
    context.strokeStyle = 'rgba(255,255,255,0.18)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(x + size / 2, y + size / 2, size / 2 - 1, 0, Math.PI * 2);
    context.stroke();
}

function splitLongToken(context: CanvasRenderingContext2D, token: string, maxWidth: number): string[] {
    const units = Array.from(token);
    const chunks: string[] = [];
    let chunk = '';

    units.forEach((unit) => {
        const candidate = `${chunk}${unit}`;
        if (chunk && context.measureText(candidate).width > maxWidth) {
            chunks.push(chunk);
            chunk = unit;
        } else {
            chunk = candidate;
        }
    });

    if (chunk) chunks.push(chunk);
    return chunks.length > 0 ? chunks : [''];
}

function splitLines(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const paragraphs = text.replace(/\r/g, '').split('\n');
    const lines: string[] = [];

    paragraphs.forEach((paragraph, paragraphIndex) => {
        const words = paragraph.trim().split(/\s+/).filter(Boolean);
        if (words.length === 0) {
            if (paragraphIndex < paragraphs.length - 1) lines.push('');
            return;
        }

        let line = '';
        words.forEach((word) => {
            const candidate = line ? `${line} ${word}` : word;
            if (context.measureText(candidate).width <= maxWidth) {
                line = candidate;
                return;
            }

            if (line) {
                lines.push(line);
                line = '';
            }

            const chunks = splitLongToken(context, word, maxWidth);
            chunks.slice(0, -1).forEach((chunk) => lines.push(chunk));
            line = chunks[chunks.length - 1];
        });
        if (line) lines.push(line);
        if (paragraphIndex < paragraphs.length - 1) lines.push('');
    });

    return lines;
}

function drawWrappedText(
    context: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number,
    maxLines: number,
) {
    const lines = splitLines(context, text, maxWidth);
    const visibleLines = lines.slice(0, maxLines);
    const truncated = lines.length > maxLines;
    if (truncated && visibleLines.length > 0) {
        let finalLine = visibleLines[visibleLines.length - 1].replace(/[.\s…]+$/g, '');
        let units = Array.from(finalLine);
        while (units.length > 1 && context.measureText(`${units.join('')}…`).width > maxWidth) {
            units = units.slice(0, -1);
        }
        finalLine = units.join('');
        visibleLines[visibleLines.length - 1] = `${finalLine}…`;
    }
    visibleLines.forEach((line, index) => context.fillText(line, x, y + index * lineHeight));
    return {
        bottom: y + visibleLines.length * lineHeight,
        lineCount: visibleLines.length,
        truncated,
    };
}

function drawBrand(
    context: CanvasRenderingContext2D,
    mark: HTMLImageElement | null,
    x: number,
    y: number,
    markSize: number,
    fontSize: number,
) {
    if (mark) context.drawImage(mark, x, y, markSize, markSize);
    else {
        context.fillStyle = '#f7f5ff';
        roundedRect(context, x + markSize * 0.35, y, markSize * 0.58, markSize * 0.58, markSize * 0.13);
        context.fill();
        context.fillStyle = '#9d82f1';
        roundedRect(context, x, y + markSize * 0.35, markSize * 0.58, markSize * 0.58, markSize * 0.13);
        context.fill();
    }
    context.fillStyle = '#f8f7fb';
    context.font = `900 ${fontSize}px ${FONT_STACK}`;
    context.letterSpacing = `${Math.round(fontSize * 0.16)}px`;
    context.fillText('FILMEE', x + markSize + Math.round(markSize * 0.28), y + markSize * 0.72);
    context.letterSpacing = '0px';
}

function drawVerdict(
    context: CanvasRenderingContext2D,
    label: string,
    accent: string,
    x: number,
    y: number,
    fontSize: number,
) {
    context.font = `900 ${fontSize}px ${FONT_STACK}`;
    const horizontalPadding = fontSize * 0.85;
    const width = context.measureText(label.toUpperCase()).width + horizontalPadding * 2;
    const height = fontSize * 2.15;
    context.fillStyle = rgba(accent, 0.14);
    roundedRect(context, x, y, width, height, height / 2);
    context.fill();
    context.strokeStyle = rgba(accent, 0.55);
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = '#f8fafc';
    context.fillText(label.toUpperCase(), x + horizontalPadding, y + fontSize * 1.46);
    return width;
}

function drawBackground(
    context: CanvasRenderingContext2D,
    width: number,
    height: number,
    accent: string,
    backdrop: HTMLImageElement | null,
    poster: HTMLImageElement | null,
    format: ReviewShareFormat,
    movieTitle: string,
) {
    context.fillStyle = '#090b10';
    context.fillRect(0, 0, width, height);

    const hero = format === 'landscape' ? (backdrop || poster) : (poster || backdrop);
    if (hero) {
        context.save();
        context.globalAlpha = format === 'landscape' ? 0.82 : 0.88;
        context.filter = 'brightness(0.76) saturate(0.84)';
        drawImageCover(context, hero, 0, 0, width, height, 0);
        context.restore();
    } else {
        const fallback = context.createLinearGradient(0, 0, width, height);
        fallback.addColorStop(0, rgba(accent, 0.34));
        fallback.addColorStop(0.46, '#111522');
        fallback.addColorStop(1, '#07090e');
        context.fillStyle = fallback;
        context.fillRect(0, 0, width, height);

        context.save();
        context.globalAlpha = 0.07;
        context.fillStyle = '#ffffff';
        context.font = `900 ${Math.round(width * 0.82)}px ${FONT_STACK}`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(movieTitle.trim().charAt(0).toUpperCase() || 'F', width * 0.5, height * 0.5);
        context.restore();
        context.textAlign = 'left';
        context.textBaseline = 'alphabetic';
    }

    if (format === 'landscape') {
        const cinemaVeil = context.createLinearGradient(0, 0, width, height);
        cinemaVeil.addColorStop(0, 'rgba(3,5,9,0.56)');
        cinemaVeil.addColorStop(0.32, 'rgba(3,5,9,0.76)');
        cinemaVeil.addColorStop(0.58, 'rgba(3,5,9,0.62)');
        cinemaVeil.addColorStop(1, 'rgba(3,5,9,0.78)');
        context.fillStyle = cinemaVeil;
        context.fillRect(0, 0, width, height);
    } else {
        const cinemaVeil = context.createLinearGradient(0, 0, 0, height);
        cinemaVeil.addColorStop(0, 'rgba(3,5,9,0.28)');
        cinemaVeil.addColorStop(0.42, 'rgba(3,5,9,0.12)');
        cinemaVeil.addColorStop(1, 'rgba(3,5,9,0.72)');
        context.fillStyle = cinemaVeil;
        context.fillRect(0, 0, width, height);

        const reviewScrim = context.createLinearGradient(width * 0.25, 0, width, 0);
        reviewScrim.addColorStop(0, 'rgba(2,4,8,0)');
        reviewScrim.addColorStop(0.58, 'rgba(2,4,8,0.46)');
        reviewScrim.addColorStop(1, 'rgba(2,4,8,0.82)');
        context.fillStyle = reviewScrim;
        context.fillRect(0, 0, width, height * 0.56);

        const detailScrim = context.createRadialGradient(0, height, 0, 0, height, width * 0.66);
        detailScrim.addColorStop(0, 'rgba(2,4,8,0.78)');
        detailScrim.addColorStop(0.52, 'rgba(2,4,8,0.46)');
        detailScrim.addColorStop(1, 'rgba(2,4,8,0)');
        context.fillStyle = detailScrim;
        context.fillRect(0, height * 0.58, width * 0.72, height * 0.42);
    }

    const accentGlow = context.createRadialGradient(width * 0.82, height * 0.08, 0, width * 0.82, height * 0.08, width * 0.72);
    accentGlow.addColorStop(0, rgba(accent, 0.2));
    accentGlow.addColorStop(0.52, rgba(accent, 0.055));
    accentGlow.addColorStop(1, 'rgba(9,11,16,0)');
    context.fillStyle = accentGlow;
    context.fillRect(0, 0, width, height);

    const violetGlow = context.createRadialGradient(width * 0.04, height * 0.9, 0, width * 0.04, height * 0.9, width * 0.62);
    violetGlow.addColorStop(0, 'rgba(124,108,255,0.16)');
    violetGlow.addColorStop(1, 'rgba(9,11,16,0)');
    context.fillStyle = violetGlow;
    context.fillRect(0, 0, width, height);
}

function drawContinuationNote(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    accent: string,
    fontSize: number,
) {
    context.fillStyle = accent;
    context.beginPath();
    context.arc(x + fontSize * 0.34, y - fontSize * 0.32, fontSize * 0.24, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,0.62)';
    context.font = `800 ${fontSize}px ${FONT_STACK}`;
    context.letterSpacing = `${Math.max(1, Math.round(fontSize * 0.08))}px`;
    context.fillText('FULL REVIEW ON FILMEE', x + fontSize, y);
    context.letterSpacing = '0px';
}

function drawAnchoredMovieDetails({
    context,
    review,
    accent,
    verdictLabel,
    x,
    width,
    bottom,
    titleFontSize,
    titleLineHeight,
    yearFontSize,
    verdictFontSize,
}: {
    context: CanvasRenderingContext2D;
    review: Review;
    accent: string;
    verdictLabel: string;
    x: number;
    width: number;
    bottom: number;
    titleFontSize: number;
    titleLineHeight: number;
    yearFontSize: number;
    verdictFontSize: number;
}) {
    const verdictHeight = verdictFontSize * 2.15;
    const verdictY = bottom - verdictHeight;
    const detailGap = Math.round(titleFontSize * 0.48);
    const yearBaseline = verdictY - detailGap;

    context.font = `800 ${titleFontSize}px ${FONT_STACK}`;
    const titleLineCount = Math.max(1, Math.min(3, splitLines(context, review.movieTitle, width).length));
    const titleLastBaseline = review.movieYear
        ? yearBaseline - yearFontSize - detailGap
        : yearBaseline;
    const titleFirstBaseline = titleLastBaseline - (titleLineCount - 1) * titleLineHeight;
    context.fillStyle = '#f8fafc';
    drawWrappedText(context, review.movieTitle, x, titleFirstBaseline, width, titleLineHeight, 3);

    if (review.movieYear) {
        context.fillStyle = 'rgba(255,255,255,0.56)';
        context.font = `700 ${yearFontSize}px ${FONT_STACK}`;
        context.fillText(String(review.movieYear), x, yearBaseline);
    }

    drawVerdict(context, verdictLabel, accent, x, verdictY, verdictFontSize);
}

function drawPortraitCard(
    context: CanvasRenderingContext2D,
    review: Review,
    width: number,
    height: number,
    accent: string,
    verdictLabel: string,
    avatar: HTMLImageElement | null,
    mark: HTMLImageElement | null,
    isStory: boolean,
) {
    const padding = isStory ? 84 : 72;
    const markSize = isStory ? 68 : 60;
    drawBrand(context, mark, padding, padding, markSize, isStory ? 34 : 30);

    const rightX = Math.round(width * 0.4);
    const rightWidth = width - rightX - padding;
    const authorY = isStory ? 244 : 178;
    const avatarSize = isStory ? 76 : 66;
    const authorCopyX = rightX + avatarSize + 22;
    const authorCopyWidth = width - padding - authorCopyX;
    drawAvatar(context, avatar, review.userDisplayName, accent, rightX, authorY, avatarSize);
    context.fillStyle = '#f8fafc';
    context.font = `800 ${isStory ? 32 : 28}px ${FONT_STACK}`;
    context.fillText(review.userDisplayName, authorCopyX, authorY + (isStory ? 33 : 29), authorCopyWidth);
    context.fillStyle = 'rgba(255,255,255,0.54)';
    context.font = `650 ${isStory ? 22 : 19}px ${FONT_STACK}`;
    context.fillText(`@${review.userUsername}`, authorCopyX, authorY + (isStory ? 64 : 54), authorCopyWidth);

    const ruleY = authorY + avatarSize + (isStory ? 46 : 38);
    const ruleGradient = context.createLinearGradient(rightX, ruleY, width - padding, ruleY);
    ruleGradient.addColorStop(0, accent);
    ruleGradient.addColorStop(0.36, rgba(accent, 0.34));
    ruleGradient.addColorStop(1, 'rgba(255,255,255,0.08)');
    context.fillStyle = ruleGradient;
    context.fillRect(rightX, ruleY, rightWidth, 2);

    const reviewY = ruleY + (isStory ? 68 : 56);
    const reviewBoundary = height * (isStory ? 0.62 : 0.6);
    const baseFontSize = isStory
        ? (review.text.length < 220 ? 48 : review.text.length > 1200 ? 31 : review.text.length > 720 ? 34 : 42)
        : (review.text.length < 180 ? 42 : review.text.length > 1100 ? 29 : review.text.length > 620 ? 31 : 37);
    const lineHeight = Math.round(baseFontSize * 1.42);
    const heightLimitedLines = Math.max(4, Math.floor((reviewBoundary - reviewY) / lineHeight));
    context.fillStyle = '#f7f7fb';
    context.font = `560 ${baseFontSize}px ${FONT_STACK}`;
    const reviewResult = drawWrappedText(
        context,
        review.text,
        rightX,
        reviewY,
        rightWidth,
        lineHeight,
        Math.min(isStory ? 10 : 8, heightLimitedLines),
    );
    if (reviewResult.truncated) {
        drawContinuationNote(context, rightX, reviewResult.bottom + (isStory ? 30 : 26), accent, isStory ? 18 : 16);
    }

    drawAnchoredMovieDetails({
        context,
        review,
        accent,
        verdictLabel,
        x: padding,
        width: Math.round(width * 0.36),
        bottom: height - padding,
        titleFontSize: isStory ? 44 : 38,
        titleLineHeight: isStory ? 53 : 46,
        yearFontSize: isStory ? 22 : 19,
        verdictFontSize: isStory ? 27 : 24,
    });
}

function drawLandscapeCard(
    context: CanvasRenderingContext2D,
    review: Review,
    width: number,
    height: number,
    accent: string,
    verdictLabel: string,
    avatar: HTMLImageElement | null,
    mark: HTMLImageElement | null,
) {
    const padding = 64;
    drawBrand(context, mark, padding, padding, 58, 30);

    const contentX = Math.round(width * 0.45);
    const contentWidth = width - contentX - padding;
    const authorY = 132;
    const avatarSize = 78;
    const authorCopyX = contentX + avatarSize + 24;
    drawAvatar(context, avatar, review.userDisplayName, accent, contentX, authorY, avatarSize);
    context.fillStyle = '#f8fafc';
    context.font = `800 34px ${FONT_STACK}`;
    context.fillText(review.userDisplayName, authorCopyX, authorY + 35, width - padding - authorCopyX);
    context.fillStyle = 'rgba(255,255,255,0.54)';
    context.font = `650 23px ${FONT_STACK}`;
    context.fillText(`@${review.userUsername}`, authorCopyX, authorY + 67, width - padding - authorCopyX);

    const ruleY = authorY + avatarSize + 38;
    const ruleGradient = context.createLinearGradient(contentX, ruleY, width - padding, ruleY);
    ruleGradient.addColorStop(0, accent);
    ruleGradient.addColorStop(0.36, rgba(accent, 0.34));
    ruleGradient.addColorStop(1, 'rgba(255,255,255,0.08)');
    context.fillStyle = ruleGradient;
    context.fillRect(contentX, ruleY, contentWidth, 2);

    const copyFontSize = review.text.length < 220 ? 60 : review.text.length > 1200 ? 40 : review.text.length > 700 ? 44 : 52;
    const lineHeight = Math.round(copyFontSize * 1.4);
    context.fillStyle = '#f7f7fb';
    context.font = `580 ${copyFontSize}px ${FONT_STACK}`;
    const reviewResult = drawWrappedText(context, review.text, contentX, ruleY + 78, contentWidth, lineHeight, 6);
    if (reviewResult.truncated) {
        drawContinuationNote(context, contentX, reviewResult.bottom + 28, accent, 18);
    }

    drawAnchoredMovieDetails({
        context,
        review,
        accent,
        verdictLabel,
        x: padding,
        width: Math.round(width * 0.36),
        bottom: height - padding,
        titleFontSize: 48,
        titleLineHeight: 57,
        yearFontSize: 22,
        verdictFontSize: 26,
    });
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

    await document.fonts?.ready;
    const verdict = getReviewVerdictOption(review.rating);
    const accent = verdict?.accent || '#8b5cf6';
    const verdictLabel = verdict?.label || 'FILMEE REVIEW';
    const [backdropAsset, posterAsset, avatarAsset, markAsset] = await Promise.all([
        loadImage(review.movieBackdrop, { tmdbArtwork: true }),
        loadImage(review.moviePoster, { tmdbArtwork: true }),
        loadImage(review.userAvatar),
        loadImage('/filmee-mark.svg'),
    ]);

    void url;

    try {
        drawBackground(
            context,
            dimensions.width,
            dimensions.height,
            accent,
            backdropAsset?.image || null,
            posterAsset?.image || null,
            format,
            review.movieTitle,
        );
        if (format === 'landscape') {
            drawLandscapeCard(
                context,
                review,
                dimensions.width,
                dimensions.height,
                accent,
                verdictLabel,
                avatarAsset?.image || null,
                markAsset?.image || null,
            );
        } else {
            drawPortraitCard(
                context,
                review,
                dimensions.width,
                dimensions.height,
                accent,
                verdictLabel,
                avatarAsset?.image || null,
                markAsset?.image || null,
                format === 'story',
            );
        }

        return await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Image creation failed.')), 'image/png', 0.96);
        });
    } finally {
        backdropAsset?.release();
        posterAsset?.release();
        avatarAsset?.release();
        markAsset?.release();
    }
}

export function reviewShareFileName(review: Review, format: ReviewShareFormat) {
    const safeMovie = review.movieTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'movie';
    return `filmee-${safeMovie}-${format}.png`;
}
