import type { Review } from '../types';
import { brandWidth, drawAvatar, drawBrand, drawShareTicket, FONT, TICKET_HEIGHT, roundedRectPath, type Artwork } from './reviewShareLayout';
import { isValidReviewRating } from './reviewRating';

type Context = CanvasRenderingContext2D;
type Line = { text: string; baseline: number };
type Block = { font: string; lines: Line[]; height: number; size: number };

const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const minBodySize = 36;

// Measure whole lines (including shaping and kerning). Only split a word if it
// cannot fit on its own, and keep emoji sequences and Indic clusters together.
function measure(ctx: Context, text: string, width: number, height: number, weight: number, size: number, leading: number): Block | null {
    const font = `${weight} ${size}px ${FONT}`;
    ctx.font = font;
    const lines: Line[] = [];
    let bottom = 0;
    const fits = (value: string) => {
        const m = ctx.measureText(value);
        return Math.max(m.width, m.actualBoundingBoxRight) <= width - 4;
    };
    const append = (value: string) => {
        if (!value) {
            bottom += size * leading * 0.58;
            return bottom <= height;
        }
        const m = ctx.measureText(value);
        const baseline = bottom + Math.max(size * 0.81, m.actualBoundingBoxAscent);
        lines.push({ text: value, baseline });
        bottom = baseline + Math.max(size * 0.2, m.actualBoundingBoxDescent);
        if (bottom > height) return false;
        bottom += size * (leading - 1.01);
        return true;
    };
    for (const paragraph of text.split(/\r\n?|\n/)) {
        let line = '';
        for (const word of paragraph.match(/\S+|\s+/gu) || []) {
            if (fits(line + word)) {
                line += word;
                continue;
            }
            if (line && !append(line.trimEnd())) return null;
            line = word.trimStart();
            if (fits(line)) continue;
            const units = graphemes ? Array.from(graphemes.segment(line), part => part.segment) : Array.from(line);
            line = '';
            for (const unit of units) {
                if (!fits(line + unit)) {
                    if (!line || !append(line) || !fits(unit)) return null;
                    line = '';
                }
                line += unit;
            }
        }
        if (!append(line.trimEnd())) return null;
    }
    return { font, lines, height: bottom - size * (leading - 1.01), size };
}

function fit(ctx: Context, text: string, width: number, height: number, weight: number, min: number, max: number, leading: number) {
    let best: Block | null = null;
    while (min <= max) {
        const size = Math.floor((min + max) / 2);
        const block = measure(ctx, text, width, height, weight, size, leading);
        if (block) {
            best = block;
            min = size + 1;
        } else max = size - 1;
    }
    return best;
}

function paint(ctx: Context, block: Block, x: number, y: number, color: string) {
    ctx.font = block.font;
    ctx.fillStyle = color;
    for (const line of block.lines) ctx.fillText(line.text, x, y + line.baseline);
}

function lightCanvas(target: Context, glow: string | null) {
    // Only the diffuse lighting can be sampled coarsely. A small surface avoids
    // millions of dithered gradient pixels in the PNG; all detail stays native.
    const { width, height } = target.canvas;
    const layer = document.createElement('canvas');
    layer.width = width / 6;
    layer.height = height / 6;
    const ctx = layer.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Unable to prepare review lighting.');
    ctx.scale(layer.width / width, layer.height / height);
    const color = glow || '78,83,96';
    ctx.fillStyle = '#08090c';
    ctx.fillRect(0, 0, width, height);
    const wash = (x: number, y: number, radius: number, opacity: number) => {
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, `rgba(${color},${opacity})`);
        gradient.addColorStop(0.55, `rgba(${color},${opacity * 0.37})`);
        gradient.addColorStop(1, `rgba(${color},0)`);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
    };
    wash(530, 420, 1340, 0.68);
    wash(1960, -90, 1090, 0.37);
    wash(430, 1470, 990, 0.43);
    const vignette = ctx.createRadialGradient(width / 2, height / 2, 720, width / 2, height / 2, 1560);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
    target.drawImage(layer, 0, 0, width, height);
    layer.width = layer.height = 0;
}

// All distances are in native 2400 × 1800 export pixels. Reserve space for
// the complete header before fitting the body. Only compact for dense reviews.
export function drawEditorialReview(ctx: Context, review: Review, art: Artwork, glow: string | null, accent: string, label: string) {
    const { width, height } = ctx.canvas;
    const poster = art.poster;
    const metadata = `${review.mediaType === 'tv' ? 'TV Series' : 'Movie'}${review.movieYear ? ` • ${review.movieYear}` : ''}`;
    const author = review.userUsername ? '@' + review.userUsername.replace(/^@+/, '') : review.userDisplayName || 'FILMEE';
    const hasRating = isValidReviewRating(review.rating, review.ratingMode);
    ctx.imageSmoothingQuality = 'high';
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    for (const compact of [false, true]) {
        const margin = compact ? 84 : 100;
        const top = compact ? 266 : 330;
        const available = height - top - margin;
        const ratio = poster ? poster.naturalWidth / poster.naturalHeight : 0;
        const posterWidth = Math.min(compact ? 780 : 838, available * ratio);
        const x = poster ? margin + posterWidth + (compact ? 72 : 90) : 290;
        const column = width - x - (poster ? margin : x);
        const gap = compact ? 26 : 48;
        const avatar = compact ? 96 : 122;
        const name = fit(ctx, author, column - avatar - 32, avatar, 700, 32, compact ? 48 : 56, 1.16);
        const title = fit(ctx, review.movieTitle, column, compact ? 103 : 128, 800, compact ? 75 : 94, compact ? 90 : 112, 1.12)
            || fit(ctx, review.movieTitle, column, compact ? 305 : 267, 800, 52, compact ? 90 : 108, 1.12);
        const meta = fit(ctx, metadata, column, 69, 500, 38, compact ? 44 : 54, 1.2);
        if (!title || !name || !meta) continue;
        const metaTop = top + title.height + gap * 0.45;
        const ticketTop = metaTop + meta.height + gap;
        const scale = compact ? 1.35 : 1.72;
        const divider = ticketTop + (hasRating ? TICKET_HEIGHT * scale + gap * 1.17 : 0);
        const authorTop = divider + gap;
        const bodyTop = authorTop + avatar + gap * 0.84;
        const body = fit(ctx, review.text, column, height - margin - bodyTop, 450, minBodySize, 78, compact ? 1.28 : 1.37);
        if (!body || (!compact && body.size < 43)) continue;

        lightCanvas(ctx, glow);
        ctx.save();
        ctx.translate(x, ticketTop);
        ctx.scale(scale, scale);
        drawShareTicket(ctx, review, label, accent, 0, 0, review.ratingMode === 'stars' ? 42 : 34, column / scale);
        ctx.restore();
        const markSize = compact ? 116 : 134;
        drawBrand(ctx, art, (width - brandWidth(ctx, markSize)) / 2, (top - markSize) / 2, markSize, 'dark');
        if (poster) {
            ctx.save();
            roundedRectPath(ctx, margin, top, posterWidth, posterWidth / ratio, 42);
            ctx.clip();
            ctx.drawImage(poster, margin, top, posterWidth, posterWidth / ratio);
            ctx.lineWidth = 4;
            ctx.strokeStyle = 'rgba(255,255,255,0.18)';
            ctx.stroke();
            ctx.restore();
        }
        paint(ctx, title, x, top, '#faf9fa');
        paint(ctx, meta, x, metaTop, '#bcbcc3');
        ctx.fillStyle = 'rgba(240,240,246,0.28)';
        ctx.fillRect(x, Math.round(divider), column, 2);
        drawAvatar(ctx, review, art, { x, y: authorTop, width: avatar, height: avatar });
        paint(ctx, name, x + avatar + 32, authorTop + (avatar - name.height) / 2, '#f6f5f9');
        paint(ctx, body, x, bodyTop, '#edeef1');
        return;
    }
    throw new RangeError('The complete review does not fit in 4:3 Landscape.');
}
