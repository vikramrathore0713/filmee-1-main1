import type { Review } from '../types';
import type { ReviewShareFormat, ReviewShareTheme } from './reviewShareCard';
import { getStarRatingAccent, isValidReviewRating, REVIEW_STAR_POINTS } from './reviewRating';

type Ctx = CanvasRenderingContext2D;
type Artwork = { poster: HTMLImageElement | null; avatar: HTMLImageElement | null; mark: HTMLImageElement | null };
type Box = { x: number; y: number; width: number; height: number };
type TextBlock = { size: number; lineHeight: number; lines: string[]; height: number };

const FONT = '"Manrope", "Inter", system-ui, sans-serif';
const PALETTE = {
    dark: { background: '#09090b', card: '#141316', ink: '#f3efe8', muted: '#aaa3ae', divider: '#353138', avatar: '#211f24' },
    light: { background: '#f7f5f1', card: '#fffefd', ink: '#1b1920', muted: '#625d69', divider: '#dedade', avatar: '#f3f3f5' },
} as const;

function drawCover(ctx: Ctx, image: HTMLImageElement, box: Box) {
    const scale = Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight);
    const sourceWidth = box.width / scale;
    const sourceHeight = box.height / scale;
    ctx.drawImage(image, (image.naturalWidth - sourceWidth) / 2, (image.naturalHeight - sourceHeight) / 2,
        sourceWidth, sourceHeight, box.x, box.y, box.width, box.height);
}

function wrapText(ctx: Ctx, text: string, maxWidth: number) {
    const lines: string[] = [];
    const paragraphs = text.replace(/\r/g, '').trimEnd().split('\n');
    paragraphs.forEach((paragraph) => {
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

function measureVerdictBadge(ctx: Ctx, label: string, size: number) {
    const text = label.toUpperCase();
    const tracking = size * 0.075;
    ctx.font = `900 ${size}px ${FONT}`;
    return { text, tracking, width: trackedTextWidth(ctx, text, tracking) + 52, height: size + 28 };
}

function drawVerdictBadge(ctx: Ctx, label: string, accent: string, x: number, y: number, size: number, color: string) {
    const badge = measureVerdictBadge(ctx, label, size);
    ctx.save();
    roundedRectPath(ctx, x, y, badge.width, badge.height, 7);
    ctx.clip();
    const background = ctx.createLinearGradient(x, y, x + badge.width, y);
    background.addColorStop(0, `${accent}1f`);
    background.addColorStop(0.68, `${accent}0b`);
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
    ctx.strokeStyle = `${accent}4a`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = color;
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

/** Paint the same five silhouettes and half fills used by the app, with the app’s subtle accent halo. */
function drawStarRating(ctx: Ctx, rating: number, x: number, y: number, size: number, theme: ReviewShareTheme) {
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
        ctx.fillStyle = theme === 'light' ? 'rgba(27,25,32,0.04)' : 'rgba(243,239,232,0.06)';
        ctx.fill();
        ctx.strokeStyle = theme === 'light' ? 'rgba(98,93,105,0.45)' : 'rgba(170,163,174,0.45)';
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
            ctx.shadowBlur = row.starSize * 0.14;
            ctx.fill();
            ctx.stroke();
        }
        ctx.restore();
    }
    return row;
}

/** Plan the fixed-ratio poster, opposite author and text-sized review panel. */
function planLayout(ctx: Ctx, review: Review, format: ReviewShareFormat, verdictLabel: string) {
    const { width, height } = ctx.canvas;
    const scale = width / 1080;
    const wide = format === 'landscape';
    const headerScale = scale * (wide ? 0.75 : 1);
    const story = format === 'story';
    const margin = 26 * scale;
    const top = (story ? 68 : 26) * scale;
    const bottom = height - (story ? 120 : 26) * scale;
    const right = width - margin;
    const posterWidth = Math.min(width * 0.28, (bottom - top - 80 * scale) * 9 / 16);
    const poster = { x: margin, y: top, width: posterWidth, height: posterWidth * 16 / 9 };
    const infoX = poster.x + poster.width + 36 * scale;
    const avatarSize = 56 * headerScale;
    const handleWidth = 190 * scale;
    const author = fitText(ctx, `@${review.userUsername || 'filmee'}`, handleWidth,
        avatarSize, 24 * scale, 16 * scale, 800, 1.15);
    ctx.font = `800 ${author.size}px ${FONT}`;
    const authorWidth = Math.max(...author.lines.map(line => ctx.measureText(line).width));
    const handleX = right - authorWidth;
    const authorX = handleX - 16 * scale - avatarSize;
    const authorTop = top;
    const title = fitText(ctx, review.movieTitle, authorX - 24 * scale - infoX,
        128 * headerScale, 58 * headerScale, 26 * headerScale, 800, 1.15);
    const metadataTop = top + title.height + 10 * scale;
    const metadataSize = 32 * headerScale;
    const metadata = `${review.mediaType === 'tv' ? 'TV Series' : 'Movie'}${review.movieYear ? ` • ${review.movieYear}` : ''}`;
    const usesStars = review.ratingMode === 'stars' && isValidReviewRating(review.rating, 'stars');
    const badgeSize = (usesStars ? 40 : 34) * scale;
    const badge = usesStars ? measureStarRating(badgeSize)
        : verdictLabel ? measureVerdictBadge(ctx, verdictLabel, badgeSize) : null;
    const badgeTop = metadataTop + metadataSize + 24 * scale;
    const panel = { x: infoX, y: Math.max(badgeTop + (badge?.height || 0), authorTop + avatarSize) + 32 * scale,
        width: right - infoX, height: 0 };
    const padding = 32 * scale;
    const quoteHeight = 76 * scale;
    const textX = panel.x + padding;
    const textTop = panel.y + quoteHeight;
    const textWidth = panel.width - padding * 2;
    const maxBodyHeight = bottom - textTop - 30 * scale - (wide ? 32 * scale : 0);
    let body: TextBlock;
    const pages: TextBlock[] = [];
    if (wide) {
        // Wide reviews never shrink below 30px at the 1080px design scale.
        const minSize = Math.ceil(30 * scale);
        let size = Math.ceil(32 * scale);
        let lines: string[] = [];
        let lineHeight = 0;
        while (true) {
            ctx.font = `450 ${size}px ${FONT}`;
            lines = wrapText(ctx, review.text, textWidth);
            lineHeight = Math.round(size * 1.4);
            if (lines.length * lineHeight <= maxBodyHeight || size <= minSize) break;
            size = Math.max(minSize, size - 1);
        }
        const perPage = Math.max(1, Math.floor(maxBodyHeight / lineHeight));
        for (let start = 0; start < Math.max(1, lines.length); start += perPage) {
            const pageLines = lines.slice(start, start + perPage);
            pages.push({ size, lineHeight, lines: pageLines, height: pageLines.length * lineHeight });
        }
        body = pages[0];
    } else {
        body = fitText(ctx, review.text, textWidth, maxBodyHeight, 32 * scale, 24 * scale, 450, 1.4);
        pages.push(body);
    }
    return { width, height, scale, margin, top, bottom, right, poster, infoX, title, metadataTop,
        metadataSize, metadata, usesStars, badgeSize, badge, badgeTop, authorTop, authorX,
        avatarSize, handleX, author, panel, padding, quoteHeight, textX, textTop, body, pages };
}

export function getReviewSharePageCount(ctx: Ctx, review: Review, format: ReviewShareFormat, verdictLabel: string) {
    return planLayout(ctx, review, format, verdictLabel).pages.length;
}

export function drawReviewShareLayout(
    ctx: Ctx,
    review: Review,
    format: ReviewShareFormat,
    verdictAccent: string,
    verdictLabel: string,
    artwork: Artwork,
    theme: ReviewShareTheme = 'dark',
    pageIndex = 0,
) {
    const layout = planLayout(ctx, review, format, verdictLabel);
    const { width, height, scale, margin, bottom, right, poster, infoX, title, metadataTop,
        metadataSize, metadata, usesStars, badgeSize, badge, badgeTop, authorTop, authorX,
        avatarSize, handleX, author, panel, padding, quoteHeight, textX, textTop, pages } = layout;
    const body = pages[Math.min(pageIndex, pages.length - 1)];
    const color = PALETTE[theme];
    // Hug both the rendered line length and its height instead of filling the canvas.
    ctx.font = `450 ${body.size}px ${FONT}`;
    panel.width = Math.min(panel.width, Math.max(88 * scale, ...body.lines.map(line => ctx.measureText(line).width)) + padding * 2);
    panel.height = quoteHeight + body.height + 30 * scale;
    const brandSize = 48 * scale;
    const brandTop = bottom - brandSize;

    ctx.fillStyle = color.background;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    roundedRectPath(ctx, poster.x, poster.y, poster.width, poster.height, 30 * scale);
    ctx.clip();
    if (artwork.poster) drawCover(ctx, artwork.poster, poster);
    else {
        ctx.fillStyle = color.avatar;
        ctx.fillRect(poster.x, poster.y, poster.width, poster.height);
        const placeholder = fitText(ctx, review.movieTitle, poster.width - 32 * scale,
            poster.height - 40 * scale, 26 * scale, 16 * scale, 700, 1.25);
        drawTextBlock(ctx, placeholder, poster.x + 16 * scale, poster.y + (poster.height - placeholder.height) / 2, 700, color.muted);
    }
    ctx.restore();
    roundedRectPath(ctx, poster.x, poster.y, poster.width, poster.height, 30 * scale);
    ctx.lineWidth = 2 * scale;
    ctx.strokeStyle = color.divider;
    ctx.stroke();
    drawTextBlock(ctx, title, infoX, layout.top, 800, color.ink);
    ctx.fillStyle = color.muted;
    ctx.font = `450 ${metadataSize}px ${FONT}`;
    ctx.fillText(metadata, infoX, metadataTop + metadataSize);
    if (badge) {
        if (usesStars) drawStarRating(ctx, review.rating, infoX, badgeTop, badgeSize, theme);
        else drawVerdictBadge(ctx, verdictLabel, verdictAccent, infoX, badgeTop, badgeSize, color.ink);
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(authorX + avatarSize / 2, authorTop + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
    ctx.clip();
    if (artwork.avatar) drawCover(ctx, artwork.avatar, { x: authorX, y: authorTop, width: avatarSize, height: avatarSize });
    else {
        ctx.fillStyle = color.avatar;
        ctx.fillRect(authorX, authorTop, avatarSize, avatarSize);
        ctx.fillStyle = color.muted;
        ctx.font = `700 ${avatarSize * 0.4}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(Array.from(review.userDisplayName || review.userUsername || 'F')[0].toUpperCase(), authorX + avatarSize / 2, authorTop + avatarSize / 2);
    }
    ctx.restore();
    const authorTextTop = authorTop + Math.max(0, (avatarSize - author.height) / 2);
    drawTextBlock(ctx, author, handleX, authorTextTop, 800, color.ink);

    ctx.save();
    roundedRectPath(ctx, panel.x, panel.y, panel.width, panel.height, 40 * scale);
    ctx.fillStyle = theme === 'dark' ? '#111014' : '#fffefd';
    ctx.fill();
    ctx.strokeStyle = verdictAccent;
    ctx.lineWidth = 2.5 * scale;
    ctx.shadowColor = `${verdictAccent}80`;
    ctx.shadowBlur = 12 * scale;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = verdictAccent;
    ctx.font = `800 ${112 * scale}px Georgia, serif`;
    ctx.fillText('“', textX, panel.y + 80 * scale);
    drawTextBlock(ctx, body, textX, textTop, 450, color.ink);

    if (pages.length > 1) {
        ctx.save();
        ctx.fillStyle = color.muted;
        ctx.font = `700 ${22 * scale}px ${FONT}`;
        const pageLabel = `${pageIndex + 1} / ${pages.length}`;
        ctx.fillText(pageLabel, right - ctx.measureText(pageLabel).width, bottom);
        ctx.restore();
    }

    // Native branding sits under the poster, anchored to the bottom-left corner.
    ctx.save();
    ctx.font = `800 ${28 * scale}px ${FONT}`;
    ctx.letterSpacing = `${4.48 * scale}px`;
    if (artwork.mark) ctx.drawImage(artwork.mark, margin, brandTop, brandSize, brandSize);
    const wordmark = ctx.createLinearGradient(margin + brandSize, brandTop, poster.x + poster.width, bottom);
    wordmark.addColorStop(0, theme === 'dark' ? '#ffffff' : '#6743a6');
    wordmark.addColorStop(0.61, theme === 'dark' ? '#d6c9ff' : '#8065de');
    wordmark.addColorStop(1, '#a58df5');
    ctx.fillStyle = wordmark;
    ctx.fillText('FILMEE', margin + brandSize + 16 * scale, brandTop + brandSize * 0.7);
    ctx.restore();
}
