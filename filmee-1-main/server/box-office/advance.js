import {load} from 'cheerio';

function embeddedJson(html,name) {
 const match=new RegExp(`\\bconst\\s+${name}\\s*=\\s*`).exec(html);if(!match)return null;
 const start=match.index+match[0].length;
 if(!['[','{'].includes(html[start]))return null;
 const stack=[];let quoted=false,escaped=false;
 for(let i=start;i<html.length && i-start<1_000_000;i++){
  const char=html[i];
  if(quoted){if(escaped)escaped=false;else if(char==='\\')escaped=true;else if(char==='"')quoted=false;continue;}
  if(char==='"'){quoted=true;continue;}
  if(char==='['||char==='{')stack.push(char);
  else if(char===']'||char==='}'){
   if(stack.pop()!==(char===']'?'[':'{'))throw new Error('Advance embedded JSON brackets invalid');
   if(!stack.length)return JSON.parse(html.slice(start,i+1));
  }
 }
 throw new Error('Advance embedded JSON incomplete');
}
const clean=value=>String(value || '').replace(/\s+/g,' ').trim();
function releasedTrackerTimestamp(html) {
 const days=embeddedJson(html,'DAYS');
 // Do not turn a rejected pre-release headline into a verified observation.
 if(!Array.isArray(days) || !days.length || days.some(day=>day.headKind!=='day'))return null;
 const $=load(html);const dateText=clean($('#metaDate').text());
 const dateMatch=dateText.match(/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\d{1,2} [A-Z][a-z]{2} \d{4})$/);
 const clock=clean($('#metaUpdated').text()).match(/^(\d{1,2}):(\d{2}) (AM|PM) IST$/);
 if(!dateMatch || !clock || +clock[1]<1 || +clock[1]>12 || +clock[2]>59)return null;
 const date=releaseDate(dateMatch[1]);
 const formatted=new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short',year:'numeric'}).replace(',','');
 if(formatted!==dateText)return null;
 const hour=(+clock[1]%12)+(clock[3]==='PM'?12:0);
 return new Date(Date.parse(`${date}T00:00:00Z`)+(hour*60 + +clock[2]-330)*60_000).toISOString();
}
function trackerTimestamp(html,kind='overall') {
 const days=embeddedJson(html,'DAYS');if(!Array.isArray(days))return null;
 const live=days.filter(day=>day?.isLive===true && day.headKind===kind);
 if(live.length!==1)throw new Error('Advance tracker live observation ambiguous');
 const day=live[0];const $=load(html);
 if(!/^\d{4}$/.test(String(day.year)) || !/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}$/.test(day.date || '') || !/^\d{1,2} [A-Z][a-z]{2}$/.test(day.figDate || ''))throw new Error('Advance tracker observation date missing');
 const clock=clean(day.figAt).match(/^(\d{1,2}):(\d{2}) (AM|PM) IST$/);
 if(!clock || +clock[1]<1 || +clock[1]>12 || +clock[2]>59 || clean($('#metaUpdated').text())!==clean(day.updated))throw new Error('Advance tracker observation clock changed');
 const labelled=day.date.replace(/^\w+ /,'');
 // At IST midnight the release-day tab can still show yesterday's last
 // observation. Keep its actual date instead of dating it a day ahead.
 let date=releaseDate(`${day.figDate} ${day.year}`);
 if(day.figDate!==labelled){
  if(kind!=='day')throw new Error('Advance tracker observation date mismatch');
  date=new Date(Date.parse(releaseDate(`${labelled} ${day.year}`))-86400000).toISOString().slice(0,10);
 }
 const roundtrip=new Date(`${date}T12:00:00Z`);
 const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 if(`${roundtrip.getUTCDate()} ${months[roundtrip.getUTCMonth()]}`!==day.figDate)throw new Error('Advance tracker observation date invalid');
 const hour=(+clock[1]%12)+(clock[3]==='PM'?12:0);
 const dataAsOf=new Date(Date.parse(`${date}T00:00:00Z`)+(hour*60 + +clock[2]-330)*60_000).toISOString();
 return {day,dataAsOf};
}
export function sourceText($,node) {
 const copy=$(node).clone();copy.find('script,style,noscript').remove();
 // Preserve closing tags so script contents cannot swallow the rest of a page.
 return clean(load((copy.html() || '').replace(/<br\s*\/?>|(?=<\/?[^>]+>)/gi,' ')).text());
}
export function releaseDate(value) {
 const match=String(value || '').match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})\b/);
 const date=match && new Date(`${match[1]} ${match[2]} ${match[3]} 12:00:00 UTC`);
 if(!date || Number.isNaN(+date)) throw new Error('Advance source release date missing');
 return date.toISOString().slice(0,10);
}

export function advanceMetadata(html) {
 const $=load(html);const embedded=embeddedJson(html,'FILM');
 const heading=clean($('h1').first().text());
 const body=sourceText($,$('body'));
 const release=embedded?.release || body.match(/Releases\s+((?:\w+\s+)?\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i)?.[1];
 const name=clean(embedded?.name || heading.split(/\s+advance booking/i)[0]);
 const languages=clean(embedded?.langs || embedded?.lang || body.match(/Releases\s+(?:\w+\s+)?\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}\s*[·|]\s*((?:(?:Hindi|Tamil|Telugu|Kannada|Malayalam|English)\s*(?:[·,|]\s*)?)+)/i)?.[1]);
 const availableLanguages=[...new Set(languages.split(/[·,|]/).map(clean).filter(Boolean))];
 if(!name || !availableLanguages.length) throw new Error('Advance source identity missing');
 let sourceUpdatedAt=$('meta[property="article:modified_time"]').attr('content') || null;
 try{sourceUpdatedAt=trackerTimestamp(html)?.dataAsOf || sourceUpdatedAt;}catch{sourceUpdatedAt=releasedTrackerTimestamp(html);}
 if(sourceUpdatedAt && !Number.isFinite(Date.parse(sourceUpdatedAt)))sourceUpdatedAt=null;
 return {name,releaseDate:releaseDate(release),availableLanguages,language:availableLanguages.length>1 ? 'all' : availableLanguages[0].toLowerCase(),sourceUpdatedAt};
}

/** A tracker headline is a separate observation from its linked detailed articles. */
export function parseAdvanceHeadline(html,sourceUrl,importedAt,source) {
 const days=embeddedJson(html,'DAYS');
 if(Array.isArray(days) && days.length && days.every(day=>day.headKind==='day'))return null;
 const observation=trackerTimestamp(html);if(!observation)return null;
 const film=advanceMetadata(html);const {day,dataAsOf}=observation;
 if(film.name!==source.verifiedTitle || film.releaseDate!==source.releaseDate || film.releaseDate.slice(0,4)!==String(source.releaseYear))throw new Error('Advance tracker headline identity changed');
 const checked=Date.parse(importedAt);
 if(!Number.isFinite(checked) || Date.parse(dataAsOf)>checked+60_000 || String(day.year)!==film.releaseDate.slice(0,4))throw new Error('Advance tracker observation time invalid');
 const value=(n,optional=false)=>n==null && optional ? null : typeof n==='number' && Number.isFinite(n) && n>=0 ? n : (()=>{throw new Error('Advance tracker headline amount invalid');})();
 const gross=value(day.gross);const withoutBlocked=value(day.grossWob,true);
 if(withoutBlocked!=null && withoutBlocked>gross)throw new Error('Advance tracker excluded gross exceeds total');
 const records=parseAdvance(html,sourceUrl,importedAt,source);
 if(Math.abs(records.reduce((sum,row)=>sum+row.amount,0)-gross)>0.00001 || day.showDates!==records.length)throw new Error('Advance tracker headline and date rows disagree');
 if(records.every(row=>row.tickets!=null) && records.reduce((sum,row)=>sum+row.tickets,0)!==day.tickets || records.every(row=>row.shows!=null) && records.reduce((sum,row)=>sum+row.shows,0)!==day.shows)throw new Error('Advance tracker headline counts disagree');
 if(!Array.isArray(day.langs) || !day.langs.length)throw new Error('Advance tracker language totals missing');
 const seen=new Set();
 const languageTotals=day.langs.map(row=>{
  if(!Array.isArray(row) || row.length!==2 || !film.availableLanguages.includes(row[0]) || seen.has(row[0]))throw new Error('Advance tracker language identity changed');
  seen.add(row[0]);return {label:row[0],language:row[0].toLowerCase(),gross:{value:value(row[1]),withoutBlocked:null},tickets:{value:null,withoutBlocked:null},shows:null,occupancy:{value:null,withoutBlocked:null},soldOut:null};
 });
 if(Math.abs(languageTotals.reduce((sum,row)=>sum+row.gross.value,0)-gross)>0.00001)throw new Error('Advance tracker language totals disagree');
 return {sourceUrl,importedAt,dataAsOf,dateCount:records.length,summary:{label:'All languages',gross:{value:gross,withoutBlocked},tickets:{value:value(day.tickets),withoutBlocked:null},shows:value(day.shows),occupancy:{value:null,withoutBlocked:null},soldOut:value(day.fullySold,true),housefull:value(day.housefull,true),cinemas:null,cities:value(day.cities,true)},languageTotals};
}

export function amount(value) {
 const rupees=clean(value).match(/^₹\s*([\d,]+(?:\.\d+)?)$/);
 if(rupees)return Number(rupees[1].replaceAll(',',''))/10_000_000;
 if(/^₹?\s*0(?:\.0+)?$/.test(clean(value)))return 0;
 const match=clean(value).match(/₹\s*([\d,]+(?:\.\d+)?)\s*(Cr(?:ores?)?|L(?:ac|akh)?|K)\b/i);
 if(!match) throw new Error('Advance amount units missing');
 return Number(match[1].replaceAll(',',''))*(/^cr/i.test(match[2]) ? 1 : /^l/i.test(match[2]) ? .01 : .0001);
}
export function count(value) {
 const match=clean(value).match(/^([\d,]+(?:\.\d+)?)\s*(lakh|lac|million|k)?\b/i);
 if(!match) throw new Error('Advance observation invalid');
 return Number(match[1].replaceAll(',',''))*(/^la/i.test(match[2] || '') ? 100000 : /^m/i.test(match[2] || '') ? 1000000 : /^k/i.test(match[2] || '') ? 1000 : 1);
}

// New pre-release trackers also publish a labelled, server-rendered show-date table.
// Ignore countdown snapshots and the total row: neither is an additional show date.
function tableDates(html,film) {
 const $=load(html);const tables=$('table').toArray().filter(table=>{
  const headings=$(table).find('thead th').toArray().map(th=>clean($(th).text()).toLowerCase());
  return headings[0]==='show date' && ['gross','tickets','shows','occupancy','status'].every(label=>headings.includes(label));
 });
 if(tables.length!==1) throw new Error('Advance source show-date table missing or ambiguous');
 const headings=$(tables[0]).find('thead th').toArray().map(th=>clean($(th).text()).toLowerCase());
 const dates=[];
 $(tables[0]).find('tbody tr').each((_,row)=>{
  const cells=$(row).children('td');if(!cells.length)return;
  const show=sourceText($,cells.eq(0));if(/^Total\b/i.test(show))return;
  const day=show.match(/^Day\s*(\d+)/i);if(!day)throw new Error('Advance show date label changed');
  const labelledDate=show.match(/\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+\d{4})?\b/i)?.[0];
  const date=/\d{4}$/.test(labelledDate || '') ? labelledDate : `${labelledDate || ''} ${film.releaseDate.slice(0,4)}`;
  const value=label=>clean(cells.eq(headings.indexOf(label)).text());
  const status=value('status');
  dates.push({sd:releaseDate(date),label:`Day ${day[1]}`,gross:amount(value('gross')),tickets:count(value('tickets')),shows:count(value('shows')),occ:Number(value('occupancy').replace('%','')),status,final:/^Final\b/i.test(status)});
 });
 return dates;
}
// Real linked reports from the same data that supplies verified show-date rows.
// Callers must still validate each URL against the registered tracker.
export function advanceDateReportLinks(html) {
 const dates=embeddedJson(html,'DATES');
 return Array.isArray(dates)?dates.map(day=>({showDate:day.sd,url:day.url})):[];
}
export function parseAdvance(html,sourceUrl,importedAt,source) {
 const film=advanceMetadata(html);const embedded=embeddedJson(html,'DATES');
 // Keep the existing full-precision observations; newer trackers use DATES for
 // countdown history instead, which must not be mistaken for extra sales.
 const dates=Array.isArray(embedded) && embedded.length && embedded.every(date=>/^(?:Day \d+|Premiere)$/.test(date.label || '')) ? embedded : tableDates(html,film);
 if(film.name!==source.verifiedTitle || !film.releaseDate.startsWith(`${source.releaseYear}-`) || !Array.isArray(dates)) throw new Error('Advance source movie not verified');
 if(film.releaseDate!==source.releaseDate) throw new Error('Advance source release date mismatch');
 if(!dates.length)throw new Error('Advance figures unavailable');
 const records=dates.map(d=>{
  if(!/^2026-\d{2}-\d{2}$/.test(d.sd) || !Number.isFinite(d.gross) || d.gross<0) throw new Error('Advance figure invalid');
  if(!/^(?:Day \d+|Premiere)$/.test(d.label || ''))throw new Error('Advance row is not a show date');
  const releaseDay=d.label.match(/^Day (\d+)$/)?.[1];
  const checkedNumber=(n,max=Infinity)=>n==null ? null : Number.isFinite(n) && n>=0 && n<=max ? n : (()=>{throw new Error('Advance observation invalid');})();
  return {id:['sacnilk',source.advanceRecordId || source.sourceMovieId || source.id,d.sd,'India',film.language,'advance_booking_gross','daily'].join('|'),movieId:source.id,collectionDate:d.sd,reportingPeriod:d.sd,releaseDay:releaseDay ? Number(releaseDay) : null,periodLabel:d.label,territory:'India',language:film.language,currency:'INR',metric:'advance_booking_gross',scope:'daily',amount:d.gross,unit:'crore',status:d.final===true ? 'final' : null,sourceStatus:d.status || null,occupancyPercent:checkedNumber(d.occ,100),tickets:checkedNumber(d.tickets),shows:checkedNumber(d.shows),sourceUrl,importedAt};
 });
 if(new Set(records.map(record=>record.id)).size!==records.length)throw new Error('Duplicate advance show dates');
 return records;
}

// DATES_TOT and the page headline can include later shows. Only the matching
// release-day row is eligible for the opening-day all-India comparison.
export function parseKingOpeningGross(html,importedAt){
 const film=advanceMetadata(html);
 const live=trackerTimestamp(html);
 const rows=embeddedJson(html,'DATES');
 const opening=Array.isArray(rows)?rows.filter(row=>row.sd==='2026-12-24'):[];
 const row=opening[0];
 if(film.name!=='King'||film.releaseDate!=='2026-12-24'||film.language!=='all'||
   !live||!Number.isFinite(Date.parse(importedAt))||Date.parse(live.dataAsOf)>Date.parse(importedAt)+60000||
   opening.length!==1||row.label!=='Day 1'||row.at!==live.day.figAt||
   !Number.isFinite(row.wob)||!Number.isFinite(row.gross)||row.wob<0||row.wob>row.gross||
   !Number.isSafeInteger(row.ticketsWob)||!Number.isSafeInteger(row.tickets)||row.ticketsWob<0||row.ticketsWob>row.tickets||
   !Number.isSafeInteger(row.shows)||row.shows<=0){
  throw Object.assign(new Error('Invalid King opening gross'),{code:'parser_king_opening_gross'});
 }
 return {showDate:row.sd,gross:row.wob,tickets:row.ticketsWob,shows:row.shows,dataAsOf:live.dataAsOf,importedAt};
}

// DATES are show dates. DAYS can be a countdown or a record of collection
// days, so only use it to verify the observation clock, never to add sales.
export function parseKingDays(html,importedAt){
 const film=advanceMetadata(html);
 const live=embeddedJson(html,'DAYS')?.filter(day=>day?.isLive);
 const dataAsOf=live?.some(day=>day.headKind==='day') ? trackerTimestamp(html,'day').dataAsOf : film.sourceUpdatedAt;
 const rows=embeddedJson(html,'DATES');
 const validCount=n=>Number.isSafeInteger(n)&&n>=0;
 const validPct=n=>Number.isFinite(n)&&n>=0&&n<=100;
 if(film.name!=='King'||film.releaseDate!=='2026-12-24'||film.language!=='all'||
   !dataAsOf||!Number.isFinite(Date.parse(importedAt))||Date.parse(dataAsOf)>Date.parse(importedAt)+60000||
   !Array.isArray(rows)||!rows.length)throw new Error('Invalid King booking tracker');
 const seen=new Set();
 const days=rows.map(row=>{
  const day=1+(Date.parse(row.sd)-Date.parse(film.releaseDate))/86400000;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(row.sd)||!Number.isInteger(day)||new Date(row.sd).toISOString().slice(0,10)!==row.sd||day<1||row.label!=='Day '+day||seen.has(day)
   ||!Number.isFinite(row.gross)||!Number.isFinite(row.wob)||row.wob<0||row.wob>row.gross
   ||!validCount(row.tickets)||!validCount(row.ticketsWob)||row.ticketsWob>row.tickets||
   !validCount(row.shows)||!row.shows||!validPct(row.occ)||!validPct(row.occWob)||row.occWob>row.occ)
   throw new Error('Invalid King show date');
  seen.add(day);
  return {day,showDate:row.sd,gross:row.gross,tickets:row.tickets,occupancy:row.occ,shows:row.shows,
   soldGross:row.wob,soldTickets:row.ticketsWob,soldOccupancy:row.occWob,final:row.final===true};
 }).sort((a,b)=>a.day-b.day);
 return {days,dataAsOf,importedAt};
}
