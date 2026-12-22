import type { Review } from '../types';
import { isValidReviewRating } from './reviewRating';
import { brandWidth, drawAvatar, drawBrand, drawShareRating, FONT, PALETTE, roundedRectPath } from './reviewShareLayout';

type Context = CanvasRenderingContext2D;
type Artwork = { poster: HTMLImageElement; avatar: HTMLImageElement | null; mark: HTMLImageElement };
const MIN_BODY = 38;
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

function wrap(ctx: Context, text: string, width: number, limit: number) {
    const lines: string[] = [];
    const fits = (value: string) => ctx.measureText(value).width <= width;
    for (const paragraph of text.split(/\r\n?|\n/)) {
        let line = '';
        for (const token of paragraph.match(/\S+|[^\S\r\n]+/gu) || []) {
            if (fits(line + token)) {
                line += token;
                continue;
            }
            if (line) {
                lines.push(line.trimEnd());
                line = '';
                if (lines.length >= limit) return null;
            }
            if (!token.trim()) continue;
            if (fits(token)) {
                line = token;
                continue;
            }
            // Only break inside a word when even a fresh line is too narrow.
            const parts = segmenter ? segmenter.segment(token) : Array.from(token);
            for (const part of parts) {
                const glyph = typeof part === 'string' ? part : part.segment;
                if (!fits(line + glyph)) {
                    if (!line) return null;
                    lines.push(line);
                    if (lines.length >= limit) return null;
                    line = '';
                }
                line += glyph;
            }
        }
        lines.push(line.trimEnd());
        if (lines.length > limit) return null;
    }
    return lines;
}

function largest<T>(min: number, max: number, measure: (size: number) => T | null) {
    let result: T | null = null;
    while (min <= max) {
        const size = Math.floor((min + max) / 2);
        const fit = measure(size);
        if (fit) { result = fit; min = size + 1; }
        else max = size - 1;
    }
    return result;
}

function measure(ctx: Context, text: string, weight: number, size: number, width: number, height: number, leading: number) {
    const font = `${weight} ${size}px ${FONT}`;
    ctx.font = font;
    const step = Math.ceil(size * leading);
    const lines = wrap(ctx, text, width, Math.floor(height / step));
    if (!lines) return null;
    let y = 0;
    const rows = lines.map(line => {
        const metrics = ctx.measureText(line);
        const ascent = Math.max(size * 0.8, metrics.actualBoundingBoxAscent);
        const descent = Math.max(size * 0.22, metrics.actualBoundingBoxDescent);
        const baseline = y + ascent;
        y += Math.max(step, ascent + descent + size * 0.12);
        return { line, baseline };
    });
    return y <= height ? { font, size, rows, height: y } : null;
}

function plan(ctx: Context, review: Review, width: number, bottom: number, hasRating: boolean) {
    const handle = review.userUsername ? '@' + review.userUsername.replace(/^@+/, '') : review.userDisplayName;
    for (const compact of [false, true]) {
        const top = compact ? 275 : 335;
        const avatar = compact ? 92 : 124;
        const gap = compact ? 26 : 44;
        const scale = compact ? 1.5 : 1.85;
        const author = largest(32, compact ? 50 : 58, size => {
            ctx.font = `700 ${size}px ${FONT}`;
            return ctx.measureText(handle).width <= width - avatar - 32 ? ctx.font : null;
        });
        const titleAt = (size: number, height: number) => measure(ctx, review.movieTitle, 800, size, width, height, 1.14);
        const title = largest(96, 126, size => titleAt(size, 151))
            || largest(46, compact ? 86 : 112, size => titleAt(size, compact ? 230 : 306));
        if (!title || !author) continue;
        const metaSize = compact ? 46 : 56;
        const metaY = top + title.height + metaSize + 8;
        const ratingY = metaY + gap;
        const divider = ratingY + (hasRating ? 74 * scale + gap : 0);
        const avatarY = divider + gap;
        const bodyY = avatarY + avatar + gap;
        const body = largest(MIN_BODY, 78, size =>
            measure(ctx, review.text, 450, size, width, bottom - bodyY, compact ? 1.29 : 1.38));
        if (body && (compact || body.size >= 46)) {
            return { top, title, metaSize, metaY, ratingY, scale, divider, avatar, avatarY, author, handle, bodyY, body };
        }
    }
    throw new RangeError('Review does not fit the 4:3 canvas.');
}

function atmosphere(target: Context, tint: string) {
    // Only the broad colour washes need a low-resolution surface. Upscale
    // before painting any artwork or type to keep PNG encoding inexpensive.
    const { width, height } = target.canvas;
    const surface = document.createElement('canvas');
    surface.width = width / 6;
    surface.height = height / 6;
    const ctx = surface.getContext('2d');
    if (!ctx) throw new Error('Unable to prepare the background.');
    ctx.scale(1 / 6, 1 / 6);
    ctx.fillStyle = '#090b0e';
    ctx.fillRect(0, 0, width, height);
    for (const [x, y, radius, opacity] of [
        [470, 420, 1440, 0.55], [1840, -180, 1080, 0.31], [450, 1500, 940, 0.32],
    ]) {
        const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
        light.addColorStop(0, `rgba(${tint},${opacity})`);
        light.addColorStop(0.5, `rgba(${tint},${opacity * 0.4})`);
        light.addColorStop(1, `rgba(${tint},0)`);
        ctx.fillStyle = light;
        ctx.fillRect(0, 0, width, height);
    }
    const shade = ctx.createRadialGradient(1200, 860, 560, 1200, 860, 1560);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.48)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);
    target.drawImage(surface, 0, 0, width, height);
    surface.width = surface.height = 0;
}

export function drawLandscapeReview(ctx: Context, review: Review, accent: string, verdict: string, artwork: Artwork, glow: string | null) {
    const { width, height } = ctx.canvas;
    const margin = 96, posterColumn = 840, x = margin + posterColumn + 88;
    const infoWidth = width - x - margin;
    const p = plan(ctx, review, infoWidth, height - 86, isValidReviewRating(review.rating, review.ratingMode));
    const { poster } = artwork;
    const factor = Math.min(posterColumn / poster.naturalWidth, (height - p.top - 86) / poster.naturalHeight);
    const w = poster.naturalWidth * factor, h = poster.naturalHeight * factor;
    const left = margin + (posterColumn - w) / 2;
    ctx.imageSmoothingQuality = 'high';
    atmosphere(ctx, glow || '83,89,100');
    const logoSize = 144;
    drawBrand(ctx, artwork, (width - brandWidth(ctx, logoSize)) / 2, (p.top - logoSize) / 2, logoSize, 'dark');
    ctx.save();
    roundedRectPath(ctx, left, p.top, w, h, 36);
    ctx.clip();
    ctx.drawImage(poster, left, p.top, w, h);
    ctx.restore();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.stroke();

    ctx.fillStyle = '#faf9fc';
    ctx.font = p.title.font;
    for (const row of p.title.rows) ctx.fillText(row.line, x, p.top + row.baseline);
    ctx.fillStyle = '#bcbcc4';
    ctx.font = `500 ${p.metaSize}px ${FONT}`;
    ctx.fillText([review.mediaType === 'tv' ? 'TV Series' : 'Movie', review.movieYear].filter(Boolean).join(' • '), x, p.metaY);
    ctx.save();
    ctx.translate(x, p.ratingY);
    ctx.scale(p.scale, p.scale);
    drawShareRating(ctx, review, accent, verdict, 0, 0, review.ratingMode === 'stars' ? 42 : 35, infoWidth / p.scale);
    ctx.restore();
    ctx.fillStyle = 'rgba(240,240,248,0.28)';
    ctx.fillRect(x, p.divider, infoWidth, 2);
    drawAvatar(ctx, review, artwork, { x, y: p.avatarY, width: p.avatar, height: p.avatar }, PALETTE.dark);
    ctx.font = p.author;
    ctx.fillStyle = '#f9f8fc';
    const name = ctx.measureText(p.handle);
    ctx.fillText(p.handle, x + p.avatar + 32, p.avatarY + (p.avatar + name.actualBoundingBoxAscent - name.actualBoundingBoxDescent) / 2);
    ctx.font = p.body.font;
    ctx.fillStyle = '#efeff2';
    for (const row of p.body.rows) ctx.fillText(row.line, x, p.bodyY + row.baseline);
}
