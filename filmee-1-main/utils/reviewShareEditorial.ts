export const FONT = '"Manrope", "Inter", system-ui, sans-serif';

type Context = CanvasRenderingContext2D;
type Flow = { clearAt: number; extraWidth: number };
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
            const atEdge = flow && bottom < flow.clearAt && bottom + advance >= flow.clearAt;
            bottom += size * leading * (atEdge ? 0.81 : 0.58);
            return bottom <= height;
        }
        if (flow) {
            const baseline = bottom + ascent;
            const bounds = ctx.measureText(value);
            if (baseline + Math.max(descent, bounds.actualBoundingBoxDescent || 0) > height) return false;
            if (shift() && baseline - bounds.actualBoundingBoxAscent < flow.clearAt) return false;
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
    const narrow = measure(ctx, text, width, room, 450, preferred, leading, { ...flow, extraWidth: 0 });
    if (narrow) {
        ctx.font = narrow.font;
        const penultimate = narrow.lines.at(-2);
        if (!penultimate || penultimate.baseline - ctx.measureText(penultimate.text).actualBoundingBoxAscent < flow.clearAt) {
            return narrow;
        }
    }
    const wrapped = fit(ctx, text, width, room, 450, minimum, preferred, leading, flow);
    if (!wrapped) return narrow;
    const below = wrapped.lines.filter(line => line.shift).length;
    // A complete two-line paragraph is a natural change of measure.
    if (below === 2) {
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
    return wrapped;
}

export function paint(ctx: Context, block: Block, x: number, y: number, color: string) {
    ctx.font = block.font;
    ctx.fillStyle = color;
    for (const line of block.lines) ctx.fillText(line.text, x - (line.shift || 0), y + line.baseline);
}
