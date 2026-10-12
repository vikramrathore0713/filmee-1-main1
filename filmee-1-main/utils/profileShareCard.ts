import { profileCardSvg, type ProfileCardData } from '../shared/profileShareCard';
import { limitedImageBytes } from '../shared/limitedImage';

const MAX_IMAGE = 5 * 1024 * 1024;
async function imageData(source?: string): Promise<string | undefined> {
    if (!source) return undefined;
    if (/^data:image\/(?:png|jpeg|webp);base64,/i.test(source) && source.length < MAX_IMAGE * 1.4) return source;
    let objectUrl = '';
    try {
        const url = new URL(source, location.origin);
        if (url.origin !== location.origin && url.protocol !== 'https:') return undefined;
        const response = await fetch(url, { signal: AbortSignal.timeout(7000), mode: 'cors' });
        if (!response.ok || Number(response.headers.get('content-length')) > MAX_IMAGE) return undefined;
        const bytes = await limitedImageBytes(response, MAX_IMAGE);
        const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: response.headers.get('content-type')?.split(';')[0] || '' });
        if (blob.size > MAX_IMAGE || !/^image\/(?:png|jpeg|webp|svg\+xml)$/.test(blob.type)) return undefined;
        objectUrl = URL.createObjectURL(blob);
        const image = await decodeImage(objectUrl);
        if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 40_000_000) return undefined;
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(720, image.naturalWidth);
        canvas.height = Math.min(2048, Math.round(canvas.width * image.naturalHeight / image.naturalWidth));
        const context = canvas.getContext('2d');
        if (!context) return undefined;
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/png');
    } catch { return undefined; }
    finally { if (objectUrl) URL.revokeObjectURL(objectUrl); }
}

function decodeImage(source: string) {
    return new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        const timeout = window.setTimeout(() => reject(new Error('Image load timed out.')), 8000);
        image.onload = () => { clearTimeout(timeout); resolve(image); };
        image.onerror = () => { clearTimeout(timeout); reject(new Error('Image could not be loaded.')); };
        image.src = source;
    });
}

let font: Promise<string> | undefined;
function fontData() {
    return font ??= fetch('/fonts/manrope-share.ttf').then(response => {
        if (!response.ok) throw new Error('Font unavailable');
        return response.blob();
    }).then(blob => new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(new Blob([blob], { type: 'font/ttf' }));
    })).catch(() => { font = undefined; return ''; });
}

export async function createProfileShareImage(data: ProfileCardData): Promise<Blob> {
    const [avatar, posters, embeddedFont] = await Promise.all([
        imageData(data.avatar), Promise.all(data.interests.slice(0, 2).map(movie => imageData(movie.poster))), fontData(),
    ]);
    const svg = profileCardSvg({ ...data, avatar, interests: data.interests.slice(0, 2).map((movie, i) => ({ ...movie, poster: posters[i] })) }, false, embeddedFont);
    const objectUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
        const image = await decodeImage(objectUrl);
        const canvas = document.createElement('canvas');
        canvas.width = 1200; canvas.height = 1280;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Image creation is unavailable on this device.');
        context.drawImage(image, 0, 0);
        return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Image creation failed.')), 'image/png'));
    } finally { URL.revokeObjectURL(objectUrl); }
}
