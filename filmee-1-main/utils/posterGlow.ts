/** A bounded, poster-keyed color choice. The exported poster itself is never modified. */
const glowCache = new Map<string, string | null>();
const CACHE_LIMIT = 128;

export function getPosterGlow(image: HTMLImageElement | null, posterKey: string | undefined): string | null {
    if (!image || !posterKey) return null;
    if (glowCache.has(posterKey)) return glowCache.get(posterKey) ?? null;
    let glow: string | null = null;
    try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 32;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
            ctx.drawImage(image, 0, 0, 32, 32);
            const pixels = ctx.getImageData(0, 0, 32, 32).data;
            const bins = Array.from({ length: 12 }, () => ({ weight: 0, count: 0, r: 0, g: 0, b: 0, brightness: 0 }));
            for (let index = 0; index < pixels.length; index += 4) {
                const r = pixels[index], g = pixels[index + 1], b = pixels[index + 2];
                const max = Math.max(r, g, b), min = Math.min(r, g, b);
                const brightness = (max + min) / 2;
                const saturation = max ? (max - min) / max : 0;
                // Ignore titles, credits, near-black shadows and very bright areas.
                if (pixels[index + 3] < 220 || brightness < 34 || brightness > 205 || saturation < 0.10) continue;
                const chroma = max - min;
                const hue = max === r ? ((g - b) / chroma + 6) % 6
                    : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
                const bin = bins[Math.floor(hue * 2) % bins.length];
                const weight = Math.min(saturation, 0.65) * (1 - Math.abs(brightness - 105) / 230);
                bin.weight += weight; bin.count++; bin.r += r; bin.g += g; bin.b += b; bin.brightness += brightness;
            }
            const winner = bins.reduce((best, bin) => bin.weight > best.weight ? bin : best);
            if (winner.count >= 24 && winner.brightness / winner.count <= 190) {
                // Keep enough of the poster hue to make the wash visible while
                // bounding every channel so bright artwork cannot wash out text.
                const channels = [winner.r, winner.g, winner.b].map(sum => Math.max(42, Math.min(132, 72 + (sum / winner.count - 72) * 0.72)));
                const average = channels.reduce((total, value) => total + value, 0) / channels.length;
                const saturate = (value: number) => Math.round(Math.max(42, Math.min(146, average + (value - average) * 1.65)));
                glow = `${saturate(channels[0])},${saturate(channels[1])},${saturate(channels[2])}`;
            }
        }
    } catch { /* A tainted or unreadable poster uses the plain near-black base. */ }
    if (glowCache.size >= CACHE_LIMIT) glowCache.delete(glowCache.keys().next().value!);
    glowCache.set(posterKey, glow);
    return glow;
}
