import { expect, test, type Page } from '@playwright/test';

async function fixture(page: Page) {
    await page.route('**/src/firebase.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const auth = window.__mediaAuth = { currentUser: { uid: 'photo-owner' }, authStateReady: async () => {} };
        export const db = {};
    ` }));
    await page.route('**/node_modules/.vite/deps/firebase_firestore.js*', route => route.fulfill({ contentType: 'application/javascript', body: `
        export const doc = (_db, ...path) => ({ path });
        export const serverTimestamp = () => 'server-time';
        export const setDoc = async (reference, data) => { window.__savedMedia = { reference, data }; };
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
    test(`${kind} photo is compressed, stored once and remains decodable`, async ({ page }) => {
        await fixture(page);
        const result = await page.evaluate(async ({ makePhotoSource, kind }) => {
            const make = new Function(`return (${makePhotoSource})`)();
            const url = await (window as any).__uploadSparkImage(await make(), kind === 'avatar' ? 'profile_images/photo-owner.jpg' : 'dialogs/images/photo.png');
            const saved = (window as any).__savedMedia;
            const image = new Image(); image.src = `data:${saved.data.contentType};base64,${saved.data.data}`;
            await image.decode();
            return { url, ownerId: saved.data.ownerId, collection: saved.reference.path[0], kind: saved.data.kind, size: saved.data.data.length, width: image.naturalWidth, height: image.naturalHeight };
        }, { makePhotoSource: makePhoto.toString(), kind });
        expect(result.url).toMatch(/^\/api\/media\?id=[0-9a-f-]{36}$/);
        expect(result.ownerId).toBe('photo-owner'); expect(result.collection).toBe('media'); expect(result.kind).toBe(kind);
        expect(result.size).toBeLessThanOrEqual(kind === 'avatar' ? 120000 : 213336);
        expect(result.width).toBeLessThanOrEqual(kind === 'avatar' ? 512 : 1280);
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
