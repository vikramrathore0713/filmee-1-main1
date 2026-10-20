import { load } from 'cheerio';
import { bookMyShowMovieUrl, interestCountLabel, upcomingInterestWindow } from '../../utils/bookMyShow.js';
import { LookupError, stageError } from './errors.js';
import {extractPublicPage} from './extraction.js';

export const CITIES = ['mumbai', 'chennai', 'hyderabad', 'bengaluru', 'kochi', 'kolkata', 'chandigarh'];
export const INTEREST_LANGUAGES = new Set(['hi','ta','te','kn','ml','en','pa']);
// Booking may open before the release date, moving a film out of "upcoming".
// Its detail page still decides whether it is an eligible future release.
export const CATALOGUE_URLS = CITIES.flatMap(city => [
    { city, url: `https://in.bookmyshow.com/explore/upcoming-movies-${city}` },
    { city, url: `https://in.bookmyshow.com/explore/movies-${city}` },
]);
export const normalizeTitle = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const clean = value => value.replace(/\s+/g, ' ').trim();
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function discoverListings(html, city) {
    if (!CITIES.includes(city)) throw new Error('Unsupported catalogue city');
    const $ = load(html);
    const listings = new Map();
    $('a[href]').each((_, anchor) => {
        let sourceUrl;
        try { sourceUrl = bookMyShowMovieUrl(new URL($(anchor).attr('href'), 'https://in.bookmyshow.com').href); } catch { return; }
        if (!sourceUrl) return;
        const eventId = sourceUrl.split('/').pop();
        const label = clean($(anchor).text());
        // Counts in catalogue cards are discovery hints, never the displayed count.
        const title = $(anchor).find('img[alt]').first().attr('alt')?.trim() || new URL(sourceUrl).pathname.split('/').at(-2).replaceAll('-', ' ');
        if (!listings.has(eventId)) listings.set(eventId, { eventId, sourceUrl, title, label });
    });
    if (!listings.size) throw new LookupError('source_catalogue_layout_unrecognized');
    if(listings.size>1000)throw new LookupError('source_catalogue_too_large');
    return [...listings.values()];
}

export function possibleListing(listing, movie) {
    const titles = [listing.title];
    // Some posters use generic alt text. A validated URL slug remains a
    // discovery hint; parseListing independently verifies the real page h1.
    if (bookMyShowMovieUrl(listing.sourceUrl)) titles.push(new URL(listing.sourceUrl).pathname.split('/').at(-2).replaceAll('-', ' '));
    const names = [movie.title, movie.original_title, ...(movie.alternative_titles?.titles || []).map(item => item.title)].map(normalizeTitle).filter(Boolean);
    return titles.map(normalizeTitle).some(title => names.some(name => title === name || name.length >= 8 && title.endsWith(` ${name}`)));
}

export function parseListing(html, sourceUrl, movie, checkedAt, now = new Date(), {allowUndated=false,verifiedEventId=null,previousVerifiedReleaseDate=null} = {}) {
    if (!bookMyShowMovieUrl(sourceUrl)) throw new Error('Invalid BookMyShow movie URL');
    const $ = load(html);
    const title = clean($('h1').first().text());
    const verified=sourceUrl.split('/').pop()===verifiedEventId && /^ET\d{8}$/.test(verifiedEventId || '');
    // A verified TBA event can carry an editorial subtitle on BMS. Its base
    // title still has to match, followed by independent director/cast checks.
    const subtitle=allowUndated && verified && !movie.release_date && title.includes(':') && possibleListing({title:title.split(':')[0]},movie);
    if (!title || !possibleListing({ title }, movie) && !subtitle) throw new LookupError('source_title_mismatch');
    $('script, style, svg, header, nav, footer').remove();
    $('br').replaceWith(' ');
    $('div, p, section, h1, h2, h3, h4, a, span').append(' ');
    const text = clean($('body').text() || $.root().text());
    const header = text.split(/About the movie/i)[0];
    const date = header.match(/Releasing on\s+(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})/i);
    const month = date && MONTHS.indexOf(date[2].slice(0, 3).toLowerCase());
    const releaseDate = date && month >= 0 ? `${date[3]}-${String(month + 1).padStart(2, '0')}-${date[1].padStart(2, '0')}` : null;
    // Filmee may still have TBA while BMS publishes a future date. Retain
    // Filmee's TBA metadata; the independent BMS date must not be released.
    const undated=allowUndated && !movie.release_date && verified && (!date || upcomingInterestWindow(releaseDate,now));
    if (!undated && !upcomingInterestWindow(releaseDate, now)) throw new LookupError('source_release_not_eligible');
    const indiaDates = (movie.release_dates?.results || []).filter(item => item.iso_3166_1 === 'IN').flatMap(item => item.release_dates || []).map(item => item.release_date?.slice(0, 10));
    // A metadata edit must not invalidate an unchanged, previously verified BMS
    // event/date. New discoveries and changed BMS dates still require a match.
    const establishedDate=verified && releaseDate && releaseDate===previousVerifiedReleaseDate;
    if (!undated && !establishedDate && ![movie.release_date, ...indiaDates].includes(releaseDate)) throw new LookupError('source_release_mismatch');
    const names = normalizeTitle(text);
    const director = (movie.credits?.crew || []).filter(person => person.job === 'Director').some(person => names.includes(normalizeTitle(person.name)));
    const sharedCast = (movie.credits?.cast || []).slice(0, 10).filter(person => names.includes(normalizeTitle(person.name))).length;
    // Title plus date plus independently shared credits avoids same-name remakes.
    if (!director || sharedCast < 2) throw new LookupError('source_credits_unverified');
    const counts = [...header.matchAll(/([\d,]+(?:\.\d{1,2})?[KM]?\+?)\s+are interested\b/g)];
    const publishedCount = counts.length === 1 ? interestCountLabel(counts[0][1]) : null;
    if (!publishedCount) throw new LookupError('source_count_unrecognized');
    const languages = [...new Set($('a[href]').toArray().filter(anchor => /\/(?:explore\/)?(?:movies-[a-z]+-|[a-z]+-movies-)/.test($(anchor).attr('href') || '')).map(anchor => clean($(anchor).text())).filter(label => /^(Hindi|Tamil|Telugu|Kannada|Malayalam|English|Punjabi)$/i.test(label) && new RegExp(`\\b${label}\\b`, 'i').test(header)))];
    // A listing's count belongs to that event, even when several languages share it.
    return { eventId: sourceUrl.split('/').pop(), title, sourceUrl, publishedCount, releaseDate, languages, checkedAt };
}

export async function fetchPublicPage(url, signal, fetcher = fetch) {
    try {
        // A successful catalogue response can be an empty or first-page SSR
        // shell. Always render/scroll catalogues rather than cache that subset.
        if(process.env.BMS_SOURCE_PROVIDER!=='direct')return await extractPublicPage(url,signal,fetcher);
        if(new URL(url).pathname.startsWith('/explore/'))throw new LookupError('source_dynamic_catalogue_unsupported');
        const response = await fetcher(url, { signal, redirect: 'error', headers: { Accept: 'text/html', 'User-Agent': 'FILMEE/1.0 (+https://filmeeweb.com)' } });
        // A denial is terminal for this attempt, never a trigger to try another route.
        if(response.status===403 || response.status===429)throw new LookupError(`source_http_${response.status}`);
        if (!response.ok) throw new LookupError(`source_http_${response.status}`);
        if (!(response.headers.get('content-type') || '').includes('text/html')) throw new LookupError('source_response_not_html');
        const html = await response.text();
        if (html.length > 3_000_000) throw new LookupError('source_response_too_large');
        return html;
    } catch (error) { throw stageError(error, 'source'); }
}
