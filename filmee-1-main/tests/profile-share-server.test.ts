import { describe, expect, it, vi } from 'vitest';
import { readPublicProfile, profileMetadata, renderProfilePng, serverAvatar } from '../server/profile-share';
import { profileCardSvg } from '../shared/profileShareCard';
import { limitedImageBytes } from '../shared/limitedImage';

const card = { username: 'avery', displayName: 'Avery Stone', bio: 'Movies & friends', posts: 40, watched: 34, followers: 51, interests: [] };
function doc(id: string, data: Record<string, any>) {
    const encode = (value: any): any => typeof value === 'string' ? { stringValue: value } : typeof value === 'number' ? { integerValue: String(value) } : typeof value === 'boolean' ? { booleanValue: value } : { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)])) } };
    return { document: { name: `projects/test/databases/(default)/documents/users/${id}`, fields: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)])) } };
}

describe('public profile previews', () => {
    it('embeds a saved Spark profile photo through public media reads', async () => {
        const id = '17a94307-8f46-4f2d-bd67-531234567890';
        const fetchImpl = vi.fn(async (url, options: any) => {
            if (String(url).includes('/documents/media/')) return new Response(JSON.stringify({ fields: { contentType: { stringValue: 'image/webp' }, data: { stringValue: 'UklGRg==' } } }));
            return JSON.parse(options.body).structuredQuery.from[0].collectionId === 'users'
                ? new Response(JSON.stringify([doc('user1', { username: 'avery', profileImageUrl: `/api/media?id=${id}` })])) : new Response('[]');
        });
        const result = await readPublicProfile('avery', { projectId: 'test-project', apiKey: 'key', signal: AbortSignal.timeout(5000), fetchImpl: fetchImpl as typeof fetch });
        expect(result?.avatar).toBe('data:image/webp;base64,UklGRg==');
        expect(fetchImpl.mock.calls.some(call => String(call[0]).startsWith('https://firestore.googleapis.com/'))).toBe(true);
    });
    it('counts original posts and distinct watched films, selects only public fields and never queries followers', async () => {
        const fetchImpl = vi.fn(async (_url, options: any) => {
            const query = JSON.parse(options.body).structuredQuery;
            const collection = query.from[0].collectionId;
            const field = query.where.fieldFilter.field.fieldPath;
            let values: any[] = [];
            if (collection === 'users') values = [doc('user1', { username: 'avery', displayName: 'Avery Stone', bio: 'Film fan' })];
            if (collection === 'dialogs') values = [doc('d1', { userId: 'user1', username: 'avery' }), doc('repost', { userId: 'user1', username: 'avery', isRetweet: true }), ...(field === 'username' ? [doc('legacy', { username: 'avery' }), doc('different-account', { userId: 'user2', username: 'avery' })] : [])];
            if (collection === 'reviews') values = [doc('r1', { movieId: 'film1' }), doc('r2', { movieId: 'film1' }), doc('repost-review', { movieId: 'film2', isRetweet: true })];
            if (collection === 'user_movies') values = [doc('saved-film1', { movieId: 'film1', status: 'watched' }), doc('numeric-film', { movieId: 123, status: 'watched' }), doc('same-numeric-film', { movieId: '123', status: 'watched' }), doc('watchlist', { movieId: 'film2', status: 'watchlist' })];
            return new Response(JSON.stringify(values));
        });
        const result = await readPublicProfile('avery', { projectId: 'test-project', apiKey: 'public-key', signal: AbortSignal.timeout(5000), fetchImpl: fetchImpl as typeof fetch });
        // Match the existing profile's legacy numeric/string identity handling.
        expect(result).toMatchObject({ username: 'avery', posts: 4, watched: 3, followers: null });
        const queries = fetchImpl.mock.calls.map(call => JSON.parse(call[1].body).structuredQuery);
        expect(queries.every(query => query.from[0].collectionId !== 'follows')).toBe(true);
        const fields = queries[0].select.fields.map((field: any) => field.fieldPath);
        expect(fields).not.toContain('email'); expect(fields).not.toContain('password');
    });

    it('does not replace unreadable stats with invented zeros', async () => {
        const fetchImpl = vi.fn(async (_url, options: any) => JSON.parse(options.body).structuredQuery.from[0].collectionId === 'users'
            ? new Response(JSON.stringify([doc('user1', { username: 'avery', displayName: 'Avery Stone' })])) : new Response('Denied', { status: 403 }));
        expect(await readPublicProfile('avery', { projectId: 'test-project', apiKey: 'key', signal: AbortSignal.timeout(5000), fetchImpl: fetchImpl as typeof fetch })).toMatchObject({ posts: null, watched: null, followers: null });
    });

    it('rejects suspended profiles before reading posts', async () => {
        const fetchImpl = vi.fn(async () => new Response(JSON.stringify([doc('user1', { username: 'avery', isSuspended: true })])));
        expect(await readPublicProfile('avery', { projectId: 'test-project', apiKey: 'key', signal: AbortSignal.timeout(5000), fetchImpl: fetchImpl as typeof fetch })).toBeNull();
        expect(fetchImpl).toHaveBeenCalledOnce();
    });

    it('serves an escaped large-image card with the canonical username link', () => {
        const html = profileMetadata({ ...card, displayName: '<script>alert(1)</script>', bio: '" onload="bad' });
        expect(html).toContain('summary_large_image');
        expect(html).toContain('https://filmeeweb.com/api/profile-card?username=avery');
        expect(html).toContain('https://filmeeweb.com/profile/avery');
        expect(html).not.toContain('<script>'); expect(html).not.toContain('content="" onload=');
    });

    it('produces a real landscape PNG using the bundled font', async () => {
        const png = await renderProfilePng(card);
        expect(png.subarray(1, 4).toString()).toBe('PNG');
        expect(png.readUInt32BE(16)).toBe(1200); expect(png.readUInt32BE(20)).toBe(630);
        expect(png.length).toBeGreaterThan(5000);
    });

    it('bounds and escapes long card text and preserves unknown counts', () => {
        const svg = profileCardSvg({ ...card, displayName: 'A'.repeat(400), bio: '<image href="evil"/>'.repeat(200), watched: null });
        expect(svg).not.toContain('<image href="evil"/>');
        expect(svg).toContain('…'); expect(svg).toContain('—');
        expect(svg).not.toContain('A'.repeat(100));
    });

    it.each(['http://firebasestorage.googleapis.com/avatar.png', 'https://127.0.0.1/image', 'https://evil.test/avatar.png', 'https://firebasestorage.googleapis.com:444/image'])('does not fetch unsafe avatar sources: %s', async source => {
        const fetchImpl = vi.fn();
        expect(await serverAvatar(source, fetchImpl)).toBeUndefined(); expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('enforces byte limits even without Content-Length', async () => {
        const response = new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(20)); controller.close(); } }));
        await expect(limitedImageBytes(response, 10)).rejects.toThrow('Image too large');
    });
});
