import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../netlify/edge-functions/og-profile';

afterEach(() => vi.unstubAllGlobals());

describe('profile social-preview URLs', () => {
    it.each([false, true])('uses production for metadata and redirects (user data available: %s)', async (hasUserData) => {
        const credentials: Record<string, string> = hasUserData ? {
            FIREBASE_PROJECT_ID: 'test-project', FIREBASE_CLIENT_EMAIL: 'test@example.test',
            FIREBASE_PRIVATE_KEY: 'AQ==',
        } : {};
        vi.stubGlobal('Deno', { env: { get: (key: string) => credentials[key] } });
        vi.stubGlobal('crypto', { subtle: {
            importKey: vi.fn().mockResolvedValue({}), sign: vi.fn().mockResolvedValue(new Uint8Array([1]).buffer),
        } });
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [{ document: { fields: {
            username: { stringValue: 'AaoGhumaKLeLu' }, displayName: { stringValue: 'Movie fan' },
        } } }] }));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const next = vi.fn();
        const request = new Request('https://preview.example.test/profile/AaoGhumaKLeLu', {
            headers: { 'user-agent': 'Twitterbot' },
        });
        const response = await handler(request, { next } as Parameters<typeof handler>[1]);
        const html = await response.text();
        const profileUrl = 'https://filmeeweb.com/profile/AaoGhumaKLeLu';
        expect(html).toContain(`<meta property="og:url" content="${profileUrl}">`);
        expect(html).toContain(`<meta name="twitter:url" content="${profileUrl}">`);
        expect(html).toContain(`<meta http-equiv="refresh" content="0;url=${profileUrl}">`);
        expect(html).toContain(`href="${profileUrl}"`);
        expect(html).not.toContain('filmeeapp.com');
        expect(next).not.toHaveBeenCalled();
        expect(fetch).toHaveBeenCalledTimes(hasUserData ? 1 : 0);
    });

    it('keeps ordinary browser navigation in the application', async () => {
        const nextResponse = new Response('App shell');
        const next = vi.fn().mockResolvedValue(nextResponse);
        const response = await handler(new Request('https://filmeeweb.com/profile/avery', {
            headers: { 'user-agent': 'Safari' },
        }), { next } as Parameters<typeof handler>[1]);
        expect(response).toBe(nextResponse);
        expect(next).toHaveBeenCalledTimes(1);
    });
});
