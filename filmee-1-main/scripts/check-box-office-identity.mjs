import assert from 'node:assert/strict';
const base=new URL(process.argv[2] || 'https://filmee-1-main1.vercel.app/api/box-office');
async function read(query){const url=new URL(base);for(const [key,value] of Object.entries(query))url.searchParams.set(key,value);const response=await fetch(url,{signal:AbortSignal.timeout(30000)});assert.equal(response.status,200,`Read failed: ${url.pathname}`);return response.json();}
const catalog=await read({language:'Hindi',verify:'identity'});
for(const title of ['Prahaar - The Ujjwal Nikam Story','Avengers Endgame: Encore']){
 const matches=catalog.movies.filter(movie=>movie.source.verifiedTitle===title);assert.equal(matches.length,1,`${title}: expected exactly one source identity`);
 const id=matches[0].source.id;const detail=await read({language:'Hindi',movie:id,verify:'identity'});assert.equal(detail.movies.length,1);
 const movie=detail.movies[0];const artwork=await read({language:'Hindi',movie:id,artwork:'1'});
 assert.match(artwork.posterPath || '',/^\/[A-Za-z0-9_.-]+$/,`${title}: verified poster missing`);
 assert.ok(artwork.tmdbId && artwork.filmeeMovieId,`${title}: poster must link to a verified Filmee movie`);
 const figures=Object.fromEntries(movie.records.filter(row=>row.scope==='cumulative' && row.language==='all').map(row=>[row.metric,row.amount]));
 if(title.startsWith('Avengers')){
  assert.equal(movie.source.advanceOnly,false);assert.equal(movie.source.releaseDate,'2026-09-25');assert.equal(movie.source.sourceMovieId,'14127');
  assert.equal(movie.source.canonicalUrl,'https://www.sacnilk.com/movie/Avengers_Endgame_Encore_2026');
  assert.ok(Number.isFinite(figures.overseas_gross) && figures.overseas_gross>=0);assert.ok(movie.records.some(row=>row.scope==='daily' && row.metric==='india_net'),'Verified collection detail rows missing');
  assert.ok(Number.isFinite(figures.worldwide_gross) && figures.worldwide_gross>0);assert.ok(figures.india_net>0 && figures.india_net<=figures.worldwide_gross);
 }
 console.log(JSON.stringify({check:'box_office_identity',result:'PASS',id,title,releaseDate:movie.source.releaseDate,advanceOnly:movie.source.advanceOnly,tmdbId:artwork.tmdbId,posterPath:artwork.posterPath,figures,financialClock:movie.source.lastSuccessfulFetch}));
}
