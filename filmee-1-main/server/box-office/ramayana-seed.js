import {RAMAYANA_INR_ID,RAMAYANA_MOVIE_URL} from '../../utils/ramayanaAdvance.js';
// Identity checked against both Sacnilk pages on 19 October. No financial seed.
export const ramayanaIndia={source:{id:RAMAYANA_INR_ID,sourceName:'Sacnilk',sourceMovieId:'9986',canonicalUrl:RAMAYANA_MOVIE_URL,advanceOnly:true,verifiedTitle:'Ramayana Part 1',filmeeTitle:'Ramayana: Rise of a Legend',releaseYear:2026,releaseDate:'2026-11-05',filmeeMovieId:'656908',tmdbId:656908,posterPath:'/gOWnXaBxqT6k2y40hKfYU6c0Ym.jpg',availableLanguages:['Hindi','Tamil','Telugu','Kannada','Malayalam'],lastSuccessfulFetch:'',lastDetailSuccessfulFetch:null,sourceUpdatedAt:null},records:[],lastCheckedAt:'',stale:false,storage:'not-published'};
export function withRamayanaSeed(catalog,language){
 return language==='Hindi' && !catalog.movies.some(movie=>movie.source.id===RAMAYANA_INR_ID || movie.source.canonicalUrl===RAMAYANA_MOVIE_URL)
  ? {...catalog,movies:[...catalog.movies,structuredClone(ramayanaIndia)]}:catalog;
}
