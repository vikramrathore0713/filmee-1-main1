import {bookMyShowMovieUrl, publishedInterestCount, INTEREST_MAX_AGE_MS} from '../../utils/bookMyShow.js';
import {upcomingMovie} from '../../utils/predict.js';

// Keep challenge identities stable across catalogue refreshes. Event IDs are
// verified official listings. Dates and titles come from the movie cache.
const events=Object.freeze({ET00439706:'1003596',ET00384768:'1235057',ET00451914:'656908',ET00452121:'881903',ET00452351:'1475768',ET00455480:'1145110',ET00311251:'645708',ET00471138:'920708',ET00118953:'1214368'});

// Undated films can fall outside the scheduled cinema catalogue. Refresh
// only their identity and release metadata, without updating cinema counts.
const metadataCache=new Map();
async function movieMetadata(movieId, record, now, fetcher) {
    const saved=record?.movie;
    const age=+now-Date.parse(saved?.updatedAt);
    if(saved?.id===movieId && age>=-300000 && age<INTEREST_MAX_AGE_MS)return saved;
    const key=process.env.TMDB_KEY || process.env.TMDB_API_KEY;
    if(!key)return null;
    const cached=metadataCache.get(movieId);
    if(cached?.expires>+now)return cached.work;
    const work=(async()=>{
        try {
            const url=new URL('https://api.themoviedb.org/3/movie/'+movieId);
            url.searchParams.set('api_key',key);
            const response=await fetcher(url,{signal:AbortSignal.timeout(5000)});
            if(!response.ok)return null;
            const movie=await response.json();
            if(String(movie.id)!==movieId || typeof movie.title!=='string' || typeof movie.release_date!=='string')return null;
            return {id:movieId,title:movie.title,posterPath:movie.poster_path,releaseDate:movie.release_date || null,updatedAt:now.toISOString()};
        } catch {return null;}
    })();
    const entry={work,expires:+now+60000};
    metadataCache.set(movieId,entry);
    if(await work)entry.expires=+now+3600000;
    return work;
}

export async function readPredictionCatalogue(db, now=new Date(), fetcher=fetch) {
    const rows=await Promise.all(Object.entries(events).map(async ([eventId,movieId])=>{
        const record=(await db.doc('bookmyshow_interest_cache/movie-'+movieId).get()).data();
        const meta=await movieMetadata(movieId,record,now,fetcher);
        if(meta?.id!==movieId || !meta.title?.trim() || !upcomingMovie({...meta,upcoming:true},3650,now))return null;
        const listing=record?.listings?.find(row=>row.eventId===eventId && bookMyShowMovieUrl(row.sourceUrl)
            && row.sourceUrl.endsWith('/'+eventId) && +now-Date.parse(row.checkedAt)<INTEREST_MAX_AGE_MS
            && Date.parse(row.checkedAt)<=+now+300000);
        return {movieId,eventId,title:meta.title,releaseDate:meta.releaseDate,posterPath:meta.posterPath || null,
            upcoming:true,totalInterested:listing?publishedInterestCount(listing.publishedCount):null,observedAt:meta.updatedAt};
    }));
    const movies=rows.filter(Boolean);
    if(!movies.length)return null;
    const sourceUpdatedAt=new Date(Math.max(...movies.map(row=>Date.parse(row.observedAt)))).toISOString();
    return {movies,sourceUpdatedAt,status:movies.some(row=>+now-Date.parse(row.observedAt)>30*3600000)?'stale':'available'};
}
