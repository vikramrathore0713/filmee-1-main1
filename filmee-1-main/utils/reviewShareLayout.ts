import type { Review } from '../types';
import type { ReviewShareFormat, ReviewShareTheme } from './reviewShareCard';
import { getStarRatingAccent, isValidReviewRating, REVIEW_STAR_POINTS } from './reviewRating';

type Ctx = CanvasRenderingContext2D;
type Artwork = { poster: HTMLImageElement | null; avatar: HTMLImageElement | null; mark: HTMLImageElement | null };
type Box = { x: number; y: number; width: number; height: number };
type TextBlock = { size: number; lineHeight: number; lines: string[]; height: number; complete: boolean };

const FONT = '"Manrope", "Inter", system-ui, sans-serif';
const PALETTE = {
    dark: { background: '#09090b', surface: '#141316', ink: '#f3efe8', muted: '#aaa3ae', border: 'rgba(239,232,242,0.13)', avatar: '#211f24', brand: '#a78bda' },
    light: { background: '#ffffff', surface: '#f3f3f5', ink: '#1b1920', muted: '#625d69', border: 'rgba(35,28,38,0.12)', avatar: '#f3f3f5', brand: '#6743a6' },
} as const;
const TOKENS = {
    square: { margin: 64, top: 64, posterWidth: 224, posterRadius: 22, headerGap: 44, titleSizes: [52, 48, 44], titleLines: 3, metadataSize: 27, ratingSize: 23, headerAfter: 34, dividerAfter: 30, avatarSize: 56, authorSize: 25, authorAfter: 25, bodySizes: [40, 36, 34], bodyLineRatio: 1.42, brandSize: 44, brandBottom: 58, reviewToBrand: 34 },
    story: { margin: 72, top: 96, posterWidth: 264, posterRadius: 26, headerGap: 48, titleSizes: [58, 54, 50], titleLines: 4, metadataSize: 30, ratingSize: 25, headerAfter: 48, dividerAfter: 40, avatarSize: 62, authorSize: 28, authorAfter: 32, bodySizes: [42, 38, 36], bodyLineRatio: 1.43, brandSize: 48, brandBottom: 76, reviewToBrand: 48 },
} as const;

function roundedRectPath(ctx: Ctx, x: number, y: number, width: number, height: number, radius: number) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r); ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r); ctx.closePath();
}

function drawCover(ctx: Ctx, image: HTMLImageElement, box: Box) {
    const scale = Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight);
    const sourceWidth = box.width / scale; const sourceHeight = box.height / scale;
    ctx.drawImage(image, (image.naturalWidth - sourceWidth) / 2, (image.naturalHeight - sourceHeight) / 2,
        sourceWidth, sourceHeight, box.x, box.y, box.width, box.height);
}

/** Wraps by words and preserves intentional paragraphs. A single overlong token may break by glyph. */
export function wrapReviewShareText(ctx: Ctx, text: string, maxWidth: number) {
    const lines: string[] = [];
    const paragraphs = text.replace(/\r/g, '').trim().split('\n');
    paragraphs.forEach((paragraph, paragraphIndex) => {
        if (!paragraph.trim()) { if (lines.at(-1) !== '') lines.push(''); return; }
        let line = '';
        paragraph.trim().split(/\s+/).forEach((word) => {
            const candidate = line ? `${line} ${word}` : word;
            if (ctx.measureText(candidate).width <= maxWidth) { line = candidate; return; }
            if (line) lines.push(line);
            line = '';
            let fragment = '';
            Array.from(word).forEach((character) => {
                if (fragment && ctx.measureText(fragment + character).width > maxWidth) { lines.push(fragment); fragment = ''; }
                fragment += character;
            });
            line = fragment;
        });
        if (line) lines.push(line);
        if (paragraphIndex < paragraphs.length - 1 && paragraphs[paragraphIndex + 1]?.trim()) lines.push('');
    });
    return lines.length ? lines : [''];
}

function blockAtSize(ctx: Ctx, text: string, width: number, size: number, weight: number, lineRatio: number): TextBlock {
    ctx.font = `${weight} ${size}px ${FONT}`;
    const lines = wrapReviewShareText(ctx, text, width);
    const lineHeight = Math.round(size * lineRatio);
    return { size, lineHeight, lines, height: lines.length * lineHeight, complete: true };
}

function fitFixedSizes(ctx: Ctx, text: string, width: number, maxHeight: number, sizes: readonly number[], weight: number, lineRatio: number, maxLines = Number.POSITIVE_INFINITY) {
    let last = blockAtSize(ctx, text, width, sizes.at(-1)!, weight, lineRatio);
    for (const size of sizes) {
        const candidate = blockAtSize(ctx, text, width, size, weight, lineRatio); last = candidate;
        if (candidate.height <= maxHeight && candidate.lines.length <= maxLines) return candidate;
    }
    return { ...last, complete: false };
}

function drawTextBlock(ctx: Ctx, block: TextBlock, x: number, top: number, weight: number, color: string) {
    ctx.fillStyle = color; ctx.font = `${weight} ${block.size}px ${FONT}`; ctx.textBaseline = 'alphabetic';
    block.lines.forEach((line, index) => { if (line) ctx.fillText(line, x, top + block.size + index * block.lineHeight); });
}

function trackedTextWidth(ctx: Ctx, text: string, tracking: number) {
    return Array.from(text).reduce((width, character) => width + ctx.measureText(character).width, 0) + Math.max(0, Array.from(text).length - 1) * tracking;
}

function drawTrackedText(ctx: Ctx, text: string, x: number, baseline: number, tracking: number) {
    let cursor = x;
    Array.from(text).forEach((character) => { ctx.fillText(character, cursor, baseline); cursor += ctx.measureText(character).width + tracking; });
}

function measureVerdictBadge(ctx: Ctx, label: string, size: number) {
    const text = label.toUpperCase(); const tracking = size * 0.07; ctx.font = `900 ${size}px ${FONT}`;
    return { text, tracking, width: trackedTextWidth(ctx, text, tracking) + 50, height: size + 25 };
}

function drawVerdictBadge(ctx: Ctx, label: string, accent: string, x: number, y: number, size: number, color: string) {
    const badge = measureVerdictBadge(ctx, label, size);
    ctx.save(); roundedRectPath(ctx, x, y, badge.width, badge.height, 9); ctx.clip();
    const fill = ctx.createLinearGradient(x, y, x + badge.width, y);
    fill.addColorStop(0, `${accent}1f`); fill.addColorStop(0.7, `${accent}0b`); fill.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fill; ctx.fillRect(x, y, badge.width, badge.height); ctx.fillStyle = accent;
    roundedRectPath(ctx, x + 8, y + 7, 4, badge.height - 14, 2); ctx.fill(); ctx.restore();
    roundedRectPath(ctx, x, y, badge.width, badge.height, 9); ctx.strokeStyle = `${accent}4a`; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = color; ctx.font = `900 ${size}px ${FONT}`; const metrics = ctx.measureText(badge.text);
    const baseline = y + (badge.height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
    drawTrackedText(ctx, badge.text, x + 24, baseline, badge.tracking); return badge;
}

function measureStarRating(size: number) {
    const starSize = size + 8; const gap = Math.round(starSize * 0.2);
    return { starSize, gap, width: starSize * 5 + gap * 4, height: size + 25 };
}

function drawStarRating(ctx: Ctx, rating: number, x: number, y: number, size: number, theme: ReviewShareTheme) {
    const row = measureStarRating(size); const accent = getStarRatingAccent(rating);
    for (let index = 0; index < 5; index++) {
        const left = x + index * (row.starSize + row.gap); const top = y + (row.height - row.starSize) / 2;
        const path = () => { ctx.beginPath(); REVIEW_STAR_POINTS.forEach(([pointX, pointY], vertex) => {
            const px = left + pointX / 24 * row.starSize; const py = top + pointY / 24 * row.starSize;
            if (vertex === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }); ctx.closePath(); };
        ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = row.starSize * 1.25 / 24; path();
        ctx.fillStyle = theme === 'light' ? 'rgba(27,25,32,0.04)' : 'rgba(243,239,232,0.06)'; ctx.fill();
        ctx.strokeStyle = theme === 'light' ? 'rgba(98,93,105,0.45)' : 'rgba(170,163,174,0.45)'; ctx.stroke();
        const fill = Math.min(1, Math.max(0, rating - index));
        if (fill > 0) { if (fill < 1) { ctx.beginPath(); ctx.rect(left - 2, top - row.starSize, row.starSize * fill + 2, row.starSize * 3); ctx.clip(); }
            path(); ctx.fillStyle = accent; ctx.strokeStyle = accent; ctx.fill(); ctx.stroke(); }
        ctx.restore();
    }
    return row;
}

function truncateAtBoundary(ctx: Ctx, text: string, width: number, maxLines: number) {
    const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean); let low = 0; let high = words.length;
    while (low < high) { const middle = Math.ceil((low + high) / 2); const candidate = `${words.slice(0, middle).join(' ')}…`;
        if (wrapReviewShareText(ctx, candidate, width).length <= maxLines) low = middle; else high = middle - 1; }
    const fitted = words.slice(0, low); const sentenceEnds: number[] = [];
    fitted.forEach((word, index) => { if (/[.!?][\"'”’)]?$/.test(word)) sentenceEnds.push(index + 1); });
    const nearestSentence = sentenceEnds.at(-1) || 0; const boundary = nearestSentence >= Math.floor(low * 0.72) ? nearestSentence : low;
    const result = words.slice(0, Math.max(1, boundary)).join(' ');
    return boundary < words.length && !/[.!?][\"'”’)]?$/.test(result) ? `${result}…` : result;
}

function createLayoutPlan(ctx: Ctx, review: Review, format: ReviewShareFormat, verdictLabel: string, truncate: boolean) {
    const token = TOKENS[format]; const { width, height } = ctx.canvas; const right = width - token.margin;
    const poster: Box = { x: token.margin, y: token.top, width: token.posterWidth, height: token.posterWidth * 16 / 9 };
    const infoX = poster.x + poster.width + token.headerGap; const infoWidth = right - infoX;
    const title = fitFixedSizes(ctx, review.movieTitle, infoWidth, format === 'square' ? 180 : 250, token.titleSizes, 800, 1.1, token.titleLines);
    const metadata = `${review.mediaType === 'tv' ? 'TV Series' : 'Movie'}${review.movieYear ? ` • ${review.movieYear}` : ''}`;
    const metadataTop = token.top + title.height + 16; const ratingTop = metadataTop + token.metadataSize + 24;
    const usesStars = review.ratingMode === 'stars' && isValidReviewRating(review.rating, 'stars');
    const ratingBox = usesStars ? measureStarRating(token.ratingSize) : verdictLabel ? measureVerdictBadge(ctx, verdictLabel, token.ratingSize) : null;
    const headerBottom = Math.max(poster.y + poster.height, ratingTop + (ratingBox?.height || 0));
    const dividerY = headerBottom + token.headerAfter; const authorTop = dividerY + token.dividerAfter;
    const authorWidth = width - token.margin * 2 - token.avatarSize - 20; const handle = `@${review.userUsername || 'filmee'}`;
    const author = fitFixedSizes(ctx, handle, authorWidth, token.avatarSize, [token.authorSize, token.authorSize - 2], 750, 1.15, 2);
    const reviewTop = authorTop + token.avatarSize + token.authorAfter; const brandTop = height - token.brandBottom - token.brandSize;
    const maxReviewHeight = Math.max(0, brandTop - token.reviewToBrand - reviewTop); const reviewWidth = width - token.margin * 2;
    let body = fitFixedSizes(ctx, review.text, reviewWidth, maxReviewHeight, token.bodySizes, 450, token.bodyLineRatio);
    let truncated = false; let readMoreTop = 0;
    if (!body.complete && truncate && format === 'story') {
        const size = token.bodySizes.at(-1)!; const lineHeight = Math.round(size * token.bodyLineRatio); const readMoreHeight = 54;
        const maxLines = Math.max(1, Math.floor((maxReviewHeight - readMoreHeight) / lineHeight)); ctx.font = `450 ${size}px ${FONT}`;
        const text = truncateAtBoundary(ctx, review.text, reviewWidth, maxLines); const lines = wrapReviewShareText(ctx, text, reviewWidth).slice(0, maxLines);
        body = { size, lineHeight, lines, height: lines.length * lineHeight, complete: false }; truncated = true; readMoreTop = reviewTop + body.height + 24;
    }
    return { token, width, height, right, poster, infoX, title, metadata, metadataTop, ratingTop, usesStars, ratingBox, dividerY, authorTop, author, reviewTop, body, brandTop, truncated, readMoreTop, complete: title.complete && author.complete && body.complete };
}

/** Uses the same measured composition as export, including paragraph and title height. */
export function reviewFitsShareFormat(ctx: Ctx, review: Review, format: ReviewShareFormat, verdictLabel: string) {
    return createLayoutPlan(ctx, review, format, verdictLabel, false).complete;
}

function drawAvatar(ctx: Ctx, review: Review, artwork: Artwork, box: Box, color: typeof PALETTE.dark | typeof PALETTE.light) {
    ctx.save(); ctx.beginPath(); ctx.arc(box.x + box.width / 2, box.y + box.height / 2, box.width / 2, 0, Math.PI * 2); ctx.clip();
    if (artwork.avatar) drawCover(ctx, artwork.avatar, box); else { ctx.fillStyle = color.avatar; ctx.fillRect(box.x, box.y, box.width, box.height);
        ctx.fillStyle = color.muted; ctx.font = `700 ${box.width * 0.4}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(Array.from(review.userDisplayName || review.userUsername || 'F')[0].toUpperCase(), box.x + box.width / 2, box.y + box.height / 2); }
    ctx.restore(); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

function drawBrand(ctx: Ctx, artwork: Artwork, x: number, top: number, size: number, theme: ReviewShareTheme) {
    if (artwork.mark) ctx.drawImage(artwork.mark, x, top, size, size); else { ctx.fillStyle = '#8b6dc4'; roundedRectPath(ctx, x, top + size * 0.25, size * 0.62, size * 0.62, size * 0.12); ctx.fill();
        ctx.fillStyle = theme === 'dark' ? '#f3efe8' : '#ffffff'; roundedRectPath(ctx, x + size * 0.32, top, size * 0.62, size * 0.62, size * 0.12); ctx.fill(); }
    const wordX = x + size + 16; ctx.font = `800 ${Math.round(size * 0.56)}px ${FONT}`;
    const gradient = ctx.createLinearGradient(wordX, top, wordX + size * 3.2, top + size);
    gradient.addColorStop(0, theme === 'dark' ? '#ffffff' : '#6743a6'); gradient.addColorStop(0.58, theme === 'dark' ? '#d6c9ff' : '#8065de'); gradient.addColorStop(1, '#a58df5');
    ctx.fillStyle = gradient; drawTrackedText(ctx, 'FILMEE', wordX, top + size * 0.68, size * 0.08);
}

export function drawReviewShareLayout(ctx: Ctx, review: Review, format: ReviewShareFormat, verdictAccent: string, verdictLabel: string, artwork: Artwork, theme: ReviewShareTheme = 'dark') {
    const layout = createLayoutPlan(ctx, review, format, verdictLabel, true);
    const { token, width, height, right, poster, infoX, title, metadata, metadataTop, ratingTop, usesStars, ratingBox, dividerY, authorTop, author, reviewTop, body, brandTop, truncated, readMoreTop } = layout;
    const color = PALETTE[theme]; ctx.clearRect(0, 0, width, height); ctx.fillStyle = color.background; ctx.fillRect(0, 0, width, height);
    const ambient = ctx.createRadialGradient(width * 0.92, 0, 0, width * 0.92, 0, format === 'square' ? 560 : 720);
    ambient.addColorStop(0, theme === 'dark' ? 'rgba(167,139,218,0.11)' : 'rgba(103,67,166,0.08)'); ambient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ambient; ctx.fillRect(0, 0, width, height);
    ctx.save(); roundedRectPath(ctx, poster.x, poster.y, poster.width, poster.height, token.posterRadius); ctx.clip();
    if (artwork.poster) drawCover(ctx, artwork.poster, poster); else { ctx.fillStyle = color.surface; ctx.fillRect(poster.x, poster.y, poster.width, poster.height);
        const placeholder = fitFixedSizes(ctx, review.movieTitle, poster.width - 32, poster.height - 48, [25, 22, 19], 700, 1.25, 6);
        drawTextBlock(ctx, placeholder, poster.x + 16, poster.y + (poster.height - placeholder.height) / 2, 700, color.muted); }
    ctx.restore(); roundedRectPath(ctx, poster.x, poster.y, poster.width, poster.height, token.posterRadius); ctx.strokeStyle = color.border; ctx.lineWidth = 2; ctx.stroke();
    drawTextBlock(ctx, title, infoX, token.top, 800, color.ink); ctx.fillStyle = color.muted; ctx.font = `450 ${token.metadataSize}px ${FONT}`;
    ctx.fillText(metadata, infoX, metadataTop + token.metadataSize);
    if (ratingBox) { if (usesStars) drawStarRating(ctx, review.rating, infoX, ratingTop, token.ratingSize, theme); else drawVerdictBadge(ctx, verdictLabel, verdictAccent, infoX, ratingTop, token.ratingSize, color.ink); }
    ctx.fillStyle = color.border; ctx.fillRect(token.margin, dividerY, width - token.margin * 2, 2); ctx.fillStyle = color.brand; ctx.fillRect(token.margin, dividerY, format === 'square' ? 80 : 96, 3);
    const avatar = { x: token.margin, y: authorTop, width: token.avatarSize, height: token.avatarSize }; drawAvatar(ctx, review, artwork, avatar, color);
    drawTextBlock(ctx, author, avatar.x + avatar.width + 20, authorTop + Math.max(0, (token.avatarSize - author.height) / 2), 750, color.ink);
    drawTextBlock(ctx, body, token.margin, reviewTop, 450, color.ink);
    if (truncated) { ctx.fillStyle = color.brand; ctx.font = `750 30px ${FONT}`; ctx.fillText('Read full review on FILMEE', token.margin, readMoreTop + 30); }
    drawBrand(ctx, artwork, token.margin, brandTop, token.brandSize, theme); ctx.fillStyle = color.muted; ctx.font = `650 18px ${FONT}`;
    const signature = 'SOCIAL CINEMA'; ctx.fillText(signature, right - ctx.measureText(signature).width, brandTop + token.brandSize * 0.68);
}
