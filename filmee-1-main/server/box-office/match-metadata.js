import {MATCH_VERSION} from './match.js';
const fields=['filmeeMovieId','tmdbId','posterPath','filmeeTitle','matchVersion','matchCheckedAt','matchEvidence','identityEvidence'];
export function upgradedSource(current,verified){
 if(!verified?.tmdbId || ![2,MATCH_VERSION].includes(verified.matchVersion) || current.id!==verified.id || current.canonicalUrl!==verified.canonicalUrl || current.releaseYear!==verified.releaseYear)return current;
 if(current.matchVersion>verified.matchVersion)return current;
 if(current.matchVersion===verified.matchVersion && current.matchCheckedAt>=verified.matchCheckedAt)return current;
 const next={...current};for(const key of fields)if(verified[key]!==undefined)next[key]=verified[key];
 if(!next.releaseDate && verified.releaseDate)next.releaseDate=verified.releaseDate;
 return next;
}
export function upgradeCatalogMatches(current,seed){
 const verified=new Map((seed?.movies||[]).map(m=>[m.source.id,m.source]));let changed=false;
 const movies=(current.movies||[]).map(movie=>{const source=upgradedSource(movie.source,verified.get(movie.source.id));if(source!==movie.source)changed=true;return source===movie.source?movie:{...movie,source};});
 return changed ? {...current,movies} : current;
}
