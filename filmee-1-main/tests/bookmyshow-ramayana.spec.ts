import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInterestService } from '../server/bookmyshow/service.js';
import { parseListing } from '../server/bookmyshow/source.js';
import { renderedCatalogueFetch } from './helpers/bookmyshow';

const now = new Date('2026-10-12T12:00:00Z');
const url = 'https://in.bookmyshow.com/movies/bengaluru/ramayana/ET00451914';
const otherUrl = 'https://in.bookmyshow.com/movies/bengaluru/valmiki-ramayana/ET00493199';
const html = readFileSync(new URL('./fixtures/bookmyshow/ramayana-captured.html', import.meta.url), 'utf8');
// Independently published TMDB identity fields captured on the same date.
const movie = {
    id: 656908, title: 'Ramayana', original_title: 'Ramayana', original_language: 'hi', release_date: '2026-11-05',
    credits: { crew: [{ name: 'Nitesh Tiwari', job: 'Director' }], cast: [{ name: 'Ranbir Kapoor' }, { name: 'Sai Pallavi' }, { name: 'Yash' }] },
};
const catalogue = [{ eventId: 'ET00451914', title: 'Ramayana', sourceUrl: url }, { eventId: 'ET00493199', title: 'Valmiki Ramayana', sourceUrl: otherUrl }];
const page = (value: string) => new Response(value, { headers: { 'Content-Type': 'text/html' } });
const otherHtml = html.replace('Ramayana</h1>', 'Valmiki Ramayana</h1>').replace('5 Nov, 2026', '6 Nov, 2026').replaceAll('156K+', '11.9K+');

beforeEach(() => vi.stubEnv('TMDB_API_KEY', 'test-key'));
afterEach(() => vi.unstubAllEnvs());

describe('Ramayana verified interests', () => {
    it('reads the captured published count and rejects an unrelated release', () => {
        expect(parseListing(html, url, movie, now.toISOString(), now)).toMatchObject({ publishedCount: '156K+', releaseDate: '2026-11-05', languages: ['Hindi', 'Tamil'] });
        expect(() => parseListing(otherHtml, otherUrl, movie, now.toISOString(), now)).toThrow('source_release_mismatch');
    });
    it('reverifies a cached date mismatch while retaining warmed catalogues, then serves the verified film across cold starts', async () => {
        const saved = new Map<string, any>([['bookmyshow_interest_cache/movie-656908', {
            checkedAt: now.toISOString(), lookupVersion: 7, failed: true, reason: 'source_release_mismatch', listings: [], retryAfter: +now + 86_400_000,
        }]]);
        for (let index = 0; index < 14; index++) saved.set(`bookmyshow_interest_cache/catalogue-source-${index}`, { checkedAt: now.toISOString(), lookupVersion: 7, failed: false, listings: catalogue });
        const db = { doc: (key: string) => ({ get: async () => ({ data: () => saved.get(key) }), set: async (value: any) => { saved.set(key, value); } }) };
        const fetcher = vi.fn(renderedCatalogueFetch(async (input: URL | string) => String(input).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : page(String(input).includes('ET00493199') ? otherHtml : html)));
        const result = await createInterestService({ db, fetcher, clock: () => now })('656908');
        expect(result).toMatchObject({ status: 'available', listings: [{ eventId: 'ET00451914', publishedCount: '156K+' }] });
        expect(result.listings).toHaveLength(1);
        expect(fetcher).toHaveBeenCalledTimes(3); // metadata and two candidates; no catalogue rendering
        expect(saved.get('bookmyshow_interest_cache/movie-656908')).toMatchObject({ lookupVersion: 8, failed: false, retryAfter: 0 });
        const noFetch = vi.fn();
        expect(await createInterestService({ db, fetcher: noFetch, clock: () => now })('656908')).toEqual(result);
        expect(noFetch).not.toHaveBeenCalled();
    });
    it('keeps an unrelated candidate unavailable when no verified Ramayana event exists', async () => {
        const fetcher = vi.fn(renderedCatalogueFetch(async (input: URL | string) => String(input).includes('themoviedb.org') ? new Response(JSON.stringify(movie)) : page(String(input).includes('/explore/') ? `<a href="${otherUrl}"><img alt="Valmiki Ramayana"></a>` : otherHtml)));
        expect(await createInterestService({ fetcher, clock: () => now })('656908')).toEqual({ status: 'unavailable', listings: [], reason: 'source_release_mismatch' });
    });
});
