import {boxOfficePath,boxOfficeSourceId} from '../utils/boxOfficeIds.js';
// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {normalize,titleSimilarity,candidateEvidence,matchMovie,extendedTitle} from '../server/box-office/match.js';
import {upgradedSource,upgradeCatalogMatches} from '../server/box-office/match-metadata.js';
const source={id:'sacnilk-13053',sourceName:'Sacnilk',canonicalUrl:'https://www.sacnilk.com/movie/Dhurandhar_2_2026',verifiedTitle:'Dhurandhar 2: The Revenge',releaseYear:2026,releaseDate:'2026-03-19',availableLanguages:['Hindi'],lastSuccessfulFetch:'2026-10-08T02:29:33Z',identityEvidence:{director:'Aditya Dhar',cast:['Ranveer Singh','Arjun Rampal']}};
const film={id:1582770,title:'Dhurandhar: The Revenge',original_title:'धुरंधर: द रिवेंज',release_date:'2026-03-18',original_language:'hi',poster_path:'/verified.jpg',credits:{crew:[{name:'Aditya Dhar',job:'Director'}],cast:[{name:'Ranveer Singh'},{name:'Arjun Rampal'}]},release_dates:{results:[{iso_3166_1:'IN',release_dates:[{release_date:'2026-03-19T00:00:00Z'}]}]}};
describe('corroborated Filmee title matching',()=>{
 it('handles missing sequel numbers with identical subtitles, accents and one-letter differences',()=>{expect(titleSimilarity(source.verifiedTitle,film.title)).toBe(.99);expect(titleSimilarity('Bhooth Bangla','Bhooth Bangala')).toBeGreaterThan(.9);expect(titleSimilarity('Él & Ella','El and Ella')).toBe(1);expect(normalize('कल')).not.toBe(normalize('काल'));expect(titleSimilarity('Doraemon (4DX)(Hindi)','Doraemon')).toBe(1);expect(titleSimilarity('Welcome To The Jungle (Welcome 3)','Welcome To The Jungle')).toBe(1);expect(titleSimilarity('LIK: Love Insurance Kompany','Love Insurance Kompany')).toBe(1);});
 it('does not confuse numbered sequels or use arbitrary word overlap',()=>{expect(titleSimilarity('Border 2','Border')).toBe(0);expect(titleSimilarity('Dhurandhar 2: The Revenge','Dhurandhar 3: The Revenge')).toBe(0);expect(titleSimilarity('The Revenge','Dhurandhar: The Revenge')).toBeLessThan(.88);});
 it('verifies the real Dhurandhar title through the Indian release date',()=>{expect(candidateEvidence(source,film)).toMatchObject({method:'title-and-india-release',titleSimilarity:.99,indiaReleaseDate:'2026-03-19'});});
 it('uses corroborated cast/director for premiere-date differences and rejects a wrong year',()=>{const c={...film,release_dates:{results:[]}};expect(candidateEvidence(source,c)?.method).toBe('title-release-and-credits');expect(candidateEvidence({...source,identityEvidence:{}},c)).toBe(null);expect(candidateEvidence(source,{...c,release_date:'2025-03-19'})).toBe(null);});
 it('keeps original release dates for re-releases but requires an explicit Indian date',()=>{expect(candidateEvidence(source,{...film,release_date:'2025-12-20'})?.indiaReleaseDate).toBe('2026-03-19');expect(candidateEvidence(source,{...film,release_date:'2025-12-20',release_dates:{results:[]}})).toBe(null);});
 it('requires matching director and cast for December premieres followed by January releases',()=>{const s={...source,releaseDate:'2026-01-02'};const c={...film,release_date:'2025-12-19',release_dates:{results:[]}};expect(candidateEvidence(s,c)?.method).toBe('title-cross-year-release-and-credits');expect(candidateEvidence({...s,identityEvidence:{}},c)).toBe(null);expect(candidateEvidence(s,{...c,release_date:'2025-06-19'})).toBe(null);});
 it('accepts verified alternative titles and rejects superficially similar short names',()=>{expect(candidateEvidence({...source,verifiedTitle:'Bhooth Bangla'},{...film,title:'Bhoot Bangla',alternative_titles:{titles:[{title:'Bhooth Bangla'}]}})).not.toBe(null);expect(candidateEvidence({...source,verifiedTitle:'Alpha'},{...film,title:'Alfa',original_title:'Alfa'})).toBe(null);});
 it('requires credits for extended titles rather than relying on shared words',()=>{const s={...source,verifiedTitle:'Doraemon: Castle of the Undersea Devil (4DX)(Hindi)',identityEvidence:{director:'Tetsuo Yajima',cast:['Wasabi Mizuta']}};const c={...film,title:'Doraemon: Nobita and the New Castle of the Undersea Devil',original_title:'',release_date:'2026-02-27',release_dates:{results:[]},credits:{crew:[{name:'Tetsuo Yajima',job:'Director'}],cast:[{name:'Wasabi Mizuta'}]}};expect(titleSimilarity(s.verifiedTitle,c.title)).toBe(.93);expect(candidateEvidence(s,c)?.method).toBe('extended-title-year-director-and-cast');expect(candidateEvidence({...s,identityEvidence:{}},c)).toBe(null);});
 it('returns Filmee title/poster and rejects ambiguous same-year matches',async()=>{vi.stubEnv('TMDB_KEY','test');const fetcher=vi.fn(async(url:any)=>new Response(JSON.stringify(String(url).includes('/search/movie')?{results:[film]}:film)));expect(await matchMovie(source,undefined,fetcher)).toMatchObject({tmdbId:1582770,filmeeTitle:'Dhurandhar: The Revenge',posterPath:'/verified.jpg',matchVersion:3});const ambiguous=vi.fn(async(url:any)=>{const u=String(url);return new Response(JSON.stringify(u.includes('/search/movie')?{results:[film,{...film,id:999}]}:{...film,id:u.includes('/movie/999')?999:film.id}));});expect((await matchMovie(source,undefined,ambiguous)).tmdbId).toBe(null);vi.unstubAllEnvs();});
 it('upgrades stored matches idempotently without changing figures or fetch timestamps',()=>{const seed={...source,tmdbId:film.id,filmeeMovieId:String(film.id),posterPath:film.poster_path,filmeeTitle:film.title,matchVersion:3,matchCheckedAt:'2026-10-08T12:00:00Z'};const old={...source,tmdbId:null,posterPath:null};const records=[{amount:1813.39}];const stored={movies:[{source:old,records}],lastSuccessfulFetch:source.lastSuccessfulFetch,history:[{amount:1800}]};const seedCatalog={movies:[{source:seed}]};const upgraded=upgradeCatalogMatches(stored,seedCatalog);expect(upgraded.movies[0].source.tmdbId).toBe(film.id);expect(upgraded.movies[0].records).toBe(records);expect(upgraded.lastSuccessfulFetch).toBe(stored.lastSuccessfulFetch);expect(upgraded.history).toBe(stored.history);expect(upgradeCatalogMatches(upgraded,seedCatalog)).toBe(upgraded);expect(upgradedSource(old,{...seed,canonicalUrl:'https://www.sacnilk.com/movie/another'})).toBe(old);expect(upgradedSource(old,{...seed,tmdbId:null})).toBe(old);});
});

it('uses the reviewed Vvaan alias only with its verified ID, date, director and cast',()=>{
 const s={...source,sourceMovieId:'12059',verifiedTitle:'Vvan - Force of the Forrest',releaseDate:'2026-09-25',identityEvidence:{director:'Deepak Kumar Mishra',cast:['Sidharth Malhotra','Tamannaah Bhatia']}};
 const c={id:1384514,title:'The Vvaan',release_date:'2026-09-25',credits:{crew:[{name:'Deepak Kumar Mishra',job:'Director'}],cast:[{name:'Sidharth Malhotra'},{name:'Tamannaah Bhatia'}]}};
 expect(candidateEvidence(s,c)?.method).toBe('reviewed-title-alias-and-credits');expect(candidateEvidence({...s,sourceMovieId:'another'},c)).toBe(null);expect(candidateEvidence(s,{...c,id:999})).toBe(null);expect(candidateEvidence(s,{...c,release_date:'2025-09-25'})).toBe(null);expect(candidateEvidence(s,{...c,credits:{...c.credits,cast:[]}})).toBe(null);
});
it('uses generic URLs while preserving old links and source record identities',()=>{
 expect(boxOfficePath('sacnilk-12059')).toBe('/box-office/movie-12059');expect(boxOfficeSourceId('movie-12059')).toBe('sacnilk-12059');expect(boxOfficePath('sacnilk-drishyam-conclusion-2026')).toBe('/box-office/movie-14121');expect(boxOfficeSourceId('movie-14121')).toBe('sacnilk-drishyam-conclusion-2026');expect(boxOfficeSourceId('sacnilk-12059')).toBe('sacnilk-12059');
});


describe('source title extensions and rerelease artwork',()=>{
 const prahaar={...source,verifiedTitle:'Prahaar - The Ujjwal Nikam Story',releaseDate:'2026-10-16',identityEvidence:{}};
 const short={id:987,title:'Prahaar',release_date:'2026-10-15',poster_path:'/prahaar.jpg'};
 it('accepts a whole title prefix with a verified release within two days',()=>{
  expect(candidateEvidence(prahaar,short)?.method).toBe('extended-title-and-nearby-release');
  expect(candidateEvidence({...prahaar,verifiedTitle:'Prahaar'},{...short,title:prahaar.verifiedTitle,release_date:'2026-10-18'})?.method).toBe('extended-title-and-nearby-release');
  expect(candidateEvidence(prahaar,{...short,release_date:'2026-10-19'})).toBeNull();
  expect(candidateEvidence(prahaar,{...short,release_date:'1991-11-29'})).toBeNull();
 });
 it('accepts exact titles with the same two-day premiere tolerance, including New Year',()=>{
  expect(candidateEvidence({...prahaar,verifiedTitle:'Prahaar'},short)?.method).toBe('title-and-nearby-release');
  expect(candidateEvidence({...prahaar,verifiedTitle:'Prahaar',releaseDate:'2026-01-01'},{...short,release_date:'2025-12-31'})?.method).toBe('title-and-nearby-release');
  expect(candidateEvidence({...prahaar,verifiedTitle:'Prahaar'}, {...short,release_date:'2026-10-19'})).toBeNull();
 });
 it('ignores a source release-year label while preserving sequel and chapter numbers',()=>{
  expect(extendedTitle('Prahaar (2026)','Prahaar',2026)).toBe(true);
  expect(candidateEvidence({...prahaar,verifiedTitle:'Prahaar 2026'},short)).not.toBeNull();
  for(const title of ['Prahaar 2','Prahaar Chapter 2','Prahaar Returns 2'])expect(candidateEvidence({...prahaar,verifiedTitle:title},short)).toBeNull();
  expect(candidateEvidence({...prahaar,verifiedTitle:'Avengers Secret Wars'},{...short,title:'Avengers Endgame'})).toBeNull();
 });
 it('allows original-film artwork for an explicit rerelease only with three shared cast members',()=>{
  const cast=['Robert Downey Jr.','Chris Evans','Mark Ruffalo'];
  const encore={...source,verifiedTitle:'Avengers Endgame: Encore',releaseDate:'2026-09-25',identityEvidence:{cast}};
  const original={id:299534,title:'Avengers: Endgame',release_date:'2019-04-24',credits:{cast:cast.map(name=>({name}))}};
  expect(candidateEvidence(encore,original)?.method).toBe('reissue-title-and-cast');
  expect(candidateEvidence({...encore,identityEvidence:{cast:cast.slice(0,2)}},original)).toBeNull();
  expect(candidateEvidence({...encore,verifiedTitle:'Avengers Endgame: Part Two'},original)).toBeNull();
 });
 it('searches the root without the rerelease year and retains the source release and figures',async()=>{
  vi.stubEnv('TMDB_KEY','test');const cast=['Robert Downey Jr.','Chris Evans','Mark Ruffalo'];
  const encore={...source,verifiedTitle:'Avengers Endgame: Encore',releaseDate:'2026-09-25',identityEvidence:{cast}};
  const original={id:299534,title:'Avengers: Endgame',release_date:'2019-04-24',poster_path:'/endgame.jpg',credits:{cast:cast.map(name=>({name}))},release_dates:{results:[{iso_3166_1:'IN',release_dates:[{release_date:'2026-09-25T00:00:00Z'}]}]}};
  const fetcher=vi.fn(async(input:any)=>{const url=new URL(input);return new Response(JSON.stringify(url.pathname.endsWith('/search/movie')?{results:!url.searchParams.has('year') && url.searchParams.get('query')==='Avengers Endgame'?[original]:[]}:original));});
  expect(await matchMovie(encore,undefined,fetcher)).toMatchObject({tmdbId:299534,posterPath:'/endgame.jpg',filmeeTitle:'Avengers Endgame: Encore',matchVersion:3});
  expect(encore.releaseDate).toBe('2026-09-25');vi.unstubAllEnvs();
 });
});
