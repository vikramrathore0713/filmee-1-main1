/** Release transitions follow the film market's calendar, including before UTC midnight. */
export const boxOfficeToday=(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const title=value=>String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function sameBoxOfficeRelease(a,b){
 if(!a.releaseDate || a.releaseDate!==b.releaseDate || a.releaseYear!==b.releaseYear || !title(a.verifiedTitle) || title(a.verifiedTitle)!==title(b.verifiedTitle))return false;
 const left=a.tmdbId || a.filmeeMovieId,right=b.tmdbId || b.filmeeMovieId;
 if(left && right && String(left)!==String(right))return false;
 return !(a.sourceMovieId && b.sourceMovieId && String(a.sourceMovieId)!==String(b.sourceMovieId));
}
function collectionIdentity(movie,today){
 const s=movie.source;
 if(!s.releaseDate || s.releaseDate>today || !s.sourceMovieId || s.advanceOnly)return null;
 try{const url=new URL(s.canonicalUrl);return url.origin==='https://www.sacnilk.com' && /^\/movie\/[^/]+$/.test(url.pathname) && !url.search && !url.hash ? JSON.stringify([s.sourceMovieId,url.href,s.releaseDate]):null;}catch{return null;}
}
export function mergeBoxOfficeRecords(rows,movieId){
 const records=new Map();
 for(const row of rows){const key=JSON.stringify([row.metric,row.scope,row.language,row.collectionDate || row.reportingPeriod,row.territory,row.currency]);const previous=records.get(key);
  if(!previous || (Date.parse(row.importedAt)||0)>=(Date.parse(previous.importedAt)||0))records.set(key,{...row,movieId});
 }
 return [...records.values()];
}
function absorb(collection,alias){
 const sameTracker=!collection.source.advanceBookingUrl || collection.source.advanceBookingUrl===alias.source.advanceBookingUrl;
 const rows=alias.records.filter(row=>row.metric==='advance_booking_gross' ? sameTracker : row.sourceUrl===collection.source.canonicalUrl);
 const source={...alias.source,...collection.source,aliasIds:[...new Set([...(collection.source.aliasIds || []),alias.source.id,...(alias.source.aliasIds || [])])].filter(id=>id!==collection.source.id),availableLanguages:[...new Set([...(collection.source.availableLanguages || []),...(alias.source.availableLanguages || [])])]};
 const result={...collection,source,records:mergeBoxOfficeRecords([...rows,...collection.records],source.id)};
 if(sameTracker)for(const key of ['advanceHeadline','advanceReport','advanceDayReports'])if(!result[key] && alias[key])result[key]=alias[key];
 return result;
}
/** One released film per verified financial identity; aliases retain old public links. */
export function coalesceReleasedMovies(movies,today=boxOfficeToday()){
 const groups=new Map();
 for(const movie of movies){const key=collectionIdentity(movie,today);if(!key)continue;const group=groups.get(key)||[];group.push(movie);groups.set(key,group);}
 const canonical=new Map(),absorbed=new Set();
 for(const group of groups.values()){
  const primary=group.find(movie=>!movie.source.id.includes('-advance-')) || group[0];let merged=primary;
  for(const other of group)if(other!==primary && sameBoxOfficeRelease(primary.source,other.source)){merged=absorb(merged,other);absorbed.add(other);}
  canonical.set(primary,merged);
 }
 for(const movie of movies){
  if(movie.advanceReport?.kingDays || canonical.has(movie) || absorbed.has(movie) || !movie.source.advanceBookingUrl || !movie.source.releaseDate || movie.source.releaseDate>today)continue;
  const matches=[...canonical.keys()].filter(other=>sameBoxOfficeRelease(movie.source,other.source));
  // A shared title is insufficient when multiple source identities claim the release.
  if(matches.length!==1)continue;
  const primary=matches[0];canonical.set(primary,absorb(canonical.get(primary),movie));absorbed.add(movie);
 }
 return movies.filter(movie=>!absorbed.has(movie)).map(movie=>canonical.get(movie) || movie);
}
