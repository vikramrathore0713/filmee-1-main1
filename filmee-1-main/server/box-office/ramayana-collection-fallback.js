import snapshot from './ramayana-collections-snapshot.json' with {type:'json'};
import {isRamayanaIndia} from '../../utils/ramayanaAdvance.js';
import {boxOfficeToday} from '../../utils/boxOfficeRelease.js';
import {hasPublishedCollections} from '../../utils/boxOfficeCatalogView.js';

/** A source-verified release observation, never an invented collection or a
 * successful live check. Keep its capture clock and explicitly mark it saved. */
export function withVerifiedRamayanaCollections(movie,now=Date.now()){
 if(!isRamayanaIndia(movie) || movie.source.releaseDate!==snapshot.source.releaseDate || movie.source.canonicalUrl!==snapshot.source.canonicalUrl
    || movie.source.releaseDate>boxOfficeToday(new Date(now)) || Date.parse(snapshot.source.lastSuccessfulFetch)>now)return movie;
 if(hasPublishedCollections(movie)){
  const primary=movie.source.sourceName==='Sacnilk' || movie.source.collectionSourceUrl===movie.source.canonicalUrl;
  const revision=Date.parse(movie.source.collectionsUpdatedAt || movie.source.sourceUpdatedAt || movie.source.lastSuccessfulFetch);
  if(primary || revision>=Date.parse(snapshot.source.collectionsUpdatedAt))return movie;
 }
 return {...movie,...snapshot,source:{...movie.source,...snapshot.source},records:[...movie.records.filter(row=>row.metric==='advance_booking_gross'),...snapshot.records],stale:true,storage:'verified-snapshot'};
}
