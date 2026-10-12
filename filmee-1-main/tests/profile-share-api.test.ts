import { beforeEach, describe, expect, it, vi } from 'vitest';
import share from '../api/profile-share';
import image from '../api/profile-card';
import { loadPublicProfile, renderProfilePng } from '../server/profile-share';
vi.mock('../server/profile-share.js', () => ({ loadPublicProfile: vi.fn(), renderProfilePng: vi.fn(), profileMetadata: () => '<html>Profile metadata</html>' }));
const card = { username: 'avery', displayName: 'Avery Stone', posts: 1, watched: 2, followers: null, interests: [] };
function response() { return { status: vi.fn().mockReturnThis(), setHeader: vi.fn(), end: vi.fn().mockReturnThis() }; }
beforeEach(() => { vi.mocked(loadPublicProfile).mockReset().mockResolvedValue(card); vi.mocked(renderProfilePng).mockReset().mockResolvedValue(Buffer.from('png')); });
describe('Vercel profile endpoints', () => {
    it('returns HTML for the bot rewrite and PNG for its image URL', async () => {
        const html = response(), png = response();
        await share({ method: 'GET', query: { username: 'avery' } }, html);
        await image({ method: 'GET', query: { username: 'avery' } }, png);
        expect(html.setHeader).toHaveBeenCalledWith('Content-Type', 'text/html; charset=utf-8');
        expect(png.setHeader).toHaveBeenCalledWith('Content-Type', 'image/png');
        expect(png.end).toHaveBeenCalledWith(Buffer.from('png'));
    });
    it('resolves old account-ID bot URLs through the current username', async () => {
        await share({ method: 'GET', query: { userId: 'stable-user' } }, response());
        expect(loadPublicProfile).toHaveBeenCalledWith('', 'stable-user');
    });
    it.each([share, image])('keeps input failures and missing profiles uncached', async handler => {
        const invalid = response();
        await handler({ method: 'GET', query: { username: '../secret' } }, invalid);
        expect(invalid.status).toHaveBeenCalledWith(400); expect(loadPublicProfile).not.toHaveBeenCalled();
        vi.mocked(loadPublicProfile).mockResolvedValue(null);
        const missing = response(); await handler({ method: 'GET', query: { username: 'avery' } }, missing);
        expect(missing.status).toHaveBeenCalledWith(404); expect(missing.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    });
    it.each([share, image])('reports source failures without inventing a success card', async handler => {
        vi.mocked(loadPublicProfile).mockRejectedValue(new Error('Source failure'));
        const res = response(); await handler({ method: 'GET', query: { username: 'avery' } }, res);
        expect(res.status).toHaveBeenCalledWith(503);
    });
    it.each([share, image])('supports HEAD and rejects writes', async handler => {
        const head = response(); await handler({ method: 'HEAD', query: { username: 'avery' } }, head);
        expect(head.status).toHaveBeenCalledWith(200); expect(head.end).toHaveBeenCalledWith(undefined);
        const post = response(); await handler({ method: 'POST', query: { username: 'avery' } }, post);
        expect(post.status).toHaveBeenCalledWith(405);
    });
});
