import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInterestService } from '../server/bookmyshow/service.js';
import handler from '../api/bookmyshow-interests.js';
import { sourceUrl, movie, html } from './helpers/bookmyshow';
const now = new Date('2026-10-01T12:00:00Z');
const FIVE_DAYS = 5 * 86_400_000;

const page = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html' } });
const catalogue = `<a href="${sourceUrl}"><img alt="Jailer 2">186K+ Likes</a>`;
function setup() {
    let time = +now;
    let fail = false;
    const fetcher = vi.fn(async (url: URL | string) => String(url).startsWith('https://api.themoviedb.org') ? new Response(JSON.stringify(movie)) : fail ? page('Denied', 403) : page(String(url).includes('/explore/') ? catalogue : html));
    const service = createInterestService({ fetcher, clock: () => new Date(time) });
    return { fetcher, service, advance: (ms: number) => { time += ms; }, fail: () => { fail = true; } };
}
beforeEach(() => vi.stubEnv('TMDB_API_KEY', 'test-key'));
afterEach(() => vi.unstubAllEnvs());

describe('cached public interest lookup', () => {
    it('matches public film details and reads counts without changing FILMEE interest', async () => {
        const { service, fetcher } = setup();
        const result = await service('1234139');
        expect(result.status).toBe('available');
        expect(result.listings).toHaveLength(1);
        expect(result.listings[0].publishedCount).toBe('206K+');
        expect(fetcher).toHaveBeenCalledTimes(8); // metadata + six city catalogues + one unique event
        const allUrls = fetcher.mock.calls.map(call => String(call[0]));
        expect(allUrls.every(url => /^https:\/\/(api.themoviedb.org|in.bookmyshow.com)\//.test(url))).toBe(true);
    });
    it('deduplicates rapid simultaneous requests and serves fresh data from cache', async () => {
        const { service, fetcher } = setup();
        const [first, second] = await Promise.all([service('1234139'), service('1234139')]);
        expect(first).toEqual(second);
        await service('1234139');
        expect(fetcher).toHaveBeenCalledTimes(8);
    });
    it('does not fetch again during the first five days and refreshes after the interval', async () => {
        const run = setup();
        const first = await run.service('1234139');
        run.advance(4 * 86_400_000);
        expect(await run.service('1234139')).toEqual(first);
        expect(run.fetcher).toHaveBeenCalledTimes(8);
        run.advance(86_400_001);
        const refreshed = await run.service('1234139');
        expect(refreshed.status).toBe('available');
        expect(refreshed.listings[0].checkedAt).not.toBe(first.listings[0].checkedAt);
        expect(run.fetcher).toHaveBeenCalledTimes(16);
    });
    it('uses the existing server Admin cache across a cold start without fetching', async () => {
        const { service } = setup();
        const first = await service('1234139');
        const fetcher = vi.fn();
        const db = { doc: vi.fn(() => ({ get: async () => ({ data: () => ({ ...first, checkedAt: now.toISOString(), eligible: true }) }) })) };
        expect(await createInterestService({ db, fetcher, clock: () => now })('1234139')).toEqual(first);
        expect(fetcher).not.toHaveBeenCalled();
    });
    it('retains the last valid count and timestamp on failure, with five-day backoff and a ten-day expiry', async () => {
        const run = setup();
        const first = await run.service('1234139');
        run.advance(FIVE_DAYS + 1); run.fail();
        const stale = await run.service('1234139');
        expect(stale).toMatchObject({ status: 'stale', listings: first.listings });
        const requests = run.fetcher.mock.calls.length;
        await run.service('1234139');
        expect(run.fetcher).toHaveBeenCalledTimes(requests);
        run.advance(FIVE_DAYS);
        expect(await run.service('1234139')).toEqual({ status: 'unavailable', listings: [] });
    });
    it('removes previously valid counts on release day, even from a fresh restored cache', async () => {
        const { service } = setup();
        const first = await service('1234139');
        const release = new Date('2026-10-15T08:00:00Z');
        const db = { doc: () => ({ get: async () => ({ data: () => ({ ...first, checkedAt: release.toISOString() }) }) }) };
        expect((await createInterestService({ db, clock: () => release })('1234139')).listings).toEqual([]);
    });
    it('does not fetch BookMyShow for an already released film', async () => {
        const fetcher = vi.fn(async () => new Response(JSON.stringify({ ...movie, release_date: '2026-10-01' })));
        expect(await createInterestService({ fetcher, clock: () => now })('1234139')).toEqual({ status: 'ineligible', listings: [] });
        expect(fetcher).toHaveBeenCalledTimes(1);
    });
    it('does not use an unavailable catalogue or wrong-film credits to invent counts', async () => {
        const denied = vi.fn(async (url: URL | string) => String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : page('Denied', 403));
        expect(await createInterestService({ fetcher: denied, clock: () => now })('1234139')).toEqual({ status: 'unavailable', listings: [] });
        const wrong = vi.fn(async (url: URL | string) => String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : page(String(url).includes('/explore/') ? catalogue : html.replace('Rajinikanth', 'Wrong Actor')));
        expect((await createInterestService({ fetcher: wrong, clock: () => now })('1234139')).listings).toEqual([]);
    });
    it('shows separate language-version event counts without summing them', async () => {
        const hindiUrl = sourceUrl.replace('jailer-2/ET00518674', 'rajini-the-jailer-2/ET00429213');
        const both = catalogue + `<a href="${hindiUrl}"><img alt="Rajini: The Jailer 2"></a>`;
        const hindi = html.replace('<h1>Jailer 2</h1>', '<h1>Rajini: The Jailer 2</h1>').replace('206K+', '145K+');
        const fetcher = vi.fn(async (url: URL | string) => String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : page(String(url).includes('/explore/') ? both : String(url).includes('ET00429213') ? hindi : html));
        const result = await createInterestService({ fetcher, clock: () => now })('1234139');
        expect(result.listings.map(item => item.publishedCount)).toEqual(['206K+', '145K+']);
    });
    it('retains a recent language listing when only that version temporarily fails', async () => {
        const hindiUrl = sourceUrl.replace('jailer-2/ET00518674', 'rajini-the-jailer-2/ET00429213');
        const both = catalogue + `<a href="${hindiUrl}"><img alt="Rajini: The Jailer 2"></a>`;
        let clock = +now, failHindi = false;
        const hindi = html.replace('<h1>Jailer 2</h1>', '<h1>Rajini: The Jailer 2</h1>').replace('206K+', '145K+');
        const fetcher = vi.fn(async (url: URL | string) => String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : String(url).includes('/explore/') ? page(both) : String(url).includes('ET00429213') ? failHindi ? page('Denied', 403) : page(hindi) : page(html));
        const service = createInterestService({ fetcher, clock: () => new Date(clock) });
        await service('1234139');
        clock += FIVE_DAYS + 1; failHindi = true;
        const second = await service('1234139');
        expect(second.status).toBe('stale');
        expect(second.listings.map(item => item.publishedCount)).toEqual(['206K+', '145K+']);
        expect(second.listings[1].checkedAt).toBe(now.toISOString());
        expect(second.listings[0].checkedAt).not.toBe(now.toISOString());
    });
});

describe('public interest API validation', () => {
    function response() { return { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() }; }
    it.each(['-1', 'not-a-movie', '123?url=https://evil.com', '1234567890'])('rejects an invalid movie ID %s', async movie => {
        const res = response(); await handler({ method: 'GET', query: { movie } }, res);
        expect(res.status).toHaveBeenCalledWith(400);
    });
    it('rejects writes to a read-only endpoint', async () => {
        const res = response(); await handler({ method: 'POST', query: { movie: '1234139' } }, res);
        expect(res.status).toHaveBeenCalledWith(405);
        expect(res.setHeader).toHaveBeenCalledWith('Allow', 'GET');
    });
});
