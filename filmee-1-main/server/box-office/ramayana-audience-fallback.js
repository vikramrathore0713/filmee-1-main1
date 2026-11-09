import snapshot from './ramayana-audience-snapshot.json' with {type:'json'};
import {isRamayanaIndia} from '../../utils/ramayanaAdvance.js';
// Verified dated reports fill access outages, never replace newer live reports
// or alter financial rows, source freshness, or refresh success.
export function withVerifiedRamayanaAudience(movie,now=Date.now()){
 if(!isRamayanaIndia(movie)||movie.source.canonicalUrl!==snapshot.canonicalUrl||movie.source.releaseDate!==snapshot.releaseDate||Date.parse(snapshot.capturedAt)>now||movie.source.advanceOnly)return movie;
 const insights=[...(movie.collectionInsights||[])];
 for(const saved of snapshot.insights){
  const index=insights.findIndex(i=>i.date===saved.date&&i.language===saved.language);
  if(index<0)insights.push(saved);
  else if(Date.parse(saved.financialUpdatedAt)>Date.parse(insights[index].financialUpdatedAt))insights[index]=saved;
 }
 return {...movie,collectionInsights:insights};
}
