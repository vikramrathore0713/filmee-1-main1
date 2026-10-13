import { beforeEach, expect, it, vi } from 'vitest';
import { uploadSparkImage } from '../services/sparkMediaService';
import { MAX_POST_IMAGE_BYTES } from '../shared/sparkMediaPolicy.js';

const backend = vi.hoisted(() => ({
    auth: { currentUser: { uid: 'photo-owner' } as { uid: string } | null, authStateReady: vi.fn() },
    set: vi.fn(), commit: vi.fn(), draw: vi.fn(), close: vi.fn(), bitmap: vi.fn(),
}));
vi.mock('../src/firebase', () => ({ auth: backend.auth, db: {} }));
vi.mock('firebase/firestore', () => ({
    doc: (_db: unknown, ...path: string[]) => ({ path }), serverTimestamp: () => 'server-time',
    writeBatch: () => ({ set: backend.set, commit: backend.commit }),
}));
beforeEach(() => {
    vi.clearAllMocks();
    backend.auth.currentUser = { uid: 'photo-owner' };
    backend.bitmap.mockResolvedValue({ width: 2400, height: 1800, close: backend.close });
    vi.stubGlobal('createImageBitmap', backend.bitmap);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: backend.draw } as any);
});

it('preserves a suitable 4:3 original exactly across bounded, atomically saved parts', async () => {
    const original = new Uint8Array(380_000).fill(73);
    const file = new File([original], 'hd.png', { type: 'image/png' });
    const url = await uploadSparkImage(file, 'dialogs/images/hd.png');
    expect(backend.draw).not.toHaveBeenCalled();
    expect(backend.set).toHaveBeenCalledTimes(3);
    expect(backend.commit).toHaveBeenCalledOnce();
    const restored = backend.set.mock.calls.flatMap(([, data]) => Array.from(atob(data.data), char => char.charCodeAt(0)));
    expect(new Uint8Array(restored)).toEqual(original);
    for (const [reference, data] of backend.set.mock.calls) {
        expect(reference.path[0]).toBe('media');
        expect(data).toMatchObject({ ownerId: 'photo-owner', kind: 'post', contentType: 'image/png' });
        expect(data.data.length).toBeLessThanOrEqual(220_000);
        expect(Object.keys(data).sort()).toEqual(['contentType', 'createdAt', 'data', 'kind', 'ownerId']);
    }
    expect(url).toMatch(/^\/api\/media\?id=[0-9a-f-]{36}&parts=[0-9a-f-]{36},[0-9a-f-]{36}$/);
    expect(backend.close).toHaveBeenCalledOnce();
});

it('tries quality at the same HD resolution before a bounded resize, never a thumbnail', async () => {
    backend.bitmap.mockResolvedValue({ width: 4000, height: 3000, close: backend.close });
    const attempts: { width: number; height: number; quality: number }[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (callback, type, quality) {
        attempts.push({ width: this.width, height: this.height, quality: quality! });
        callback(new Blob([new Uint8Array(attempts.length < 3 ? MAX_POST_IMAGE_BYTES + 1 : 300_000)], { type }));
    });
    await uploadSparkImage(new File(['source'], 'hd.png', { type: 'image/png' }), 'dialogs/images/hd.png');
    expect(attempts).toEqual([{ width: 2560, height: 1920, quality: 0.92 }, { width: 2560, height: 1920, quality: 0.86 }, { width: 2048, height: 1536, quality: 0.92 }]);
});

it('does not save a visibly degraded photo when the HD budget cannot be met', async () => {
    backend.bitmap.mockResolvedValue({ width: 4000, height: 3000, close: backend.close });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) => callback(new Blob([new Uint8Array(MAX_POST_IMAGE_BYTES + 1)], { type })));
    await expect(uploadSparkImage(new File(['source'], 'hd.png', { type: 'image/png' }), 'dialogs/images/hd.png')).rejects.toMatchObject({ code: 'media/hd-too-large' });
    expect(backend.commit).not.toHaveBeenCalled(); expect(backend.close).toHaveBeenCalledOnce();
});

it('uses high-quality JPEG if WebP encoding is unavailable for an opaque photo', async () => {
    backend.bitmap.mockResolvedValue({ width: 4000, height: 3000, close: backend.close });
    const pixels = new Uint8ClampedArray([10, 20, 30, 255]);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: backend.draw, getImageData: () => ({ data: pixels }) } as any);
    const formats: { type: string; quality: number }[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type, quality) => {
        formats.push({ type: type!, quality: quality! });
        callback(new Blob([new Uint8Array(type === 'image/jpeg' ? 300_000 : MAX_POST_IMAGE_BYTES + 1)], { type: type === 'image/webp' ? 'image/png' : type }));
    });
    await uploadSparkImage(new File(['source'], 'hd.png', { type: 'image/png' }), 'dialogs/images/hd.png');
    expect(formats).toEqual([{ type: 'image/webp', quality: 0.92 }, { type: 'image/jpeg', quality: 0.92 }]);
    expect(backend.set.mock.calls[0][1].contentType).toBe('image/jpeg');
});

it('keeps PNG transparency when WebP encoding is unavailable', async () => {
    backend.bitmap.mockResolvedValue({ width: 4000, height: 3000, close: backend.close });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: backend.draw, getImageData: () => ({ data: new Uint8ClampedArray([10, 20, 30, 0]) }) } as any);
    const formats: string[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) => {
        formats.push(type!); callback(new Blob(['png-source'], { type: 'image/png' }));
    });
    await uploadSparkImage(new File(['source'], 'hd.png', { type: 'image/png' }), 'dialogs/images/hd.png');
    expect(formats).toEqual(['image/webp']);
    expect(backend.set.mock.calls[0][1].contentType).toBe('image/png');
});

it('never publishes an incomplete URL if the atomic upload fails', async () => {
    backend.commit.mockRejectedValueOnce(new Error('offline'));
    await expect(uploadSparkImage(new File(['source'], 'hd.png', { type: 'image/png' }), 'dialogs/images/hd.png')).rejects.toThrow('offline');
    expect(backend.close).toHaveBeenCalledOnce();
});

it('rejects an account change after decode before any document is written', async () => {
    backend.bitmap.mockImplementation(async () => {
        backend.auth.currentUser = { uid: 'replacement' };
        return { width: 2400, height: 1800, close: backend.close };
    });
    await expect(uploadSparkImage(new File(['source'], 'hd.png', { type: 'image/png' }), 'dialogs/images/hd.png')).rejects.toMatchObject({ code: 'auth/unauthenticated' });
    expect(backend.set).not.toHaveBeenCalled();
});
