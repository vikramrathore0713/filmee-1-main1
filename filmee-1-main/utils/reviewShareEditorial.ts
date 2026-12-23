export const FONT = '"Manrope", "Inter", system-ui, sans-serif';

type Context = CanvasRenderingContext2D;
type Flow = { clearAt: number; extraWidth: number };
type Line = { paragraphEnd?: boolean; shift?: number; text: string; baseline: number };
type Block = { splitWord: boolean; lineHeight: number; font: string; lines: Line[]; height: number; size: number };

let graphemes: Intl.Segmenter | undefined;

// Measure whole lines (including shaping and kerning). Only split a word if it
// cannot fit on its own, and keep emoji sequences and Indic clusters together.
function measure(ctx: Context, text: string, width: number, height: number, weight: number, size: number, leading: number, flow?: Flow): Block | null {
    const font = `${weight} ${size}px ${FONT}`;
    ctx.font = font;
    const lines: Line[] = [];
    let bottom = 0;
    let splitWord = false;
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
            splitWord = true;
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
        if (lines.length) lines[lines.length - 1].paragraphEnd = true;
    }
    const used = flow ? Math.max(0, bottom - advance + ascent + descent) : bottom - size * (leading - 1.01);
    return { splitWord, font, lines, lineHeight: advance, height: used, size };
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
    return fit(ctx, text, width, room, 450, minimum, preferred, leading, flow) ?? narrow;
}

// Move a break, never a baseline. Only reconsider soft wraps in the final
// paragraph, and respect each line's own measure across the poster boundary.
export function balanceEnding(ctx: Context, block: Block, original: string, width: number) {
    if (block.lines.length < 2) return;
    ctx.font = block.font;
    const limit = (line: Line) => width + (line.shift || 0) - 4;
    const short = (line: Line) => !/\s/u.test(line.text) || !/[\p{L}\p{N}]/u.test(line.text)
        || ctx.measureText(line.text).width < limit(line) * 0.3;
    let suffix = block.lines[block.lines.length - 1].text;
    for (let i = block.lines.length - 1; i >= Math.max(1, block.lines.length - 2); i--) {
        const head = block.lines[i - 1], tail = block.lines[i];
        if (head.paragraphEnd || (!short(tail) && !/\d%$/u.test(head.text))) break;
        suffix = head.text + ' ' + suffix;
        if (!original.trimEnd().endsWith(suffix)) break;
        const pair = head.text + ' ' + tail.text;
        const bottom = i === block.lines.length - 1 ? block.height
            : tail.baseline + ctx.measureText(tail.text).actualBoundingBoxDescent;
        let best = Infinity;
        for (const match of head.text.matchAll(/\S (?=\S)/gu)) {
            const cut = match.index! + match[0].length - 1;
            const a = pair.slice(0, cut), b = pair.slice(cut + 1);
            const left = ctx.measureText(a), right = ctx.measureText(b);
            if (Math.max(right.width, right.actualBoundingBoxRight) > limit(tail)
                || Math.max(left.width, left.actualBoundingBoxRight) > limit(head)
                || tail.baseline + right.actualBoundingBoxDescent > bottom
                || right.actualBoundingBoxAscent > tail.baseline - head.baseline - left.actualBoundingBoxDescent) continue;
            const score = Math.abs(left.width / limit(head) - right.width / limit(tail))
                + (/\d%$/u.test(a) ? 1 : 0) + (/[.!?]$/u.test(a) ? 0 : 0.18);
            if (score < best) {
                best = score;
                head.text = a;
                tail.text = b;
            }
        }
    }
}

export function paint(ctx: Context, block: Block, x: number, y: number, color: string) {
    ctx.font = block.font;
    ctx.fillStyle = color;
    for (const line of block.lines) ctx.fillText(line.text, x - (line.shift || 0), y + line.baseline);
}
