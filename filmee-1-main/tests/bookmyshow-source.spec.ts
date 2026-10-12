import { describe, expect, it } from 'vitest';
import { discoverListings, parseListing, possibleListing } from '../server/bookmyshow/source.js';
import { bookMyShowMovieUrl, interestCountLabel, upcomingInterestWindow } from '../utils/bookMyShow.js';

import { now, sourceUrl, movie, html } from './helpers/bookmyshow';

describe('BookMyShow source verification', () => {
    it('uses a rolling six calendar months with India midnight and clamped month ends', () => {
        expect(upcomingInterestWindow('2026-10-11', now)).toBe(false);
        expect(upcomingInterestWindow('2026-10-12', now)).toBe(true);
        expect(upcomingInterestWindow('2027-04-11', now)).toBe(true);
        expect(upcomingInterestWindow('2027-04-12', now)).toBe(false);
        expect(upcomingInterestWindow('2027-02-29', now)).toBe(false);
        const end = new Date('2026-08-31T10:00:00Z');
        expect(upcomingInterestWindow('2027-02-28', end)).toBe(true);
        expect(upcomingInterestWindow('2027-03-01', end)).toBe(false);
        expect(upcomingInterestWindow('2026-10-12', new Date('2026-10-11T19:00:00Z'))).toBe(false);
    });
    it('accepts only public movie source links without arbitrary hosts or parameters', () => {
        expect(bookMyShowMovieUrl(sourceUrl)).toBe(sourceUrl);
        for (const invalid of ['https://evil.com/movies/mumbai/jailer-2/ET00518674', sourceUrl + '?secret=x', sourceUrl.replace('https:', 'http:'), sourceUrl.replace('in.bookmyshow.com', 'in.bookmyshow.com.evil.com')]) expect(bookMyShowMovieUrl(invalid)).toBeNull();
    });
    it('preserves published rounded counts without inventing precision', () => {
        for (const valid of ['206K+', '1.2M+', '1000+', '4,68,000', '0']) expect(interestCountLabel(valid)).toBe(valid);
        for (const invalid of ['-1', 'NaN', '20 likes', 'K+', '1e6', '1.002M+']) expect(interestCountLabel(invalid)).toBeNull();
    });
    it('deduplicates event IDs across region URLs and ignores non-movie links', () => {
        const catalogue = `<a href="${sourceUrl}"><img alt="Jailer 2">186K+ Likes</a><a href="${sourceUrl.replace('mumbai', 'chennai')}">Jailer 2</a><a href="https://evil.com/movies/mumbai/jailer-2/ET00518674">Wrong</a>`;
        expect(discoverListings(catalogue, 'mumbai')).toHaveLength(1);
        expect(() => discoverListings('<h1>Access denied</h1>', 'mumbai')).toThrow();
    });
    it('includes later catalogue entries beyond the old 150-card limit',()=>{
        const catalogue=Array.from({length:700},(_,index)=>`<a href="https://in.bookmyshow.com/movies/mumbai/movie-${index}/ET${10000000+index}"><img alt="Movie ${index}"></a>`).join('');
        const listings=discoverListings(catalogue,'mumbai');
        expect(listings).toHaveLength(700);expect(listings.at(-1)?.title).toBe('Movie 699');
        expect(()=>discoverListings(catalogue+Array.from({length:301},(_,index)=>`<a href="https://in.bookmyshow.com/movies/mumbai/extra-${index}/ET${20000000+index}">Extra</a>`).join(''),'mumbai')).toThrow('source_catalogue_too_large');
    });
    it('discovers the film slug when a card has no meaningful poster alt text', () => {
        for (const image of ['', '<img src="poster.jpg">', '<img alt="   " src="poster.jpg">']) {
            const [listing] = discoverListings(`<a href="${sourceUrl}">${image}<span>Jailer 2</span></a>`, 'mumbai');
            expect(listing.title).toBe('jailer 2');
            expect(possibleListing(listing, movie)).toBe(true);
        }
    });
    it('uses the slug for generic poster text without accepting a wrong detail-page title', () => {
        const [listing] = discoverListings(`<a href="${sourceUrl}"><img alt="Image"></a>`, 'mumbai');
        expect(possibleListing(listing, movie)).toBe(true);
        expect(() => parseListing(html.replace('<h1>Jailer 2</h1>', '<h1>Another Film</h1>'), sourceUrl, movie, now.toISOString(), now)).toThrow();
    });
    it('requires matching film identity and uses the detail count, with header languages only', () => {
        expect(parseListing(html, sourceUrl, movie, now.toISOString(), now)).toMatchObject({ eventId: 'ET00518674', publishedCount: '206K+', releaseDate: '2026-10-15', languages: ['Tamil', 'Telugu'] });
    });
    it.each([
        ['wrong film', html.replace('<h1>Jailer 2</h1>', '<h1>Jailer 3</h1>')],
        ['wrong date', html.replace('15 Oct', '16 Oct')],
        ['missing director', html.replace('Nelson Dilipkumar', 'Other Director')],
        ['wrong cast', html.replace('Vidya Balan', 'Other Actor')],
        ['no count', html.replace('206K+', 'Unknown')],
        ['duplicate count', html.replace('<h1>', '<div>145K+ are interested</div><h1>')],
    ])('rejects %s without substituting a fake zero', (_name, changed) => {
        expect(() => parseListing(changed, sourceUrl, movie, now.toISOString(), now)).toThrow();
    });
    it('excludes released films even if stale source markup still says releasing', () => {
        expect(() => parseListing(html, sourceUrl, movie, now.toISOString(), new Date('2026-10-15T10:00:00Z'))).toThrow();
    });
});
