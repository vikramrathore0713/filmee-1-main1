export async function matchMovie(source) {
 const key=process.env.TMDB_KEY || process.env.TMDB_API_KEY;
 if(!key) return {filmeeMovieId:null,tmdbId:null,posterPath:null};
 const url=new URL('https://api.themoviedb.org/3/search/movie'); url.searchParams.set('api_key',key);url.searchParams.set('query','Drishyam: The Conclusion');url.searchParams.set('year',String(source.releaseYear));
 const response=await fetch(url,{signal:AbortSignal.timeout(8000)});if(!response.ok) throw new Error('TMDB match unavailable');
 const {results}=await response.json();
 const matches=(results || []).filter(r=>r.title==='Drishyam: The Conclusion' && r.release_date===source.releaseDate && /Vijay Salgaonkar/i.test(r.overview || ''));
 if(matches.length!==1) return {filmeeMovieId:null,tmdbId:null,posterPath:null};
 const r=matches[0];return {filmeeMovieId:String(r.id),tmdbId:r.id,posterPath:r.poster_path || null};
}
