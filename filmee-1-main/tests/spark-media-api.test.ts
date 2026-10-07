import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/media.js';

const id = '923c38f6-30f6-4f44-a8e0-82fe6f4f4ed1';
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
function response() {
    return { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), end: vi.fn(), send: vi.fn() };
}
afterEach(() => vi.unstubAllGlobals());
describe('Spark photo delivery', () => {
    it('serves only the stored photo bytes with a correct MIME type and bounded caching', async () => {
        const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ fields: {
            contentType: { stringValue: 'image/png' }, data: { stringValue: png.toString('base64') },
        } })));
        vi.stubGlobal('fetch', fetch); const res = response();
        await handler({ method: 'GET', query: { id } }, res);
        expect(res.status).toHaveBeenCalledWith(200); expect(res.send).toHaveBeenCalledWith(png);
        expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'image/png');
        expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'public, max-age=300, s-maxage=300, must-revalidate');
        expect(fetch.mock.calls[0][0]).toContain(`/documents/media/${id}`);
    });
    it('does not fetch caller-controlled paths, repeated query IDs or non-read methods', async () => {
        const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
        for (const value of ['../../users/private', 'https://example.com/photo', [id, id]]) {
            const res = response(); await handler({ method: 'GET', query: { id: value } }, res);
            expect(res.status).toHaveBeenCalledWith(400);
        }
        const res = response(); await handler({ method: 'POST', query: { id } }, res);
        expect(res.status).toHaveBeenCalledWith(405); expect(fetch).not.toHaveBeenCalled();
    });
    it('does not serve scripts, malformed image data or oversized documents as photos', async () => {
        for (const [contentType, data] of [
            ['image/svg+xml', Buffer.from('<svg></svg>').toString('base64')],
            ['image/png', Buffer.from('<script>bad</script>').toString('base64')],
            ['image/png', 'A'.repeat(220001)],
        ]) {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ fields: {
                contentType: { stringValue: contentType }, data: { stringValue: data },
            } }))));
            const res = response(); await handler({ method: 'GET', query: { id } }, res);
            expect(res.status).toHaveBeenCalledWith(502); expect(res.send).not.toHaveBeenCalled();
        }
    });
    it('returns uncached 404s for deleted media and a recoverable response on provider outages', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })));
        let res = response(); await handler({ method: 'GET', query: { id } }, res);
        expect(res.status).toHaveBeenCalledWith(404); expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
        res = response(); await handler({ method: 'GET', query: { id } }, res);
        expect(res.status).toHaveBeenCalledWith(502);
    });
});
