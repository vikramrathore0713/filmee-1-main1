import { expect, test, type Page } from '@playwright/test';

async function fixture(page: Page) {
    await page.route('**/src/firebase.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const auth = window.__mediaAuth = { currentUser: { uid: 'photo-owner' }, authStateReady: async () => {} };
        export const db = {};
    ` }));
    await page.route('**/node_modules/.vite/deps/firebase_firestore.js*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const doc = (_db, ...path) => ({ path });
        export const serverTimestamp = () => 'server-time';
        export const writeBatch = () => {
            const writes = [];
            return { set: (reference, data) => writes.push({ reference, data }), commit: async () => {
                window.__savedParts = writes;
                window.__savedMedia = writes[0];
            } };
        };
    ` }));
    await page.route('**/spark-photo-fixture', route => route.fulfill({ contentType: 'text/html', body: `
        <script type="module">
            import { uploadSparkImage } from '/services/sparkMediaService.ts';
            window.__uploadSparkImage = uploadSparkImage;
        </script>
    ` }));
    await page.goto('/spark-photo-fixture');
    await page.waitForFunction(() => typeof (window as any).__uploadSparkImage === 'function');
}
const makePhoto = async () => {
    const canvas = document.createElement('canvas'); canvas.width = 2400; canvas.height = 1600;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createLinearGradient(0, 0, 2400, 1600); gradient.addColorStop(0, '#f0c080'); gradient.addColorStop(1, '#305080');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 2400, 1600);
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'));
    return new File([blob], 'photo.png', { type: 'image/png' });
};
for (const kind of ['avatar', 'post'] as const) {
    test(`${kind} photo stays within document limits and remains decodable`, async ({ page }) => {
        await fixture(page);
        const result = await page.evaluate(async ({ makePhotoSource, kind }) => {
            const make = new Function(`return (${makePhotoSource})`)();
            const url = await (window as any).__uploadSparkImage(await make(), kind === 'avatar' ? 'profile_images/photo-owner.jpg' : 'dialogs/images/photo.png');
            const saved = (window as any).__savedMedia;
            const parts = (window as any).__savedParts;
            const blob = new Blob(parts.map((part: any) => Uint8Array.from(atob(part.data.data), char => char.charCodeAt(0))), { type: saved.data.contentType });
            const image = new Image(); image.src = URL.createObjectURL(blob);
            await image.decode();
            return { url, ownerId: saved.data.ownerId, collection: saved.reference.path[0], kind: saved.data.kind, size: Math.max(...parts.map((part: any) => part.data.data.length)), count: parts.length, width: image.naturalWidth, height: image.naturalHeight };
        }, { makePhotoSource: makePhoto.toString(), kind });
        expect(result.url).toMatch(/^\/api\/media\?id=[0-9a-f-]{36}(?:&parts=[0-9a-f,-]+)?$/);
        expect(result.ownerId).toBe('photo-owner'); expect(result.collection).toBe('media'); expect(result.kind).toBe(kind);
        expect(result.size).toBeLessThanOrEqual(kind === 'avatar' ? 120000 : 213336);
        expect(result.width).toBeLessThanOrEqual(kind === 'avatar' ? 512 : 2560);
        if (kind === 'post') expect(result.width).toBe(2400);
        expect(result.count).toBeLessThanOrEqual(kind === 'avatar' ? 1 : 16);
        expect(result.width / result.height).toBeCloseTo(1.5, 1);
    });
}
test('a replacement session cannot save the previous account’s photo', async ({ page }) => {
    await fixture(page);
    const result = await page.evaluate(async makePhotoSource => {
        const make = new Function(`return (${makePhotoSource})`)();
        const photo = await make(); const decode = window.createImageBitmap;
        window.createImageBitmap = (async (...args: any[]) => {
            const bitmap = await (decode as any)(...args);
            (window as any).__mediaAuth.currentUser = { uid: 'replacement' }; return bitmap;
        }) as typeof createImageBitmap;
        try { await (window as any).__uploadSparkImage(photo, 'profile_images/photo-owner.jpg'); return { code: '', saved: true }; }
        catch (error: any) { return { code: error.code, saved: Boolean((window as any).__savedMedia) }; }
    }, makePhoto.toString());
    expect(result).toEqual({ code: 'auth/unauthenticated', saved: false });
});

test('a detailed 4:3 photo keeps HD resolution and measured detail instead of shrinking to a thumbnail', async ({ page }) => {
    await fixture(page);
    const result = await page.evaluate(async () => {
        const source = document.createElement('canvas'); source.width = 2400; source.height = 1800;
        const context = source.getContext('2d')!;
        const pixels = context.createImageData(source.width, source.height);
        let seed = 19;
        for (let i = 0; i < pixels.data.length; i += 4) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            const shade = 70 + (seed >>> 24) % 110;
            pixels.data[i] = shade; pixels.data[i + 1] = shade + 10; pixels.data[i + 2] = shade + 25; pixels.data[i + 3] = 255;
        }
        context.putImageData(pixels, 0, 0);
        const file = new File([await new Promise<Blob>(resolve => source.toBlob(blob => resolve(blob!), 'image/png'))], 'detailed.png', { type: 'image/png' });
        const url = await (window as any).__uploadSparkImage(file, 'dialogs/images/detailed.png');
        const parts = (window as any).__savedParts;
        const blob = new Blob(parts.map((part: any) => Uint8Array.from(atob(part.data.data), char => char.charCodeAt(0))), { type: parts[0].data.contentType });
        const decoded = await createImageBitmap(blob);
        const original = document.createElement('canvas'); original.width = decoded.width; original.height = decoded.height;
        original.getContext('2d')!.drawImage(source, 0, 0, decoded.width, decoded.height);
        const stored = document.createElement('canvas'); stored.width = decoded.width; stored.height = decoded.height;
        stored.getContext('2d')!.drawImage(decoded, 0, 0);
        const before = original.getContext('2d')!.getImageData(0, 0, decoded.width, decoded.height).data;
        const after = stored.getContext('2d')!.getImageData(0, 0, decoded.width, decoded.height).data;
        let squaredError = 0, samples = 0;
        for (let i = 0; i < before.length; i += 80) for (let channel = 0; channel < 3; channel++) {
            squaredError += (before[i + channel] - after[i + channel]) ** 2; samples++;
        }
        return { url, inputBytes: file.size, width: decoded.width, height: decoded.height, count: parts.length,
            largestPart: Math.max(...parts.map((part: any) => part.data.data.length)), rmse: Math.sqrt(squaredError / samples) };
    });
    expect(result.inputBytes).toBeGreaterThan(2_560_000);
    expect(result.width).toBeGreaterThanOrEqual(2048);
    expect(result.width / result.height).toBeCloseTo(4 / 3, 2);
    expect(result.count).toBeGreaterThan(1); expect(result.count).toBeLessThanOrEqual(16);
    expect(result.largestPart).toBeLessThanOrEqual(213336);
    expect(result.rmse).toBeLessThan(12);
});
