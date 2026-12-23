import type { Review } from '../types';
import type { ReviewShareFormat, ReviewShareTheme } from './reviewShareCard';
import { getStarRatingAccent, isValidReviewRating, REVIEW_STAR_POINTS } from './reviewRating';

import { brandRules, portraitLighting, portraitPalette } from './portraitLighting';
import { FONT, fit, fitPosterReview, lightCanvas, paint } from './reviewShareEditorial';


type Dimensions = { width: number; height: number };
type Ctx = CanvasRenderingContext2D;
type Artwork = { backdrop?: HTMLImageElement | null; poster: HTMLImageElement | null; avatar: HTMLImageElement | null; mark: HTMLImageElement | null };
type Box = { x: number; y: number; width: number; height: number };
type TextBlock = { size: number; lineHeight: number; lines: string[]; offsets?: number[]; height: number; complete: boolean };

const REVIEW_TRACKING = -0.45;
const PALETTE = {
    dark: { background: '#0b0b0d', surface: '#141316', ink: '#f3efe8', author: '#d9d5dc', muted: '#949099', border: 'rgba(239,232,242,0.13)', avatar: '#211f24', brand: '#a78bda', continuation: '#9b88bd' },
    light: { background: '#ffffff', surface: '#f3f3f5', ink: '#1b1920', author: '#35303c', muted: '#625d69', border: 'rgba(35,28,38,0.12)', avatar: '#f3f3f5', brand: '#6743a6', continuation: '#72559a' },
} as const;
const STORY = { margin: 72, top: 142, minTop: 120, posterWidth: 600, minPosterHeight: 440, posterRadius: 18, headerGap: 40, titleSize: 82, metadataSize: 32, dividerAfter: 28, avatarSize: 60, authorSize: 32, authorAfter: 22, bodySize: 46, minBodySize: 38, bodyLineRatio: 1.34, brandSize: 54, brandBottom: 76, reviewToBrand: 32 } as const;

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

function blockAtSize(ctx: Ctx, text: string, width: number, size: number, weight: number, lineRatio: number, tracking = 0): TextBlock {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.letterSpacing = `${tracking}px`;
    const lines = wrapReviewShareText(ctx, text, width);
    const lineHeight = Math.round(size * lineRatio);
    let cursor = 0;
    const offsets = lines.map(line => {
        const offset = cursor;
        cursor += line ? lineHeight : lineHeight * 0.6;
        return offset;
    });
    const height = (offsets.at(-1) || 0) + lineHeight;
    return { size, lineHeight, lines, offsets, height, complete: true };
}

function fitFixedSizes(ctx: Ctx, text: string, width: number, maxHeight: number, sizes: readonly number[], weight: number, lineRatio: number, maxLines = Number.POSITIVE_INFINITY, tracking = 0) {
    let last = blockAtSize(ctx, text, width, sizes.at(-1)!, weight, lineRatio, tracking);
    for (const size of sizes) {
        const candidate = blockAtSize(ctx, text, width, size, weight, lineRatio, tracking); last = candidate;
        if (candidate.height <= maxHeight && candidate.lines.length <= maxLines) return candidate;
    }
    return { ...last, complete: false };
}

function drawTextBlock(ctx: Ctx, block: TextBlock, x: number, top: number, weight: number, color: string, tracking = 0) {
    ctx.fillStyle = color; ctx.font = `${weight} ${block.size}px ${FONT}`; ctx.letterSpacing = `${tracking}px`; ctx.textBaseline = 'alphabetic';
    block.lines.forEach((line, index) => { if (line) ctx.fillText(line, x, top + block.size + (block.offsets?.[index] ?? index * block.lineHeight)); });
}

function trackedTextWidth(ctx: Ctx, text: string, tracking: number) {
    return Array.from(text).reduce((width, character) => width + ctx.measureText(character).width, 0) + Math.max(0, Array.from(text).length - 1) * tracking;
}

function drawTrackedText(ctx: Ctx, text: string, x: number, baseline: number, tracking: number) {
    let cursor = x;
    Array.from(text).forEach((character) => { ctx.fillText(character, cursor, baseline); cursor += ctx.measureText(character).width + tracking; });
}

const TICKET_HEIGHT = 74;

function measureVerdictBadge(ctx: Ctx, label: string, size: number, width: number) {
    ctx.letterSpacing = '0px';
    const text = label.toUpperCase();
    const trackingRatio = text === 'ONE-TIME WATCH' ? 0.065 : 0.055;
    // Native verdict labels remain intact, including the longer One-time watch.
    while (size > 28) {
        ctx.font = `900 ${size}px ${FONT}`;
        if (trackedTextWidth(ctx, text, size * trackingRatio) <= width - 58) break;
        size -= 1;
    }
    ctx.font = `900 ${size}px ${FONT}`;
    const tracking = size * trackingRatio;
    const badgeWidth = Math.min(width, Math.ceil(trackedTextWidth(ctx, text, tracking) + 58));
    return { text, size, tracking, width: badgeWidth, height: TICKET_HEIGHT };
}

/** Small concave corners and semicircle notches, shared by every verdict and star ticket. */
function ticketPath(ctx: Ctx, x: number, y: number, width: number, height: number) {
    const corner = 8; const notch = 12; const mid = y + height / 2;
    ctx.beginPath(); ctx.moveTo(x + corner, y); ctx.lineTo(x + width - corner, y);
    ctx.arc(x + width, y, corner, Math.PI, Math.PI / 2, true);
    ctx.lineTo(x + width, mid - notch); ctx.arc(x + width, mid, notch, -Math.PI / 2, -Math.PI * 1.5, true);
    ctx.lineTo(x + width, y + height - corner); ctx.arc(x + width, y + height, corner, -Math.PI / 2, -Math.PI, true);
    ctx.lineTo(x + corner, y + height); ctx.arc(x, y + height, corner, 0, -Math.PI / 2, true);
    ctx.lineTo(x, mid + notch); ctx.arc(x, mid, notch, Math.PI / 2, -Math.PI / 2, true);
    ctx.lineTo(x, y + corner); ctx.arc(x, y, corner, Math.PI / 2, 0, true); ctx.closePath();
}

function drawRatingTicket(ctx: Ctx, accent: string, x: number, y: number, width: number, height: number) {
    ctx.save(); ticketPath(ctx, x, y, width, height); ctx.clip();
    // A solid dark surface protects every verdict and star from poster brightness.
    ctx.fillStyle = '#0b1015'; ctx.fillRect(x, y, width, height);
    ctx.fillStyle = `${accent}18`; ctx.fillRect(x, y, width, height);
    ctx.restore();
    ctx.save(); ctx.shadowColor = `${accent}18`; ctx.shadowBlur = 10;
    ticketPath(ctx, x, y, width, height);
    ctx.strokeStyle = `${accent}e6`; ctx.lineWidth = 1.75; ctx.stroke(); ctx.restore();
    // Paint the native rail above the ambient glow to retain its exact accent.
    ctx.fillStyle = accent; roundedRectPath(ctx, x + 22, y + 12, 4, height - 24, 2); ctx.fill();
}

function drawVerdictBadge(ctx: Ctx, label: string, accent: string, x: number, y: number, size: number, width: number, color: string) {
    const badge = measureVerdictBadge(ctx, label, size, width);
    drawRatingTicket(ctx, accent, x, y, badge.width, badge.height);
    ctx.fillStyle = color; ctx.font = `900 ${badge.size}px ${FONT}`;
    const metrics = ctx.measureText(badge.text);
    const baseline = y + (badge.height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
    drawTrackedText(ctx, badge.text, x + 40, baseline, badge.tracking); return badge;
}

function measureStarRating(size: number) {
    const starSize = size + 8; const gap = Math.round(starSize * 0.2);
    return { starSize, gap, width: starSize * 5 + gap * 4, height: size + 25 };
}

function measureStarTicket(size: number) {
    const row = measureStarRating(size);
    return { width: row.width + 58, height: TICKET_HEIGHT };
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
        ctx.strokeStyle = theme === 'light' ? 'rgba(98,93,105,0.70)' : '#a69fad'; ctx.stroke();
        const fill = Math.min(1, Math.max(0, rating - index));
        if (fill > 0) { if (fill < 1) { ctx.beginPath(); ctx.rect(left - 2, top - row.starSize, row.starSize * fill + 2, row.starSize * 3); ctx.clip(); }
            path(); ctx.fillStyle = accent; ctx.strokeStyle = accent; ctx.fill(); ctx.stroke(); }
        ctx.restore();
    }
    return row;
}

function drawShareTicket(ctx: Ctx, review: Review, label: string, accent: string, x: number, y: number, size: number, width: number) {
    if (review.ratingMode === 'stars' && isValidReviewRating(review.rating, 'stars')) {
        const ticket = measureStarTicket(size);
        drawRatingTicket(ctx, getStarRatingAccent(review.rating), x, y, ticket.width, ticket.height);
        const row = measureStarRating(size);
        drawStarRating(ctx, review.rating, x + 40, y + (ticket.height - row.height) / 2, size, 'dark');
        return;
    }
    if (label) drawVerdictBadge(ctx, label, accent, x, y, size, width, PALETTE.dark.ink);
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function fitMovieTitle(ctx: Ctx, text: string, width: number, maxHeight: number, sizes: number[]) {
    ctx.save(); ctx.letterSpacing = '-0.8px';
    const words = text.trim().split(/\s+/);
    // Keep short titles at the approved scale. Two-line titles use a quieter
    // size and the most balanced word boundary that fits the available column.
    const maxTwoLineSize = Math.round(sizes[0] * 0.82);
    for (const size of sizes) {
        const candidate = blockAtSize(ctx, text, width, size, 800, 1.05, -0.8);
        if (candidate.lines.length === 1 && candidate.height <= maxHeight) {
            ctx.restore(); return candidate;
        }
        if (size > maxTwoLineSize || candidate.lineHeight * 2 > maxHeight) continue;
        let best: { lines: string[]; difference: number } | null = null;
        for (let split = 1; split < words.length; split++) {
            const lines = [words.slice(0, split).join(' '), words.slice(split).join(' ')];
            const widths = lines.map(line => ctx.measureText(line).width);
            if (widths.some(lineWidth => lineWidth > width)) continue;
            const difference = Math.abs(widths[0] - widths[1]);
            if (!best || difference < best.difference) best = { lines, difference };
        }
        if (best) {
            ctx.restore();
            return { ...candidate, lines: best.lines, offsets: [0, candidate.lineHeight], height: candidate.lineHeight * 2 };
        }
    }
    let title = fitFixedSizes(ctx, text, width, maxHeight, sizes, 800, 1.05, 2, -0.8);
    if (!title.complete) {
        const maxLines = Math.max(1, Math.min(2, Math.floor(maxHeight / title.lineHeight)));
        ctx.font = `800 ${title.size}px ${FONT}`;
        let kept = words.length;
        while (kept > 1 && wrapReviewShareText(ctx, `${words.slice(0, kept).join(' ')}…`, width).length > maxLines) kept--;
        let fitted = words.slice(0, kept).join(' ');
        while (fitted && wrapReviewShareText(ctx, `${fitted}…`, width).length > maxLines) fitted = fitted.slice(0, -1);
        title = blockAtSize(ctx, `${fitted}…`, width, title.size, 800, 1.05, -0.8);
    }
    ctx.restore(); return title;
}

function storyPlan(ctx: Ctx, review: Review, verdictLabel: string, dimensions: Dimensions) {
    const posterAspect = 0.763;
    const base = STORY; const { width, height } = dimensions;
    const fullWidth = width - base.margin * 2;
    const measuredWidth = fullWidth;
    const measuredBody = blockAtSize(ctx, review.text, measuredWidth, base.bodySize, 450, base.bodyLineRatio, REVIEW_TRACKING);
    const density = clamp((measuredBody.height - 240) / 700, 0, 1);
    const posterReduction = 120;
    const preferredPosterWidth = base.posterWidth - density * posterReduction;
    const maxBodyReduction = 6;
    const preferredBodySize = Math.round(base.bodySize - density * (base.bodySize - Math.max(base.minBodySize, base.bodySize - maxBodyReduction)));
    const minimumPosterWidth = base.minPosterHeight * posterAspect;
    // The wordmark belongs above the poster; this is the review's bottom limit.
    const brandTop = height - base.brandBottom;
    const usesStars = review.ratingMode === 'stars' && isValidReviewRating(review.rating, 'stars');
    const makePlan = (posterWidth: number) => {
        const compaction = clamp((base.posterWidth - posterWidth) / Math.max(1, base.posterWidth - minimumPosterWidth), 0, 1);
        const titleSize = Math.round(base.titleSize - density * 8 - compaction * 8);
        const token = { ...base, posterWidth,
            top: Math.round(base.top - compaction * (base.top - base.minTop)),
            dividerAfter: Math.round(base.dividerAfter - compaction * 2),
            authorAfter: Math.round(base.authorAfter - compaction * 2),
            bodyLineRatio: Math.max(1.35, base.bodyLineRatio - compaction * 0.07),
            reviewToBrand: Math.round(base.reviewToBrand - compaction * 4),
            titleSizes: Array.from({ length: Math.floor((titleSize - 44) / 2) + 1 }, (_, index) => titleSize - index * 2),
            ratingSize: 38, headerAfter: Math.round(30 - compaction * 4),
            bodySizes: Array.from({ length: preferredBodySize - base.minBodySize + 1 }, (_, index) => preferredBodySize - index),
        };
        const poster: Box = { x: (width - posterWidth) / 2, y: token.top, width: posterWidth, height: posterWidth / posterAspect };
        const infoX = token.margin;
        const infoWidth = width - token.margin - infoX;
        const ratingSize = usesStars ? Math.min(42, (infoWidth - 58) / 5.8 - 8) : token.ratingSize;
        const ratingBox = usesStars ? measureStarTicket(ratingSize) : verdictLabel ? measureVerdictBadge(ctx, verdictLabel, ratingSize, infoWidth) : null;
        const ratingGap = 24;
        const titleHeight = Math.round(titleSize * 1.05) * 2;
        const title = fitMovieTitle(ctx, review.movieTitle, infoWidth, titleHeight, token.titleSizes);
        const titleTop = poster.y + poster.height + 26;
        const headerCenterX = infoX + infoWidth / 2;
        const metadata = `${review.mediaType === 'tv' ? 'TV Series' : 'Movie'}${review.movieYear ? ` • ${review.movieYear}` : ''}`;
        ctx.save();
        ctx.font = `800 ${title.size}px ${FONT}`; ctx.letterSpacing = '-0.8px';
        const titleWidth = Math.max(...title.lines.map(line => ctx.measureText(line).width));
        ctx.font = `450 ${token.metadataSize}px ${FONT}`; ctx.letterSpacing = '0px';
        const metadataWidth = ctx.measureText(metadata).width;
        ctx.restore();
        const metadataTop = titleTop + title.height + 22;
        const metadataX = headerCenterX - metadataWidth / 2;
        const ratingTop = metadataTop + token.metadataSize + ratingGap;
        const ratingX = headerCenterX - (ratingBox?.width || 0) / 2;
        const dividerY = Math.max(poster.y + poster.height, ratingTop + (ratingBox?.height || 0)) + token.headerAfter;
        const authorX = token.margin;
        const authorTop = dividerY + token.dividerAfter;
        const reviewX = authorX; const reviewWidth = fullWidth;
        const authorWidth = reviewWidth - token.avatarSize - 20; const handle = `@${review.userUsername || 'filmee'}`;
        const author = fitFixedSizes(ctx, handle, authorWidth, token.avatarSize, [token.authorSize, token.authorSize - 2], 650, 1.15, 2);
        const authorRowHeight = Math.max(token.avatarSize, author.height);
        const authorTextTop = authorTop + Math.max(0, (authorRowHeight - author.height) / 2);
        const reviewTop = authorTop + authorRowHeight + token.authorAfter;
        const maxReviewHeight = Math.max(0, brandTop - token.reviewToBrand - reviewTop);
        const body = fitFixedSizes(ctx, review.text, reviewWidth, maxReviewHeight, token.bodySizes, 450, token.bodyLineRatio, Number.POSITIVE_INFINITY, REVIEW_TRACKING);
        return { token, width, height, poster, infoX, infoWidth, headerCenterX, titleWidth, titleTop, title, metadata, metadataX, metadataTop, ratingX, ratingTop, ratingSize,
            usesStars, ratingBox, dividerX: authorX, dividerY, authorX, authorTop, author, authorRowHeight, authorTextTop,
            reviewX, reviewTop, body, brandTop, reviewWidth, maxReviewHeight };
    };
    let plan = makePlan(preferredPosterWidth);
    while (!plan.body.complete && plan.poster.width > minimumPosterWidth) {
        plan = makePlan(Math.max(minimumPosterWidth, plan.poster.width - 12));
    }
    const reviewBottom = plan.reviewTop + plan.body.height;
    const spare = Math.max(0, brandTop - base.reviewToBrand - reviewBottom);
    const offset = Math.round(Math.min(20, spare * 0.04) * (1 - density));
    plan.poster.y += offset; plan.titleTop += offset; plan.metadataTop += offset; plan.ratingTop += offset;
    plan.dividerY += offset; plan.authorTop += offset; plan.authorTextTop += offset; plan.reviewTop += offset;
    return { ...plan, brandMarkTop: plan.poster.y - plan.token.brandSize - 24, complete: plan.author.complete && plan.body.complete };
}

// Landscape is measured on a 1280 × 960 grid and painted directly onto
// the 2400 × 1800 canvas. The scale also applies to vector tickets and type.
const EDITORIAL = {
    story:    { width: 1080, margin: 64, top: 292, poster: 396, gutter: 42, gap: 28, brand: 54, title: 60, body: 46 },
    square:   { width: 1080, margin: 40, top: 172, poster: 392, gutter: 44, gap: 26, brand: 64, title: 60, body: 39 },
    portrait: { width: 1080, margin: 40, top: 211, poster: 410, gutter: 44, gap: 32, brand: 72, title: 60, body: 42 },
    landscape:{ width: 1280, margin: 51, top: 148, poster: 448, gutter: 46, gap: 23, brand: 76, title: 64, body: 42 },
};

function editorialPlan(ctx: Ctx, review: Review, format: ReviewShareFormat, label: string, aspect: number, dimensions: Dimensions, cinematic = false) {
    ctx.letterSpacing = '0px';
    const grid = cinematic
        ? { ...EDITORIAL.portrait, margin: 48, top: 231, poster: 426, gutter: 42, title: 52, body: 36, brand: 66 }
        : EDITORIAL[format];
    const story = format === 'story';
    const width = grid.width;
    const scale = dimensions.width / width;
    const height = dimensions.height / scale;
    const metadata = `${review.mediaType === 'tv' ? 'TV Series' : 'Movie'}${review.movieYear ? ` • ${review.movieYear}` : ''}`;
    const username = review.userUsername ? '@' + review.userUsername.replace(/^@+/, '') : review.userDisplayName || 'FILMEE';
    const stars = review.ratingMode === 'stars' && isValidReviewRating(review.rating, 'stars');
    const portrait = format === 'portrait';
    // Exhaust the room available at the preferred size before shrinking type.
    const passes = portrait ? ['normal', 'tight', 'raised', 'compact'] : ['normal', 'compact'];
    for (const pass of passes) {
        const compact = pass === 'compact';
        const margin = compact && !story ? 32 : grid.margin;
        const top = compact ? (story ? 254 : 138) : pass === 'raised' ? 166 : grid.top;
        const bottomInset = portrait ? 64 : story ? 150 : margin;
        const available = height - top - bottomInset;
        const posterWidth = Math.min(compact ? width * 0.335 : grid.poster, available * aspect);
        const posterHeight = aspect ? posterWidth / aspect : 0;
        const infoX = aspect ? margin + posterWidth + (compact ? 34 : grid.gutter) : 108;
        const infoWidth = width - infoX - (aspect ? margin : infoX);
        const gap = compact ? 16 : pass === 'normal' ? grid.gap : 23;
        const avatarSize = 60;
        const brandSize = compact && !story ? 56 : grid.brand;
        const author = fit(ctx, username, infoWidth - avatarSize - 18, avatarSize, 700, 19, 30, 1.18);
        let title = cinematic
            ? fit(ctx, review.movieTitle, infoWidth, 121, 750, 32, grid.title, 1.1)
            : fit(ctx, review.movieTitle, infoWidth, 72, 800, 48, compact ? 52 : grid.title, 1.14)
            || fit(ctx, review.movieTitle, infoWidth, compact ? (story ? 310 : 174) : 135, 800, 30, compact ? 45 : 56, 1.14);
        if (cinematic && title?.lines.length === 2 && !title.lines[1].text.includes(' ')) {
            // Let a short trailing article travel with the last word, if it fits.
            const first = title.lines[0].text;
            const boundary = first.lastIndexOf(' ');
            if (boundary > 0 && first.length - boundary <= 4) {
                const balanced = first.slice(0, boundary) + '\n' + first.slice(boundary + 1) + ' ' + title.lines[1].text;
                const pair = fit(ctx, balanced, infoWidth, 121, 750, title.size, title.size, 1.1);
                if (pair?.lines.length === 2) title = pair;
            }
        }
        const meta = fit(ctx, metadata, infoWidth, 40, 500, 20, cinematic ? 29 : compact ? 26 : 31, 1.2);
        if (!title || !author || !meta) continue;
        const ratingSize = stars ? 42 : 34;
        const ratingBox: ReturnType<typeof measureVerdictBadge> | ReturnType<typeof measureStarTicket> | null =
            stars ? measureStarTicket(ratingSize) : label ? measureVerdictBadge(ctx, label, ratingSize, infoWidth) : null;
        const titleInset = cinematic ? 15 : 0;
        const metaOffset = titleInset + title.height + Math.round(gap / 2);
        const ratingOffset = metaOffset + meta.height + gap;
        const dividerOffset = ratingOffset + (ratingBox ? ratingBox.height + gap : 0);
        const authorOffset = dividerOffset + gap;
        const bodyOffset = authorOffset + avatarSize + Math.round(gap * 0.86);
        const preferred = Math.max(story ? 30 : 24, Math.min(title.size - 4, grid.body));
        const leading = compact ? 1.3 : cinematic ? 1.42 : 1.38;
        const minimum = portrait && !compact ? preferred : story ? 30 : 24;
        const room = available - bodyOffset;
        const body = aspect && (story || format === 'portrait')
            ? fitPosterReview(ctx, review.text, infoWidth, room, minimum, preferred, leading, {
                clearAt: Math.max(1, posterHeight - bodyOffset + (portrait ? 13 : Math.ceil(gap * 0.75))),
                portrait,
                extraWidth: infoX - margin,
            })
            : fit(ctx, review.text, infoWidth, room, 450, minimum, preferred, leading);
        if (!body || (!compact && body.size < (story ? 34 : 29))) continue;
        const spare = available - Math.max(posterHeight, bodyOffset + body.height);
        const shortCopySpace = Math.max(0, posterHeight - bodyOffset - body.height);
        const offset = cinematic ? Math.min(32 + shortCopySpace * 0.33, spare * 0.43) : spare * 0.43;
        const y = top + Math.round(offset);
        const poster = { x: margin, y, width: posterWidth, height: posterHeight };
        return {
            width, height, scale, token: { margin, brandSize, avatarSize, metadataSize: meta.height, bodySize: grid.body },
            brandMarkTop: Math.round((y - brandSize) / 2),
            poster, infoX, infoWidth, title, titleTop: y + titleInset, meta, metadataX: infoX, metadataTop: y + metaOffset,
            ratingBox, ratingSize, ratingX: infoX, ratingTop: y + ratingOffset, dividerY: y + dividerOffset,
            author, authorX: infoX, authorTop: y + authorOffset,
            body, reviewTop: y + bodyOffset, reviewX: infoX, reviewWidth: infoWidth,
            maxReviewHeight: height - (portrait ? bottomInset : margin) - y - bodyOffset, complete: true,
        };
    }
    return null;
}

function drawEditorial(ctx: Ctx, review: Review, plan: NonNullable<ReturnType<typeof editorialPlan>>, accent: string, label: string, art: Artwork, glow: string | null, portrait: boolean, key?: string) {
    const { token, poster, infoX, infoWidth, title, meta, author, body } = plan;
    ctx.imageSmoothingQuality = 'high';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const palette = portrait ? portraitPalette(art.poster, key) : null;
    if (palette) portraitLighting(ctx, palette, poster, plan.reviewTop + body.height);
    else lightCanvas(ctx, glow);
    ctx.save();
    ctx.scale(plan.scale, plan.scale);
    const brandX = (plan.width - brandWidth(ctx, token.brandSize)) / 2;
    if (portrait) brandRules(ctx, brandX, plan.brandMarkTop + token.brandSize / 2);
    drawBrand(ctx, art, brandX, plan.brandMarkTop, token.brandSize, 'dark');
    if (art.poster) {
        ctx.save();
        roundedRectPath(ctx, poster.x, poster.y, poster.width, poster.height, portrait ? 27 : 21);
        if (palette) {
            ctx.save();
            ctx.shadowColor = '#06030888';
            ctx.shadowBlur = 27;
            ctx.shadowOffsetY = 9;
            ctx.fillStyle = '#110d14';
            ctx.fill();
            ctx.restore();
            ctx.save();
        }
        ctx.clip();
        ctx.drawImage(art.poster, poster.x, poster.y, poster.width, poster.height);
        ctx.lineWidth = 2;
        if (palette) {
            ctx.restore();
            const rim = ctx.createLinearGradient(poster.x, poster.y, poster.x + poster.width, poster.y + 48);
            rim.addColorStop(0, `rgba(${palette.edge},0.92)`);
            rim.addColorStop(0.46, `rgba(${palette.edge},0.74)`);
            rim.addColorStop(1, palette.rim);
            ctx.strokeStyle = rim;
            ctx.lineWidth = 1.9;
        } else ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.stroke();
        ctx.restore();
    }
    paint(ctx, title, infoX, plan.titleTop, portrait ? '#f8f7fa' : '#faf9fa');
    paint(ctx, meta, infoX, plan.metadataTop, portrait ? '#c5bece' : '#bcbcc3');
    if (portrait && plan.ratingBox && 'text' in plan.ratingBox) {
        const badge = plan.ratingBox as ReturnType<typeof measureVerdictBadge>;
        ticketPath(ctx, infoX, Math.round(plan.ratingTop), badge.width, badge.height);
        ctx.fillStyle = '#071017d9';
        ctx.fill();
        ctx.fillStyle = accent + '12';
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.font = `900 ${badge.size}px ${FONT}`;
        ctx.fillStyle = '#faf9ff';
        const ink = ctx.measureText(badge.text);
        const baseline = plan.ratingTop + (badge.height + ink.actualBoundingBoxAscent - ink.actualBoundingBoxDescent) / 2;
        drawTrackedText(ctx, badge.text, infoX + 29, baseline, badge.tracking);
    } else drawShareTicket(ctx, review, label, accent, infoX, plan.ratingTop, plan.ratingSize, infoWidth);
    ctx.fillStyle = 'rgba(240,240,246,0.28)';
    ctx.fillRect(infoX, Math.round(plan.dividerY), infoWidth, 1.5);
    drawAvatar(ctx, review, art, { x: infoX, y: plan.authorTop, width: token.avatarSize, height: token.avatarSize });
    paint(ctx, author, infoX + token.avatarSize + 18, plan.authorTop + (token.avatarSize - author.height) / 2, '#f6f5f9');
    paint(ctx, body, infoX, plan.reviewTop, portrait ? '#f3f1f5' : '#f3efe8');
    ctx.restore();
}

export function createLayoutPlan(ctx: Ctx, review: Review, format: ReviewShareFormat, verdictLabel: string, _truncate = false, aspect?: number, dimensions: Dimensions = ctx.canvas) {
    const ratio = aspect ?? (review.moviePoster ? 2 / 3 : 0);
    if (format !== 'story') {
        // Unusually long titles can require the alternate title fit. Both paths enforce the same safe area.
        if (format === 'portrait' && ratio) {
            const candidate = editorialPlan(ctx, review, format, verdictLabel, ratio, dimensions, true);
            if (candidate) return candidate;
        }
        return editorialPlan(ctx, review, format, verdictLabel, ratio, dimensions);
    }
    const stacked = storyPlan(ctx, review, verdictLabel, dimensions);
    const intact = stacked.complete && stacked.title.lines.join(' ') === review.movieTitle.trim()
        && stacked.body.lines.join('').replace(/\s/g, '') === review.text.replace(/\s/g, '');
    if (intact && stacked.body.height < stacked.poster.height * 0.75) return stacked;
    const adaptive = editorialPlan(ctx, review, format, verdictLabel, ratio, dimensions);
    if (intact && (!adaptive || adaptive.body.size < stacked.body.size)) return stacked;
    return adaptive;
}

/** Uses the same measured composition as export, including paragraph and title height. */
export function reviewFitsShareFormat(ctx: Ctx, review: Review, format: ReviewShareFormat, verdictLabel: string) {
    // Reserve the poster column even when the metadata lookup is still pending.
    const plan = createLayoutPlan(ctx, review, format, verdictLabel, false, format === 'square' ? 2 / 3 : undefined);
    // Prefer Story over very small print when choosing the initial share format.
    return Boolean(plan?.complete && (format !== 'square' || plan.body.size >= 32));
}

function drawAvatar(ctx: Ctx, review: Review, artwork: Artwork, box: Box, color: typeof PALETTE.dark | typeof PALETTE.light = PALETTE.dark) {
    ctx.save(); ctx.beginPath(); ctx.arc(box.x + box.width / 2, box.y + box.height / 2, box.width / 2, 0, Math.PI * 2); ctx.clip();
    if (artwork.avatar) drawCover(ctx, artwork.avatar, box); else { ctx.fillStyle = color.avatar; ctx.fillRect(box.x, box.y, box.width, box.height);
        ctx.fillStyle = color.muted; ctx.font = `700 ${box.width * 0.4}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(Array.from(review.userDisplayName || review.userUsername || 'F')[0].toUpperCase(), box.x + box.width / 2, box.y + box.height / 2); }
    ctx.restore(); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

export function drawBrand(ctx: Ctx, artwork: Artwork, x: number, top: number, size: number, theme: ReviewShareTheme) {
    ctx.letterSpacing = '0px';
    if (artwork.mark) ctx.drawImage(artwork.mark, x, top, size, size); else { ctx.fillStyle = '#8b6dc4'; roundedRectPath(ctx, x, top + size * 0.25, size * 0.62, size * 0.62, size * 0.12); ctx.fill();
        ctx.fillStyle = theme === 'dark' ? '#f3efe8' : '#ffffff'; roundedRectPath(ctx, x + size * 0.32, top, size * 0.62, size * 0.62, size * 0.12); ctx.fill(); }
    const wordX = x + size + 16; ctx.font = `800 ${Math.round(size * 0.56)}px ${FONT}`;
    const gradient = ctx.createLinearGradient(wordX, top, wordX + size * 3.2, top + size);
    gradient.addColorStop(0, theme === 'dark' ? '#ffffff' : '#6743a6'); gradient.addColorStop(0.58, theme === 'dark' ? '#d6c9ff' : '#8065de'); gradient.addColorStop(1, '#a58df5');
    ctx.fillStyle = gradient; drawTrackedText(ctx, 'FILMEE', wordX, top + size * 0.68, size * 0.08);
}

function brandWidth(ctx: Ctx, size: number) {
    ctx.save(); ctx.font = `800 ${Math.round(size * 0.56)}px ${FONT}`; ctx.letterSpacing = '0px';
    const width = size + 16 + trackedTextWidth(ctx, 'FILMEE', size * 0.08);
    ctx.restore(); return width;
}

export function drawReviewShareLayout(ctx: Ctx, review: Review, format: ReviewShareFormat, verdictAccent: string, verdictLabel: string, artwork: Artwork, _theme: ReviewShareTheme = 'dark', posterGlow: string | null = null, measured?: ReturnType<typeof createLayoutPlan>, posterKey?: string) {
    const aspect = artwork.poster ? artwork.poster.naturalWidth / artwork.poster.naturalHeight : 0;
    const layout = measured === undefined ? createLayoutPlan(ctx, review, format, verdictLabel, false, aspect) : measured;
    if (!layout) throw new RangeError('The full review cannot fit at a readable size.');
    if ('scale' in layout) return drawEditorial(ctx, review, layout, verdictAccent, verdictLabel, artwork, posterGlow, format === 'portrait', posterKey);
    const { token, width, height, poster, infoWidth, headerCenterX, titleTop, title, metadata, metadataX, metadataTop, ratingX, ratingTop, ratingSize, ratingBox, dividerX, dividerY, authorX, authorTop, author, authorTextTop, reviewX, reviewTop, body, brandMarkTop } = layout;
    const theme: ReviewShareTheme = 'dark';
    const color = PALETTE.dark; ctx.clearRect(0, 0, width, height); ctx.fillStyle = color.background; ctx.fillRect(0, 0, width, height);
    if (posterGlow) {
        const fadeBottom = dividerY - 18;
        ctx.save();
        ctx.beginPath(); ctx.rect(0, 0, width, fadeBottom); ctx.clip();
        // Keep the existing poster-color atmosphere unchanged.
        const atmosphere = ctx.createLinearGradient(0, 0, 0, fadeBottom);
        atmosphere.addColorStop(0, `rgba(${posterGlow},0.18)`);
        atmosphere.addColorStop(0.42, `rgba(${posterGlow},0.12)`);
        atmosphere.addColorStop(0.68, `rgba(${posterGlow},0.04)`);
        atmosphere.addColorStop(1, `rgba(${posterGlow},0)`);
        ctx.fillStyle = atmosphere; ctx.fillRect(0, 0, width, fadeBottom);
        for (const [x, y, radius, strength] of [
            [width * 0.58, poster.y + poster.height * 0.12, Math.max(width * 0.42, fadeBottom * 0.66), 0.60],
            [width * 0.10, poster.y * 0.74, Math.max(width * 0.48, fadeBottom * 0.62), 0.18],
        ]) {
            const cloud = ctx.createRadialGradient(x, y, 0, x, y, radius);
            cloud.addColorStop(0, `rgba(${posterGlow},${strength})`);
            cloud.addColorStop(0.42, `rgba(${posterGlow},${strength * 0.46})`);
            cloud.addColorStop(1, `rgba(${posterGlow},0)`);
            ctx.fillStyle = cloud; ctx.fillRect(0, 0, width, fadeBottom);
        }
        const fade = ctx.createLinearGradient(0, fadeBottom - 260, 0, fadeBottom);
        fade.addColorStop(0, 'rgba(11,11,13,0)'); fade.addColorStop(1, color.background);
        ctx.fillStyle = fade; ctx.fillRect(0, fadeBottom - 260, width, 260);
        ctx.restore();
    }
    ctx.save(); roundedRectPath(ctx, poster.x, poster.y, poster.width, poster.height, token.posterRadius); ctx.clip();
    if (artwork.poster) drawCover(ctx, artwork.poster, poster); else { ctx.fillStyle = color.surface; ctx.fillRect(poster.x, poster.y, poster.width, poster.height);
        const placeholder = fitFixedSizes(ctx, review.movieTitle, poster.width - 32, poster.height - 48, [25, 22, 19], 700, 1.25, 6);
        drawTextBlock(ctx, placeholder, poster.x + 16, poster.y + (poster.height - placeholder.height) / 2, 700, color.muted); }
    ctx.restore(); roundedRectPath(ctx, poster.x, poster.y, poster.width, poster.height, token.posterRadius); ctx.strokeStyle = color.border; ctx.lineWidth = 1; ctx.stroke();
    ctx.save(); ctx.fillStyle = color.ink; ctx.font = `800 ${title.size}px ${FONT}`; ctx.letterSpacing = '-0.8px';
    title.lines.forEach((line, index) => ctx.fillText(line, headerCenterX - ctx.measureText(line).width / 2, titleTop + title.size + index * title.lineHeight)); ctx.restore();
    ctx.fillStyle = color.muted; ctx.font = `450 ${token.metadataSize}px ${FONT}`; ctx.letterSpacing = '0px';
    ctx.fillText(metadata, metadataX, metadataTop + token.metadataSize);
    if (ratingBox) drawShareTicket(ctx, review, verdictLabel, verdictAccent, ratingX, ratingTop, ratingSize, infoWidth);
    ctx.fillStyle = 'rgba(167,139,218,0.78)';
    ctx.fillRect(dividerX, dividerY, width - token.margin - dividerX, 1.5);
    const avatar = { x: authorX, y: authorTop, width: token.avatarSize, height: token.avatarSize }; drawAvatar(ctx, review, artwork, avatar, color);
    drawTextBlock(ctx, author, avatar.x + avatar.width + 20, authorTextTop, 650, color.author);
    drawTextBlock(ctx, body, reviewX, reviewTop, 450, color.ink, REVIEW_TRACKING);
    drawBrand(ctx, artwork, (width - brandWidth(ctx, token.brandSize)) / 2, brandMarkTop, token.brandSize, theme);
}
