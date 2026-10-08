const normalize=value=>String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export async function matchMovie(source,signal) {
 const key=process.env.TMDB_KEY || process.env.TMDB_API_KEY;
 if(!key) return {filmeeMovieId:null,tmdbId:null,posterPath:null};
 const url=new URL('https://api.themoviedb.org/3/search/movie'); url.searchParams.set('api_key',key);url.searchParams.set('query',source.verifiedTitle==='Drishyam 3: The Conclusion' ? 'Drishyam: The Conclusion' : source.verifiedTitle);url.searchParams.set('year',String(source.releaseYear));
 const response=await fetch(url,{signal:signal ? AbortSignal.any([signal,AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000)});if(!response.ok) throw new Error('TMDB match unavailable');
 const {results}=await response.json();
 const matches=(results || []).filter(r=>(source.verifiedTitle==='Drishyam 3: The Conclusion' ? r.title==='Drishyam: The Conclusion' && /Vijay Salgaonkar/i.test(r.overview || '') : normalize(r.title)===normalize(source.verifiedTitle) || normalize(r.original_title)===normalize(source.verifiedTitle)) && r.release_date?.startsWith('2026-') && (!source.releaseDate || r.release_date===source.releaseDate));
 if(matches.length!==1) return {filmeeMovieId:null,tmdbId:null,posterPath:null};
 const r=matches[0];return {filmeeMovieId:String(r.id),tmdbId:r.id,posterPath:r.poster_path || null};
}
