// Native 1080 × 1350 canvas. All light sources are behind the original artwork.
type Context = CanvasRenderingContext2D;
type Palette = { main: string; accent: string; edge: string; lavender: number; rim: string };
const neutral = { main: '94,97,132', accent: '149,128,158', edge: '197,185,214', lavender: 1, rim: '#ce87f4bd' };
const palettes = new Map<string, Palette>();

// Grade only the two representative swatches, never the artwork itself.
// OKLab hue is circular, so neighboring hues interpolate across 0 degrees.
function tension(bin: { weight: number; rgb: number[] }) {
    const [r, g, b] = bin.rgb.map(sum => {
        const c = sum / bin.weight / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const l = Math.cbrt(0.41222 * r + 0.53633 * g + 0.05145 * b);
    const m = Math.cbrt(0.21190 * r + 0.68070 * g + 0.10740 * b);
    const s = Math.cbrt(0.08830 * r + 0.28172 * g + 0.62998 * b);
    const a = 1.978 * l - 2.42859 * m + 0.45059 * s;
    const blueYellow = 0.0259 * l + 0.78277 * m - 0.80867 * s;
    const hue = Math.atan2(blueYellow, a) * 180 / Math.PI;
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const saturation = Math.hypot(a, blueYellow) / (0.1 + Math.cbrt(luminance));
    const peak = (center: number, radius: number) => {
        const distance = Math.abs((hue - center + 540) % 360 - 180);
        return Math.exp(-((distance / radius) ** 2));
    };
    const red = peak(26, 16) * Math.min(1, saturation / 0.31) ** 2;
    const yellowGreen = peak(116, 34) * Math.min(1, saturation / 0.17);
    return Math.max(red, yellowGreen);
}

function lavenderTone(rgb: number[], amount: number) {
    const charcoal = [68, 59, 76];
    return rgb.map((c, i) => Math.round(charcoal[i] + (c - charcoal[i]) * amount)).join(',');
}

export function portraitPalette(image: HTMLImageElement | null, key?: string): Palette {
    if (!image) return neutral;
    if (key && palettes.has(key)) return palettes.get(key)!;
    const sample = document.createElement('canvas');
    sample.width = sample.height = 40;
    try {
        const ctx = sample.getContext('2d', { willReadFrequently: true });
        if (!ctx) return neutral;
        ctx.drawImage(image, 0, 0, 40, 40);
        const pixels = ctx.getImageData(0, 0, 40, 40).data;
        const bins = Array.from({ length: 12 }, () => ({ weight: 0, rgb: [0, 0, 0], light: 0 }));
        for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            const chroma = max - min, light = (max + min) / 2;
            if (pixels[i + 3] < 220 || light < 28 || light > 210 || chroma < 24) continue;
            const hue = max === r ? (g - b) / chroma + 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
            const bin = bins[Math.round(hue * 2) % 12];
            const weight = Math.min(chroma / max, 0.7);
            bin.weight += weight;
            bin.light += weight * light;
            bin.rgb[0] += weight * r;
            bin.rgb[1] += weight * g;
            bin.rgb[2] += weight * b;
        }
        bins.sort((a, b) => b.weight - a.weight);
        const primary = bins[0];
        if (primary.weight < 8) return neutral;
        // Bias the rim towards the brighter of the representative hues.
        const secondary = bins.slice(0, 4).filter(bin => bin.weight > primary.weight * 0.12)
            .sort((a, b) => b.light / b.weight - a.light / a.weight)[0];
        const tone = (bin: typeof primary, floor: number, range: number) => {
            const low = Math.min(...bin.rgb);
            return bin.rgb.map(c => Math.round(floor + range * (c - low) / (Math.max(...bin.rgb) - low))).join(',');
        };
        const lavender = 1 - 0.62 * (0.8 * tension(primary) + 0.2 * tension(secondary));
        const rim = `rgba(${lavenderTone([206, 135, 244], 0.55 + 0.45 * lavender)},0.74)`;
        const result = { lavender, rim, main: tone(primary, 42, 135), accent: tone(secondary, 72, 142), edge: tone(secondary, 134, 120) };
        if (key && key.length < 1024) {
            if (palettes.size >= 64) palettes.delete(palettes.keys().next().value!);
            palettes.set(key, result);
        }
        return result;
    } catch { return neutral; }
    finally { sample.width = sample.height = 0; }
}

function pool(ctx: Context, x: number, y: number, rx: number, ry: number, rgb: string, alpha: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [stop, strength] of [[0, 1], [0.38, 0.58], [0.75, 0.12], [1, 0]]) {
        gradient.addColorStop(stop, `rgba(${rgb},${strength * alpha})`);
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
}

function film(ctx: Context, opacity: number) {
    if (!opacity) return;
    ctx.save();
    ctx.globalAlpha = opacity;
    // Two concentric tracks share the same angle for each sprocket hole.
    const x = 1210, y = 1550;
    const fade = ctx.createLinearGradient(784, 0, 1110, 0);
    fade.addColorStop(0, '#ac77da00');
    fade.addColorStop(0.43, '#cb83e842');
    fade.addColorStop(0.52, '#f6b6ffb0');
    fade.addColorStop(0.63, '#ce85d632');
    fade.addColorStop(1, '#c582d510');
    ctx.strokeStyle = fade;
    for (const radius of [365, 462]) {
        ctx.beginPath();
        ctx.arc(x, y, radius, Math.PI, 1.5 * Math.PI);
        ctx.globalAlpha = opacity * (radius === 365 ? 0.46 : 0.88);
        ctx.lineWidth = 23;
        ctx.stroke();
    }
    ctx.globalAlpha = opacity;
    for (let i = -10; i < 11; i++) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-0.612 + i * 0.047);
        if (i % 5 === 0) {
            ctx.beginPath();
            ctx.moveTo(0, -450);
            ctx.lineTo(-29, -377);
            ctx.strokeStyle = `rgba(207,136,233,${i === 0 ? 0.54 : 0.09})`;
            ctx.lineWidth = 5;
            ctx.stroke();
        }
        ctx.fillStyle = '#100a18da';
        for (const radius of [365, 462]) ctx.fillRect(4, -radius - 5, radius * 0.047 - 8, 10);
        ctx.restore();
    }
    pool(ctx, 940, 1170, 72, 105, '196,100,241', 0.28);
    pool(ctx, 945, 1164, 12, 62, '243,173,255', 0.35);
    ctx.restore();
}

export function portraitLighting(ctx: Context, colors: Palette, poster: { x: number; y: number; width: number; height: number }, bottom: number, canvasWidth: number, canvasHeight: number) {
    const dx = canvasWidth - 1080;
    const dy = canvasHeight - 1350;
    const { x, y, width, height } = poster;
    ctx.fillStyle = '#100b12';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    pool(ctx, 230, y + 140, 780, 695, colors.main, 0.35);
    pool(ctx, 180, y - 14, 450, 262, colors.accent, 0.24);
    pool(ctx, x + width * 0.42, y, 284, 65, colors.edge, 0.32);
    pool(ctx, 193, y + height, 560, 520, colors.main, 0.28);
    const { lavender } = colors;
    pool(ctx, 991 + dx, 18, 267, 232, lavenderTone([151, 75, 197], lavender), 0.34 * lavender);
    pool(ctx, 411, 1105 + dy, 689, 385, colors.main, 0.09);
    pool(ctx, 728 + dx, 1180 + dy, 580, 410, lavenderTone([129, 61, 165], lavender), 0.18 * lavender);
    pool(ctx, 907 + dx, 610 + dy / 2, 529, 552, '8,6,12', 0.66);

    ctx.save();
    ctx.globalAlpha = lavender;
    for (const upper of [true, false]) {
        ctx.save();
        ctx.translate(dx, upper ? 0 : dy);
        const surface = new Path2D();
        if (upper) {
            surface.moveTo(645, -12);
            surface.bezierCurveTo(825, 80, 984, 99, 1090, 225);
        } else {
            surface.moveTo(320, 1360);
            surface.bezierCurveTo(706, 1245, 682, 1160, 1090, 1326);
        }
        const sheen = ctx.createLinearGradient(upper ? 1025 : 594, upper ? 0 : 1235, upper ? 912 : 652, upper ? 137 : 1370);
        sheen.addColorStop(0, upper ? '#ba6aea37' : '#df82ac1a');
        sheen.addColorStop(1, '#9667ab03');
        ctx.fillStyle = sheen;
        const fill = new Path2D(surface);
        fill.lineTo(1090, upper ? -12 : 1360);
        ctx.fill(fill);
        ctx.strokeStyle = upper ? '#ce88ec1a' : '#eda1c20c';
        ctx.lineWidth = 1;
        ctx.stroke(surface);
        ctx.restore();
    }
    ctx.restore();
    ctx.save();
    ctx.scale(canvasWidth / 1080, canvasHeight / 1350);
    const shade = ctx.createRadialGradient(512, 636, 370, 512, 636, 890);
    shade.addColorStop(0, '#04010700');
    shade.addColorStop(1, '#0401078a');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 1080, 1350);
    ctx.restore();
    // Anchor to the lower right without distorting the sprocket holes.
    ctx.save();
    ctx.translate(canvasWidth, canvasHeight);
    const scale = Math.min(1, canvasHeight / 1350);
    ctx.scale(scale, scale);
    ctx.translate(-1080, -1350);
    const clearance = (canvasHeight - bottom) / scale;
    film(ctx, lavender * Math.min(1, Math.max(0, (clearance - 140) / 156)));
    ctx.restore();
}

export function brandRules(ctx: Context, left: number, centerY: number, width: number) {
    for (const side of [-1, 1]) {
        const inner = width / 2 + side * (width / 2 - left + 42);
        const outer = inner + side * 143;
        const rule = ctx.createLinearGradient(inner, 0, outer, 0);
        rule.addColorStop(0, '#efe3ffba');
        rule.addColorStop(1, '#dfcaff00');
        ctx.fillStyle = rule;
        ctx.fillRect(inner, Math.round(centerY), outer - inner, 1.3);
    }
}
