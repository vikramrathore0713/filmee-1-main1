import { INTEREST_MAX_AGE_MS, bookMyShowMovieUrl, interestCountLabel, upcomingInterestWindow, nextInterestRefresh, interestRefreshBoundary } from '../utils/bookMyShow.js';
import {readLocalStorage,writeLocalStorage} from '../utils/browserStorage';

export interface BookMyShowListing {
    eventId: string;
    title: string;
    sourceUrl: string;
    publishedCount: string;
    releaseDate: string;
    languages: string[];
    checkedAt: string;
}
export interface BookMyShowInterests {
    status: 'available' | 'stale' | 'unavailable' | 'ineligible';
    listings: BookMyShowListing[];
}

const cache = new Map<string, { expires: number; data: BookMyShowInterests }>();
export const BMS_MANUAL_REFRESH_KEY='filmee:bms-manual-refresh';let manualRevision='';
export function bmsMovieCountsRefreshed(completedAt:string){
 if(!Number.isFinite(Date.parse(completedAt)))return;
 manualRevision=completedAt;cache.clear();writeLocalStorage(BMS_MANUAL_REFRESH_KEY,completedAt);window.dispatchEvent(new Event('filmee:bms-counts-refreshed'));
}
export function validateInterests(body: unknown, now = new Date()): BookMyShowInterests {
    const payload = body as Partial<BookMyShowInterests> | null;
    const seen = new Set<string>();
    const listings = (Array.isArray(payload?.listings) ? payload.listings : []).filter(item => {
        if (!item || typeof item !== 'object') return false;
        const source = bookMyShowMovieUrl(item.sourceUrl);
        const age = +now - Date.parse(item.checkedAt);
        if (!source || source.split('/').pop() !== item.eventId || seen.has(item.eventId)
            || !interestCountLabel(item.publishedCount) || !upcomingInterestWindow(item.releaseDate, now)
            || !Number.isFinite(age) || age < -300_000 || age >= INTEREST_MAX_AGE_MS
            || typeof item.title !== 'string' || !item.title.trim() || item.title.length > 200
            || !Array.isArray(item.languages) || item.languages.length > 20
            || item.languages.some(language => typeof language !== 'string' || !/^[A-Za-z ]{1,32}$/.test(language))) return false;
        seen.add(item.eventId);
        return true;
    }).slice(0, 6);
    return { status: listings.length ? payload?.status === 'stale' || listings.some(listing=>Date.parse(listing.checkedAt)<+interestRefreshBoundary(now)) ? 'stale' : 'available' : payload?.status === 'ineligible' ? 'ineligible' : 'unavailable', listings };
}

export async function getBookMyShowInterests(movieId: string, signal: AbortSignal): Promise<BookMyShowInterests> {
    const latest=readLocalStorage(BMS_MANUAL_REFRESH_KEY) || '';
    if(latest!==manualRevision){manualRevision=latest;cache.clear();}
    const previous = cache.get(movieId);
    if (previous && previous.expires > Date.now()) return validateInterests(previous.data);
    const revision=Number.isFinite(Date.parse(manualRevision))?`&refreshVersion=${encodeURIComponent(manualRevision)}`:'';
    const requestRevision=manualRevision;
    const response = await fetch(`/api/bookmyshow-interests?movie=${encodeURIComponent(movieId)}${revision}`, { signal });
    if (!response.ok) throw new Error('BookMyShow interests unavailable');
    const data = validateInterests(await response.json());
    if (cache.size >= 100) cache.delete(cache.keys().next().value);
    if(requestRevision===(readLocalStorage(BMS_MANUAL_REFRESH_KEY) || ''))cache.set(movieId, { expires: Math.min(+nextInterestRefresh(), Date.now() + (data.status === 'available' ? 300_000 : 60_000)), data });
    return data;
}
