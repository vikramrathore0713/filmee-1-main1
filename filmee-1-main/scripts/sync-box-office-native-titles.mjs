import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
const path='server/box-office/catalog-snapshot.json',snapshot=JSON.parse(readFileSync(path));
const key=process.env.TMDB_KEY||process.env.TMDB_API_KEY;if(!key)throw new Error('TMDB server key missing');
const root='/tmp/filmee-box-office-native-titles';mkdirSync(root,{recursive:true});
const queue=Object.values(snapshot.details).filter(d=>d.source.tmdbId&&!d.source.filmeeTitle);let cursor=0,done=0;const errors=[];
async function worker(){while(cursor<queue.length){const movie=queue[cursor++],source=movie.source;try{const cache=`${root}/${source.tmdbId}.json`;let record;if(existsSync(cache))record=JSON.parse(readFileSync(cache));else{const url=new URL(`https://api.themoviedb.org/3/movie/${source.tmdbId}`);url.searchParams.set('api_key',key);const response=await fetch(url,{signal:AbortSignal.timeout(8000)});if(!response.ok)throw new Error('TMDB metadata unavailable');record=await response.json();writeFileSync(cache,JSON.stringify(record));}
 if(record.id!==source.tmdbId || !record.title)throw new Error('Existing TMDB ID did not verify');
 // Refresh the canonical name of an already verified identity. Never relink it.
 movie.source={...source,filmeeTitle:record.title,posterPath:record.poster_path||source.posterPath,matchVersion:2,matchCheckedAt:new Date().toISOString(),matchEvidence:{method:'existing-verified-tmdb-id',tmdbReleaseDate:record.release_date||null}};
 }catch(e){errors.push({id:source.id,error:e.message});}if(++done%50===0)console.log({done,total:queue.length});}}
await Promise.all(Array.from({length:4},worker));
for(const catalog of Object.values(snapshot.catalogs))for(const m of catalog.movies){const source=snapshot.details[m.source.id]?.source;if(source)m.source={...m.source,...source,lastSuccessfulFetch:m.source.lastSuccessfulFetch,lastDetailSuccessfulFetch:m.source.lastDetailSuccessfulFetch};}
writeFileSync(path,JSON.stringify(snapshot));console.log({nativeTitles:Object.values(snapshot.details).filter(d=>d.source.filmeeTitle).length,posters:Object.values(snapshot.details).filter(d=>d.source.posterPath).length,errors});
