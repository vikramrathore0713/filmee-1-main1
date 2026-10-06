import type { Review } from '../types';
import type { ReviewShareFormat, ReviewShareTheme } from './reviewShareCard';
import { getStarRatingAccent, isValidReviewRating, REVIEW_STAR_POINTS } from './reviewRating';
import { formatReviewShareDate } from './reviewShareDate';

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
    square: { margin: 64, top: 52, posterRadius: 22, headerGap: 32, titleLines: 3, metadataSize: 27, dividerAfter: 24, avatarSize: 56, authorSize: 25, authorAfter: 18, bodySizes: [40, 36, 34], bodyLineRatio: 1.42, brandSize: 63, brandBottom: 58, reviewToBrand: 30 },
    story: { margin: 72, top: 96, posterRadius: 26, headerGap: 40, titleLines: 4, metadataSize: 30, dividerAfter: 28, avatarSize: 62, authorSize: 28, authorAfter: 22, bodySizes: [42, 38, 36], bodyLineRatio: 1.43, brandSize: 63, brandBottom: 76, reviewToBrand: 48 },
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

function measureVerdictBadge(ctx: Ctx, label: string, size: number, width: number) {
    const text = label.toUpperCase();
    // Native verdict labels remain intact, including the longer One-time watch.
    while (size > 28) {
        ctx.font = `900 ${size}px ${FONT}`;
        if (trackedTextWidth(ctx, text, size * 0.065) <= width - 56) break;
        size -= 1;
    }
    ctx.font = `900 ${size}px ${FONT}`;
    const tracking = size * 0.065;
    const badgeWidth = Math.min(width, Math.ceil(trackedTextWidth(ctx, text, tracking) + 56));
    return { text, size, tracking, width: badgeWidth, height: 84 };
}

function drawVerdictBadge(ctx: Ctx, label: string, accent: string, x: number, y: number, size: number, width: number, color: string) {
    const badge = measureVerdictBadge(ctx, label, size, width);
    // Scale FILMEE's VerdictTag: tinted gradient, fine border, left accent rail,
    // native foreground and uppercase Manrope. Only add a restrained accent glow.
    ctx.save(); roundedRectPath(ctx, x, y, badge.width, badge.height, 14); ctx.clip();
    const fill = ctx.createLinearGradient(x, y, x + badge.width, y);
    const dark = color === PALETTE.dark.ink;
    const shade = (factor: number) => '#' + accent.slice(1).match(/.{2}/g)!.map(hex =>
        Math.round(parseInt(hex, 16) * factor).toString(16).padStart(2, '0')).join('');
    // Deeper native-accent tint, with light-mode ink kept on a light surface.
    ctx.fillStyle = dark ? PALETTE.dark.background : PALETTE.light.surface;
    ctx.fillRect(x, y, badge.width, badge.height);
    fill.addColorStop(0, dark ? shade(0.23) : `${accent}30`);
    fill.addColorStop(1, dark ? shade(0.11) : `${accent}10`);
    ctx.fillStyle = fill; ctx.fillRect(x, y, badge.width, badge.height);
    ctx.restore();
    ctx.save(); ctx.shadowColor = `${accent}55`; ctx.shadowBlur = 20;
    roundedRectPath(ctx, x, y, badge.width, badge.height, 14);
    ctx.strokeStyle = `${accent}aa`; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    // Paint the native rail above the ambient glow to retain its exact accent.
    ctx.fillStyle = accent; roundedRectPath(ctx, x + 12, y + 12, 6, badge.height - 24, 3); ctx.fill();
    ctx.fillStyle = color; ctx.font = `900 ${badge.size}px ${FONT}`;
    const metrics = ctx.measureText(badge.text);
    const baseline = y + (badge.height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
    drawTrackedText(ctx, badge.text, x + 36, baseline, badge.tracking); return badge;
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

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** One measured grid in both formats; density changes continuously with wrapped text. */
export function createLayoutPlan(ctx: Ctx, review: Review, format: ReviewShareFormat, verdictLabel: string, truncate = true) {
    const base = TOKENS[format]; const { width, height } = ctx.canvas;
    const reviewWidth = width - base.margin * 2; // Story: 86.7% of the canvas.
    const measuredBody = blockAtSize(ctx, review.text, reviewWidth, 42, 450, base.bodyLineRatio);
    const density = clamp((measuredBody.height - 240) / 700, 0, 1);
    const story = format === 'story';
    const preferredPosterWidth = story ? 344 - density * 96 : 278 - density * 66;
    const preferredBodySize = story ? Math.round(58 - density * 16) : Math.round(46 - density * 6);
    const right = width - base.margin;
    const usesStars = review.ratingMode === 'stars' && isValidReviewRating(review.rating, 'stars');
    const brandTop = height - base.brandBottom - base.brandSize;
    const reviewDate = formatReviewShareDate(review);
    // Reserve the largest approved type first; compact the header only as needed.
    const makePlan = (posterWidth: number) => {
        const squareCompaction = story ? 0 : clamp((278 - posterWidth) / 126, 0, 1);
        const token = { ...base, posterWidth,
            top: Math.round(base.top - squareCompaction * 28),
            dividerAfter: Math.round(base.dividerAfter - squareCompaction * 8),
            avatarSize: Math.round(base.avatarSize - squareCompaction * 12),
            authorAfter: Math.round(base.authorAfter - squareCompaction * 6),
            bodyLineRatio: base.bodyLineRatio - squareCompaction * 0.12,
            reviewToBrand: Math.round(base.reviewToBrand - squareCompaction * 10),
            titleSizes: story ? [Math.round(70 - density * 12), 58, 50] : [Math.round(58 - density * 4), 48, 44],
            ratingSize: 38, headerAfter: 24, dateSize: story ? 24 : 22,
            bodySizes: [preferredBodySize, ...(story ? [54, 50, 46, 42, 38, 36] : [44, 42, 40, 36, 34]).filter(size => size < preferredBodySize)],
        };
        const poster: Box = { x: token.margin, y: token.top, width: posterWidth, height: posterWidth * 16 / 9 };
        const infoX = poster.x + poster.width + token.headerGap; const infoWidth = right - infoX;
        const ratingSize = usesStars ? Math.min(64, (infoWidth - 24) / 5.8 - 8) : token.ratingSize;
        const ratingBox = usesStars ? measureStarRating(ratingSize) : verdictLabel ? measureVerdictBadge(ctx, verdictLabel, ratingSize, infoWidth) : null;
        // The rating's bottom and the poster's bottom share the same anchor.
        const ratingTop = poster.y + poster.height - (ratingBox?.height || 0);
        const title = fitFixedSizes(ctx, review.movieTitle, infoWidth,
            ratingTop - poster.y - token.metadataSize - 40, token.titleSizes, 800, 1.1, token.titleLines);
        const metadata = `${review.mediaType === 'tv' ? 'TV Series' : 'Movie'}${review.movieYear ? ` • ${review.movieYear}` : ''}`;
        const metadataTop = poster.y + title.height + 16;
        const dividerY = poster.y + poster.height + token.headerAfter;
        const authorTop = dividerY + token.dividerAfter;
        const authorWidth = reviewWidth - token.avatarSize - 20; const handle = `@${review.userUsername || 'filmee'}`;
        const author = fitFixedSizes(ctx, handle, authorWidth, token.avatarSize, [token.authorSize, token.authorSize - 2], 750, 1.15, 2);
        ctx.font = `750 ${author.size}px ${FONT}`;
        const handleWidth = Math.max(...author.lines.map(line => ctx.measureText(line).width));
        const dateText = reviewDate ? `· ${reviewDate}` : '';
        ctx.font = `450 ${token.dateSize}px ${FONT}`;
        const dateInline = Boolean(dateText && author.lines.length === 1 && handleWidth + 18 + ctx.measureText(dateText).width <= authorWidth);
        const authorHeight = author.height + (dateText && !dateInline ? token.dateSize + 5 : 0);
        const authorRowHeight = Math.max(token.avatarSize, authorHeight);
        const authorTextTop = authorTop + Math.max(0, (authorRowHeight - authorHeight) / 2);
        const dateX = token.margin + token.avatarSize + 20 + (dateInline ? handleWidth + 18 : 0);
        const dateBaseline = authorTextTop + (dateInline ? author.size : author.height + 5 + token.dateSize);
        const reviewTop = authorTop + authorRowHeight + token.authorAfter;
        const maxReviewHeight = Math.max(0, brandTop - token.reviewToBrand - reviewTop);
        const body = fitFixedSizes(ctx, review.text, reviewWidth, maxReviewHeight, token.bodySizes, 450, token.bodyLineRatio);
        return { token, width, height, right, poster, infoX, infoWidth, title, metadata, metadataTop, ratingTop, ratingSize,
            usesStars, ratingBox, dividerY, authorTop, author, authorRowHeight, authorTextTop, dateText, dateX, dateBaseline, reviewTop, body, brandTop, reviewWidth, maxReviewHeight };
    };
    let plan = makePlan(preferredPosterWidth);
    // Keep the roomy header for short reviews; give longer text the same grid's space.
    const minimumPosterWidth = story ? 248 : 152;
    while (!plan.body.complete && plan.poster.width > minimumPosterWidth) {
        plan = makePlan(Math.max(minimumPosterWidth, plan.poster.width - 8));
    }
    let truncated = false; let readMoreTop = 0;
    if (!plan.body.complete && truncate) {
        const size = base.bodySizes.at(-1)!; const lineHeight = Math.round(size * plan.token.bodyLineRatio); const readMoreHeight = 64;
        const maxLines = Math.max(1, Math.floor((plan.maxReviewHeight - readMoreHeight) / lineHeight)); ctx.font = `450 ${size}px ${FONT}`;
        const text = truncateAtBoundary(ctx, review.text, reviewWidth, maxLines); const lines = wrapReviewShareText(ctx, text, reviewWidth).slice(0, maxLines);
        plan.body = { size, lineHeight, lines, height: lines.length * lineHeight, complete: false };
        truncated = true; readMoreTop = plan.reviewTop + plan.body.height + 24;
    }
    // Shift the entire composition, never individual sections. Short Stories
    // sit lower with a larger header; full reviews naturally return to the top.
    const contentBottom = truncated ? readMoreTop + 32 : plan.reviewTop + plan.body.height;
    const spare = Math.max(0, brandTop - base.reviewToBrand - contentBottom);
    const offset = Math.round(spare * (story ? 0.82 : 0.55) * (1 - density));
    plan.poster.y += offset;
    plan.metadataTop += offset; plan.ratingTop += offset; plan.dividerY += offset;
    plan.authorTop += offset; plan.authorTextTop += offset; plan.dateBaseline += offset; plan.reviewTop += offset;
    if (truncated) readMoreTop += offset;
    return { ...plan, truncated, readMoreTop, complete: plan.title.complete && plan.author.complete && plan.body.complete };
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
    const { token, width, height, poster, infoX, infoWidth, title, metadata, metadataTop, ratingTop, ratingSize, usesStars, ratingBox, dividerY, authorTop, author, authorTextTop, dateText, dateX, dateBaseline, reviewTop, body, brandTop, truncated, readMoreTop } = layout;
    const color = PALETTE[theme]; ctx.clearRect(0, 0, width, height); ctx.fillStyle = color.background; ctx.fillRect(0, 0, width, height);
    const ambient = ctx.createRadialGradient(width * 0.92, 0, 0, width * 0.92, 0, format === 'square' ? 560 : 720);
    ambient.addColorStop(0, theme === 'dark' ? 'rgba(167,139,218,0.11)' : 'rgba(103,67,166,0.08)'); ambient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ambient; ctx.fillRect(0, 0, width, height);
    ctx.save(); roundedRectPath(ctx, poster.x, poster.y, poster.width, poster.height, token.posterRadius); ctx.clip();
    if (artwork.poster) drawCover(ctx, artwork.poster, poster); else { ctx.fillStyle = color.surface; ctx.fillRect(poster.x, poster.y, poster.width, poster.height);
        const placeholder = fitFixedSizes(ctx, review.movieTitle, poster.width - 32, poster.height - 48, [25, 22, 19], 700, 1.25, 6);
        drawTextBlock(ctx, placeholder, poster.x + 16, poster.y + (poster.height - placeholder.height) / 2, 700, color.muted); }
    ctx.restore(); roundedRectPath(ctx, poster.x, poster.y, poster.width, poster.height, token.posterRadius); ctx.strokeStyle = color.border; ctx.lineWidth = 2; ctx.stroke();
    drawTextBlock(ctx, title, infoX, poster.y, 800, color.ink); ctx.fillStyle = color.muted; ctx.font = `450 ${token.metadataSize}px ${FONT}`;
    ctx.fillText(metadata, infoX, metadataTop + token.metadataSize);
    if (ratingBox) { if (usesStars) drawStarRating(ctx, review.rating, infoX + (infoWidth - ratingBox.width) / 2, ratingTop, ratingSize, theme); else drawVerdictBadge(ctx, verdictLabel, verdictAccent, infoX, ratingTop, ratingSize, infoWidth, color.ink); }
    ctx.fillStyle = color.border; ctx.fillRect(token.margin, dividerY, width - token.margin * 2, 2); ctx.fillStyle = color.brand; ctx.fillRect(token.margin, dividerY, 24, 3);
    const avatar = { x: token.margin, y: authorTop, width: token.avatarSize, height: token.avatarSize }; drawAvatar(ctx, review, artwork, avatar, color);
    const authorX = avatar.x + avatar.width + 20;
    drawTextBlock(ctx, author, authorX, authorTextTop, 750, color.ink);
    if (dateText) { ctx.fillStyle = color.muted; ctx.font = `450 ${token.dateSize}px ${FONT}`; ctx.fillText(dateText, dateX, dateBaseline); }
    drawTextBlock(ctx, body, token.margin, reviewTop, 450, color.ink);
    if (truncated) { ctx.fillStyle = color.muted; ctx.font = `650 26px ${FONT}`; ctx.fillText('Read full review on FILMEE', token.margin, readMoreTop + 26); }
    drawBrand(ctx, artwork, token.margin, brandTop, token.brandSize, theme);
}
