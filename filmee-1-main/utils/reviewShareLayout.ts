import type { Review } from '../types';
import type { ReviewShareFormat } from './reviewShareCard';
import { getStarRatingAccent, isValidReviewRating, REVIEW_STAR_POINTS } from './reviewRating';

type Ctx = CanvasRenderingContext2D;
type Artwork = {
    backdrop: HTMLImageElement | null;
    poster: HTMLImageElement | null;
    mark: HTMLImageElement | null;
    avatar: HTMLImageElement | null;
};
type Box = { x: number; y: number; width: number; height: number };
type TextBlock = { size: number; lineHeight: number; lines: string[]; height: number };

// The reference uses plain, close-set sans typography and a quiet charcoal canvas.
const FONT = 'Arial, "Helvetica Neue", sans-serif';
const COLOR = { night: '#161616', ink: '#ededed', emphasis: '#ffffff', muted: '#b7b7b7' };

function drawCover(ctx: Ctx, image: HTMLImageElement, box: Box) {
    const scale = Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight);
    const sourceWidth = box.width / scale;
    const sourceHeight = box.height / scale;
    ctx.drawImage(image, (image.naturalWidth - sourceWidth) / 2, (image.naturalHeight - sourceHeight) / 2,
        sourceWidth, sourceHeight, box.x, box.y, box.width, box.height);
}

function wrapText(ctx: Ctx, text: string, maxWidth: number) {
    const lines: string[] = [];
    const paragraphs = text.replace(/\r/g, '').split('\n');
    paragraphs.forEach((paragraph, paragraphIndex) => {
        if (!paragraph.trim()) {
            lines.push('');
            return;
        }
        let line = '';
        paragraph.trim().split(/\s+/).forEach((word) => {
            const candidate = line ? `${line} ${word}` : word;
            if (ctx.measureText(candidate).width <= maxWidth) {
                line = candidate;
                return;
            }
            if (line) lines.push(line);
            line = '';
            let fragment = '';
            Array.from(word).forEach((character) => {
                if (fragment && ctx.measureText(fragment + character).width > maxWidth) {
                    lines.push(fragment);
                    fragment = '';
                }
                fragment += character;
            });
            line = fragment;
        });
        if (line) lines.push(line);
        if (paragraphIndex < paragraphs.length - 1 && paragraph.trim()) lines.push('');
    });
    return lines;
}

function fitText(
    ctx: Ctx,
    text: string,
    width: number,
    maxHeight: number,
    maxSize: number,
    preferredMin: number,
    weight: number,
    lineRatio: number,
): TextBlock {
    const hardMin = 8;
    for (let size = maxSize; size >= hardMin; size -= 1) {
        const compactRatio = size < preferredMin ? Math.min(lineRatio, 1.2) : lineRatio;
        const lineHeight = Math.round(size * compactRatio);
        ctx.font = `${weight} ${size}px ${FONT}`;
        const lines = wrapText(ctx, text, width);
        const height = lines.length * lineHeight;
        if (height <= maxHeight) return { size, lineHeight, lines, height };
    }
    ctx.font = `${weight} ${hardMin}px ${FONT}`;
    const lines = wrapText(ctx, text, width);
    const lineHeight = Math.round(hardMin * 1.15);
    return { size: hardMin, lineHeight, lines, height: lines.length * lineHeight };
}

function drawTextBlock(ctx: Ctx, block: TextBlock, x: number, top: number, weight: number, color: string) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${block.size}px ${FONT}`;
    block.lines.forEach((line, index) => ctx.fillText(line, x, top + block.size + index * block.lineHeight));
}

function roundedRectPath(ctx: Ctx, x: number, y: number, width: number, height: number, radius: number) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
}

function trackedTextWidth(ctx: Ctx, text: string, tracking: number) {
    const characters = Array.from(text);
    return characters.reduce((width, character) => width + ctx.measureText(character).width, 0)
        + Math.max(0, characters.length - 1) * tracking;
}

function drawTrackedText(ctx: Ctx, text: string, x: number, baseline: number, tracking: number) {
    let cursor = x;
    Array.from(text).forEach((character) => {
        ctx.fillText(character, cursor, baseline);
        cursor += ctx.measureText(character).width + tracking;
    });
}

function measureStarRating(size: number) {
    const starSize = size + 8;
    const gap = Math.round(starSize * 0.18);
    return { starSize, gap, width: starSize * 5 + gap * 4, height: size + 28 };
}

/** Paint the same five silhouettes and half fills used by the app, with a stronger export halo. */
function drawStarRating(ctx: Ctx, rating: number, x: number, y: number, size: number) {
    const row = measureStarRating(size);
    const accent = getStarRatingAccent(rating);
    for (let index = 0; index < 5; index++) {
        const left = x + index * (row.starSize + row.gap);
        const top = y + (row.height - row.starSize) / 2;
        const path = () => {
            ctx.beginPath();
            REVIEW_STAR_POINTS.forEach(([pointX, pointY], vertex) => {
                const px = left + pointX / 24 * row.starSize;
                const py = top + pointY / 24 * row.starSize;
                if (vertex === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            });
            ctx.closePath();
        };
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineWidth = row.starSize * 1.25 / 24;
        path();
        ctx.fillStyle = 'rgba(243,241,244,0.06)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(243,241,244,0.35)';
        ctx.stroke();
        const fill = Math.min(1, Math.max(0, rating - index));
        if (fill > 0) {
            if (fill < 1) {
                ctx.beginPath();
                ctx.rect(left - 2, top - row.starSize, row.starSize * fill + 2, row.starSize * 3);
                ctx.clip();
            }
            path();
            ctx.fillStyle = accent;
            ctx.strokeStyle = accent;
            ctx.shadowColor = accent;
            ctx.shadowBlur = row.starSize * 0.32;
            ctx.fill();
            ctx.stroke();
        }
        ctx.restore();
    }
    return row;
}

function drawPoster(ctx: Ctx, artwork: Artwork, box: Box) {
    ctx.save();
    roundedRectPath(ctx, box.x, box.y, box.width, box.height, box.width * 0.07);
    ctx.clip();
    ctx.fillStyle = '#242424';
    ctx.fillRect(box.x, box.y, box.width, box.height);
    const image = artwork.poster || artwork.backdrop;
    if (image) drawCover(ctx, image, box);
    else if (artwork.mark) {
        const size = box.width * 0.3;
        ctx.drawImage(artwork.mark, box.x + (box.width - size) / 2, box.y + (box.height - size) / 2, size, size);
    }
    ctx.restore();
}

function drawVerdictPill(ctx: Ctx, label: string, accent: string, box: Box, maxSize: number) {
    const text = label.toUpperCase();
    let size = maxSize;
    let tracking = size * 0.22;
    for (; size > 10; size--) {
        tracking = size * 0.22;
        ctx.font = `700 ${size}px ${FONT}`;
        if (trackedTextWidth(ctx, text, tracking) <= box.width * 0.87) break;
    }
    ctx.save();
    // A restrained halo underneath the solid, fully rounded reference pill.
    ctx.shadowColor = `${accent}35`;
    ctx.shadowBlur = box.height * 0.75;
    ctx.shadowOffsetY = box.height * 0.24;
    ctx.fillStyle = accent;
    roundedRectPath(ctx, box.x, box.y, box.width, box.height, box.height / 2);
    ctx.fill();
    ctx.restore();
    ctx.font = `700 ${size}px ${FONT}`;
    ctx.fillStyle = '#17121c';
    const metrics = ctx.measureText(text);
    drawTrackedText(ctx, text, box.x + (box.width - trackedTextWidth(ctx, text, tracking)) / 2,
        box.y + (box.height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2, tracking);
}

function drawAuthor(ctx: Ctx, review: Review, artwork: Artwork, x: number, top: number, width: number, size: number) {
    const centerY = top + size / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + size / 2, centerY, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#323036';
    ctx.fillRect(x, top, size, size);
    if (artwork.avatar) drawCover(ctx, artwork.avatar, { x, y: top, width: size, height: size });
    else {
        ctx.fillStyle = '#eee7f6';
        ctx.font = `700 ${Math.round(size * 0.42)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(Array.from(review.userDisplayName || review.userUsername || 'F')[0].toUpperCase(), x + size / 2, centerY);
    }
    ctx.restore();
    const markSize = size * 0.65;
    const markX = x + width - markSize;
    if (artwork.mark) ctx.drawImage(artwork.mark, markX, centerY - markSize / 2, markSize, markSize);
    const handleX = x + size * 1.36;
    const handle = fitText(ctx, `@${review.userUsername || 'filmee'}`, markX - handleX - size * 0.35,
        size, Math.round(size * 0.46), 18, 700, 1.16);
    drawTextBlock(ctx, handle, handleX, top + (size - handle.height) / 2 - handle.size * 0.08, 700, COLOR.emphasis);
}

/** Poster/header above an author row and a generous, unboxed reading area. */
export function drawReviewShareLayout(
    ctx: Ctx, review: Review, format: ReviewShareFormat,
    verdictAccent: string, verdictLabel: string, artwork: Artwork,
) {
    const { width, height } = ctx.canvas;
    const wide = format === 'landscape';
    const story = format === 'story';
    const margin = Math.round(width * (wide ? 0.05 : 0.063));
    const top = Math.round(height * (story ? 0.044 : 0.05));
    const contentWidth = width - margin * 2;
    const posterWidth = Math.round(width * (wide ? 0.24 : story ? 0.275 : 0.22));
    const posterHeight = posterWidth * 1.5;
    const poster = { x: margin, y: top, width: posterWidth, height: posterHeight };
    const headerX = margin + posterWidth + Math.round(width * (wide ? 0.045 : 0.052));
    const headerWidth = width - margin - headerX;
    const pillHeight = Math.round(width * (wide ? 0.05 : 0.079));
    const headerHeight = wide ? Math.round(width * 0.17) : posterHeight;
    const pillTop = top + headerHeight - pillHeight;
    const metaSize = Math.round(width * (wide ? 0.025 : 0.034));
    const titleGap = Math.round(width * 0.026);
    const title = fitText(ctx, review.movieTitle, headerWidth,
        Math.max(60, pillTop - top - metaSize * 1.3 - titleGap * 2),
        Math.round(width * (wide ? 0.041 : 0.052)), 28, 700, 1.15);
    const metadata = `${review.mediaType === 'tv' ? 'TV series' : 'Movie'}${review.movieYear ? ` • ${review.movieYear}` : ''}`;
    const meta = fitText(ctx, metadata, headerWidth, metaSize * 1.4, metaSize, 18, 600, 1.2);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = COLOR.night;
    ctx.fillRect(0, 0, width, height);
    drawPoster(ctx, artwork, poster);
    drawTextBlock(ctx, title, headerX, top - title.size * 0.06, 700, COLOR.emphasis);
    drawTextBlock(ctx, meta, headerX, top + title.height + titleGap, 600, COLOR.muted);
    if (review.ratingMode === 'stars' && isValidReviewRating(review.rating, 'stars')) {
        const starSize = Math.min(Math.round(width * 0.035), Math.floor(headerWidth / 6.5));
        drawStarRating(ctx, review.rating, headerX, pillTop, starSize);
    } else if (verdictLabel) {
        drawVerdictPill(ctx, verdictLabel, verdictAccent,
            { x: headerX, y: pillTop, width: headerWidth, height: pillHeight }, Math.round(width * 0.029));
    }

    const avatarSize = Math.round(width * (wide ? 0.052 : 0.085));
    const authorTop = top + headerHeight + Math.round(width * 0.043);
    const readingX = wide ? headerX : margin;
    const readingWidth = wide ? headerWidth : contentWidth;
    drawAuthor(ctx, review, artwork, readingX, authorTop, readingWidth, avatarSize);
    const reviewTop = authorTop + avatarSize + Math.round(width * 0.042);
    const maxSize = Math.round(width * (wide ? 0.029 : story ? 0.041 : 0.034));
    const block = fitText(ctx, review.text, readingWidth, height - margin - reviewTop,
        maxSize, story ? 32 : 25, 400, 1.48);
    drawTextBlock(ctx, block, readingX, reviewTop, 400, COLOR.ink);
}
