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
const reportUrl=day=>`https://tracktollywood.com/box-office-daily/${slug(day)}/`;
const dateLabel=date=>new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const record=(previous,at,updatedAt,amount,date=null,number=null)=>({id:`tracktollywood|ramayana-part-1|${date || 'to-date'}|India|all|india_gross|${date?'daily':'cumulative'}`,movieId:previous.source.id,collectionDate:date,reportingPeriod:date || 'to-date',releaseDay:number,territory:'India',language:'all',currency:'INR',metric:'india_gross',scope:date?'daily':'cumulative',amount,unit:'crore',status:'live_estimate',sourceUrl:RAMAYANA_INDIA_ADVANCE_URL,importedAt:at,sourceUpdatedAt:updatedAt});

/** Parse the publisher's official RSS feed. Its daily item is deliberately
 * compact but labels the India day gross and cumulative total explicitly. */
export function parseTrackRamayanaCollectionRss(report,at,previous){
 check(report?.format==='rss'&&typeof report.body==='string'&&report.body.length<=300000,'rss_missing');
 const $=load(report.body,{xmlMode:true}),channel=$('rss > channel');
 check(channel.length===1&&clean(channel.children('title').first().text())==='TrackTollywood'
  &&clean(channel.children('link').first().text())==='https://tracktollywood.com/'
  &&clean(channel.children('language').text())==='en-US'
  &&channel.children('atom\\:link').attr('href')==='https://tracktollywood.com/feed/?post_type=tt_daily_update','rss_identity');
 const updatedAt=new Date(clean(channel.children('lastBuildDate').text())).toISOString(),revision=Date.parse(updatedAt);
 check(Number.isFinite(revision)&&revision<=Date.parse(at)+60000,'clock');
 if(previous.source.collectionSourceUrl===RAMAYANA_INDIA_ADVANCE_URL)check(revision>=Date.parse(previous.source.collectionsUpdatedAt || 0),'regressed');
 const day=releaseDay(previous,at),today=boxOfficeToday(new Date(at)),url=reportUrl(day),title=`Ramayana: Part 1: Box Office Collections Day ${day} (India)`;
 check(day>=1&&day<=1500,'report_missing');
 const item=channel.children('item').filter((_,node)=>clean($(node).children('title').text())===title);
 check(item.length===1,'report_missing');
 check(clean(item.children('link').text())===url&&clean(item.children('guid').text())===url
  &&clean(item.children('dc\\:creator').text())==='TrackTollywood'&&clean(item.children('category').text())==='Box Office Daily','identity');
 const description=load(item.children('description').text())('p').first().text(),weekday=new Date(`${today}T12:00:00Z`).toLocaleDateString('en-GB',{weekday:'long',timeZone:'UTC'});
 const escapedDate=dateLabel(today).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const match=clean(description).match(new RegExp(`^Ramayana: Part 1 box office collection Day ${day}: (₹[\\d,.]+ (?:Cr|L)) on ${weekday}, ${escapedDate} from ([\\d,]+) shows across ([\\d,]+) cities at ([\\d.]+)% occupancy\\. Total (₹[\\d,.]+ (?:Cr|L))\\. Day-wise: (.+)\\.$`));
 check(match&&Number(match[2].replaceAll(',',''))>0&&Number(match[3].replaceAll(',',''))>0&&Number(match[4])>=0&&Number(match[4])<=100,'scope');
 const current=trackAdvanceGross(match[1]),total=trackAdvanceGross(match[5]),dayWise=match[6];
 check(new RegExp(`(?:^|, )Day ${day} ${match[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?:,|$)`).test(dayWise)&&total>=current,'daily_mismatch');
 const records=[record(previous,at,updatedAt,total)],seen=new Set();
 for(const match of dayWise.matchAll(/(?:^|, )(Premiere|Day (\d+)) (₹[\d,.]+ (?:Cr|L))(?=,|$)/g)){
  const number=match[1]==='Premiere'?0:Number(match[2]);
  check(number<=day&&!seen.has(number),'daily_duplicate');seen.add(number);
  const date=new Date(Date.parse(`${previous.source.releaseDate}T12:00:00Z`)+(number-1)*86400000).toISOString().slice(0,10);
  records.push(record(previous,at,updatedAt,trackAdvanceGross(match[3]),date,number));
 }
 check(seen.has(day)&&records.find(row=>row.releaseDay===day)?.amount===current,'daily_mismatch');
 // Long-running feed summaries can omit older days. Retain only this same
 // provider's verified rows for dates no longer repeated in the summary.
 for(const row of previous.records || [])if(row.metric==='india_gross'&&row.scope==='daily'&&row.sourceUrl===RAMAYANA_INDIA_ADVANCE_URL&&Number.isInteger(row.releaseDay)&&row.releaseDay<day&&!seen.has(row.releaseDay)){records.push(row);seen.add(row.releaseDay);}
 check(new Set(records.map(row=>row.id)).size===records.length,'duplicate');
 return {...previous,source:{...previous.source,sourceName:'TrackTollywood',advanceOnly:false,collectionSourceUrl:RAMAYANA_INDIA_ADVANCE_URL,collectionReportUrl:url,collectionsUpdatedAt:updatedAt,sourceUpdatedAt:updatedAt,lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at},records:[...(previous.records || []).filter(row=>row.metric==='advance_booking_gross'),...records],lastCheckedAt:at,stale:false,advanceUnavailable:false,detailUnavailable:false};
}

/** The publisher's public WordPress report contains labelled India tables, unlike
 * its search/SEO snippets. Import only those tables, never advance or PIC totals. */
export function parseTrackRamayanaCollectionApi(data,at,previous,reportDay=releaseDay(previous,at)){
 const day=reportDay,reportSlug=slug(day),url=reportUrl(day);
 check(Number.isInteger(day)&&day>=1&&day<=releaseDay(previous,at)&&day<=1500&&Array.isArray(data)&&data.length===1,'report_missing');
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
 const today=new Date(Date.parse(previous.source.releaseDate+'T12:00:00Z')+(day-1)*86400000).toISOString().slice(0,10),weekday=new Date(`${today}T12:00:00Z`).toLocaleDateString('en-GB',{weekday:'long',timeZone:'UTC'});
 check(clean(summary.find('caption').text())===`Ramayana: Part 1 box office collection — Day ${day} (${weekday}, ${dateLabel(today)}), India tracked gross`
  && /^Ramayana: Part 1 day-wise box office collection, .+ — India tracked gross$/.test(clean(daily.find('caption').text())),'scope');
 const read=label=>{
  const row=summary.find('tbody tr').filter((_,node)=>clean($(node).find('th').text())===label);
  check(row.length===1&&row.find('td').length===1,'summary');return trackAdvanceGross(row.find('td').text());
 };
 const total=read('Total gross'),current=read(`India gross · Day ${day}`);
 const headers=daily.find('thead th').toArray().map(node=>clean($(node).text()));
 check(headers[0]==='Day'&&headers[1]==='Date'&&headers[3]==='Gross (₹)'&&headers[8]==='Total (₹)','columns');
 const record=(amount,date=null,number=null)=>({id:`tracktollywood|ramayana-part-1|${date || today+'-to-date'}|India|all|india_gross|${date?'daily':'cumulative'}`,movieId:previous.source.id,reportingCutoff:date || today,collectionDate:date,reportingPeriod:date || 'to-date',releaseDay:number,territory:'India',language:'all',currency:'INR',metric:'india_gross',scope:date?'daily':'cumulative',amount,unit:'crore',status:'live_estimate',sourceUrl:RAMAYANA_INDIA_ADVANCE_URL,importedAt:at,sourceUpdatedAt:updatedAt});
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
 const number=(text,percent=false)=>{const raw=clean(text).replace(/[₹,%\s]/g,'');check(/^\d+(?:\.\d+)?$/.test(raw),'audience_number');const n=Number(raw);check(!percent||n<=100,'audience_percent');return n;};
 const summaryValue=label=>{const cell=summary.find('tbody tr').filter((_,n)=>clean($(n).find('th').text())===label).find('td');return cell.length===1?clean(cell.text()):null;};
 const get=(label,percent=false)=>{const value=summaryValue(label);return value==null?null:number(value,percent);};
 const breakdowns=[];
 const cities=$('table.tt-ac-table--cities');
 if(cities.length){
  check(cities.length===1&&clean(cities.find('caption').text())===`Ramayana: Part 1 top 10 cities by box office collection — Day ${day}, India tracked gross`,'city_scope');
  check(cities.find('thead th').toArray().map(n=>clean($(n).text())).join('|')==='City|Gross (₹)|Share|Tickets|ATP|Shows|Occupancy','city_columns');
  cities.find('tbody tr').each((_,node)=>{const cells=$(node).children('th,td');check(cells.length===7,'city_cells');breakdowns.push({kind:'cities',label:clean(cells.eq(0).text()),amount:trackAdvanceGross(cells.eq(1).text()),tickets:number(cells.eq(3).text()),shows:number(cells.eq(5).text()),occupancyPercent:number(cells.eq(6).text(),true)});});
 }
 const collectionInsights=[{date:today,language:'all',tickets:get('Tickets sold'),shows:get('Shows'),occupancyPercent:get('Occupancy',true),averageTicketPrice:get(`ATP · Day ${day}`),breakdowns,financialUpdatedAt:updatedAt,coverage:today===boxOfficeToday(new Date(at))?'partial':'reported',sourceUrl:url}];
 return {...previous,source:{...previous.source,sourceName:'TrackTollywood',advanceOnly:false,collectionSourceUrl:RAMAYANA_INDIA_ADVANCE_URL,collectionReportUrl:url,collectionsUpdatedAt:updatedAt,sourceUpdatedAt:updatedAt,lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at},collectionInsights,records:[...(previous.records || []).filter(row=>row.metric==='advance_booking_gross'),...records],lastCheckedAt:at,stale:false,advanceUnavailable:false,detailUnavailable:false};
}
export async function fetchTrackRamayanaCollectionApi(previous,fetcher,deadline,at){
 const raw=await requestSource(ramayanaCollectionApiUrl(previous,at),{fetcher,deadline,options:{headers:{Accept:'application/json','User-Agent':'FILMEE-BoxOffice/1.0 (authorized import)'}}});
 let data;try{data=JSON.parse(raw);}catch{throw new SourceError('parser_ramayana_api_json','validate');}
 return parseTrackRamayanaCollectionApi(data,at,previous);
}
export async function fetchTrackRamayanaCollectionRss(previous,fetcher,deadline,at){
 const url='https://tracktollywood.com/feed/?post_type=tt_daily_update';
 const body=await requestSource(url,{fetcher,deadline,options:{headers:{Accept:'application/rss+xml, application/xml;q=0.9','User-Agent':'FILMEE-BoxOffice/1.0 (authorized import)'}}});
 return parseTrackRamayanaCollectionRss({format:'rss',body},at,previous);
}
