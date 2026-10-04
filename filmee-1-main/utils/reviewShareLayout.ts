import type { Review } from '../types';
import type { ReviewShareFormat } from './reviewShareCard';
import { getStarRatingAccent, isValidReviewRating, REVIEW_STAR_POINTS } from './reviewRating';

type Ctx = CanvasRenderingContext2D;
type Artwork = {
    backdrop: HTMLImageElement | null;
    poster: HTMLImageElement | null;
    mark: HTMLImageElement | null;
};
type Box = { x: number; y: number; width: number; height: number };
type TextBlock = { size: number; lineHeight: number; lines: string[]; height: number };

const FONT = '"Manrope", "Inter", system-ui, sans-serif';
const COLOR = {
    night: '#0c0b11',
    ink: '#f3f1f4',
    emphasis: '#ffffff',
    muted: '#aaa2bb',
    violet: '#9679d2',
} as const;

const LAYOUT = {
    landscape: {
        side: 0.06,
        contentX: 0.5,
        headerY: 0.165,
        reviewY: 0.335,
        reviewEarliestY: 0.29,
        artExtent: 0.56,
        reviewMax: 50,
        reviewMin: 34,
        titleMax: 37,
        titleMin: 27,
        secondary: 23,
        reviewTitleGap: 76,
        titleFloorY: 0.65,
        badgeSize: 28,
        tagGap: 24,
        metadataBottomY: 0.84,
    },
    square: {
        side: 0.074,
        contentX: 0.074,
        headerY: 0.075,
        reviewY: 0.54,
        reviewEarliestY: 0.49,
        artExtent: 0.64,
        reviewMax: 46,
        reviewMin: 32,
        titleMax: 34,
        titleMin: 25,
        secondary: 19,
        reviewTitleGap: 44,
        titleFloorY: 0.72,
        badgeSize: 28,
        tagGap: 18,
        metadataBottomY: 0.91,
    },
    story: {
        side: 0.08,
        contentX: 0.08,
        headerY: 0.052,
        reviewY: 0.585,
        reviewEarliestY: 0.55,
        artExtent: 0.64,
        reviewMax: 54,
        reviewMin: 36,
        titleMax: 42,
        titleMin: 30,
        secondary: 26,
        reviewTitleGap: 62,
        titleFloorY: 0.7,
        badgeSize: 30,
        tagGap: 22,
        metadataBottomY: 0.88,
    },
} as const;

function fillGradient(ctx: Ctx, box: Box, x0: number, y0: number, x1: number, y1: number, stops: Array<[number, string]>) {
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([position, color]) => gradient.addColorStop(position, color));
    ctx.fillStyle = gradient;
    ctx.fillRect(box.x, box.y, box.width, box.height);
}

function imageRatio(image: HTMLImageElement) {
    return image.naturalWidth / image.naturalHeight;
}

function drawCover(ctx: Ctx, image: HTMLImageElement, box: Box, focusX = 0.5, focusY = 0.5) {
    const scale = Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight);
    const sourceWidth = box.width / scale;
    const sourceHeight = box.height / scale;
    const sourceX = Math.max(0, Math.min(image.naturalWidth - sourceWidth, (image.naturalWidth - sourceWidth) * focusX));
    const sourceY = Math.max(0, Math.min(image.naturalHeight - sourceHeight, (image.naturalHeight - sourceHeight) * focusY));
    ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, box.x, box.y, box.width, box.height);
}

function selectArtwork(format: ReviewShareFormat, artwork: Artwork) {
    if (format === 'landscape') {
        if (artwork.backdrop && imageRatio(artwork.backdrop) > 1.15) return artwork.backdrop;
        return artwork.poster || artwork.backdrop;
    }
    if (format === 'square') {
        if (artwork.backdrop && imageRatio(artwork.backdrop) > 1.15) return artwork.backdrop;
        return artwork.poster || artwork.backdrop;
    }
    if (artwork.poster && imageRatio(artwork.poster) < 1.15) return artwork.poster;
    return artwork.backdrop || artwork.poster;
}

function drawArtwork(ctx: Ctx, format: ReviewShareFormat, artwork: Artwork, readingTop: number) {
    const { width, height } = ctx.canvas;
    const token = LAYOUT[format];
    ctx.fillStyle = COLOR.night;
    ctx.fillRect(0, 0, width, height);

    const image = selectArtwork(format, artwork);
    if (!image) {
        const ambient = ctx.createRadialGradient(width * 0.28, height * 0.22, 0, width * 0.28, height * 0.22, width * 0.72);
        ambient.addColorStop(0, 'rgba(150,121,210,0.16)');
        ambient.addColorStop(0.54, 'rgba(74,61,105,0.07)');
        ambient.addColorStop(1, 'rgba(12,11,17,0)');
        ctx.fillStyle = ambient;
        ctx.fillRect(0, 0, width, height);
        return;
    }

    if (format === 'landscape') {
        const isBackdrop = imageRatio(image) > 1.15;
        const box = isBackdrop
            ? { x: 0, y: 0, width, height }
            : { x: 0, y: 0, width: width * token.artExtent, height };
        drawCover(ctx, image, box, 0.5, isBackdrop ? 0.5 : 0.3);
        fillGradient(ctx, { x: 0, y: 0, width, height }, 0, 0, width, 0, [
            [0, 'rgba(12,11,17,0.04)'],
            [0.3, 'rgba(12,11,17,0.05)'],
            [0.44, 'rgba(12,11,17,0.35)'],
            [0.55, 'rgba(12,11,17,0.78)'],
            [0.66, 'rgba(12,11,17,0.97)'],
            [0.74, COLOR.night],
            [1, COLOR.night],
        ]);
    } else {
        const box = { x: 0, y: 0, width, height: height * token.artExtent };
        drawCover(ctx, image, box, 0.5, imageRatio(image) < 1.15 ? 0.28 : 0.38);
        const fadeStart = Math.max(0, readingTop - height * 0.24);
        const fadeEnd = Math.min(height, readingTop + height * 0.025);
        fillGradient(ctx, { x: 0, y: fadeStart, width, height: fadeEnd - fadeStart }, 0, fadeStart, 0, fadeEnd, [
            [0, 'rgba(12,11,17,0)'],
            [0.28, 'rgba(12,11,17,0.12)'],
            [0.48, 'rgba(12,11,17,0.35)'],
            [0.67, 'rgba(12,11,17,0.72)'],
            [0.83, 'rgba(12,11,17,0.93)'],
            [1, COLOR.night],
        ]);
        ctx.fillStyle = COLOR.night;
        ctx.fillRect(0, fadeEnd, width, height - fadeEnd);
        fillGradient(ctx, { x: 0, y: 0, width, height: height * 0.2 }, 0, 0, 0, height * 0.2, [
            [0, 'rgba(12,11,17,0.62)'],
            [0.52, 'rgba(12,11,17,0.22)'],
            [1, 'rgba(12,11,17,0)'],
        ]);
    }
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

function drawMovieTitle(ctx: Ctx, block: TextBlock, x: number, top: number) {
    ctx.save();
    ctx.letterSpacing = '0.6px';
    // The exported PNG captures a soft violet halo while the lettering stays white.
    ctx.shadowColor = 'rgba(166,112,255,0.9)';
    ctx.shadowBlur = Math.round(block.size * 0.5);
    drawTextBlock(ctx, block, x, top, 800, COLOR.emphasis);
    ctx.restore();
}

function drawBrand(ctx: Ctx, mark: HTMLImageElement | null, x: number, centerY: number, scale: number) {
    const markY = centerY - scale * 0.5;
    if (mark) {
        ctx.drawImage(mark, x, markY, scale, scale);
    } else {
        ctx.fillStyle = 'rgba(243,241,244,0.96)';
        ctx.beginPath();
        ctx.roundRect(x + scale * 0.38, markY, scale * 0.56, scale * 0.56, scale * 0.1);
        ctx.fill();
        ctx.fillStyle = COLOR.violet;
        ctx.beginPath();
        ctx.roundRect(x, markY + scale * 0.38, scale * 0.56, scale * 0.56, scale * 0.1);
        ctx.fill();
    }
    const wordSize = Math.round(scale * 0.52);
    ctx.fillStyle = COLOR.ink;
    ctx.font = `600 ${wordSize}px ${FONT}`;
    ctx.letterSpacing = `${Math.max(3, Math.round(wordSize * 0.2))}px`;
    ctx.fillText('FILMEE', x + scale * 1.34, centerY + wordSize * 0.36);
    ctx.letterSpacing = '0px';
}

function drawHandle(ctx: Ctx, username: string, right: number, centerY: number, maxWidth: number, maxSize: number) {
    const handle = `@${username || 'filmee'}`;
    const paddingX = Math.round(maxSize * 0.45);
    const paddingY = Math.round(maxSize * 0.3);
    const block = fitText(ctx, handle, maxWidth - paddingX * 2, maxSize * 2.6, maxSize, 14, 700, 1.18);
    ctx.save();
    ctx.font = `700 ${block.size}px ${FONT}`;
    const metrics = ctx.measureText(handle);
    const textHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent
        + (block.lines.length - 1) * block.lineHeight;
    const boxWidth = Math.max(...block.lines.map(line => ctx.measureText(line).width)) + paddingX * 2;
    const boxHeight = textHeight + paddingY * 2;
    const boxTop = centerY - boxHeight / 2;
    // Keep the handle readable even when the selected artwork is pure white.
    ctx.fillStyle = 'rgba(12,11,17,0.8)';
    roundedRectPath(ctx, right - boxWidth, boxTop, boxWidth, boxHeight, 9);
    ctx.fill();
    ctx.fillStyle = COLOR.emphasis;
    ctx.textAlign = 'right';
    const baseline = boxTop + paddingY + metrics.actualBoundingBoxAscent;
    block.lines.forEach((line, index) => ctx.fillText(line, right - paddingX, baseline + index * block.lineHeight));
    ctx.restore();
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

function measureVerdictBadge(ctx: Ctx, label: string, size: number) {
    const text = label.toUpperCase();
    const tracking = size * 0.075;
    ctx.font = `900 ${size}px ${FONT}`;
    return { text, tracking, width: trackedTextWidth(ctx, text, tracking) + 52, height: size + 28 };
}

function drawVerdictBadge(ctx: Ctx, label: string, accent: string, x: number, y: number, size: number) {
    const badge = measureVerdictBadge(ctx, label, size);
    ctx.save();
    roundedRectPath(ctx, x, y, badge.width, badge.height, 7);
    ctx.clip();
    const background = ctx.createLinearGradient(x, y, x + badge.width, y);
    background.addColorStop(0, `${accent}30`);
    background.addColorStop(0.68, `${accent}12`);
    background.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = background;
    ctx.fillRect(x, y, badge.width, badge.height);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(x + 1, y + 1, badge.width - 2, 1);
    ctx.fillStyle = accent;
    roundedRectPath(ctx, x + 8, y + 7, 4, badge.height - 14, 2);
    ctx.fill();
    ctx.restore();
    roundedRectPath(ctx, x, y, badge.width, badge.height, 7);
    ctx.strokeStyle = `${accent}80`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = COLOR.ink;
    ctx.font = `900 ${size}px ${FONT}`;
    const metrics = ctx.measureText(badge.text);
    const baseline = y + (badge.height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
    drawTrackedText(ctx, badge.text, x + 24, baseline, badge.tracking);
    return badge;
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

export function drawReviewShareLayout(
    ctx: Ctx,
    review: Review,
    format: ReviewShareFormat,
    verdictAccent: string,
    verdictLabel: string,
    artwork: Artwork,
) {
    const { width, height } = ctx.canvas;
    const token = LAYOUT[format];
    const x = width * token.contentX;
    const right = width * (1 - token.side);
    const contentWidth = right - x;
    const headerCenterY = height * token.headerY;
    const brandScale = format === 'landscape' ? 44 : 50;
    const handleSize = format === 'story' ? 30 : 28;

    const usesStars = review.ratingMode === 'stars' && isValidReviewRating(review.rating, 'stars');
    const badge = usesStars ? measureStarRating(token.badgeSize)
        : verdictLabel ? measureVerdictBadge(ctx, verdictLabel, token.badgeSize) : null;
    const titleMaxHeight = format === 'landscape' ? 96 : format === 'story' ? 116 : 104;
    ctx.save();
    ctx.letterSpacing = '0.6px';
    const title = fitText(ctx, review.movieTitle.toUpperCase(), contentWidth, titleMaxHeight, token.titleMax, token.titleMin, 800, 1.2);
    ctx.restore();
    const metadataRowHeight = badge?.height || token.secondary;
    const latestTitleTop = height * token.metadataBottomY - metadataRowHeight - token.tagGap - title.height;

    let reviewTop = height * token.reviewY;
    let reviewBlock = fitText(
        ctx,
        review.text,
        contentWidth,
        Math.max(40, latestTitleTop - token.reviewTitleGap - reviewTop),
        token.reviewMax,
        token.reviewMin,
        450,
        1.3,
    );
    if (reviewBlock.size < token.reviewMin && token.reviewEarliestY < token.reviewY) {
        reviewTop = height * token.reviewEarliestY;
        reviewBlock = fitText(
            ctx,
            review.text,
            contentWidth,
            Math.max(40, latestTitleTop - token.reviewTitleGap - reviewTop),
            token.reviewMax,
            token.reviewMin,
            450,
            1.3,
        );
    }

    const desiredTitleTop = Math.max(reviewTop + reviewBlock.height + token.reviewTitleGap, height * token.titleFloorY);
    const titleTop = Math.min(desiredTitleTop, latestTitleTop);

    drawArtwork(ctx, format, artwork, reviewTop);
    drawBrand(ctx, artwork.mark, x, headerCenterY, brandScale);
    const brandWidth = brandScale * 1.34 + brandScale * 0.52 * 5.9;
    drawHandle(ctx, review.userUsername, right, headerCenterY, Math.max(120, contentWidth - brandWidth - 34), handleSize);
    drawTextBlock(ctx, reviewBlock, x, reviewTop, 450, COLOR.ink);
    drawMovieTitle(ctx, title, x, titleTop);

    const metadataTop = titleTop + title.height + token.tagGap;
    let yearX = x;
    if (badge) {
        const paintedBadge = usesStars ? drawStarRating(ctx, review.rating, x, metadataTop, token.badgeSize)
            : drawVerdictBadge(ctx, verdictLabel, verdictAccent, x, metadataTop, token.badgeSize);
        yearX += paintedBadge.width + 18;
    }
    if (review.movieYear) {
        ctx.fillStyle = COLOR.muted;
        ctx.font = `700 ${token.secondary}px ${FONT}`;
        const yearMetrics = ctx.measureText(String(review.movieYear));
        const rowHeight = badge?.height || token.secondary;
        const yearBaseline = metadataTop + (rowHeight + yearMetrics.actualBoundingBoxAscent - yearMetrics.actualBoundingBoxDescent) / 2;
        ctx.fillText(String(review.movieYear), yearX, yearBaseline);
    }
}
