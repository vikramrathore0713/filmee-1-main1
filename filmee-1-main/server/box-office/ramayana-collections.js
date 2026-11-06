import {nextRefresh} from '../../utils/refreshSchedule.js';
import {load} from 'cheerio';
import {RAMAYANA_INDIA_ADVANCE_URL,RAMAYANA_INDIA_LIVE_URL,RAMAYANA_MOVIE_URL} from '../../utils/ramayanaAdvance.js';
import {boxOfficeToday} from '../../utils/boxOfficeRelease.js';
import {hasPublishedCollections} from '../../utils/boxOfficeCatalogView.js';
import {parseSourceMovie,fetchPage} from './sacnilk.js';
import {advanceMetadata} from './advance.js';
import {parseUpcomingMovie} from './upcoming-source.js';
import {trackAdvanceGross} from './tracktollywood-ramayana.js';
import {extractRamayanaAdvancePage} from './tracktollywood-extraction.js';
import {diagnostic} from './source-request.js';
import {parseTrackRamayanaCollectionApi,parseTrackRamayanaCollectionRss,fetchTrackRamayanaCollectionApi,fetchTrackRamayanaCollectionRss} from './tracktollywood-collection-api.js';
const clean=value=>String(value || '').replace(/\s+/g,' ').trim();
const requireValue=(ok,message)=>{if(!ok)throw Object.assign(new Error(`Ramayana collections ${message}`),{code:'parser_ramayana_collections',stage:'validate'});};
const sourceCount=value=>{const text=clean(value);requireValue(/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text),'booking count changed');const number=Number(text.replaceAll(',',''));requireValue(Number.isSafeInteger(number)&&number>=0,'booking count invalid');return number;};
const sourcePercent=value=>{const match=clean(value).match(/^(\d+(?:\.\d+)?)%$/);requireValue(match&&Number(match[1])<=100,'booking percentage invalid');return Number(match[1]);};
const timestamp=(value,at)=>{
 const match=clean(value).replace(/^Updated:\s*/,'').match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) IST$/);
 requireValue(match,'source clock missing');const date=new Date(`${match[1]}T${match[2]}:00+05:30`);
 requireValue(Number.isFinite(+date)&&+date<=Date.parse(at)+60000,'source clock invalid');return date.toISOString();
};
const bookingRows=movie=>(movie.records || []).filter(row=>row.metric==='advance_booking_gross');
const reportMissing=error=>error?.code==='parser_ramayana_api_report_missing';
const financialRows=movie=>(movie.records || []).filter(row=>row.metric!=='advance_booking_gross');
const currentGross=movie=>{
 const cumulative=financialRows(movie).find(row=>row.metric==='india_gross'&&row.scope==='cumulative'&&row.language==='all');
 if(cumulative)return cumulative.amount;
 return Number(financialRows(movie).filter(row=>row.metric==='india_gross'&&row.scope==='daily'&&row.language==='all').reduce((sum,row)=>sum+row.amount,0).toFixed(8));
};
const coverage=movie=>Math.max(-1,...financialRows(movie).filter(row=>row.metric==='india_gross'&&row.scope==='daily'&&row.language==='all').map(row=>row.releaseDay ?? -1));
const revision=movie=>Date.parse(movie.source.collectionsUpdatedAt || movie.source.sourceUpdatedAt || movie.source.lastSuccessfulFetch || 0)||0;
const completeDailyTotal=(records,metric)=>{
 const daily=records.filter(row=>row.metric===metric&&row.scope==='daily'&&row.language==='all'&&row.collectionDate);
 const days=new Set(daily.map(row=>row.releaseDay).filter(day=>Number.isInteger(day)&&day>=1)),last=Math.max(0,...days);
 if(!last||!Array.from({length:last},(_,index)=>index+1).every(day=>days.has(day)))return null;
 return {amount:Number(daily.reduce((sum,row)=>sum+row.amount,0).toFixed(8)),row:daily.toSorted((a,b)=>(a.releaseDay||0)-(b.releaseDay||0)).at(-1)};
};
const coherentFinancialRows=(movie,rows,at)=>{
 const normalized=[...rows];
 for(const metric of ['india_net','india_gross']){
  const daily=completeDailyTotal(normalized,metric),current=normalized.find(row=>row.metric===metric&&row.scope==='cumulative'&&row.language==='all');
  if(!daily || current && current.amount>=daily.amount)continue;
  if(current)normalized.splice(normalized.indexOf(current),1);
  normalized.push({...daily.row,id:`filmee|${movie.source.id}|to-date|India|all|${metric}|cumulative`,collectionDate:null,reportingPeriod:'to-date',releaseDay:null,scope:'cumulative',amount:daily.amount,importedAt:at});
 }
 const gross=normalized.find(row=>row.metric==='india_gross'&&row.scope==='cumulative'&&row.language==='all');
 const overseas=normalized.find(row=>row.metric==='overseas_gross'&&row.scope==='cumulative'&&row.language==='all');
 const worldwide=normalized.find(row=>row.metric==='worldwide_gross'&&row.scope==='cumulative'&&row.language==='all');
 if(gross&&overseas&&worldwide&&gross.sourceUrl===overseas.sourceUrl&&worldwide.sourceUrl===overseas.sourceUrl){
  const combined=Number((gross.amount+overseas.amount).toFixed(8));
  if(combined>worldwide.amount){normalized.splice(normalized.indexOf(worldwide),1,{...worldwide,amount:combined,importedAt:at});}
 }
 return normalized;
};
const mergeBookingRows=(...groups)=>{
 const rows=new Map();
 for(const row of groups.flat()){
  if(row?.metric!=='advance_booking_gross'||!row.collectionDate)continue;
  const old=rows.get(row.collectionDate),newer=(Date.parse(row.sourceUpdatedAt || row.importedAt)||0)>(Date.parse(old?.sourceUpdatedAt || old?.importedAt)||0);
  if(!old||row.amount>old.amount||row.amount===old.amount&&newer)rows.set(row.collectionDate,row);
 }
 return [...rows.values()].sort((a,b)=>a.collectionDate.localeCompare(b.collectionDate));
};

/** Select one coherent India-gross bundle. A provider that reports the current
 * release day wins; equal coverage uses the higher published total, then the
 * newer revision. Metrics that provider does not publish can come from the
 * other validated source without mixing competing gross totals. */
export function reconcileRamayanaCollections(previous,candidates,at){
 const valid=candidates.filter(Boolean);
 if(!valid.length)return null;
 const selected=[...valid].sort((a,b)=>coverage(b)-coverage(a)||currentGross(b)-currentGross(a)||revision(b)-revision(a))[0];
 let records=financialRows(selected),keys=new Set(records.map(row=>[row.metric,row.scope,row.collectionDate,row.language].join('|')));
 for(const candidate of valid){
  if(candidate===selected)continue;
  for(const row of financialRows(candidate)){
   if(row.metric==='india_gross')continue;
   const key=[row.metric,row.scope,row.collectionDate,row.language].join('|');
   if(!keys.has(key)){records.push(row);keys.add(key);}
  }
 }
 records=coherentFinancialRows(selected,records,at);
 const sources=[selected,...valid.filter(movie=>movie!==selected)].map((movie,index)=>({name:movie.source.sourceName,url:movie.source.collectionSourceUrl,observedAt:movie.source.collectionsUpdatedAt || movie.source.lastSuccessfulFetch,role:index===0?'Primary gross':'Additional metrics'})).filter((source,index,list)=>source.url&&list.findIndex(item=>item.url===source.url)===index);
 const bookings=mergeBookingRows(bookingRows(previous),...valid.map(bookingRows));
 return {...selected,source:{...selected.source,collectionSources:sources,selectionRule:'current-day coverage, then higher total, then newer revision',lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at},records:[...bookings,...records]};
}

export function attachRamayanaBookings(movie,bookings,at){
 if(!bookings?.records?.length)return movie;
 const records=mergeBookingRows(bookingRows(movie),bookings.records);
 return {...movie,source:{...movie.source,advanceBookingUrl:RAMAYANA_INDIA_LIVE_URL,advanceFetchedAt:at,advanceUpdatedAt:bookings.source.advanceUpdatedAt || null,advanceAvailableLanguages:bookings.source.availableLanguages,lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at},records:[...financialRows(movie),...records],advanceUnavailable:false};
}

async function fetchSacnilkReleasedBookings(previous,fetcher,deadline,at){
 const html=await fetchPage(RAMAYANA_INDIA_LIVE_URL,fetcher,deadline),film=advanceMetadata(html);
 requireValue(['ramayana','ramayanapart1','ramayanariseofalegend'].includes(clean(film.name).toLowerCase().replace(/[^a-z0-9]/g,''))&&film.releaseDate===previous.source.releaseDate,'Sacnilk booking identity changed');
 const live=parseUpcomingMovie(html,RAMAYANA_INDIA_LIVE_URL,at,{...previous.source,verifiedTitle:film.name});
 const records=live.records.filter(row=>row.metric==='advance_booking_gross'&&row.territory==='India'&&row.currency==='INR'&&row.language==='all'&&row.collectionDate>=previous.source.releaseDate);
 requireValue(records.length>0,'Sacnilk bookings unavailable');
 return {...live,records};
}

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
 const bookingSeen=new Set(),bookings=[];let advanceUpdatedAt=null;
 $('.tt-ac-section-group--advance .tt-ac-day-panel[data-show-date]').each((_,node)=>{
  const panel=$(node),date=panel.attr('data-show-date');
  requireValue(/^\d{4}-\d{2}-\d{2}$/.test(date||'')&&date>=film.dateCreated&&!bookingSeen.has(date),'booking date changed');bookingSeen.add(date);
  const day=1+Math.round((Date.parse(`${date}T12:00:00Z`)-Date.parse(`${film.dateCreated}T12:00:00Z`))/86400000);requireValue(day>=1&&day<=1500,'booking day invalid');
  const stats=new Map();panel.find('.tt-ac-advance-stat').each((_,stat)=>{const label=clean($(stat).find('.tt-ac-advance-stat-label').text());requireValue(label&&!stats.has(label),'booking summary duplicated');stats.set(label,clean($(stat).find('.tt-ac-advance-stat-value').text()));});
  const observed=timestamp(panel.find('.tt-ac-advance-stats-updated').text(),at);requireValue(Date.parse(observed)<=Date.parse(updatedAt),'booking revision ahead of collection');
  if(!advanceUpdatedAt||observed>advanceUpdatedAt)advanceUpdatedAt=observed;
  bookings.push({id:`tracktollywood|ramayana-part-1|${date}|India|all|advance_booking_gross`,movieId:previous.source.id,collectionDate:date,reportingPeriod:date,releaseDay:day,territory:'India',language:'all',currency:'INR',metric:'advance_booking_gross',scope:'daily',amount:trackAdvanceGross(stats.get('Gross')),unit:'crore',status:null,sourceUrl:url,importedAt:at,sourceUpdatedAt:observed,tickets:sourceCount(stats.get('Tickets')),shows:sourceCount(stats.get('Shows')),occupancyPercent:sourcePercent(stats.get('Occupancy')),periodLabel:`Day ${day}`});
 });
 return {...previous,source:{...previous.source,sourceName:'TrackTollywood',advanceOnly:false,collectionSourceUrl:url,collectionsUpdatedAt:updatedAt,sourceUpdatedAt:updatedAt,...(bookings.length?{advanceBookingUrl:url,advanceFetchedAt:at,advanceUpdatedAt}:{}),lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at},records:[...bookings,...records],lastCheckedAt:at,stale:false,advanceUnavailable:false,detailUnavailable:false};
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
  try{return await fetchTrackRamayanaCollectionRss(previous,fetcher,deadline,at);}
  catch(feedError){
   if(feedError.httpStatus===429 || feedError.stage==='validate'&&!reportMissing(feedError))throw feedError;
  }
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
  fetchSacnilkReleasedBookings(previous,fetcher,deadline,at),
 ]);
 const names=['sacnilk','tracktollywood','sacnilkBookings'];
 const providers=Object.fromEntries(results.map((result,index)=>[names[index],result.status==='fulfilled'?{status:'validated'}:{status:'failed',...diagnostic(result.reason,'fetch'),...(result.reason.originFailure?{originFailure:result.reason.originFailure}:{})}]));
 const reconciled=reconcileRamayanaCollections(previous,results.slice(0,2).map(result=>result.status==='fulfilled'?result.value:null),at);
 const selected=reconciled&&attachRamayanaBookings(reconciled,results[2].status==='fulfilled'?results[2].value:null,at);
 return {...(selected || previous),source:{...(selected || previous).source,advanceCheckAt:at,advanceNextCheckAt:nextRefresh(new Date(at)).toISOString(),advanceCheckStatus:selected?'validated':'failed'},advanceUnavailable:!selected,refreshDiagnostics:{ramayana:{status:selected?'validated':'failed',stage:'validate',code:selected?null:'collections_unavailable',httpStatus:null,providers}}};
}
