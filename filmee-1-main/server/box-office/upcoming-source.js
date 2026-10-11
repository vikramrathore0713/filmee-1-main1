import {load} from 'cheerio';
import seed from './upcoming-snapshot.json' with {type:'json'};
import {advanceMetadata,parseAdvance} from './advance.js';
import {fetchLanguageCatalog,YEAR} from './catalog-source.js';
import {fetchPage} from './sacnilk.js';
import {matchMovie} from './match.js';

export const ADVANCE_LISTING_URL='https://www.sacnilk.com/advance-booking-live';
export const upcomingMovies=seed.movies;
export function advanceUrl(value) {
 try {const url=new URL(value,ADVANCE_LISTING_URL);return url.origin==='https://www.sacnilk.com' && /^\/livetracker\/[A-Za-z0-9_%.-]+_Advance-Booking-Live$/.test(url.pathname) && !url.search && !url.hash ? url.href : null;}catch{return null;}
}
export function discoverUpcoming(html) {
 const $=load(html);const urls=new Set();
 $('a[href]').each((_,link)=>{
  const url=advanceUrl($(link).attr('href'));if(!url)return;
  const caption=$(link).closest('li,article').text().replace(/\s+/g,' ');
  if(/Releases(?!\s+today)|days?\s+(?:to|before)\s+release/i.test(caption) && !/Day\s+\d+\s+in cinemas/i.test(caption))urls.add(url);
 });
 return [...urls];
}
export function withUpcomingSeed(catalog,language) {
 if(!catalog?.movies)return catalog;
 const additions=upcomingMovies.filter(movie=>movie.source.availableLanguages.includes(language) && !catalog.movies.some(old=>old.source.id===movie.source.id || old.source.advanceBookingUrl===movie.source.advanceBookingUrl));
 return additions.length ? {...catalog,movies:[...catalog.movies,...additions]} : catalog;
}
export function parseUpcomingMovie(html,url,at,expected=null) {
 if(!advanceUrl(url))throw new Error('Invalid advance source URL');
 const film=advanceMetadata(html);
 if(!film.releaseDate.startsWith(`${YEAR}-`))throw new Error('Advance source release year not verified');
 if(expected && (film.name!==expected.verifiedTitle || film.releaseDate!==expected.releaseDate))throw new Error('Advance source movie identity changed');
 const id=expected?.id || `sacnilk-advance-${new URL(url).pathname.split('/').pop().replace(/_Advance-Booking-Live$/,'')}`;
 const source={...expected,id,sourceName:'Sacnilk',sourceMovieId:expected?.sourceMovieId || null,canonicalUrl:expected?.canonicalUrl || url,advanceBookingUrl:url,advanceOnly:expected?.advanceOnly ?? true,verifiedTitle:film.name,releaseDate:film.releaseDate,releaseYear:YEAR,availableLanguages:film.availableLanguages,filmeeMovieId:expected?.filmeeMovieId || null,tmdbId:expected?.tmdbId || null,posterPath:expected?.posterPath || null,lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at,sourceUpdatedAt:film.sourceUpdatedAt};
 return {source,records:parseAdvance(html,url,at,source),lastCheckedAt:at,history:[],advanceUnavailable:false};
}

export async function fetchUpcomingMovies(language,known=[],fetcher=fetch) {
 const deadline=AbortSignal.timeout(25000);
 const today=new Date().toISOString().slice(0,10);const recent=new Date(Date.now()-30*86400000).toISOString().slice(0,10);
 const registered=[...known,...upcomingMovies].filter(movie=>movie.source.advanceBookingUrl && movie.source.availableLanguages?.includes(language) && (movie.source.releaseDate>=today || movie.source.advanceOnly && movie.source.releaseDate>=recent));
 const urls=new Set(registered.map(movie=>advanceUrl(movie.source.advanceBookingUrl)).filter(Boolean));
 let discoveryFailed=false;
 try {for(const url of discoverUpcoming(await fetchPage(ADVANCE_LISTING_URL,fetcher,deadline)))urls.add(url);}catch{discoveryFailed=true;}
 // Bounded source reads keep the existing hourly job inside its execution budget.
 const movies=await Promise.all([...urls].slice(0,12).map(async url=>{
  const previous=registered.find(movie=>movie.source.advanceBookingUrl===url);
  try {
   const movie=parseUpcomingMovie(await fetchPage(url,fetcher,deadline),url,new Date().toISOString(),previous?.source);
   if(!movie.source.availableLanguages.includes(language))return null;
   if(!previous && movie.source.releaseDate<=new Date().toISOString().slice(0,10))return null;
   if(!movie.source.tmdbId && !deadline.aborted){try{Object.assign(movie.source,await matchMovie(movie.source,deadline,fetcher));}catch{/* Keep the verified source identity if artwork matching is unavailable. */}}
   return movie;
  }catch{return previous ? {...previous,advanceUnavailable:true} : null;}
 }));
 return {movies:movies.filter(Boolean),discoveryFailed};
}

export function combineTrackedCatalog(catalog,advance,known=[]) {
 const movies=[...catalog.movies];
 for(const booking of advance.movies){
  const matches=movies.filter(movie=>movie.source.verifiedTitle===booking.source.verifiedTitle && movie.source.releaseYear===booking.source.releaseYear && (!movie.source.releaseDate || movie.source.releaseDate===booking.source.releaseDate));
  if(matches.length!==1){movies.push(booking);continue;}
  const listed=matches[0];const old=[...known,...upcomingMovies].find(movie=>movie.source.advanceBookingUrl===booking.source.advanceBookingUrl);
  const id=old?.source.id || listed.source.id;
  // Keep a pre-release entry's route and booking identities when collection totals arrive.
  const source={...booking.source,...listed.source,id,releaseDate:booking.source.releaseDate,advanceBookingUrl:booking.source.advanceBookingUrl,advanceOnly:false,advanceRecordId:old?.source.advanceRecordId || old?.source.sourceMovieId || old?.source.id || listed.source.sourceMovieId || listed.source.id,availableLanguages:[...new Set([...listed.source.availableLanguages,...booking.source.availableLanguages])],filmeeMovieId:listed.source.filmeeMovieId || booking.source.filmeeMovieId,tmdbId:listed.source.tmdbId || booking.source.tmdbId,posterPath:listed.source.posterPath || booking.source.posterPath,lastDetailSuccessfulFetch:booking.source.lastDetailSuccessfulFetch};
  const records=[...listed.records.map(record=>({...record,movieId:id})),...booking.records.map(record=>({...record,movieId:id,id:['sacnilk',source.advanceRecordId,record.collectionDate,'India',record.language,'advance_booking_gross','daily'].join('|')}))];
  movies[movies.indexOf(listed)]={...listed,source,records,advanceUnavailable:!!booking.advanceUnavailable};
 }
 return {...catalog,movies,advanceDiscoveryFailed:advance.discoveryFailed};
}
export async function fetchTrackedCatalog(language,known=[],fetcher=fetch) {
 const [catalog,advance]=await Promise.all([fetchLanguageCatalog(language,fetcher),fetchUpcomingMovies(language,known,fetcher)]);
 return combineTrackedCatalog(catalog,advance,known);
}
