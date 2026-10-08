import {load} from 'cheerio';
import {LISTING_URL,amountInCrore} from './sacnilk.js';
export const LANGUAGES=['Hindi','Tamil','Telugu','Kannada','Malayalam','English'];
export const YEAR=2026;
export function movieIdentity(id,slug) {return id==='14121' ? 'sacnilk-drishyam-conclusion-2026' : `sacnilk-${id || slug}`;}
export function parseCatalogCards(html,language,importedAt) {
 if(!LANGUAGES.includes(language)) throw new Error('Unsupported language');
 const $=load(html);const movies=[];
 if(html.trim() && !$('.movie-card').length)throw new Error('Source listing cards missing');
 $('.movie-card').each((_,card)=>{
  const grid=$(card).children('.hidden.md\\:grid');const cells=grid.children();
  if(cells.length!==7) throw new Error('Source listing columns changed');
  const metadata=cells.eq(0);const year=Number(metadata.find('div.text-sm').first().text().match(/\|\s*(\d{4})/)?.[1]);
  if(!Number.isInteger(year)) throw new Error('Source release year missing');
  if(year!==YEAR) return;
  const href=cells.eq(6).find('a[href^="/movie/"]').attr('href');
  if(!href) throw new Error('Source movie link missing');
  const canonicalUrl=new URL(href,LISTING_URL).href;
  if(new URL(canonicalUrl).origin!=='https://www.sacnilk.com' || !/^\/movie\/[A-Za-z0-9_%.-]+$/.test(new URL(canonicalUrl).pathname)) throw new Error('Invalid canonical movie link');
  const verifiedTitle=metadata.find('div.font-bold').first().text().replace(/\s+/g,' ').trim();
  if(!verifiedTitle) throw new Error('Source title missing');
  const poster=metadata.find('img').attr('src') || '';
  const sourceMovieId=poster.match(/\/image\/movie\/\d{4}\/(\d+)\./)?.[1] || null;
  const id=movieIdentity(sourceMovieId,href.split('/').pop());const records=[];
  for(const [index,metric,territory] of [[1,'india_net','India'],[2,'india_gross','India'],[3,'worldwide_gross','worldwide']]) {
   const cell=cells.eq(index).text().trim();
   if(/₹/.test(cell)) records.push({id:['sacnilk',sourceMovieId || id,'to-date',territory,'all',metric,'cumulative'].join('|'),movieId:id,collectionDate:null,reportingPeriod:'to-date',releaseDay:null,territory,language:'all',currency:'INR',metric,scope:'cumulative',amount:amountInCrore(cell),unit:'crore',status:null,sourceUrl:canonicalUrl,importedAt});
   else if(!/^(?:N\/A|NA|—|-|Unavailable|)$/i.test(cell)) throw new Error('Unrecognized collection value');
  }
  movies.push({source:{id,sourceName:'Sacnilk',sourceMovieId,canonicalUrl,verifiedTitle,releaseYear:YEAR,releaseDate:null,filmeeMovieId:null,tmdbId:null,posterPath:null,availableLanguages:[language],lastSuccessfulFetch:importedAt,lastDetailSuccessfulFetch:null,sourceUpdatedAt:null},records,lastCheckedAt:importedAt,history:[]});
 });
 return movies;
}
async function sourceResponse(body,fetcher,deadline) {
 for(let attempt=0;attempt<2;attempt++) {
  try {
   const r=await fetcher(LISTING_URL,{method:'POST',body:new URLSearchParams(body),signal:AbortSignal.any([deadline,AbortSignal.timeout(12000)]),headers:{Accept:'application/json','User-Agent':'FILMEE-BoxOffice/1.0 (authorized import)'}});
   if(!r.ok) throw new Error(`Listing HTTP ${r.status}`);
   const raw=await r.text();if(raw.length>3_000_000) throw new Error('Listing response too large');
   const d=JSON.parse(raw);
   if(!d.success || typeof d.html!=='string' || !Number.isInteger(d.count) || !Number.isInteger(d.total_count) || typeof d.has_more!=='boolean') throw new Error('Listing response schema changed');
   return d;
  }catch(e){if(attempt===1 || deadline.aborted)throw e;await new Promise(r=>setTimeout(r,500));}
 }
}
export async function fetchLanguageCatalog(language,fetcher=fetch) {
 if(!LANGUAGES.includes(language)) throw new Error('Unsupported language');
 const deadline=AbortSignal.timeout(30000);const all=new Map();let offset=0;let expected=null;let read=0;let pages=0;
 do {
  // Explicit source year labels filter All Time, retaining 2026 after the
  // source's relative “This Year” changes in January 2027.
  const d=await sourceResponse({action:'filter_movies',language,date_range:'All Time',offset:String(offset),load_more:String(offset>0),current_movie_count:String(read)},fetcher,deadline);
  if(expected!==null && expected!==d.total_count)throw new Error('Listing count changed during pagination');
  expected=d.total_count;
  if(d.current_offset!==offset || d.count===0 && d.has_more) throw new Error('Pagination did not advance');
  if(load(d.html)('.movie-card').length!==d.count)throw new Error('Listing card count changed');
  for(const m of parseCatalogCards(d.html,language,new Date().toISOString())) {
   if(all.has(m.source.id))throw new Error('Duplicate movie across source pages');
   all.set(m.source.id,m);
  }
  read+=d.count;pages++;
  if(!d.has_more){if(read!==expected)throw new Error('Incomplete source listing');break;}
  if(!Number.isInteger(d.next_offset) || d.next_offset<=offset || pages>=100)throw new Error('Invalid listing pagination');
  offset=d.next_offset;
 }while(!deadline.aborted);
 if(deadline.aborted)throw new Error('Catalog deadline exceeded');
 return {language,year:YEAR,lastSuccessfulFetch:new Date().toISOString(),lastCheckedAt:new Date().toISOString(),sourceUrl:LISTING_URL,sourceTotal:expected,sourceRowsRead:read,pages,movies:[...all.values()],complete:true};
}
