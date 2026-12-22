export const FONT = '"Manrope", "Inter", system-ui, sans-serif';

type Context = CanvasRenderingContext2D;
type Line = { text: string; baseline: number };
type Block = { lineHeight: number; font: string; lines: Line[]; height: number; size: number };

let graphemes: Intl.Segmenter | undefined;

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
    return { font, lines, lineHeight: size * leading, height: bottom - size * (leading - 1.01), size };
}

export function fit(ctx: Context, text: string, width: number, height: number, weight: number, min: number, max: number, leading: number) {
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

export function paint(ctx: Context, block: Block, x: number, y: number, color: string) {
    ctx.font = block.font;
    ctx.fillStyle = color;
    for (const line of block.lines) ctx.fillText(line.text, x, y + line.baseline);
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
