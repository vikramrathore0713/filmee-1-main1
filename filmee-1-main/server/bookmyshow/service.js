import { CITIES, discoverListings, fetchPublicPage, parseListing, possibleListing } from './source.js';
import { INTEREST_REFRESH_MS, INTEREST_MAX_AGE_MS, upcomingInterestWindow } from '../../utils/bookMyShow.js';

const fresh = (record, now, duration) => record && Number.isFinite(Date.parse(record.checkedAt)) && now - Date.parse(record.checkedAt) < duration;

// A source failure keeps the last successful observation and backs off. This
// cache also survives serverless cold starts when the existing Admin store exists.
export function createInterestService({ db = null, fetcher = fetch, clock = () => new Date() } = {}) {
    const memory = new Map();
    const pending = new Map();
    async function read(key) {
        if (memory.has(key)) return memory.get(key);
        if (db) { try { const data = (await db.doc(`bookmyshow_interest_cache/${key}`).get()).data(); if (data) { memory.set(key, data); return data; } } catch {} }
        return null;
    }
    async function save(key, value) {
        if (memory.size >= 400) memory.delete(memory.keys().next().value);
        memory.set(key, value);
        if (db) { try { await db.doc(`bookmyshow_interest_cache/${key}`).set(value); } catch {} }
        return value;
    }
    async function cached(key, duration, load) {
        const now = +clock();
        const previous = await read(key);
        if (fresh(previous, now, duration) || previous?.retryAfter > now) return previous;
        if (pending.has(key)) return pending.get(key);
        const request = (async () => {
            try { return await save(key, { ...await load(previous), checkedAt: clock().toISOString(), retryAfter: 0 }); }
            catch { return await save(key, { ...previous, checkedAt: previous?.checkedAt || '', retryAfter: now + INTEREST_REFRESH_MS, failed: true }); }
        })();
        pending.set(key, request);
        try { return await request; } finally { pending.delete(key); }
    }
    async function catalogue(signal) {
        const result = await cached('catalogue', INTEREST_REFRESH_MS, async () => {
            const pages = await Promise.allSettled(CITIES.map(async city => discoverListings(await fetchPublicPage(`https://in.bookmyshow.com/explore/upcoming-movies-${city}`, signal, fetcher), city)));
            const valid = pages.filter(page => page.status === 'fulfilled').flatMap(page => page.value);
            if (!valid.length) throw new Error('Public catalogues unavailable');
            return { listings: [...new Map(valid.map(listing => [listing.eventId, listing])).values()], failed: false };
        });
        if (!fresh(result, +clock(), INTEREST_MAX_AGE_MS) || !result.listings?.length) throw new Error('Public movie catalogue unavailable');
        return result.listings;
    }
    return async function getInterests(movieId) {
        const key = process.env.TMDB_KEY || process.env.TMDB_API_KEY;
        if (!key) return { status: 'unavailable', listings: [] };
        const record = await cached(`movie-${movieId}`, INTEREST_REFRESH_MS, async previous => {
            const signal = AbortSignal.timeout(25_000);
            const url = new URL(`https://api.themoviedb.org/3/movie/${movieId}`);
            url.searchParams.set('api_key', key);
            url.searchParams.set('append_to_response', 'credits,release_dates,alternative_titles');
            const response = await fetcher(url, { signal });
            if (!response.ok) throw new Error('Film metadata unavailable');
            const movie = await response.json();
            if (String(movie.id) !== String(movieId)) throw new Error('Film metadata identity mismatch');
            if (!upcomingInterestWindow(movie.release_date, clock())) return { listings: [], eligible: false, failed: false };
            const candidates = (await catalogue(signal)).filter(listing => possibleListing(listing, movie));
            // Never guess between an unbounded set of similarly named films.
            if (candidates.length > 6) throw new Error('Ambiguous movie listings');
            const pages = await Promise.allSettled(candidates.map(async listing => parseListing(await fetchPublicPage(listing.sourceUrl, signal, fetcher), listing.sourceUrl, movie, clock().toISOString(), clock())));
            const listings = pages.filter(page => page.status === 'fulfilled').map(page => page.value);
            if (candidates.length && !listings.length) throw new Error('Film listings could not be verified');
            const missing = new Set(candidates.filter((_, index) => pages[index].status === 'rejected').map(listing => listing.eventId));
            const retained = (previous?.listings || []).filter(listing => missing.has(listing.eventId) && fresh(listing, +clock(), INTEREST_MAX_AGE_MS) && upcomingInterestWindow(listing.releaseDate, clock()));
            return { listings: [...listings, ...retained], eligible: true, failed: missing.size > 0 };
        });
        const listings = fresh(record, +clock(), INTEREST_MAX_AGE_MS) ? (record.listings || []).filter(listing => fresh(listing, +clock(), INTEREST_MAX_AGE_MS) && upcomingInterestWindow(listing.releaseDate, clock())) : [];
        return { status: listings.length ? record.failed ? 'stale' : 'available' : record.eligible === false ? 'ineligible' : 'unavailable', listings };
    };
}
