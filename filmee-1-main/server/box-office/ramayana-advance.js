import {load} from 'cheerio';
import {RAMAYANA_START,RAMAYANA_INTERVAL,RAMAYANA_RELEASE_URL,RAMAYANA_MOVIE_URL,isRamayanaIndia,isRamayanaTracker,ramayanaNextCheck} from '../../utils/ramayanaAdvance.js';
import {ramayanaIndia,prepareRamayanaIndia} from './ramayana-seed.js';
import {fetchPage} from './sacnilk.js';
import {advanceMetadata,amount} from './advance.js';
import {ADVANCE_LISTING_URL,advanceUrl,discoverTrackedAdvance,fetchUpcomingMovies} from './upcoming-source.js';
import {readCatalog,ingestCatalog} from './catalog-store.js';
import {diagnostic} from './source-request.js';
import {refreshBoundary} from '../../utils/refreshSchedule.js';

const clean=value=>String(value || '').replace(/\s+/g,' ').trim();
const name=value=>clean(value).toLowerCase().replace(/[^a-z0-9]/g,'');
const titles=new Set(['ramayana','ramayanapart1','ramayanariseofalegend']);
function verifiedLanding(html){
 const $=load(html);
 if(!titles.has(name($('h1').first().text())) || $('link[rel="canonical"]').attr('href')!==RAMAYANA_RELEASE_URL || !/5 Nov 2026/.test($('.br-rel').text()))throw new Error('Ramayana source identity changed');
 return $;
}

/** Only an explicitly labelled, timestamped advance table is eligible. News,
 * forecasts, collection totals and overseas dollar values are never consumed. */
export function ramayanaWorldwideRecord(html,url,at,source){
 const $=load(html);const matches=[];
 $('section').each((_,node)=>{
  const section=$(node);
  if(!/^Worldwide advance booking(?: gross)?$/i.test(clean(section.children('h2,h3').first().text())))return;
  const clock=section.find('time[datetime]').first().attr('datetime');
  if(!Number.isFinite(Date.parse(clock)) || Date.parse(clock)>Date.parse(at)+60_000 || Date.parse(at)-Date.parse(clock)>RAMAYANA_INTERVAL)return;
  const table=section.children('table').first(),rows=table.find('tr');
  const headings=rows.first().find('th').map((_,cell)=>clean($(cell).text())).get();
  if(headings.length!==2 || !/^(?:Territory|Market)$/i.test(headings[0]) || !/^Advance(?: booking)? gross \(INR\)$/i.test(headings[1]))return;
  const values=new Map();
  for(const row of rows.toArray().slice(1)){
   const cells=$(row).children('td');if(cells.length!==2)continue;
   const territory=clean(cells.eq(0).text()),raw=clean(cells.eq(1).text());
   if(!['India','Worldwide'].includes(territory))continue;
   if(values.has(territory) || !/^₹/.test(raw))throw new Error('Worldwide advance scope changed');
   values.set(territory,amount(raw));
  }
  const worldwide=values.get('Worldwide');if(worldwide==null)return;
  if(!Number.isFinite(worldwide) || worldwide<0 || values.has('India') && worldwide<values.get('India'))throw new Error('Worldwide advance total invalid');
  matches.push({id:`sacnilk|9986|advance|worldwide|all`,movieId:source.id,collectionDate:null,reportingPeriod:'all-dates-on-sale',releaseDay:null,territory:'worldwide',language:'all',currency:'INR',metric:'advance_booking_gross',scope:'cumulative',amount:worldwide,unit:'crore',status:null,sourceUrl:url,importedAt:at});
 });
 if(matches.length>1)throw new Error('Worldwide advance total ambiguous');
 return matches[0] || null;
}

export async function fetchRamayanaAdvance(previous=ramayanaIndia,{fetcher=fetch,clock=()=>new Date()}={}){
 const deadline=AbortSignal.timeout(42000),originalFetch=fetcher;
 fetcher=(url,options={})=>originalFetch(url,{...options,signal:options.signal?AbortSignal.any([deadline,options.signal]):deadline});
 const at=clock().toISOString(),checked={advanceCheckAt:at,advanceNextCheckAt:ramayanaNextCheck(+clock())};
 const retained=status=>({...previous,source:{...previous.source,...checked,advanceCheckStatus:status}});
 try{
  const pages=new Map();
  const read=async url=>{const html=await fetchPage(url,fetcher,AbortSignal.timeout(10000));pages.set(url,html);return html;};
  const results=await Promise.allSettled([RAMAYANA_RELEASE_URL,RAMAYANA_MOVIE_URL,ADVANCE_LISTING_URL].map(read));
  const landing=pages.get(RAMAYANA_RELEASE_URL);
  const $=landing?verifiedLanding(landing):null;
  const urls=new Set(previous.source.advanceBookingUrl?[previous.source.advanceBookingUrl]:[]);
  for(const html of pages.values())for(const url of discoverTrackedAdvance(html))if(isRamayanaTracker(url))urls.add(url);
  if(!urls.size){
   if($ && /coming soon/i.test($('.br-chip--soon').text()) && /advance bookings open soon/i.test($('.br-upd').text()))return retained('not_published');
   throw results.find(result=>result.status==='rejected')?.reason || new Error('Ramayana advance link not published');
  }
  if(urls.size!==1)throw new Error('Ramayana advance identity ambiguous');
  const url=[...urls][0];if(!advanceUrl(url)||!isRamayanaTracker(url))throw new Error('Untrusted Ramayana tracker');
  const tracker=await read(url),film=advanceMetadata(tracker);
  if(!titles.has(name(film.name)) || film.releaseDate!==ramayanaIndia.source.releaseDate)throw new Error('Ramayana tracker identity changed');
  const known={...previous,source:{...previous.source,verifiedTitle:film.name,advanceBookingUrl:url}};
  // Reuse the tracker, linked-report and date-report validation and persistence.
  const cachedFetch=(request,options)=>pages.has(String(request))?Promise.resolve(new Response(pages.get(String(request)))):fetcher(request,options);
  const result=await fetchUpcomingMovies('Hindi',[known],cachedFetch,{includeSeed:false,discover:false,matchArtwork:false,includeRamayana:true});
  const movie=result.movies[0];if(!movie || movie.advanceUnavailable)throw new Error('Ramayana advance validation failed');
  let worldwide=null;
  try{worldwide=landing?ramayanaWorldwideRecord(landing,RAMAYANA_RELEASE_URL,at,movie.source):null;}
  catch(error){console.warn(JSON.stringify({event:'ramayana_worldwide_advance',...diagnostic(error,'parse')}));}
  return {...movie,source:{...movie.source,...checked,advanceCheckStatus:'validated'},records:[...movie.records.filter(row=>row.territory!=='worldwide'),...(worldwide?[worldwide]:previous.records.filter(row=>row.metric==='advance_booking_gross' && row.territory==='worldwide'))]};
 }catch(error){
  console.warn(JSON.stringify({event:'ramayana_india_advance',...diagnostic(error,'fetch')}));
  return {...retained('failed'),advanceUnavailable:!!previous.source.advanceBookingUrl};
 }
}

export async function refreshRamayanaAdvance(db,{fetcher=fetch,clock=()=>new Date(),force=false}={}){
 const catalog=await readCatalog(db,'Hindi',{readOnly:true}),previous=catalog.movies.find(isRamayanaIndia) || structuredClone(ramayanaIndia),now=+clock();
 const last=Date.parse(previous.source.advanceCheckAt || '');
 if(now<RAMAYANA_START)return {status:'not_due',movie:previous,nextCheckAt:ramayanaNextCheck(now)};
 const slot=+refreshBoundary(now);
 if(!force && last>=slot)return {status:'already_checked',movie:previous,nextCheckAt:ramayanaNextCheck(now)};
 let checked;
 await ingestCatalog(db,'Hindi',false,async(_language,known)=>{
  const current=prepareRamayanaIndia(known.find(isRamayanaIndia) || previous);
  checked=!force && Date.parse(current.source.advanceCheckAt || '')>=slot?current:await fetchRamayanaAdvance(current,{fetcher,clock});
  return {language:'Hindi',year:2026,movies:[checked]};
 },async()=>null,{retryFailedImport:true,preserveCatalogStatus:true});
 return {status:checked.source.advanceCheckStatus==='failed'?'failed':checked.source.advanceCheckStatus==='not_published'?'coming_soon':'refreshed',movie:checked,nextCheckAt:ramayanaNextCheck(now)};
}
