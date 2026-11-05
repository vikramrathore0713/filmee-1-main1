import {load} from 'cheerio';
import {boxOfficeToday} from '../../utils/boxOfficeRelease.js';
import {RAMAYANA_INDIA_ADVANCE_URL} from '../../utils/ramayanaAdvance.js';
import {trackAdvanceGross} from './tracktollywood-ramayana.js';
import {requestSource,SourceError} from './source-request.js';
const clean=value=>String(value || '').replace(/\s+/g,' ').trim();
const check=(ok,message)=>{if(!ok)throw new SourceError(`parser_ramayana_api_${message}`,'validate');};
const releaseDay=(previous,at)=>1+Math.round((Date.parse(boxOfficeToday(new Date(at)))-Date.parse(previous.source.releaseDate))/86400000);
const slug=day=>`ramayana-part-1-box-office-collections-day-${day}-india`;
export const ramayanaCollectionApiUrl=(previous,at)=>`https://tracktollywood.com/wp-json/wp/v2/tt_daily_update?slug=${slug(releaseDay(previous,at))}&context=view`;

/** The publisher's public WordPress report contains labelled India tables, unlike
 * its search/SEO snippets. Import only those tables, never advance or PIC totals. */
export function parseTrackRamayanaCollectionApi(data,at,previous){
 const day=releaseDay(previous,at),reportSlug=slug(day),url=`https://tracktollywood.com/box-office-daily/${reportSlug}/`;
 check(day>=1&&day<=1500&&Array.isArray(data)&&data.length===1,'report_missing');
 const post=data[0];
 check(post.status==='publish'&&post.type==='tt_daily_update'&&post.slug===reportSlug&&post.link===url
  &&post.title?.rendered===`Ramayana: Part 1: Box Office Collections Day ${day} (India)`,'identity');
 check(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(post.modified_gmt || ''),'clock');
 const updatedAt=`${post.modified_gmt}.000Z`,revision=Date.parse(updatedAt);
 check(Number.isFinite(revision)&&revision<=Date.parse(at)+60000,'clock');
 if(previous.source.collectionSourceUrl===RAMAYANA_INDIA_ADVANCE_URL)check(revision>=Date.parse(previous.source.collectionsUpdatedAt || 0),'regressed');
 const $=load(post.content?.rendered || '');
 check($(`a[href="${RAMAYANA_INDIA_ADVANCE_URL}"]`).length>0,'canonical');
 const summary=$('table.tt-ac-table--snapshot'),daily=$('table.tt-ac-table--daywise');
 check(summary.length===1&&daily.length===1,'tables');
 const dateLabel=date=>new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
 const today=boxOfficeToday(new Date(at)),weekday=new Date(`${today}T12:00:00Z`).toLocaleDateString('en-GB',{weekday:'long',timeZone:'UTC'});
 check(clean(summary.find('caption').text())===`Ramayana: Part 1 box office collection — Day ${day} (${weekday}, ${dateLabel(today)}), India tracked gross`
  && /^Ramayana: Part 1 day-wise box office collection, .+ — India tracked gross$/.test(clean(daily.find('caption').text())),'scope');
 const read=label=>{
  const row=summary.find('tbody tr').filter((_,node)=>clean($(node).find('th').text())===label);
  check(row.length===1&&row.find('td').length===1,'summary');return trackAdvanceGross(row.find('td').text());
 };
 const total=read('Total gross'),current=read(`India gross · Day ${day}`);
 const headers=daily.find('thead th').toArray().map(node=>clean($(node).text()));
 check(headers[0]==='Day'&&headers[1]==='Date'&&headers[3]==='Gross (₹)'&&headers[8]==='Total (₹)','columns');
 const record=(amount,date=null,number=null)=>({id:`tracktollywood|ramayana-part-1|${date || 'to-date'}|India|all|india_gross|${date?'daily':'cumulative'}`,movieId:previous.source.id,collectionDate:date,reportingPeriod:date || 'to-date',releaseDay:number,territory:'India',language:'all',currency:'INR',metric:'india_gross',scope:date?'daily':'cumulative',amount,unit:'crore',status:'live_estimate',sourceUrl:RAMAYANA_INDIA_ADVANCE_URL,importedAt:at,sourceUpdatedAt:updatedAt});
 const records=[record(total)],seen=new Set();let currentTotal;
 daily.find('tbody tr').each((_,node)=>{
  const cells=$(node).children('th,td'),label=clean(cells.eq(0).text());
  check(label==='Premiere'||/^Day \d+$/.test(label),'day');
  const number=label==='Premiere'?0:Number(label.slice(4)),date=new Date(Date.parse(`${previous.source.releaseDate}T12:00:00Z`)+(number-1)*86400000).toISOString().slice(0,10);
  check(cells.length===9&&number<=day&&clean(cells.eq(1).text())===dateLabel(date)&&!seen.has(number),'date');seen.add(number);
  const amount=trackAdvanceGross(cells.eq(3).text());records.push(record(amount,date,number));
  if(number===day){check(amount===current,'daily_mismatch');currentTotal=trackAdvanceGross(cells.eq(8).text());}
 });
 check(total>0&&current>0&&currentTotal===total&&seen.has(day)&&Array.from({length:day},(_,i)=>i+1).every(n=>seen.has(n)),'incomplete');
 return {...previous,source:{...previous.source,sourceName:'TrackTollywood',advanceOnly:false,collectionSourceUrl:RAMAYANA_INDIA_ADVANCE_URL,collectionReportUrl:url,collectionsUpdatedAt:updatedAt,sourceUpdatedAt:updatedAt,lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at},records:[...(previous.records || []).filter(row=>row.metric==='advance_booking_gross'),...records],lastCheckedAt:at,stale:false,advanceUnavailable:false,detailUnavailable:false};
}
export async function fetchTrackRamayanaCollectionApi(previous,fetcher,deadline,at){
 const raw=await requestSource(ramayanaCollectionApiUrl(previous,at),{fetcher,deadline,options:{headers:{Accept:'application/json','User-Agent':'FILMEE-BoxOffice/1.0 (authorized import)'}}});
 let data;try{data=JSON.parse(raw);}catch{throw new SourceError('parser_ramayana_api_json','validate');}
 return parseTrackRamayanaCollectionApi(data,at,previous);
}
