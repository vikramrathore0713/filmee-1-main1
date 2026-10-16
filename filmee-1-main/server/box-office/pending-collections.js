import {awaitingCollections,collectionRecord} from '../../utils/boxOfficeCatalogView.js';
import {sameBoxOfficeRelease} from '../../utils/boxOfficeRelease.js';
/** Fixed EST 10 AM / 10 PM, checked by the first hourly import after each slot. */
export function pendingCollectionSlot(now=Date.now()){
 const halfDay=12*60*60_000,offset=3*60*60_000;
 return new Date(Math.floor((now-offset)/halfDay)*halfDay+offset).toISOString();
}
export function deferPendingCollections(previous,incoming){
 const pending=(previous.movies || []).filter(movie=>awaitingCollections(movie));
 return {...incoming,movies:incoming.movies.map(movie=>{
  const old=pending.find(item=>item.source.id===movie.source.id || movie.source.aliasIds?.includes(item.source.id) || sameBoxOfficeRelease(item.source,movie.source));
  if(!old)return movie;
  // Ongoing booking observations keep their hourly cadence; unpublished
  // collection observations wait for the next pending slot or explicit refresh.
  return {...movie,records:[...movie.records.filter(row=>!collectionRecord(row)),...old.records.filter(collectionRecord)]};
 })};
}
