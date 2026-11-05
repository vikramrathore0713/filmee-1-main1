import {nextRefresh} from '../../utils/refreshSchedule.js';
import {load} from 'cheerio';
import {RAMAYANA_INDIA_ADVANCE_URL,RAMAYANA_MOVIE_URL} from '../../utils/ramayanaAdvance.js';
import {boxOfficeToday} from '../../utils/boxOfficeRelease.js';
import {hasPublishedCollections} from '../../utils/boxOfficeCatalogView.js';
import {parseSourceMovie,fetchPage} from './sacnilk.js';
import {trackAdvanceGross} from './tracktollywood-ramayana.js';
import {extractRamayanaAdvancePage} from './tracktollywood-extraction.js';
import {diagnostic} from './source-request.js';
import {parseTrackRamayanaCollectionApi,parseTrackRamayanaCollectionRss,fetchTrackRamayanaCollectionApi} from './tracktollywood-collection-api.js';
const clean=value=>String(value || '').replace(/\s+/g,' ').trim();
const requireValue=(ok,message)=>{if(!ok)throw Object.assign(new Error(`Ramayana collections ${message}`),{code:'parser_ramayana_collections',stage:'validate'});};
const timestamp=(value,at)=>{
 const match=clean(value).replace(/^Updated:\s*/,'').match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) IST$/);
 requireValue(match,'source clock missing');const date=new Date(`${match[1]}T${match[2]}:00+05:30`);
 requireValue(Number.isFinite(+date)&&+date<=Date.parse(at)+60000,'source clock invalid');return date.toISOString();
};
const bookingRows=movie=>(movie.records || []).filter(row=>row.metric==='advance_booking_gross');
const reportMissing=error=>error?.code==='parser_ramayana_api_report_missing';

/** Read only explicitly labelled theatrical gross. Advance panels, overlapping
 * breakdowns and net/worldwide estimates never become collection records. */
export function parseTrackRamayanaCollections(html,at,previous){
 const $=load(html),url=RAMAYANA_INDIA_ADVANCE_URL;
 const graph=$('script[type="application/ld+json"]').toArray().flatMap(node=>{try{const data=JSON.parse($(node).text());return data['@graph'] || [data];}catch{return [];}});
 const film=graph.find(node=>node['@type']==='Movie'&&node.url===url);
 requireValue($('link[rel="canonical"]').attr('href')===url && clean($('h1').first().text())==='Ramayana: Part 1'
  && film?.name==='Ramayana: Part 1' && film.dateCreated===previous.source.releaseDate && film.director?.name==='Nitesh Tiwari','release identity changed');
 const card=JSON.parse($('#tt-mv-card-data').text() || '{}');
 requireValue(card.url===url && card.title===film.name && ['live','released'].includes(card.state) && card.headlineLabel==='India Gross','collection scope changed');
 const updatedAt=timestamp(card.updated,at),today=boxOfficeToday(new Date(at));
 requireValue(film.dateCreated<=today,'film has not released');
 if(previous.source.collectionSourceUrl===url)requireValue(Date.parse(updatedAt)>=Date.parse(previous.source.collectionsUpdatedAt || 0),'revision regressed');
 const record=(amount,collectionDate=null,releaseDay=null,observedAt=updatedAt)=>({
  id:`tracktollywood|ramayana-part-1|${collectionDate || 'to-date'}|India|all|india_gross|${collectionDate?'daily':'cumulative'}`,
  movieId:previous.source.id,collectionDate,reportingPeriod:collectionDate || 'to-date',releaseDay,territory:'India',language:'all',currency:'INR',metric:'india_gross',scope:collectionDate?'daily':'cumulative',amount,unit:'crore',status:'live_estimate',sourceUrl:url,importedAt:at,sourceUpdatedAt:observedAt,
 });
 const records=[record(trackAdvanceGross(card.headline))];const seen=new Set();
 $('.tt-ac-section-group--today .tt-ac-day-panel').each((_,node)=>{
  const panel=$(node),date=panel.attr('data-date'),label=panel.attr('data-day');
  requireValue(/^\d+$/.test(label || '') && /^\d{4}-\d{2}-\d{2}$/.test(date || ''),'daily date missing');
  const day=Number(label),expected=new Date(Date.parse(`${film.dateCreated}T12:00:00Z`)+(day-1)*86400000).toISOString().slice(0,10);
  requireValue(day<=1500 && date===expected && date<=today && !seen.has(date),'daily date changed');seen.add(date);
  const gross=panel.find('.tt-ac-daily-stat').filter((_,stat)=>clean($(stat).find('.tt-ac-daily-stat-label').text())==='Gross');
  requireValue(gross.length===1,'daily gross missing or ambiguous');
  const observed=timestamp(panel.find('.tt-ac-daily-stats-updated').text(),at);
  requireValue(Date.parse(observed)<=Date.parse(updatedAt),'daily revision ahead of headline');
  records.push(record(trackAdvanceGross(gross.find('.tt-ac-daily-stat-value').text()),date,day,observed));
 });
 requireValue(seen.size>0 && records[0].amount>0,'published collections missing');
 return {...previous,source:{...previous.source,sourceName:'TrackTollywood',advanceOnly:false,collectionSourceUrl:url,collectionsUpdatedAt:updatedAt,sourceUpdatedAt:updatedAt,lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at},records:[...bookingRows(previous),...records],lastCheckedAt:at,stale:false,advanceUnavailable:false,detailUnavailable:false};
}
export function parseSacnilkRamayanaCollections(html,at,previous){
 const parsed=parseSourceMovie(html,RAMAYANA_MOVIE_URL,at,{id:previous.source.id,sourceMovieId:'9986'});
 requireValue(['Ramayana','Ramayana Part 1','Ramayana: Part 1','Ramayana: Rise of a Legend'].includes(parsed.source.verifiedTitle)
  && parsed.source.releaseDate===previous.source.releaseDate && parsed.source.sourceMovieId==='9986'
  && parsed.source.identityEvidence.director==='Nitesh Tiwari' && hasPublishedCollections(parsed),'Sacnilk release identity or collections unavailable');
 const published=parsed.source.sourceUpdatedAt;
 if(published){
  requireValue(Number.isFinite(Date.parse(published)) && Date.parse(published)<=Date.parse(at)+60000,'Sacnilk source clock invalid');
  if(previous.source.collectionSourceUrl===RAMAYANA_MOVIE_URL)requireValue(Date.parse(published)>=Date.parse(previous.source.collectionsUpdatedAt || 0),'Sacnilk revision regressed');
 }else if(previous.source.collectionSourceUrl===RAMAYANA_MOVIE_URL && previous.source.sourceUpdatedAt){
  requireValue(false,'Sacnilk source clock missing');
 }
 return {...previous,source:{...previous.source,sourceName:'Sacnilk',verifiedTitle:parsed.source.verifiedTitle,advanceOnly:false,collectionSourceUrl:RAMAYANA_MOVIE_URL,collectionsUpdatedAt:parsed.source.sourceUpdatedAt || at,sourceUpdatedAt:parsed.source.sourceUpdatedAt,lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at},records:[...bookingRows(previous),...parsed.records],lastCheckedAt:at,stale:false,advanceUnavailable:false,detailUnavailable:false};
}
async function fetchTrackCollections(previous,fetcher,deadline,at){
 // The released page is server-rendered. Prefer the public origin instead of
 // spending the extraction service's shared quota on each collection check.
 try{return parseTrackRamayanaCollections(await fetchPage(RAMAYANA_INDIA_ADVANCE_URL,fetcher,deadline),at,previous);}
 catch(error){
  // A publisher rate limit or changed financial scope must stay a failure.
  // Only an origin transport/access failure can use the existing free extractor.
  if(error.httpStatus===429 || error.stage==='validate')throw error;
  // Public machine-readable reports avoid the HTML access restriction and the
  // extractor's unrelated quota. Publisher API limits are still respected.
  try{return await fetchTrackRamayanaCollectionApi(previous,fetcher,deadline,at);}
  catch(apiError){
   if(apiError.httpStatus===429 || apiError.stage==='validate'&&!reportMissing(apiError))throw apiError;
  }
  try{return parseTrackRamayanaCollections(await extractRamayanaAdvancePage(fetcher,deadline),at,previous);}
  catch(fallback){fallback.originFailure=diagnostic(error,'fetch');throw fallback;}
 }
}
export async function fetchRamayanaCollections(previous,{fetcher=fetch,clock=()=>new Date(),sourceReport=null}={}){
 const at=clock().toISOString(),deadline=AbortSignal.timeout(35000);
 const results=await Promise.allSettled([
  fetchPage(RAMAYANA_MOVIE_URL,fetcher,deadline).then(html=>parseSacnilkRamayanaCollections(html,at,previous)),
  sourceReport ? Promise.resolve().then(()=>sourceReport?.format==='rss'?parseTrackRamayanaCollectionRss(sourceReport,at,previous):parseTrackRamayanaCollectionApi(sourceReport,at,previous)).catch(error=>reportMissing(error)?fetchTrackCollections(previous,fetcher,deadline,at):Promise.reject(error)) : fetchTrackCollections(previous,fetcher,deadline,at),
 ]);
 const providers=Object.fromEntries(results.map((result,index)=>[index===0?'sacnilk':'tracktollywood',result.status==='fulfilled'?{status:'validated'}:{status:'failed',...diagnostic(result.reason,'fetch'),...(result.reason.originFailure?{originFailure:result.reason.originFailure}:{})}]));
 // Prefer Sacnilk's verified collections when published. Never replace an
 // existing Sacnilk financial report with a different provider on failure.
 const selected=results[0].status==='fulfilled'?results[0].value
  : previous.source.collectionSourceUrl===RAMAYANA_MOVIE_URL && hasPublishedCollections(previous)?null
  : results[1].status==='fulfilled'?results[1].value:null;
 return {...(selected || previous),source:{...(selected || previous).source,advanceCheckAt:at,advanceNextCheckAt:nextRefresh(new Date(at)).toISOString(),advanceCheckStatus:selected?'validated':'failed'},advanceUnavailable:!selected,refreshDiagnostics:{ramayana:{status:selected?'validated':'failed',stage:'validate',code:selected?null:'collections_unavailable',httpStatus:null,providers}}};
}
