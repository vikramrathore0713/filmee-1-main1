import {matchMovie} from './match.js';
export function createArtworkReader(matcher=matchMovie){
 const cache=new Map();
 return async source=>{
  if(source.posterPath)return {posterPath:source.posterPath,tmdbId:source.tmdbId,filmeeMovieId:source.filmeeMovieId};
  const key=JSON.stringify([source.id,source.verifiedTitle,source.releaseDate,source.identityEvidence]);
  const saved=cache.get(key);if(saved && saved.expires>Date.now())return saved.promise;
  if(cache.size>=200)cache.delete(cache.keys().next().value);
  const entry={expires:Date.now()+5*60_000,promise:null};
  entry.promise=matcher(source,AbortSignal.timeout(10000)).then(result=>{if(result?.posterPath)entry.expires=Date.now()+24*60*60_000;return result?.posterPath ? {posterPath:result.posterPath,tmdbId:result.tmdbId,filmeeMovieId:result.filmeeMovieId} : {posterPath:null};}).catch(()=>({posterPath:null}));
  cache.set(key,entry);return entry.promise;
 };
}
export const readArtwork=createArtworkReader();
