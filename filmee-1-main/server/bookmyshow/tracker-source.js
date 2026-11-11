import {load} from 'cheerio';
import {indiaCalendarDate} from '../../utils/bookMyShow.js';
import {validDate,TRACKER_MAX_AGE} from '../../utils/bmsTracker.js';
import {LookupError} from './errors.js';
export const TRACKER_SOURCE='https://filmsdiscourse.com/bms-tracker/';
export function sourceCount(text){const s=text.trim();if(!/^[+-]?(?:\d+|\d{1,3}(?:,\d{2})*,\d{3})$/.test(s))return null;const n=Number(s.replaceAll(',',''));return Number.isSafeInteger(n)&&Math.abs(n)<=2e9?n:null;}
export function parseTrackerSource(html,now=new Date()){
 const $=load(html);let updatedAt;
 $('script[type="application/ld+json"]').each((_,el)=>{try{const graph=JSON.parse($(el).text());const page=(graph['@graph'] || [graph]).find(n=>n['@type']==='WebPage' && n.url===TRACKER_SOURCE);if(page?.dateModified)updatedAt=page.dateModified;}catch{/* Ignore unrelated malformed metadata. */}});
 const age=+now-Date.parse(updatedAt);if(!Number.isFinite(age)||age< -300000||age>=TRACKER_MAX_AGE)throw new LookupError('tracker_source_clock_invalid');
 const seen=new Set(),movies=[];
 $('main .bmsb .row:not(.ended)').each((_,el)=>{
  const row=$(el),link=row.find('.film a').first(),eventId=new URL(link.attr('href') || '',TRACKER_SOURCE).searchParams.get('film');
  const title=link.text().replace(/\s+/g,' ').trim(),totalInterested=sourceCount(row.find('.count b').first().text());
  const dailyGain=sourceCount(row.find('.gains span').eq(0).find('b').text()),weeklyGain=sourceCount(row.find('.gains span').eq(1).find('b').text());
  if(!/^ET\d{8}$/.test(eventId || '')||seen.has(eventId)||!title||title.length>200||totalInterested===null||totalInterested<0)throw new LookupError('tracker_source_row_invalid');
  seen.add(eventId);movies.push({eventId,title,totalInterested,dailyGain,weeklyGain});
 });
 if(!movies.length||movies.length>100)throw new LookupError('tracker_source_list_invalid');
 return {updatedAt:new Date(updatedAt).toISOString(),period:indiaCalendarDate(new Date(updatedAt)),movies};
}
export function parseTrackerHistory(html,eventId){
 const $=load(html);const official=$('main a[href]').toArray().some(el=>{try{const u=new URL($(el).attr('href'));return u.hostname==='in.bookmyshow.com' && u.pathname.endsWith('/'+eventId);}catch{return false;}});
 if(!official)throw new LookupError('tracker_history_identity_invalid');
 const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];const history=[],seen=new Set();
 $('main table tbody tr').each((_,el)=>{const cells=$(el).find('td');const match=cells.eq(0).text().trim().match(/^[A-Za-z]{3}, (\d{1,2}) ([A-Za-z]{3}) (\d{4})$/);if(!match)return;
  const month=months.indexOf(match[2])+1,period=`${match[3]}-${String(month).padStart(2,'0')}-${match[1].padStart(2,'0')}`,count=sourceCount(cells.eq(1).text());
  if(!validDate(period)||count===null||count<0||seen.has(period))throw new LookupError('tracker_history_invalid');seen.add(period);history.push({period,count});
 });
 return history.sort((a,b)=>b.period.localeCompare(a.period)).slice(0,35);
}
export async function fetchTrackerHtml(url,fetcher=fetch){
 const response=await fetcher(url,{signal:AbortSignal.timeout(10000),headers:{Accept:'text/html','User-Agent':'Filmee-BMS-Tracker/1.0'}});
 if(!response.ok)throw new LookupError(`tracker_source_http_${response.status}`);
 const html=await response.text();if(html.length>2000000 || !/text\/html/i.test(response.headers.get('content-type') || ''))throw new LookupError('tracker_source_content_invalid');return html;
}

/** Capture reference gains/history before slower independent BMS reads use up
 * the manual refresh budget. Only the server-owned inventory is requested. */
export async function loadTrackerReference(fetcher=fetch,now=new Date(),eventIds=[]){
 try{
  const source=parseTrackerSource(await fetchTrackerHtml(TRACKER_SOURCE,fetcher),now),histories=new Map();
  const allowed=new Set(eventIds),rows=source.movies.filter(row=>allowed.has(row.eventId));let cursor=0;
  const worker=async()=>{while(cursor<rows.length){const row=rows[cursor++];
   try{histories.set(row.eventId,parseTrackerHistory(await fetchTrackerHtml(`${TRACKER_SOURCE}?film=${row.eventId}`,fetcher),row.eventId));}
   catch{histories.set(row.eventId,[]);}
  }};
  await Promise.all([worker(),worker(),worker()]);return {source,histories};
 }catch{return {source:null,histories:new Map()};}
}
