import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db } from '../src/firebase';
import { MAX_POST_IMAGE_BYTES, MEDIA_PART_BYTES, POST_IMAGE_MAX_EDGE } from '../shared/sparkMediaPolicy.js';

const mediaError = (code: string) => Object.assign(new Error(code), { code });

/** Preserve detail in post photos; keep avatars small and image bytes out of posts. */
export async function uploadSparkImage(file: File, path: string): Promise<string> {
    await auth.authStateReady();
    const uid = auth.currentUser?.uid;
    if (!uid) throw mediaError('auth/unauthenticated');
    const avatar = path.startsWith('profile_images/');
    if (avatar && path !== `profile_images/${uid}.jpg`) throw mediaError('permission-denied');
    if (!avatar && !path.startsWith('dialogs/')) throw mediaError('media/unsupported-type');
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) throw mediaError('media/unsupported-type');
    if (file.size > 10 * 1024 * 1024) throw mediaError('media/too-large');

    const image = await createImageBitmap(file).catch(() => { throw mediaError('media/invalid-image'); });
    try {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context || !image.width || !image.height) throw mediaError('media/invalid-image');
        let scale = Math.min(1, (avatar ? 512 : POST_IMAGE_MAX_EDGE) / Math.max(image.width, image.height));
        const limit = avatar ? 90_000 : MAX_POST_IMAGE_BYTES;
        let blob: Blob | null = null;
        let opaque: boolean | undefined;
        // Already-suitable originals are stored byte for byte. Otherwise encode
        // from the original bitmap, preserving ratio and avoiding the old loop
        // that cut resolution and quality together on every retry.
        if (!avatar && scale === 1 && file.size <= limit && file.type !== 'image/gif') blob = file;
        for (let attempt = 0; !blob && attempt < (avatar ? 8 : 4); attempt++) {
            if (!avatar) scale = Math.min(1, (attempt < 2 ? POST_IMAGE_MAX_EDGE : 2048) / Math.max(image.width, image.height));
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            const quality = avatar ? Math.max(0.45, 0.82 - attempt * 0.08) : attempt % 2 === 0 ? 0.92 : 0.86;
            let candidate = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', quality));
            // WebKit versions without a WebP encoder return PNG regardless of
            // quality. Use JPEG for opaque photos rather than shrinking them
            // repeatedly to fit PNG bytes; preserve alpha on transparent images.
            if (!avatar && candidate && candidate.type !== 'image/webp') {
                if (opaque === undefined) {
                    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
                    opaque = true;
                    for (let alpha = 3; alpha < pixels.length; alpha += 4) if (pixels[alpha] !== 255) { opaque = false; break; }
                }
                if (opaque) candidate = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
            }
            if (candidate && candidate.size <= limit) blob = candidate;
            if (avatar) scale *= 0.8;
        }
        if (!blob) throw mediaError(avatar ? 'media/too-large' : 'media/hd-too-large');
        const parts = await Promise.all(Array.from({ length: Math.ceil(blob.size / MEDIA_PART_BYTES) }, async (_, index) => {
            const part = blob!.slice(index * MEDIA_PART_BYTES, (index + 1) * MEDIA_PART_BYTES);
            const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => reject(mediaError('media/invalid-image'));
                reader.readAsDataURL(part);
            });
            return { id: crypto.randomUUID(), data: dataUrl.slice(dataUrl.indexOf(',') + 1) };
        }));
        if (auth.currentUser?.uid !== uid) throw mediaError('auth/unauthenticated');
        const batch = writeBatch(db);
        for (const part of parts) batch.set(doc(db, 'media', part.id), {
            ownerId: uid, contentType: blob.type, data: part.data,
            kind: avatar ? 'avatar' : 'post', createdAt: serverTimestamp(),
        });
        await batch.commit();
        // Existing single-document URLs remain unchanged. The endpoint joins
        // bounded ordered parts; an atomic commit prevents incomplete uploads.
        return `/api/media?id=${parts[0].id}${parts.length > 1 ? `&parts=${parts.slice(1).map(part => part.id).join(',')}` : ''}`;
    } finally { image.close(); }
}
