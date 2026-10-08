import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {load} from 'cheerio';
import {matchMovie,MATCH_VERSION} from '../server/box-office/match.js';
import {fetchPage} from '../server/box-office/sacnilk.js';
const path='server/box-office/catalog-snapshot.json';const snapshot=JSON.parse(readFileSync(path));
const root='/tmp/filmee-box-office-poster-matches';mkdirSync(root,{recursive:true});
const queue=Object.values(snapshot.details).filter(d=>!d.source.posterPath);let cursor=0,done=0;const errors=[];
async function worker(){while(cursor<queue.length){const movie=queue[cursor++];const cache=`${root}/${movie.source.id}-v${MATCH_VERSION}.json`;let source=movie.source;
 if(existsSync(cache))source=JSON.parse(readFileSync(cache));else{
  try{
   if(!source.identityEvidence){const html=await fetchPage(source.canonicalUrl,fetch,AbortSignal.timeout(20000));const $=load(html);const graph=$('script[type="application/ld+json"]').toArray().flatMap(el=>{try{const j=JSON.parse($(el).text());return j['@graph']||[j];}catch{return[];}});const record=graph.find(j=>j['@type']==='Movie');if(!record || $('link[rel="canonical"]').attr('href')!==source.canonicalUrl || record.name!==source.verifiedTitle || !/^2026-\d{2}-\d{2}$/.test(record.datePublished))throw new Error('Identity page verification failed');source={...source,releaseDate:source.releaseDate||record.datePublished,identityEvidence:{director:record.director?.name||null,cast:(Array.isArray(record.actor)?record.actor:record.actor?[record.actor]:[]).map(p=>p.name).filter(Boolean).slice(0,20)}};}
   const match=await matchMovie(source);if(match.tmdbId)source={...source,...match};writeFileSync(cache,JSON.stringify(source));
  }catch(e){errors.push({id:source.id,title:source.verifiedTitle,error:e.message});}
 }
 movie.source=source;if(++done%40===0)console.log(JSON.stringify({done,total:queue.length,posters:Object.values(snapshot.details).filter(d=>d.source.posterPath).length}));
}}
await Promise.all(Array.from({length:4},worker));
for(const catalog of Object.values(snapshot.catalogs))for(const movie of catalog.movies){const match=snapshot.details[movie.source.id]?.source;if(match)movie.source={...movie.source,...match,lastSuccessfulFetch:movie.source.lastSuccessfulFetch,lastDetailSuccessfulFetch:movie.source.lastDetailSuccessfulFetch};}
writeFileSync(path,JSON.stringify(snapshot));console.log(JSON.stringify({entries:Object.keys(snapshot.details).length,posters:Object.values(snapshot.details).filter(d=>d.source.posterPath).length,newMatches:Object.values(snapshot.details).filter(d=>d.source.matchVersion===MATCH_VERSION).length,errors}));
