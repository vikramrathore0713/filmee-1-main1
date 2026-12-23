import type { Review } from '../types';
import type { ReviewShareFormat, ReviewShareTheme } from './reviewShareCard';
import { getStarRatingAccent, isValidReviewRating, REVIEW_STAR_POINTS } from './reviewRating';

import { brandRules, portraitLighting, portraitPalette } from './portraitLighting';
import { FONT, balanceEnding, fit, fitPosterReview, paint } from './reviewShareEditorial';


type Dimensions = { width: number; height: number };
type Ctx = CanvasRenderingContext2D;
type Artwork = { backdrop?: HTMLImageElement | null; poster: HTMLImageElement | null; avatar: HTMLImageElement | null; mark: HTMLImageElement | null };
type Box = { x: number; y: number; width: number; height: number };
const PALETTE = {
    dark: { background: '#0b0b0d', surface: '#141316', ink: '#f3efe8', author: '#d9d5dc', muted: '#949099', border: 'rgba(239,232,242,0.13)', avatar: '#211f24', brand: '#a78bda', continuation: '#9b88bd' },
    light: { background: '#ffffff', surface: '#f3f3f5', ink: '#1b1920', author: '#35303c', muted: '#625d69', border: 'rgba(35,28,38,0.12)', avatar: '#f3f3f5', brand: '#6743a6', continuation: '#72559a' },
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

const EDITORIAL = {
    story:    { width: 1080, margin: 64, top: 342, poster: 414, gutter: 42, gap: 28, brand: 66, title: 60, body: 46 },
    square:   { width: 1080, margin: 40, top: 172, poster: 392, gutter: 44, gap: 26, brand: 64, title: 60, body: 39 },
    portrait: { width: 1080, margin: 40, top: 211, poster: 410, gutter: 44, gap: 32, brand: 72, title: 60, body: 42 },
    landscape:{ width: 1280, margin: 51, top: 148, poster: 448, gutter: 46, gap: 23, brand: 76, title: 64, body: 42 },
};

// Logical pixels, scaled once at paint time. Keep the original fit budgets
// separate from optical placement so a new preference cannot disable a format.
const CLEARANCE = {
    story: { bottom: 150, header: 96 },
    portrait: { bottom: 64, header: 92 },
    landscape: { bottom: 48, header: 0 },
    square: { bottom: 48, header: 0 },
};

function composition(format: ReviewShareFormat, height: number, top: number, brand: number, content: number, cinematic: boolean, shortCopySpace: number) {
    const { bottom, header } = CLEARANCE[format];
    const spare = height - bottom - top - content;
    if (header) {
        // Centre the lockup as a unit. Compact the gap only when both safe
        // margins and the preferred separation cannot coexist.
        const free = height - brand - content;
        const gap = Math.min(header, Math.max(format === 'story' ? 60 : 42, free - 2 * bottom));
        const brandMarkTop = Math.floor(Math.min((free - gap) / 2, free - gap - bottom));
        return { brandMarkTop, y: brandMarkTop + brand + gap };
    }
    const offset = Math.round(Math.min(cinematic ? 32 + shortCopySpace * 0.33 : Infinity, spare * 0.43));
    const lift = format === 'landscape' ? Math.max(0, 60 - bottom - spare + offset) : 0;
    const y = top + offset - Math.ceil(lift);
    return { y, brandMarkTop: Math.round((y - brand) / 2) };
}

function sectionSpacing(gap: number, compact: boolean, cinematic: boolean) {
    return {
        titleToMeta: Math.round(gap / 2), metaToTicket: gap, ticketToDivider: gap,
        dividerToAuthor: gap, authorToReview: Math.round(gap * 0.86),
        leading: compact ? 1.3 : cinematic ? 1.42 : 1.38,
    };
}

function editorialPlan(ctx: Ctx, review: Review, format: ReviewShareFormat, label: string, aspect: number, dimensions: Dimensions, cinematic = false, expanded = false) {
    ctx.letterSpacing = '0px';
    const base = cinematic && format === 'portrait'
        ? { ...EDITORIAL.portrait, margin: 48, top: 231, poster: 426, gutter: 42, title: 52, body: 36, brand: 66 }
        : EDITORIAL[format];
    const story = format === 'story';
    const grid = !expanded ? base : story
        ? { ...base, poster: 456, margin: 52, body: 50 }
        : { ...base, body: 39 };
    const width = grid.width;
    const scale = dimensions.width / width;
    const height = dimensions.height / scale;
    const metadata = `${review.mediaType === 'tv' ? 'TV Series' : 'Movie'}${review.movieYear ? ` • ${review.movieYear}` : ''}`;
    const username = review.userUsername ? '@' + review.userUsername.replace(/^@+/, '') : review.userDisplayName || 'FILMEE';
    const stars = review.ratingMode === 'stars' && isValidReviewRating(review.rating, 'stars');

    // Exhaust the room available at the preferred size before shrinking type.
    const passes = expanded ? ['normal'] : ['normal', 'tight', 'raised', 'compact'];
    for (const pass of passes) {
        const compact = pass === 'compact';
        const margin = compact && !story ? 32 : grid.margin;
        const top = compact ? (story ? 254 : 138) : pass === 'raised' ? (story ? 288 : Math.min(166, grid.top)) : grid.top;
        const bottomInset = CLEARANCE[format].bottom;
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
        const spacing = sectionSpacing(gap, compact, cinematic);
        const metaOffset = titleInset + title.height + spacing.titleToMeta;
        const ratingOffset = metaOffset + meta.height + spacing.metaToTicket;
        const dividerOffset = ratingOffset + (ratingBox ? ratingBox.height + spacing.ticketToDivider : 0);
        const authorOffset = dividerOffset + spacing.dividerToAuthor;
        const bodyOffset = authorOffset + avatarSize + spacing.authorToReview;
        const preferred = Math.max(story ? 30 : 24, Math.min(title.size - 4, grid.body));
        const leading = spacing.leading;
        const minimum = !compact ? preferred : story ? 30 : 24;
        const room = available - bodyOffset;
        const body = aspect
            ? fitPosterReview(ctx, review.text, infoWidth, room, minimum, preferred, leading, {
                clearAt: Math.max(1, posterHeight - bodyOffset + 13),
                extraWidth: infoX - margin,
            })
            : fit(ctx, review.text, infoWidth, room, 450, minimum, preferred, leading);
        if (!body || (!compact && body.size < (story ? 34 : 29))) continue;
        const content = Math.max(posterHeight, bodyOffset + body.height);
        const { y, brandMarkTop } = composition(format, height, top, brandSize, content, cinematic,
            Math.max(0, posterHeight - bodyOffset - body.height));
        const poster = { x: margin, y, width: posterWidth, height: posterHeight };
        return {
            width, height, scale, token: { margin, brandSize, avatarSize, metadataSize: meta.height, bodySize: grid.body },
            brandMarkTop,
            poster, infoX, infoWidth, title, titleTop: y + titleInset, meta, metadataX: infoX, metadataTop: y + metaOffset,
            ratingBox, ratingSize, ratingX: infoX, ratingTop: y + ratingOffset, dividerY: y + dividerOffset,
            author, authorX: infoX, authorTop: y + authorOffset,
            body, reviewTop: y + bodyOffset, reviewX: infoX, reviewWidth: infoWidth,
            maxReviewHeight: height - bottomInset - y - bodyOffset, complete: true,
        };
    }
    return null;
}

function drawEditorial(ctx: Ctx, review: Review, plan: NonNullable<ReturnType<typeof editorialPlan>>, accent: string, art: Artwork, key?: string) {
    const { token, poster, infoX, infoWidth, title, meta, author, body } = plan;
    ctx.imageSmoothingQuality = 'high';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.save();
    ctx.scale(plan.scale, plan.scale);
    const palette = portraitPalette(art.poster, key);
    portraitLighting(ctx, palette, poster, plan.reviewTop + body.height, plan.width, plan.height);
    const brandX = (plan.width - brandWidth(ctx, token.brandSize)) / 2;
    brandRules(ctx, brandX, plan.brandMarkTop + token.brandSize / 2, plan.width);
    drawBrand(ctx, art, brandX, plan.brandMarkTop, token.brandSize, 'dark');
    if (art.poster) {
        ctx.save();
        roundedRectPath(ctx, poster.x, poster.y, poster.width, poster.height, 27);
        ctx.save();
        ctx.shadowColor = '#06030888';
        ctx.shadowBlur = 27 * plan.scale;
        ctx.shadowOffsetY = 9 * plan.scale;
        ctx.fillStyle = '#110d14';
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.clip();
        ctx.drawImage(art.poster, poster.x, poster.y, poster.width, poster.height);
        ctx.restore();
        const rim = ctx.createLinearGradient(poster.x, poster.y, poster.x + poster.width, poster.y + 48);
        rim.addColorStop(0, `rgba(${palette.edge},0.92)`);
        rim.addColorStop(0.46, `rgba(${palette.edge},0.74)`);
        rim.addColorStop(1, palette.rim);
        ctx.strokeStyle = rim;
        ctx.lineWidth = 1.9;
        ctx.stroke();
        ctx.restore();
    }
    paint(ctx, title, infoX, plan.titleTop, '#f8f7fa');
    paint(ctx, meta, infoX, plan.metadataTop, '#c5bece');
    if (plan.ratingBox && 'text' in plan.ratingBox) {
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
    } else if (plan.ratingBox) {
        const row = measureStarRating(plan.ratingSize);
        const { width, height } = plan.ratingBox;
        drawRatingTicket(ctx, getStarRatingAccent(review.rating), infoX, plan.ratingTop, width, height);
        drawStarRating(ctx, review.rating, infoX + 40, plan.ratingTop + (height - row.height) / 2, plan.ratingSize, 'dark');
    }
    ctx.fillStyle = 'rgba(240,240,246,0.28)';
    ctx.fillRect(infoX, Math.round(plan.dividerY), infoWidth, 1.5);
    drawAvatar(ctx, review, art, { x: infoX, y: plan.authorTop, width: token.avatarSize, height: token.avatarSize });
    paint(ctx, author, infoX + token.avatarSize + 18, plan.authorTop + (token.avatarSize - author.height) / 2, '#f6f5f9');
    paint(ctx, body, infoX, plan.reviewTop, '#f3f1f5');
    ctx.restore();
}

export function createLayoutPlan(ctx: Ctx, review: Review, format: ReviewShareFormat, verdictLabel: string, _truncate = false, aspect?: number, dimensions: Dimensions = ctx.canvas) {
    const ratio = aspect ?? (review.moviePoster ? 2 / 3 : 0);
    const plan = ratio === 0 && format === 'portrait' ? null
        : editorialPlan(ctx, review, format, verdictLabel, ratio, dimensions, true);
    // Retain the extended title fit for unusually long titles.
    let chosen = plan ?? editorialPlan(ctx, review, format, verdictLabel, ratio, dimensions);
    if (!chosen) return null;
    // Try a larger setting only after the regular composition has qualified.
    // Reject gains that cost a broken word, smaller heading or cramped footer.
    if (plan && ratio && CLEARANCE[format].header && plan.brandMarkTop > CLEARANCE[format].bottom + 32) {
        const larger = editorialPlan(ctx, review, format, verdictLabel, ratio, dimensions, true, true);
        // Avoid stranding a paragraph ending under the poster when the
        // original size lets the next paragraph start there instead.
        const cleanBreak = (body: typeof chosen.body) => {
            const first = body.lines.findIndex(line => line.shift);
            return first > 0 && body.lines[first - 1].paragraphEnd;
        };
        if (larger && !(cleanBreak(plan.body) && !cleanBreak(larger.body))
            && !larger.body.splitWord && !larger.title.splitWord
            && larger.body.size > plan.body.size && larger.title.size >= plan.title.size
            && larger.brandMarkTop >= CLEARANCE[format].bottom) chosen = larger;
    }
    balanceEnding(ctx, chosen.body, review.text, chosen.infoWidth);
    return chosen;
}

/** Uses the same measured composition as export, including paragraph and title height. */
export function reviewFitsShareFormat(ctx: Ctx, review: Review, format: ReviewShareFormat, verdictLabel: string) {
    // Reserve the poster column even when the metadata lookup is still pending.
    const plan = createLayoutPlan(ctx, review, format, verdictLabel, false, format === 'square' ? 2 / 3 : undefined);
    if (!plan || format !== 'square') return Boolean(plan);
    // Keep the original 32px single-column readability gate for automatic
    // Square selection. Widening below the poster improves the export only.
    return plan.body.size >= 32 && Boolean(fit(ctx, review.text, plan.infoWidth, plan.maxReviewHeight,
        450, 32, 32, 1.3));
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

export function drawReviewShareLayout(ctx: Ctx, review: Review, format: ReviewShareFormat, verdictAccent: string, verdictLabel: string, artwork: Artwork, _theme: ReviewShareTheme = 'dark', _posterGlow: string | null = null, measured?: ReturnType<typeof createLayoutPlan>, posterKey?: string) {
    const aspect = artwork.poster ? artwork.poster.naturalWidth / artwork.poster.naturalHeight : 0;
    const layout = measured === undefined ? createLayoutPlan(ctx, review, format, verdictLabel, false, aspect) : measured;
    if (!layout) throw new RangeError('The full review cannot fit at a readable size.');
    drawEditorial(ctx, review, layout, verdictAccent, artwork, posterKey);
}
