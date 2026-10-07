import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../src/firebase';

const mediaError = (code: string) => Object.assign(new Error(code), { code });

/** Compress once and store one image document, rather than copying image bytes into posts/profiles. */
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
        let scale = Math.min(1, (avatar ? 512 : 1280) / Math.max(image.width, image.height));
        const limit = avatar ? 90_000 : 160_000;
        let blob: Blob | null = null;
        for (let attempt = 0; attempt < 8; attempt++) {
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', Math.max(0.45, 0.82 - attempt * 0.08)));
            if (blob && blob.size <= limit) break;
            scale *= 0.8;
        }
        if (!blob || blob.size > limit) throw mediaError('media/too-large');
        const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(mediaError('media/invalid-image'));
            reader.readAsDataURL(blob!);
        });
        if (auth.currentUser?.uid !== uid) throw mediaError('auth/unauthenticated');
        const id = crypto.randomUUID();
        await setDoc(doc(db, 'media', id), {
            ownerId: uid, contentType: blob.type, data: dataUrl.slice(dataUrl.indexOf(',') + 1),
            kind: avatar ? 'avatar' : 'post', createdAt: serverTimestamp(),
        });
        return `/api/media?id=${id}`;
    } finally { image.close(); }
}
