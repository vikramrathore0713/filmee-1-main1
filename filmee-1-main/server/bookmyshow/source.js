import { load } from 'cheerio';
import { bookMyShowMovieUrl, interestCountLabel, upcomingInterestWindow } from '../../utils/bookMyShow.js';

export const CITIES = ['mumbai', 'chennai', 'hyderabad', 'bengaluru', 'kochi', 'kolkata'];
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
        const title = $(anchor).find('img[alt]').first().attr('alt') || sourceUrl.split('/')[4].replaceAll('-', ' ');
        if (!listings.has(eventId)) listings.set(eventId, { eventId, sourceUrl, title, label });
    });
    if (!listings.size) throw new Error('BookMyShow catalogue has no public movie links');
    return [...listings.values()].slice(0, 150);
}

export function possibleListing(listing, movie) {
    const title = normalizeTitle(listing.title);
    const names = [movie.title, movie.original_title, ...(movie.alternative_titles?.titles || []).map(item => item.title)].map(normalizeTitle).filter(Boolean);
    return names.some(name => title === name || name.length >= 8 && title.endsWith(` ${name}`));
}

export function parseListing(html, sourceUrl, movie, checkedAt, now = new Date()) {
    if (!bookMyShowMovieUrl(sourceUrl)) throw new Error('Invalid BookMyShow movie URL');
    const $ = load(html);
    const title = clean($('h1').first().text());
    if (!title || !possibleListing({ title }, movie)) throw new Error('BookMyShow film title does not match');
    $('script, style, svg, header, nav, footer').remove();
    $('br').replaceWith(' ');
    $('div, p, section, h1, h2, h3, h4, a, span').append(' ');
    const text = clean($('body').text() || $.root().text());
    const header = text.split(/About the movie/i)[0];
    const date = header.match(/Releasing on\s+(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})/i);
    const month = date && MONTHS.indexOf(date[2].slice(0, 3).toLowerCase());
    const releaseDate = date && month >= 0 ? `${date[3]}-${String(month + 1).padStart(2, '0')}-${date[1].padStart(2, '0')}` : null;
    if (!upcomingInterestWindow(releaseDate, now)) throw new Error('BookMyShow film is not an upcoming six-month release');
    const indiaDates = (movie.release_dates?.results || []).filter(item => item.iso_3166_1 === 'IN').flatMap(item => item.release_dates || []).map(item => item.release_date?.slice(0, 10));
    if (![movie.release_date, ...indiaDates].includes(releaseDate)) throw new Error('BookMyShow release date does not match this film');
    const names = normalizeTitle(text);
    const director = (movie.credits?.crew || []).filter(person => person.job === 'Director').some(person => names.includes(normalizeTitle(person.name)));
    const sharedCast = (movie.credits?.cast || []).slice(0, 10).filter(person => names.includes(normalizeTitle(person.name))).length;
    // Title plus date plus independently shared credits avoids same-name remakes.
    if (!director || sharedCast < 2) throw new Error('BookMyShow film credits do not corroborate this film');
    const counts = [...header.matchAll(/([\d,]+(?:\.\d{1,2})?[KM]?\+?)\s+are interested\b/g)];
    const publishedCount = counts.length === 1 ? interestCountLabel(counts[0][1]) : null;
    if (!publishedCount) throw new Error('BookMyShow public interest count unavailable');
    const languages = [...new Set($('a[href]').toArray().filter(anchor => /\/(?:explore\/)?movies-[a-z]+-/.test($(anchor).attr('href') || '')).map(anchor => clean($(anchor).text())).filter(label => /^(Hindi|Tamil|Telugu|Kannada|Malayalam|English|Marathi|Bengali|Gujarati|Punjabi|Odia|Bhojpuri|Assamese)$/i.test(label) && new RegExp(`\\b${label}\\b`, 'i').test(header)))];
    // A listing's count belongs to that event, even when several languages share it.
    return { eventId: sourceUrl.split('/').pop(), title, sourceUrl, publishedCount, releaseDate, languages, checkedAt };
}

export async function fetchPublicPage(url, signal, fetcher = fetch) {
    const response = await fetcher(url, { signal, redirect: 'error', headers: { Accept: 'text/html', 'User-Agent': 'FILMEE/1.0 (+https://filmeeweb.com)' } });
    if (!response.ok) throw new Error(`BookMyShow HTTP ${response.status}`);
    if (!(response.headers.get('content-type') || '').includes('text/html')) throw new Error('BookMyShow did not return a public HTML page');
    const html = await response.text();
    if (html.length > 3_000_000) throw new Error('BookMyShow page too large');
    return html;
}
