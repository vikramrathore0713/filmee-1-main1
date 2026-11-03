import {providerFetcher} from './provider.js';
import {confirmInterestIncrease} from './count-verification.js';
import {writeInterestRecord} from './cache-store.js';
import {failureInfo,nextBackoff} from '../collection/runtime.js';
import { CATALOGUE_URLS, INTEREST_LANGUAGES, discoverListings, fetchPublicPage, parseListing, possibleListing } from './source.js';
import { INTEREST_MAX_AGE_MS, upcomingInterestWindow, interestRefreshBoundary, nextInterestRefresh,bookMyShowMovieUrl,publishedInterestCount } from '../../utils/bookMyShow.js';
import { LookupError, stageError } from './errors.js';
import {saveBmsObservation} from './tracker-history.js';

const LOOKUP_VERSION = 8;
const FREE_SOURCE_METHOD='free-basic-v2';
const repairedFailures=new Set(['source_http_403','extractor_credentials_missing','source_authorization_missing']);
const CATALOGUE_VERSION = 7;
const IDENTITY_REJECTIONS = new Set(['source_title_mismatch', 'source_release_mismatch', 'source_release_not_eligible', 'source_credits_unverified']);

const fresh = (record, now, duration) => record && Number.isFinite(Date.parse(record.checkedAt)) && now - Date.parse(record.checkedAt) < duration;

// A source failure keeps the last successful observation and backs off. This
// cache also survives serverless cold starts when the existing Admin store exists.
export function createInterestService({ db = null, fetcher = fetch, clock = () => new Date(), reportFailure = () => {} } = {}) {
    fetcher=providerFetcher(db,fetcher,clock);
    const memory = new Map();
    const pending = new Map();
    async function read(key) {
        if (!db && memory.has(key)) return memory.get(key);
        if (db) { try { const data = (await db.doc(`bookmyshow_interest_cache/${key}`).get()).data(); if (data) { memory.set(key, data); return data; } } catch { throw new LookupError('server_cache_read_failed'); } }
        return null;
    }
    async function save(key, value) {
        if(db){try{value=await writeInterestRecord(db,key,value,clock);}catch(error){if(error instanceof LookupError)throw error;throw new LookupError('server_cache_write_failed');}}
        if (memory.size >= 400) memory.delete(memory.keys().next().value);
        memory.set(key,value);
        return value;
    }
    async function cached(key, load, retryFailure = false, forceReload = false) {
        const now = +clock();
        const previous = await read(key);
        // Older records cannot postpone the next shared twice-daily refresh.
        // Reverify movie identity after matching changes without re-rendering
        // the already warmed regional catalogues.
        const version = key.startsWith('catalogue-source-') ? CATALOGUE_VERSION : LOOKUP_VERSION;
        const compatible = previous?.lookupVersion === version;
        const current = Date.parse(previous?.checkedAt) >= +interestRefreshBoundary(new Date(now));
        const freeMethod=process.env.BMS_SOURCE_PROVIDER!=='direct';
        const knownDateRepair=previous?.reason==='source_release_mismatch' && previous.movie?.id===key.slice(6) && previous.listings?.some(row=>row.releaseDate && bookMyShowMovieUrl(row.sourceUrl));
        const countRepair=previous?.failed && previous.reason==='source_count_abnormal_increase' && previous.countVerificationVersion!==1;
        const repair=countRepair || freeMethod && previous?.failed && previous.sourceMethod!==FREE_SOURCE_METHOD && (repairedFailures.has(previous.reason)||knownDateRepair);
        if(!repair && compatible && previous?.failed && previous.retryAfter>now && !failureInfo({reason:previous.reason}).retryable)return previous;
        if (!repair && !forceReload && compatible && !(retryFailure && previous?.failed) && (current || previous?.retryAfter > now)) return previous;
        if (pending.has(key)) return pending.get(key);
        const request = (async () => {
            try { return await save(key, { ...await load(previous), checkedAt: clock().toISOString(), retryAfter: 0, lookupVersion: version,countVerificationVersion:1,...(freeMethod?{sourceMethod:FREE_SOURCE_METHOD}:{}) }); }
            catch (error) {
                const reason = stageError(error, 'lookup').reason;
                reportFailure(reason);
                return await save(key, { ...previous, checkedAt: previous?.checkedAt || '', retryAfter: now+nextBackoff(failureInfo(error),(previous?.failureCount||0)+1), lastAttemptAt:clock().toISOString(),failureCount:(previous?.failureCount||0)+1, failed: true, reason, lookupVersion: version,countVerificationVersion:1,...(freeMethod?{sourceMethod:FREE_SOURCE_METHOD}:{}) });
            }
        })();
        pending.set(key, request);
        try { return await request; } finally { pending.delete(key); }
    }
    async function source(index, signal, retryFailure = false) {
        const {city,url}=CATALOGUE_URLS[index];
        return cached(`catalogue-source-${index}`,async()=>({listings:discoverListings(await fetchPublicPage(url,signal,fetcher),city),failed:false}),retryFailure);
    }
    async function catalogue(signal) {
        // Each source has its own persistent daily record. The scheduled job
        // prewarms them in separate invocations before scanning movie metadata.
        const pages=await Promise.allSettled(CATALOGUE_URLS.map((_,index)=>source(index,signal)));
        const valid=pages.flatMap(page=>page.status==='fulfilled' && fresh(page.value,+clock(),INTEREST_MAX_AGE_MS)?page.value.listings || []:[]);
        if(!valid.length)throw new LookupError(pages.find(page=>page.status==='rejected')?.reason?.reason || pages.find(page=>page.status==='fulfilled' && page.value.reason)?.value.reason || 'source_catalogue_unavailable');
        const sources=pages.map((page,index)=>{
            const record=page.status==='fulfilled'?page.value:null;
            const usable=fresh(record,+clock(),INTEREST_MAX_AGE_MS);
            const reason=page.status==='rejected'?stageError(page.reason,'source').reason:record.failed?record.reason:!usable?'source_data_expired':null;
            return {url:CATALOGUE_URLS[index].url,count:usable?record.listings?.length || 0:0,...(record?.checkedAt?{checkedAt:record.checkedAt}:{}),...(reason?{reason}:{})};
        });
        return Object.assign([...new Map(valid.map(listing=>[listing.eventId,listing])).values()],{sources});
    }
    async function getInterests(movieId, {retryFailure = false,readOnly=false} = {}) {
        const key = (process.env.TMDB_KEY || process.env.TMDB_API_KEY || '').trim();
        if (!key && !readOnly) return { status: 'unavailable', listings: [], reason: 'server_tmdb_missing' };
        let record;
        try { record = readOnly ? await read(`movie-${movieId}`) : await cached(`movie-${movieId}`, async previous => {
            const signal = AbortSignal.timeout(55_000);
            const url = new URL(`https://api.themoviedb.org/3/movie/${movieId}`);
            url.searchParams.set('api_key', key);
            url.searchParams.set('append_to_response', 'credits,release_dates,alternative_titles');
            let movie;
            try {
                const response = await fetcher(url, { signal });
                if (!response.ok) throw new LookupError(`tmdb_http_${response.status}`);
                movie = await response.json();
            } catch (error) { throw stageError(error, 'tmdb'); }
            if (String(movie.id) !== String(movieId)) throw new LookupError('tmdb_identity_mismatch');
            const metadata={id:String(movie.id),title:movie.title,releaseDate:movie.release_date || null,posterPath:movie.poster_path || null,updatedAt:clock().toISOString()};
            if (!INTEREST_LANGUAGES.has(movie.original_language) || !upcomingInterestWindow(movie.release_date, clock())) return { movie:metadata,listings: [], eligible: false, failed: false };
            const candidates = (await catalogue(signal)).filter(listing => possibleListing(listing, movie));
            // Never guess between an unbounded set of similarly named films.
            if (candidates.length > 6) throw new LookupError('source_listings_ambiguous');
            const pages = await Promise.allSettled(candidates.map(async listing => {
                const readListing=async address=>parseListing(await fetchPublicPage(address,signal,fetcher),address,movie,clock().toISOString(),clock());
                return confirmInterestIncrease(await readListing(listing.sourceUrl),previous?.listings?.find(row=>row.eventId===listing.eventId),readListing);
            }));
            const listings = pages.filter(page => page.status === 'fulfilled').map(page => page.value);
            if (candidates.length && !listings.length) throw pages.find(page => page.status === 'rejected')?.reason || new LookupError('source_listing_unverified');
            // A catalogue title is only a hint. A different film (for example
            // Valmiki Ramayana) is excluded, not a failed refresh of Ramayana.
            // Actual fetch/count failures still preserve a recent observation.
            const delayed = pages.filter(page => page.status === 'rejected' && !IDENTITY_REJECTIONS.has(stageError(page.reason, 'source').reason));
            const missing = new Set(candidates.filter((_, index) => pages[index].status === 'rejected' && !IDENTITY_REJECTIONS.has(stageError(pages[index].reason, 'source').reason)).map(listing => listing.eventId));
            const retained = (previous?.listings || []).filter(listing => missing.has(listing.eventId) && fresh(listing, +clock(), INTEREST_MAX_AGE_MS) && upcomingInterestWindow(listing.releaseDate, clock()));
            return { movie:metadata,listings: [...listings, ...retained], eligible: true, failed: missing.size > 0 || !candidates.length, reason: !candidates.length ? 'source_movie_not_listed' : missing.size ? stageError(delayed[0].reason, 'source').reason : null };
        },retryFailure); } catch (error) {
            const reason = stageError(error, 'lookup').reason;
            reportFailure(reason);
            return { status: 'unavailable', listings: [], reason };
        }
        record ||= {listings:[],reason:'source_observation_unavailable'};
        const listings = fresh(record, +clock(), INTEREST_MAX_AGE_MS) ? (record.listings || []).filter(listing => fresh(listing, +clock(), INTEREST_MAX_AGE_MS) && upcomingInterestWindow(listing.releaseDate, clock())) : [];
        const status = listings.length ? record.failed || listings.some(listing=>Date.parse(listing.checkedAt)<+interestRefreshBoundary(clock())) ? 'stale' : 'available' : record.eligible === false ? 'ineligible' : 'unavailable';
        return { status, listings, ...(status === 'unavailable' || status === 'stale' ? { reason: record.reason || 'source_data_expired' } : {}) };
    }
    // Scheduled discovery shares the public lookup's cache and failure backoff.
    getInterests.catalogue = () => catalogue(AbortSignal.timeout(55_000));
    getInterests.refreshSource = async index => {
        if(!Number.isInteger(index) || index<0 || index>=CATALOGUE_URLS.length)throw new LookupError('source_index_invalid');
        const record=await source(index,AbortSignal.timeout(55_000),true);
        if(record.failed || !fresh(record,+clock(),INTEREST_MAX_AGE_MS))throw new LookupError(record.reason || 'source_catalogue_unavailable');
        return {status:'available',source:index,url:CATALOGUE_URLS[index].url,count:record.listings.length,checkedAt:record.checkedAt};
    };
    // The scheduled tracker reuses this extractor, identity verification and
    // movie cache. One invocation per event stays within the serverless limit.
    getInterests.refreshTrackedMovie = async (movieId,eventId,sourceUrl,{force=false}={}) => {
        const previous=await read(`movie-${movieId}`);
        const current=previous?.lookupVersion===LOOKUP_VERSION && !previous.failed && Date.parse(previous.checkedAt)>=+interestRefreshBoundary(clock());
        if(!force && current && previous.listings?.some(row=>row.eventId===eventId && Date.parse(row.checkedAt)>=+interestRefreshBoundary(clock())))return {status:'available',movie:movieId};
        const record=await cached(`movie-${movieId}`,async old=>{
            const key=(process.env.TMDB_KEY || process.env.TMDB_API_KEY || '').trim();if(!key)throw new LookupError('server_tmdb_missing');
            const signal=AbortSignal.timeout(55_000),url=new URL(`https://api.themoviedb.org/3/movie/${movieId}`);url.searchParams.set('api_key',key);url.searchParams.set('append_to_response','credits,release_dates,alternative_titles');
            const response=await fetcher(url,{signal});if(!response.ok)throw new LookupError(`tmdb_http_${response.status}`);const movie=await response.json();
            if(String(movie.id)!==String(movieId))throw new LookupError('tmdb_identity_mismatch');
            const address=old?.listings?.find(row=>row.eventId===eventId)?.sourceUrl || sourceUrl;
            if(!bookMyShowMovieUrl(address) || address.split('/').pop()!==eventId)throw new LookupError('source_listing_unverified');
            const readListing=async address=>parseListing(await fetchPublicPage(address,signal,fetcher),address,movie,clock().toISOString(),clock(),{allowUndated:true,verifiedEventId:eventId,previousVerifiedReleaseDate:old?.movie?.id===String(movie.id)?old.listings?.find(row=>row.eventId===eventId)?.releaseDate:null});
            const listing=await confirmInterestIncrease(await readListing(address),old?.listings?.find(row=>row.eventId===eventId),readListing);
            return {movie:{id:String(movie.id),title:movie.title,releaseDate:movie.release_date || null,posterPath:movie.poster_path || null,updatedAt:clock().toISOString()},listings:[listing,...(old?.listings || []).filter(row=>row.eventId!==eventId)],eligible:true,failed:false};
        },true,true);
        return {status:record.failed?'stale':'available',movie:movieId,...(record.failed?{reason:record.reason,retryAfter:Math.max(0,Math.ceil((record.retryAfter-+clock())/1000))}:{})};
    };
    return getInterests;
}
