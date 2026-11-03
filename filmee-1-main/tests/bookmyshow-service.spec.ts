import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {parseListing} from '../server/bookmyshow/source.js';
import { createInterestService } from '../server/bookmyshow/service.js';
import handler from '../api/bookmyshow-interests.js';
import { sourceUrl, movie, html, renderedCatalogueFetch } from './helpers/bookmyshow';
const now = new Date('2026-10-01T12:00:00Z');
const ONE_DAY = 86_400_000;

const page = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html' } });
const catalogue = `<a href="${sourceUrl}"><img alt="Jailer 2">186K+ Likes</a>`;
function setup() {
    let time = +now;
    let fail = false;
    const fetcher = vi.fn(renderedCatalogueFetch(async (url: URL | string) => String(url).startsWith('https://api.themoviedb.org') ? new Response(JSON.stringify(movie)) : fail ? page('Denied', 403) : page(String(url).includes('/explore/') ? catalogue : html)));
    const service = createInterestService({ fetcher, clock: () => new Date(time) });
    return { fetcher, service, advance: (ms: number) => { time += ms; }, fail: () => { fail = true; } };
}
beforeEach(() => vi.stubEnv('TMDB_API_KEY', 'test-key'));
afterEach(() => vi.unstubAllEnvs());

describe('cached public interest lookup', () => {
    it('reuses a successful movie reading for the tracker in the same refresh period',async()=>{
        const {service,fetcher}=setup();await service('1234139');const calls=fetcher.mock.calls.length;
        expect(await service.refreshTrackedMovie('1234139','ET00518674',sourceUrl)).toEqual({status:'available',movie:'1234139'});expect(fetcher).toHaveBeenCalledTimes(calls);
    });
    it('supports an explicit private recovery without changing normal twice-daily cache reuse',async()=>{
        const {service,fetcher}=setup();await service('1234139');const calls=fetcher.mock.calls.length;
        await service.refreshTrackedMovie('1234139','ET00518674',sourceUrl,{force:true});
        expect(fetcher).toHaveBeenCalledTimes(calls+2);
        await service.refreshTrackedMovie('1234139','ET00518674',sourceUrl);
        expect(fetcher).toHaveBeenCalledTimes(calls+2);
    });
    it('rechecks an old event even if a different event updated the parent movie record',async()=>{
        const saved=new Map<string,any>();
        const db={doc:(path:string)=>({get:async()=>({data:()=>saved.get(path)}),set:async(value:any)=>saved.set(path,value)})};
        saved.set('bookmyshow_interest_cache/movie-1234139',{lookupVersion:8,failed:false,checkedAt:now.toISOString(),listings:[{eventId:'ET00518674',sourceUrl,publishedCount:'100K+',checkedAt:new Date(+now-86400000).toISOString()}]});
        const fetcher=vi.fn(renderedCatalogueFetch(async(input:any)=>String(input).includes('themoviedb.org')?new Response(JSON.stringify(movie)):page(html)));
        await createInterestService({db,fetcher,clock:()=>now}).refreshTrackedMovie('1234139','ET00518674',sourceUrl);
        expect(fetcher).toHaveBeenCalledTimes(3);expect(saved.get('bookmyshow_interest_cache/movie-1234139').listings[0].publishedCount).toBe('206K+');
    });
    it('refreshes a verified TBA tracker event through the existing extractor and movie cache',async()=>{
        const saved=new Map<string,any>(),db={doc:(path:string)=>({get:async()=>({data:()=>saved.get(path)}),set:async(value:any)=>saved.set(path,value)})};
        const undated=html.replace('Releasing on 15 Oct, 2026','Release date to be announced');
        const fetcher=vi.fn(renderedCatalogueFetch(async(input:any)=>String(input).includes('themoviedb.org')?new Response(JSON.stringify({...movie,release_date:''})):page(undated)));
        const service=createInterestService({db,fetcher,clock:()=>now});expect(await service.refreshTrackedMovie('1234139','ET00518674',sourceUrl)).toEqual({status:'available',movie:'1234139'});
        expect(saved.get('bookmyshow_interest_cache/movie-1234139').listings[0]).toMatchObject({publishedCount:'206K+',releaseDate:null});expect(fetcher).toHaveBeenCalledTimes(2);
        await service.refreshTrackedMovie('1234139','ET00518674',sourceUrl);expect(fetcher).toHaveBeenCalledTimes(2);
        expect(parseListing(html.replace('<h1>Jailer 2</h1>','<h1>Jailer 2: A Story</h1>'),sourceUrl,{...movie,release_date:''},now.toISOString(),now,{allowUndated:true,verifiedEventId:'ET00518674'})).toMatchObject({publishedCount:'206K+',releaseDate:'2026-10-15'});
        expect(()=>parseListing(html.replace('<h1>Jailer 2</h1>','<h1>Jailer 3: A Story</h1>'),sourceUrl,{...movie,release_date:''},now.toISOString(),now,{allowUndated:true,verifiedEventId:'ET00518674'})).toThrow('source_title_mismatch');
        const rejected=await service.refreshTrackedMovie('1234139','ET00000000','https://evil.com/movies/mumbai/other/ET00000000');expect(rejected.status).toBe('stale');expect(fetcher.mock.calls.some(([url])=>String(url).includes('evil.com'))).toBe(false);
    });
    it('matches public film details and reads counts without changing FILMEE interest', async () => {
        const { service, fetcher } = setup();
        const result = await service('1234139');
        expect(result.status).toBe('available');
        expect(result.listings).toHaveLength(1);
        expect(result.listings[0].publishedCount).toBe('206K+');
        expect(fetcher).toHaveBeenCalledTimes(16); // metadata + two lists in seven cities + one unique event
        const allUrls = fetcher.mock.calls.map(call => String(call[0]));
        expect(allUrls.every(url => /^https:\/\/(api.themoviedb.org|in.bookmyshow.com|api.firecrawl.dev)\//.test(url))).toBe(true);
    });
    it('deduplicates rapid simultaneous requests and serves fresh data from cache', async () => {
        const { service, fetcher } = setup();
        const [first, second] = await Promise.all([service('1234139'), service('1234139')]);
        expect(first).toEqual(second);
        await service('1234139');
        expect(fetcher).toHaveBeenCalledTimes(16);
    });
    it('finds a future release after bookings move it into the bookable catalogue', async () => {
        const fetcher = vi.fn(renderedCatalogueFetch(async (url: URL | string) => {
            const address = String(url);
            if (address.includes('themoviedb.org')) return new Response(JSON.stringify(movie));
            if (address.includes('/explore/upcoming-')) return page('<h1>Upcoming movies</h1>');
            if (address.includes('/explore/movies-')) return page(`<a href="${sourceUrl}"><img src="poster.jpg"></a>`);
            return page(html);
        }));
        const result = await createInterestService({ fetcher, clock: () => now })('1234139');
        expect(result.status).toBe('available');
        expect(result.listings[0].publishedCount).toBe('206K+');
    });
    it('records every source failure instead of presenting partial catalogue coverage as complete',async()=>{
        const fetcher=vi.fn(renderedCatalogueFetch(async(url:URL|string)=>String(url).includes('upcoming-movies-mumbai')?page(catalogue):page('Denied',403)));
        const service=createInterestService({fetcher,clock:()=>now});
        const listings=await service.catalogue();
        expect(listings).toHaveLength(1);expect(listings.sources).toHaveLength(14);
        expect(listings.sources.filter((source:any)=>source.reason)).toHaveLength(13);
        expect(listings.sources[0]).toMatchObject({count:1});
        expect(listings.sources[1]).toMatchObject({count:0,reason:'extractor_http_403'});
    });
    it('migrates an old empty five-day cache once and follows the twice-daily boundary', async () => {
        const saved = new Map<string, any>([
            ['bookmyshow_interest_cache/movie-1234139', { checkedAt: now.toISOString(), listings: [], retryAfter: +now + 5 * ONE_DAY, eligible: true, failed: true }],
            ['bookmyshow_interest_cache/catalogue', { checkedAt: now.toISOString(), listings: [{ sourceUrl, eventId: 'ET00518674', title: 'mumbai' }] }],
        ]);
        const db = { doc: (path: string) => ({ get: async () => ({ data: () => saved.get(path) }), set: async (value: any) => { saved.set(path, value); } }) };
        const fetcher = vi.fn(renderedCatalogueFetch(async (url: URL | string) => String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : page(String(url).includes('/explore/') ? catalogue : html)));
        const service = createInterestService({ db, fetcher, clock: () => now });
        expect((await service('1234139')).status).toBe('available');
        expect(saved.get('bookmyshow_interest_cache/movie-1234139').lookupVersion).toBe(8);
        await service('1234139');
        expect(fetcher).toHaveBeenCalledTimes(16);
    });
    it('returns a safe configuration reason without requesting anything when the TMDB key is missing', async () => {
        vi.stubEnv('TMDB_KEY', ''); vi.stubEnv('TMDB_API_KEY', '');
        const fetcher = vi.fn();
        expect(await createInterestService({ fetcher })('1234139')).toEqual({ status: 'unavailable', listings: [], reason: 'server_tmdb_missing' });
        expect(fetcher).not.toHaveBeenCalled();
    });
    it('only requests counts for the seven requested original languages',async()=>{
        for(const language of ['bn','fr','',undefined]){
            const fetcher=vi.fn(async()=>new Response(JSON.stringify({...movie,original_language:language})));
            expect(await createInterestService({fetcher,clock:()=>now})('1234139')).toEqual({status:'ineligible',listings:[]});expect(fetcher).toHaveBeenCalledOnce();
        }
    });
    it('keeps upstream errors and URLs out of diagnostics', async () => {
        const fetcher = vi.fn(async () => { throw new Error('URL had a secret key SENSITIVE_EXAMPLE'); });
        const reportFailure = vi.fn();
        const result = await createInterestService({ fetcher, clock: () => now, reportFailure })('1234139');
        expect(result).toEqual({ status: 'unavailable', listings: [], reason: 'tmdb_request_failed' });
        expect(reportFailure).toHaveBeenCalledWith('tmdb_request_failed');
        expect(JSON.stringify(result)).not.toContain('SENSITIVE_EXAMPLE');
    });
    it('distinguishes unavailable metadata from a missing or unverified source listing', async () => {
        const invalidKey = vi.fn(async () => new Response('{}', { status: 401 }));
        expect((await createInterestService({ fetcher: invalidKey, clock: () => now })('1234139')).reason).toBe('tmdb_http_401');
        const notListed = vi.fn(renderedCatalogueFetch(async (url: URL | string) => String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : page(catalogue.replaceAll('Jailer 2', 'Other Film').replaceAll('jailer-2', 'other-film'))));
        expect((await createInterestService({ fetcher: notListed, clock: () => now })('1234139')).reason).toBe('source_movie_not_listed');
        const noCount = vi.fn(renderedCatalogueFetch(async (url: URL | string) => String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : page(String(url).includes('/explore/') ? catalogue : html.replace('206K+', 'Unknown'))));
        expect((await createInterestService({ fetcher: noCount, clock: () => now })('1234139')).reason).toBe('source_count_unrecognized');
    });
    it('does not fetch again before the twice-daily boundary and refreshes after it', async () => {
        const run = setup();
        const first = await run.service('1234139');
        run.advance(2 * 3_600_000);
        expect(await run.service('1234139')).toEqual(first);
        expect(run.fetcher).toHaveBeenCalledTimes(16);
        run.advance(8 * 3_600_000);
        const refreshed = await run.service('1234139');
        expect(refreshed.status).toBe('available');
        expect(refreshed.listings[0].checkedAt).not.toBe(first.listings[0].checkedAt);
        expect(run.fetcher).toHaveBeenCalledTimes(32);
    });
    it('uses the existing server Admin cache across a cold start without fetching', async () => {
        const { service } = setup();
        const first = await service('1234139');
        const fetcher = vi.fn();
        const db = { doc: vi.fn(() => ({ get: async () => ({ data: () => ({ ...first, checkedAt: now.toISOString(), eligible: true,lookupVersion:8 }) }) })) };
        expect(await createInterestService({ db, fetcher, clock: () => now })('1234139')).toEqual(first);
        expect(fetcher).not.toHaveBeenCalled();
    });
    it('does not fetch the source if persistent cache reads fail', async () => {
        const fetcher = vi.fn();
        const db = { doc: () => ({ get: async () => { throw new Error('Private credential details'); } }) };
        expect(await createInterestService({ db, fetcher })('1234139')).toEqual({ status: 'unavailable', listings: [], reason: 'server_cache_read_failed' });
        expect(fetcher).not.toHaveBeenCalled();
    });
    it('reports a failed persistent write without claiming the count is cached', async () => {
        const db = { doc: () => ({ get: async () => ({ data: () => undefined }), set: async () => { throw new Error('Private credential details'); } }) };
        const fetcher = vi.fn(renderedCatalogueFetch(async (url: URL | string) => String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : page(String(url).includes('/explore/') ? catalogue : html)));
        expect(await createInterestService({ db, fetcher, clock: () => now })('1234139')).toEqual({ status: 'unavailable', listings: [], reason: 'server_cache_write_failed' });
    });
    it('retains the last valid count on failure until its two-day expiry and retries at the twice-daily boundary', async () => {
        const run = setup();
        const first = await run.service('1234139');
        run.advance(ONE_DAY + 1); run.fail();
        const stale = await run.service('1234139');
        expect(stale).toMatchObject({ status: 'stale', listings: first.listings });
        const requests = run.fetcher.mock.calls.length;
        await run.service('1234139');
        expect(run.fetcher).toHaveBeenCalledTimes(requests);
        run.advance(ONE_DAY);
        expect(await run.service('1234139')).toEqual({ status: 'unavailable', listings: [], reason: 'extractor_http_403' });
    });
    it('removes previously valid counts on release day, even from a fresh restored cache', async () => {
        const { service } = setup();
        const first = await service('1234139');
        const release = new Date('2026-10-15T08:00:00Z');
        const db = { doc: () => ({ get: async () => ({ data: () => ({ ...first, checkedAt: release.toISOString(),lookupVersion:8 }) }) }) };
        expect((await createInterestService({ db, clock: () => release })('1234139')).listings).toEqual([]);
    });
    it('does not fetch BookMyShow for an already released film', async () => {
        const fetcher = vi.fn(async () => new Response(JSON.stringify({ ...movie, release_date: '2026-10-01' })));
        expect(await createInterestService({ fetcher, clock: () => now })('1234139')).toEqual({ status: 'ineligible', listings: [] });
        expect(fetcher).toHaveBeenCalledTimes(1);
    });
    it('does not use an unavailable catalogue or wrong-film credits to invent counts', async () => {
        const denied = vi.fn(renderedCatalogueFetch(async (url: URL | string) => String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : page('Denied', 403)));
        expect(await createInterestService({ fetcher: denied, clock: () => now })('1234139')).toEqual({ status: 'unavailable', listings: [], reason: 'extractor_http_403' });
        const wrong = vi.fn(renderedCatalogueFetch(async (url: URL | string) => String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : page(String(url).includes('/explore/') ? catalogue : html.replace('Rajinikanth', 'Wrong Actor'))));
        expect((await createInterestService({ fetcher: wrong, clock: () => now })('1234139')).listings).toEqual([]);
    });
    it('shows separate language-version event counts without summing them', async () => {
        const hindiUrl = sourceUrl.replace('jailer-2/ET00518674', 'rajini-the-jailer-2/ET00429213');
        const both = catalogue + `<a href="${hindiUrl}"><img alt="Rajini: The Jailer 2"></a>`;
        const hindi = html.replace('<h1>Jailer 2</h1>', '<h1>Rajini: The Jailer 2</h1>').replace('206K+', '145K+');
        const fetcher = vi.fn(renderedCatalogueFetch(async (url: URL | string) => String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : page(String(url).includes('/explore/') ? both : String(url).includes('ET00429213') ? hindi : html)));
        const result = await createInterestService({ fetcher, clock: () => now })('1234139');
        expect(result.listings.map(item => item.publishedCount)).toEqual(['206K+', '145K+']);
    });
    it('retains a recent language listing when only that version temporarily fails', async () => {
        const hindiUrl = sourceUrl.replace('jailer-2/ET00518674', 'rajini-the-jailer-2/ET00429213');
        const both = catalogue + `<a href="${hindiUrl}"><img alt="Rajini: The Jailer 2"></a>`;
        let clock = +now, failHindi = false;
        const hindi = html.replace('<h1>Jailer 2</h1>', '<h1>Rajini: The Jailer 2</h1>').replace('206K+', '145K+');
        const fetcher = vi.fn(renderedCatalogueFetch(async (url: URL | string) => String(url).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : String(url).includes('/explore/') ? page(both) : String(url).includes('ET00429213') ? failHindi ? page('Denied', 403) : page(hindi) : page(html)));
        const service = createInterestService({ fetcher, clock: () => new Date(clock) });
        await service('1234139');
        clock += ONE_DAY + 1; failHindi = true;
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
    it('requires persistent caching on Vercel to keep the daily refresh across cold starts', async () => {
        vi.stubEnv('VERCEL', '1'); vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', '');
        const res = response(); await handler({ method: 'GET', query: { movie: '1234139' } }, res);
        expect(res.json).toHaveBeenCalledWith({ status: 'unavailable', listings: [], reason: 'server_persistent_cache_missing' });
        expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    });
});

it('retries the repaired free method once for an old direct-access failure and retains new denial backoff',async()=>{
 vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('BMS_SOURCE_PROVIDER','');const saved=new Map<string,any>();const path='bookmyshow_interest_cache/movie-1234139';
 saved.set(path,{lookupVersion:8,failed:true,reason:'source_http_403',checkedAt:now.toISOString(),retryAfter:+now+86400000,listings:[{eventId:'ET00518674',sourceUrl,publishedCount:'200K+',checkedAt:now.toISOString()}]});
 const db={doc:(key:string)=>({get:async()=>({data:()=>saved.get(key)}),set:async(value:any)=>saved.set(key,value)})};
 const fetcher=vi.fn(renderedCatalogueFetch(async(input:any)=>String(input).includes('themoviedb.org')?new Response(JSON.stringify(movie)):page('',403)));
 const service=createInterestService({db,fetcher,clock:()=>now});await service.refreshTrackedMovie('1234139','ET00518674',sourceUrl,{force:true});expect(fetcher).toHaveBeenCalledTimes(2);expect(saved.get(path)).toMatchObject({sourceMethod:'free-basic-v2',reason:'extractor_http_403',failed:true});
 await service.refreshTrackedMovie('1234139','ET00518674',sourceUrl,{force:true});expect(fetcher).toHaveBeenCalledTimes(2);expect(saved.get(path).listings[0].publishedCount).toBe('200K+');
});

it.each([true,false])('uses a prior verified BMS date only when bound to the same cached movie: %s',async trusted=>{
 vi.stubEnv('TMDB_API_KEY','test-key');vi.stubEnv('BMS_SOURCE_PROVIDER','');const saved=new Map<string,any>(),path='bookmyshow_interest_cache/movie-1234139';
 saved.set(path,{movie:{id:trusted?'1234139':'999',releaseDate:'2026-10-15'},lookupVersion:8,failed:true,reason:'source_release_mismatch',checkedAt:now.toISOString(),retryAfter:+now+86400000,listings:[{eventId:'ET00518674',sourceUrl,releaseDate:'2026-10-15',publishedCount:'200K+',checkedAt:now.toISOString()}]});
 const db={doc:(key:string)=>({get:async()=>({data:()=>saved.get(key)}),set:async(value:any)=>saved.set(key,value)})};
 const fetcher=vi.fn(renderedCatalogueFetch(async(input:any)=>String(input).includes('themoviedb.org')?new Response(JSON.stringify({...movie,release_date:'2026-10-13'})):page(html)));
 const result=await createInterestService({db,fetcher,clock:()=>now}).refreshTrackedMovie('1234139','ET00518674',sourceUrl,{force:true});
 expect(result.status).toBe(trusted?'available':'stale');expect(saved.get(path).listings[0].publishedCount).toBe(trusted?'206K+':'200K+');
});
