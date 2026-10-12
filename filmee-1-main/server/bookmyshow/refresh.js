import {interestWindowDates,upcomingInterestWindow,nextInterestRefresh} from '../../utils/bookMyShow.js';
import {INTEREST_LANGUAGES,possibleListing} from './source.js';
import {LookupError,stageError} from './errors.js';

/** Discover eligible theatrical films even if nobody has opened their page. */
export function createRefreshService({getInterests,fetcher=fetch,clock=()=>new Date()}={}) {
    return async function discoverPage(page=1) {
        const key=(process.env.TMDB_KEY || process.env.TMDB_API_KEY || '').trim();
        if(!key)throw new LookupError('server_tmdb_missing');
        // Fail before scanning TMDB if the source rejects scheduled access.
        const listings=await getInterests.catalogue();
        const window=interestWindowDates(clock());
        const url=new URL('https://api.themoviedb.org/3/discover/movie');
        // Match Popular's worldwide discovery instead of requiring an India
        // theatrical-date record, which is missing for many upcoming titles.
        // Public BMS presence and detail verification decide Indian availability.
        const parameters={api_key:key,page:String(page),
            'primary_release_date.gte':window.start,'primary_release_date.lte':window.end,with_original_language:[...INTEREST_LANGUAGES].join('|'),sort_by:'primary_release_date.asc',include_adult:'false',include_video:'false'};
        for(const [name,value] of Object.entries(parameters))url.searchParams.set(name,value);
        let body;
        try{
            const response=await fetcher(url,{signal:AbortSignal.timeout(10_000)});
            if(!response.ok)throw new LookupError(`tmdb_http_${response.status}`);
            body=await response.json();
        }catch(error){throw stageError(error,'tmdb');}
        if(body.page!==page || !Array.isArray(body.results) || body.results.length>20 || !Number.isInteger(body.total_pages) || body.total_pages<0 || body.total_pages>500)throw new LookupError('tmdb_discovery_invalid');
        const movies=[...new Set(body.results.filter(movie=>/^[1-9]\d{0,8}$/.test(String(movie.id)) && INTEREST_LANGUAGES.has(movie.original_language) && upcomingInterestWindow(movie.release_date,clock()) && listings.some(listing=>possibleListing(listing,movie))).map(movie=>String(movie.id)))];
        return {page,totalPages:body.total_pages,movies,window,catalogueSize:listings.length,sources:listings.sources || [],nextRefreshAt:nextInterestRefresh(clock()).toISOString()};
    };
}
