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

/** Reference layout: poster and author above a divider, full review below. */
export function drawReviewShareLayout(
    ctx: Ctx,
    review: Review,
    format: ReviewShareFormat,
    verdictAccent: string,
    verdictLabel: string,
    artwork: Artwork,
    theme: ReviewShareTheme = 'dark',
) {
    const { width, height } = ctx.canvas;
    const color = PALETTE[theme];
    const scale = width / 1080;
    const wide = format === 'landscape';
    // Story keeps the header's proportions and uses its extra height for text.
    const card = { x: 24 * scale, y: (wide ? 28 : 44) * scale,
        width: width - 48 * scale, height: height - (wide ? 56 : format === 'story' ? 164 : 76) * scale };
    const left = 64 * scale;
    const right = width - 64 * scale;
    const top = card.y + 38 * scale;
    const posterHeight = (wide ? 222 : 340) * scale;
    const posterWidth = posterHeight * 0.75;
    const poster = { x: left, y: top, width: posterWidth, height: posterHeight };
    const infoX = left + posterWidth + 40 * scale;
    const infoWidth = right - infoX;
    const usesStars = review.ratingMode === 'stars' && isValidReviewRating(review.rating, 'stars');
    const badgeSize = (usesStars ? 40 : 34) * scale;
    const badge = usesStars ? measureStarRating(badgeSize)
        : verdictLabel ? measureVerdictBadge(ctx, verdictLabel, badgeSize) : null;
    const badgeX = right - (badge?.width || 0);
    const titleWidth = badge ? badgeX - infoX - 22 * scale : infoWidth;
    const title = fitText(ctx, review.movieTitle, titleWidth, posterHeight * 0.47,
        (wide ? 42 : 56) * scale, 25 * scale, 800, 1.15);
    const metadataTop = top + title.height + 10 * scale;
    const metadata = `${review.mediaType === 'tv' ? 'TV Series' : 'Movie'}${review.movieYear ? ` • ${review.movieYear}` : ''}`;
    const avatarSize = (wide ? 72 : 108) * scale;
    const authorSecondarySize = (wide ? 24 : 30) * scale;
    const authorTop = Math.max(top + posterHeight * 0.45, metadataTop + 58 * scale);
    const handleX = infoX + avatarSize + 30 * scale;
    const author = fitText(ctx, `@${review.userUsername || 'filmee'}`, right - handleX,
        avatarSize - authorSecondarySize - 10 * scale, 32 * scale, 16 * scale, 800, 1.15);
    const dividerY = top + posterHeight + 32 * scale;
    const reviewTop = dividerY + 28 * scale;
    const brandSize = 48 * scale;
    const brandTop = card.y + card.height - 36 * scale - brandSize;
    const body = fitText(ctx, review.text, right - left,
        brandTop - 28 * scale - reviewTop, (wide ? 30 : 35) * scale, 26 * scale, 450, 1.38);

    ctx.fillStyle = color.background;
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.shadowColor = theme === 'light' ? 'rgba(71,48,23,0.045)' : 'rgba(0,0,0,0.2)';
    ctx.shadowBlur = 36 * scale;
    roundedRectPath(ctx, card.x, card.y, card.width, card.height, 56 * scale);
    ctx.fillStyle = color.card;
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundedRectPath(ctx, poster.x, poster.y, poster.width, poster.height, 24 * scale);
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
    drawTextBlock(ctx, title, infoX, top, 800, color.ink);
    if (badge) {
        if (usesStars) drawStarRating(ctx, review.rating, badgeX, top + 12 * scale, badgeSize, theme);
        else drawVerdictBadge(ctx, verdictLabel, verdictAccent, badgeX, top + 12 * scale, badgeSize, color.ink);
    }
    ctx.fillStyle = color.muted;
    ctx.font = `450 ${36 * scale}px ${FONT}`;
    ctx.fillText(metadata, infoX, metadataTop + 36 * scale);

    ctx.save();
    ctx.beginPath();
    ctx.arc(infoX + avatarSize / 2, authorTop + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
    ctx.clip();
    if (artwork.avatar) drawCover(ctx, artwork.avatar, { x: infoX, y: authorTop, width: avatarSize, height: avatarSize });
    else {
        ctx.fillStyle = color.avatar;
        ctx.fillRect(infoX, authorTop, avatarSize, avatarSize);
        ctx.fillStyle = color.muted;
        ctx.font = `700 ${avatarSize * 0.4}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(Array.from(review.userDisplayName || review.userUsername || 'F')[0].toUpperCase(), infoX + avatarSize / 2, authorTop + avatarSize / 2);
    }
    ctx.restore();
    const authorTextTop = authorTop + Math.max(0, (avatarSize - author.height - authorSecondarySize - 8 * scale) / 2);
    drawTextBlock(ctx, author, handleX, authorTextTop, 800, color.ink);
    ctx.fillStyle = color.muted;
    ctx.font = `450 ${authorSecondarySize}px ${FONT}`;
    ctx.fillText('Reviewed recently', handleX, authorTextTop + author.height + authorSecondarySize + 8 * scale);

    ctx.strokeStyle = color.divider;
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(left + 6 * scale, dividerY);
    ctx.lineTo(right - 6 * scale, dividerY);
    ctx.stroke();
    drawTextBlock(ctx, body, left + 6 * scale, reviewTop, 450, color.ink);

    // The app mark and wordmark replace the reference's closing quote.
    ctx.save();
    ctx.font = `800 ${28 * scale}px ${FONT}`;
    ctx.letterSpacing = `${4.48 * scale}px`;
    const wordWidth = ctx.measureText('FILMEE').width;
    const brandX = right - wordWidth - brandSize - 16 * scale;
    if (artwork.mark) ctx.drawImage(artwork.mark, brandX, brandTop, brandSize, brandSize);
    const wordmark = ctx.createLinearGradient(brandX + brandSize, brandTop, right, brandTop + brandSize);
    wordmark.addColorStop(0, theme === 'dark' ? '#ffffff' : '#6743a6');
    wordmark.addColorStop(0.61, theme === 'dark' ? '#d6c9ff' : '#8065de');
    wordmark.addColorStop(1, '#a58df5');
    ctx.fillStyle = wordmark;
    ctx.fillText('FILMEE', brandX + brandSize + 16 * scale, brandTop + brandSize * 0.7);
    ctx.restore();
}
