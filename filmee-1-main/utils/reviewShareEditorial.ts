export const FONT = '"Manrope", "Inter", system-ui, sans-serif';

type Context = CanvasRenderingContext2D;
type Flow = { clearAt: number; extraWidth: number; portrait?: boolean };
type Line = { shift?: number; text: string; baseline: number };
type Block = { lineHeight: number; font: string; lines: Line[]; height: number; size: number };

let graphemes: Intl.Segmenter | undefined;

// Measure whole lines (including shaping and kerning). Only split a word if it
// cannot fit on its own, and keep emoji sequences and Indic clusters together.
function measure(ctx: Context, text: string, width: number, height: number, weight: number, size: number, leading: number, flow?: Flow): Block | null {
    const font = `${weight} ${size}px ${FONT}`;
    ctx.font = font;
    const lines: Line[] = [];
    let bottom = 0;
    // bottom is the next line box's top, relative to the start of the review.
    // Both the width and the paint origin change on the same baseline.
    const shift = () => flow && bottom >= flow.clearAt ? flow.extraWidth : 0;
    const ink = flow ? ctx.measureText(text) : null;
    const ascent = Math.max(size * 0.81, ink?.actualBoundingBoxAscent || 0);
    const descent = Math.max(size * 0.2, ink?.actualBoundingBoxDescent || 0);
    const advance = Math.max(size * leading, ascent + descent + size * 0.08);
    const fits = (value: string) => {
        const m = ctx.measureText(value);
        return Math.max(m.width, m.actualBoundingBoxRight) <= width + shift() - 4;
    };
    const append = (value: string) => {
        if (!value) {
            const atEdge = flow?.portrait && bottom < flow.clearAt && bottom + advance >= flow.clearAt;
            bottom += size * leading * (atEdge ? 0.81 : 0.58);
            return bottom <= height;
        }
        if (flow) {
            const baseline = bottom + ascent;
            const bounds = flow.portrait ? ctx.measureText(value) : null;
            if (baseline + Math.max(descent, bounds?.actualBoundingBoxDescent || 0) > height) return false;
            if (bounds && shift() && baseline - bounds.actualBoundingBoxAscent < flow.clearAt) return false;
            lines.push({ text: value, baseline, shift: shift() });
            bottom += advance;
            return true;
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
            if (typeof Intl.Segmenter === 'function') graphemes ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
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
    const used = flow ? Math.max(0, bottom - advance + ascent + descent) : bottom - size * (leading - 1.01);
    return { font, lines, lineHeight: advance, height: used, size };
}

export function fit(ctx: Context, text: string, width: number, height: number, weight: number, min: number, max: number, leading: number, flow?: Flow) {
    let best: Block | null = null;
    while (min <= max) {
        const size = Math.floor((min + max) / 2);
        const block = measure(ctx, text, width, height, weight, size, leading, flow);
        if (block) {
            best = block;
            min = size + 1;
        } else max = size - 1;
    }
    return best;
}

// Compare complete layouts at the same size. Blank paragraphs add height
// but don't count as visible lines below the poster.
export function fitPosterReview(ctx: Context, text: string, width: number, room: number,
    minimum: number, preferred: number, leading: number, flow: Flow) {
    // Count baselines in the original measure. Two narrow rows may collapse
    // into just one wide row, so the reflowed count cannot decide this.
    if (flow.portrait) {
        const narrow = measure(ctx, text, width, room, 450, preferred, leading, { ...flow, extraWidth: 0 });
        if (narrow) {
            ctx.font = narrow.font;
            const penultimate = narrow.lines.at(-2);
            if (!penultimate || penultimate.baseline - ctx.measureText(penultimate.text).actualBoundingBoxAscent < flow.clearAt) {
                return narrow;
            }
        }
    }
    const column = flow.portrait ? null : measure(ctx, text, width, room, 450, preferred, leading);
    if (column && column.height <= flow.clearAt) return column;

    const wrapped = fit(ctx, text, width, room, 450, minimum, preferred, leading, flow);
    if (!wrapped || (column && column.size > wrapped.size)) return column;
    const below = wrapped.lines.filter(line => line.shift).length;
    if (below >= 4) return wrapped;
    // A complete two-line paragraph is a natural change of measure.
    if (flow.portrait && below === 2) {
        const firstWide = wrapped.lines.findIndex(line => line.shift);
        const first = wrapped.lines[firstWide], last = wrapped.lines[firstWide + 1];
        if (firstWide > 0 && first.baseline - wrapped.lines[firstWide - 1].baseline > wrapped.lineHeight * 1.4) {
            // Keep the last two rows of a single paragraph balanced without
            // crossing explicit breaks or changing any of the supplied text.
            const paragraph = first.text + ' ' + last.text;
            if (text.endsWith(paragraph)) {
                ctx.font = wrapped.font;
                const limit = width + flow.extraWidth - 4;
                const split = first.text.lastIndexOf(' ');
                const tail = paragraph.slice(split + 1);
                const head = first.text.slice(0, split);
                const ink = ctx.measureText(tail);
                if (split > 0 && Math.max(ink.width, ink.actualBoundingBoxRight) <= Math.min(limit, ctx.measureText(head).width)) {
                    first.text = head;
                    last.text = tail;
                }
            }
            return wrapped;
        }
    }

    if (flow.portrait) return wrapped;
    const straight = column ?? (wrapped.size < preferred
        ? measure(ctx, text, width, room, 450, wrapped.size, leading) : null);
    if (!straight) return wrapped;
    // Three wide lines earn the change of alignment only when they save
    // roughly two rows of vertical space over keeping the original column.
    return below === 3 && straight.height - wrapped.height >= 1.5 * wrapped.lineHeight
        ? wrapped : straight;
}

export function paint(ctx: Context, block: Block, x: number, y: number, color: string) {
    ctx.font = block.font;
    ctx.fillStyle = color;
    for (const line of block.lines) ctx.fillText(line.text, x - (line.shift || 0), y + line.baseline);
}

export function lightCanvas(target: Context, glow: string | null) {
    // Only the diffuse lighting can be sampled coarsely. A small surface avoids
    // millions of dithered gradient pixels in the PNG; all detail stays native.
    const { width, height } = target.canvas;
    const layer = document.createElement('canvas');
    layer.width = Math.min(400, width / 3);
    layer.height = Math.round(height * layer.width / width);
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
    wash(width * 0.24, height * 0.28, width * 0.63, 0.68);
    wash(width * 0.84, 0, width * 0.54, 0.37);
    wash(width * 0.21, height * 0.78, width * 0.52, 0.48);
    wash(width * 0.93, height * 1.14, width * 0.63, 0.34);
    const vignette = ctx.createRadialGradient(width / 2, height / 2, width * 0.33, width / 2, height / 2, Math.hypot(width, height) * 0.53);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
    target.drawImage(layer, 0, 0, width, height);
    layer.width = layer.height = 0;
}
