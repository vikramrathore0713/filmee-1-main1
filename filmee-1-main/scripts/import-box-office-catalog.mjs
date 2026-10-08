import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {load} from 'cheerio';
import {LANGUAGES,fetchLanguageCatalog} from '../server/box-office/catalog-source.js';
import {fetchPage,parseSourceMovie} from '../server/box-office/sacnilk.js';
import {parseAdvance} from '../server/box-office/advance.js';
import {matchMovie} from '../server/box-office/match.js';
const root='/tmp/filmee-box-office-crawl';mkdirSync(root,{recursive:true});
const catalogs={};const movies=new Map();
for(const language of LANGUAGES){const path=`${root}/${language}.json`;const d=existsSync(path)?JSON.parse(readFileSync(path)):await fetchLanguageCatalog(language);catalogs[language]=d;for(const m of d.movies){const old=movies.get(m.source.id);if(old)old.source.availableLanguages.push(language);else movies.set(m.source.id,m);}}
const queue=[...movies.values()];let cursor=0,done=0;const details={};
async function worker(){while(cursor<queue.length){const m=queue[cursor++];const path=`${root}/detail-${m.source.id}.json`;let d;
if(existsSync(path))d=JSON.parse(readFileSync(path));else {
try {const html=await fetchPage(m.source.canonicalUrl,fetch,AbortSignal.timeout(35000));d=parseSourceMovie(html,m.source.canonicalUrl,new Date().toISOString(),m.source);const $=load(html);const link=$('a[href]').toArray().map(el=>$(el).attr('href')).find(h=>/^\/livetracker\/[^/]+_Advance-Booking-Live$/.test(h));if(link){try{const url=new URL(link,m.source.canonicalUrl).href;d.records.push(...parseAdvance(await fetchPage(url,fetch,AbortSignal.timeout(20000)),url,new Date().toISOString(),d.source));}catch(e){d.advanceUnavailable=e.message;}}
try{Object.assign(d.source,await matchMovie(d.source));}catch(e){d.matchUnavailable=e.message;}
}catch(e){d={...m,detailUnavailable:e.message};}
writeFileSync(path,JSON.stringify(d));}
d.source.availableLanguages=m.source.availableLanguages;details[m.source.id]=d;if(++done%50===0)console.log(`${done}/${queue.length} details`);
}}
await Promise.all(Array.from({length:4},worker));
for(const c of Object.values(catalogs))c.movies=c.movies.map(m=>{const d=details[m.source.id];return {...m,source:{...d.source,...m.source,availableLanguages:d.source.availableLanguages,releaseDate:d.source.releaseDate,filmeeMovieId:d.source.filmeeMovieId,tmdbId:d.source.tmdbId,posterPath:d.source.posterPath,lastDetailSuccessfulFetch:d.source.lastDetailSuccessfulFetch||null}};});
writeFileSync('server/box-office/catalog-snapshot.json',JSON.stringify({catalogs,details}));
console.log(JSON.stringify({unique:queue.length,detailed:Object.values(details).filter(d=>!d.detailUnavailable).length,matched:Object.values(details).filter(d=>d.source.tmdbId).length,failed:Object.values(details).filter(d=>d.detailUnavailable).map(d=>[d.source.verifiedTitle,d.detailUnavailable]),bytes:Buffer.byteLength(JSON.stringify({catalogs,details}))}));
