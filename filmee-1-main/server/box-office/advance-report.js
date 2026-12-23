import {RAMAYANA_INDIA_ADVANCE_URL} from '../../utils/ramayanaAdvance.js';
import {load} from 'cheerio';
import {amount,count,releaseDate,sourceText} from './advance.js';

const clean=value=>String(value || '').replace(/\s+/g,' ').trim();
const text=sourceText;
const sectionText=($,node)=>{
 const container=$(node).closest('section');
 if(container.length && container.find('h2,h3,h4').length===1)return text($,container);
 const parts=[];let next=$(node).next();while(next.length && !/^(?:h[234]|table)$/.test(next[0].tagName)){parts.push(text($,next));next=next.next();}
 return parts.join(' ');
};
const label=value=>clean(value).replace(/^[^\p{L}\p{N}]+/u,'');
const ordinals=['First','Second','Third','Fourth','Fifth','Sixth','Seventh','Eighth','Ninth','Tenth','Eleventh','Twelfth','Thirteenth','Fourteenth','Fifteenth','Sixteenth','Seventeenth','Eighteenth','Nineteenth','Twentieth'];
const periodPattern=`(?:Overall|(?:${ordinals.join('|')}) Day|Day \\d+)`;
const titleSuffix=new RegExp(`\\s+${periodPattern} Advance Booking Report$`,'i');
export function reportUrl(value,liveUrl) {
 if(liveUrl===RAMAYANA_INDIA_ADVANCE_URL)return value===liveUrl?value:null;
 try {
  const url=new URL(value,'https://www.sacnilk.com');
  const slug=new URL(liveUrl).pathname.split('/').pop()?.replace(/_Advance-Booking-Live$/,'');
  return url.origin==='https://www.sacnilk.com' && !url.search && !url.hash && slug && url.pathname.startsWith(`/quicknews/${slug}_`) && new RegExp(`_(?:Overall|(?:${ordinals.join('|')})_Day|Day_\\d+)_Advance_Booking_Report$`).test(url.pathname) ? url.href : null;
 }catch{return null;}
}
export function discoverReports(html,liveUrl) {
 const $=load(html);return [...new Set($('a[href]').toArray().map(node=>reportUrl($(node).attr('href'),liveUrl)).filter(Boolean))];
}
export const overallReportUrl=liveUrl=>{
 try {return reportUrl(new URL(liveUrl).pathname.replace('/livetracker/','/quicknews/').replace(/_Advance-Booking-Live$/,'_Overall_Advance_Booking_Report'),liveUrl);}catch{return null;}
};
const observation=(value,parser)=>{
 const raw=clean(value);if(!raw || /^(?:—|–|-|n\/?a|unavailable)$/i.test(raw))return {value:null,withoutBlocked:null};
 const [first,second]=raw.split('[');const checked=v=>{const result=parser(v.replace(/\]/g,''));if(!Number.isFinite(result) || result<0)throw new Error('Invalid advance report observation');return Number(result.toFixed(8));};
 return {value:checked(first),withoutBlocked:second==null ? null : checked(second)};
};
const gross=value=>observation(value,amount);
const integer=value=>observation(value,count);
const percent=value=>observation(value,v=>{const match=clean(v).match(/^([\d.]+)\s*%$/);if(!match || Number(match[1])>100)throw new Error('Invalid report percentage');return Number(match[1]);});
const money=value=>observation(value,v=>{const m=clean(v).match(/^₹\s*([\d,]+(?:\.\d+)?)$/);if(!m)throw new Error('Invalid ticket price');return Number(m[1].replaceAll(',',''));});
function istTimestamp(value,day) {
 const m=clean(value).match(/(\d{1,2}):(\d{2})\s*(AM|PM)\s*IST/i);if(!m || !day)return null;
 const hour=Number(m[1])%12+(/PM/i.test(m[3])?12:0);
 return new Date(`${day}T${String(hour).padStart(2,'0')}:${m[2]}:00+05:30`).toISOString();
}
export function reportMetadata(html){
 const $=load(html);const body=text($,$('body'));const heading=clean($('h1').first().text());
 const name=heading.replace(titleSuffix,'');
 if(name===heading || !name)throw new Error('Advance report identity missing');
 const availableLanguages=(body.match(/Languages\s*:\s*((?:(?:Hindi|Tamil|Telugu|Kannada|Malayalam|English|Bengali|Marathi|Punjabi|Gujarati|Odia|Bhojpuri)\s*[,·]?\s*)+)/i)?.[1] || '').split(/[,·]/).map(clean).filter(Boolean);
 if(!availableLanguages.length)throw new Error('Advance report languages missing');
 return {name,releaseDate:releaseDate(body.match(/Theatrical Release\s*:\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i)?.[1]),availableLanguages};
}

/** Each table is a separate view of the same sales, never an extra sale. */
export function parseAdvanceReport(html,url,importedAt,source) {
 if(!reportUrl(url,source.advanceBookingUrl))throw new Error('Untrusted advance report URL');
 const $=load(html);const body=text($,$('body'));
 const heading=clean($('h1').first().text());
 const scopeName=heading.replace(titleSuffix,'');
 const scoped=scopeName.match(/^(.*) \((Hindi|Tamil|Telugu|Kannada|Malayalam|English|Punjabi)\)$/i);
 if(scoped && scoped[1]===source.verifiedTitle && scopeName!==source.verifiedTitle)throw Object.assign(new Error('Source report language scope differs from the verified tracker'),{code:'source_language_scope_mismatch',stage:'validate'});
 if(!heading.endsWith(' Advance Booking Report') || heading.replace(titleSuffix,'')!==source.verifiedTitle)throw new Error('Advance report movie identity changed');
 const release=releaseDate(body.match(/Theatrical Release\s*:\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i)?.[1]);
 if(release!==source.releaseDate)throw new Error('Advance report release date mismatch');
 const published=$('meta[property="article:modified_time"]').attr('content') || $('meta[property="article:published_time"]').attr('content') || $('time[datetime]').first().attr('datetime');
 // The labelled clock times use IST; UTC metadata can fall on the prior date.
 const publicationDate=published && Number.isFinite(Date.parse(published)) ? new Date(Date.parse(published)+330*60_000).toISOString().slice(0,10) : (()=>{const m=body.match(/([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s+at\s+\d{1,2}:\d{2}\s*[AP]M\s*IST/i);return m ? releaseDate(`${m[2]} ${m[1]} ${m[3]}`) : null;})();
 const updatedAt=istTimestamp(body.match(/Updated\s+([^·]+IST)/i)?.[1],publicationDate) || (published && Number.isFinite(Date.parse(published)) ? new Date(published).toISOString() : null);
 let dataAsOf=istTimestamp(body.match(/data as of\s+([^·]+IST)/i)?.[1],publicationDate);
 if(dataAsOf && updatedAt && dataAsOf>updatedAt)dataAsOf=new Date(Date.parse(dataAsOf)-86400000).toISOString();
 const overall=/Overall Advance Booking Report$/i.test(heading);
 if(overall!==/_Overall_Advance_Booking_Report$/.test(url))throw new Error('Advance report period mismatch');
 const report={sourceUrl:url,importedAt,updatedAt,dataAsOf,period:overall?'all':'day',periodLabel:'All dates on sale',showDate:null,summary:null,states:[],cities:[],formats:[],languageTotals:[],showTimes:[],fillBands:[],dates:[],missingSections:[]};
 let section='';let glance='';const seen=new Set();
 $('h2,h3,h4,table').each((_,node)=>{
  if(node.tagName!=='table'){
   section=text($,node);
   const cityLanguage=section.match(/cities\s*,\s*([^—·]+)/i)?.[1]?.trim().toLowerCase();
   if(cityLanguage){
    const aggregate=sectionText($,node).match(/(₹[\d,.]+\s*(?:Cr|Lac|Lakh|K))\s+from\s+([\d,]+)\s+shows/i);
    if(aggregate)report.languageTotals.push({label:cityLanguage[0].toUpperCase()+cityLanguage.slice(1),language:cityLanguage,gross:gross(aggregate[1]),tickets:integer(''),shows:count(aggregate[2]),occupancy:percent(''),soldOut:null});
   }
   if(/at a glance/i.test(section)){
    glance=sectionText($,node);
    if(!overall){const day=section.match(/Day\s*(\d+)/i);const date=section.match(/\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*/i);if(day && date){report.periodLabel=`Day ${day[1]}`;report.showDate=releaseDate(`${date[0]} ${source.releaseYear}`);}}
   }
   return;
  }
  const rows=$(node).find('tr').toArray();const header=rows.find(row=>$(row).find('th').length);
  if(!header)return;
  // The provider now labels the same count "Tickets booked". Normalize only
  // this explicit alias, and reject duplicate meanings rather than guessing.
  const heads=$(header).children('th,td').toArray().map(cell=>clean($(cell).text()).toLowerCase()).map(name=>name==='tickets booked'?'tickets':name);
  // The current source pivots language/format observations into a matrix.
  // Total is a subtotal, never an additional format. Read only labelled cells.
  if(heads[0]==='language'&&heads[1]==='total'){
   if(seen.has('formats:all')||new Set(heads).size!==heads.length||heads.length<3||heads.length>30)throw new Error('Ambiguous advance format matrix');
   seen.add('formats:all');const languages=new Set(),totals=[];let allIndia;
   for(const row of rows){
    if(row===header)continue;const cells=$(row).children('td');if(!cells.length)continue;
    if(cells.length!==heads.length)throw new Error('Advance format matrix columns changed');
    const language=label(text($,cells.eq(0))).toLowerCase();
    if(languages.has(language))throw new Error('Duplicate advance matrix language');languages.add(language);
    if(language!=='all india'&&!/^(hindi|tamil|telugu|kannada|malayalam|english|bengali|marathi|punjabi|gujarati|odia|bhojpuri)$/.test(language))throw new Error('Advance matrix language unverified');
    const readCell=cell=>{
     for(const selector of ['.sn-money','.sn-count','.sn-gshows'])if(cell.find(selector).length!==1)throw new Error('Advance format matrix observation missing');
     const value={gross:gross(text($,cell.find('.sn-money'))),tickets:integer(text($,cell.find('.sn-count'))),shows:count(text($,cell.find('.sn-gshows')))};
     if(value.gross.value===null||!Number.isSafeInteger(value.tickets.value)||!Number.isSafeInteger(value.shows))throw new Error('Invalid advance matrix counts');
     // Abbreviated source counts are rounded (1.28 Lac has 1,000-ticket precision).
     // Compare their intervals; never require their rounded centres to add exactly.
     const abbreviated=clean(text($,cell.find('.sn-count')).split('[')[0]).match(/^[\d,]+(?:\.(\d+))?\s*(lac|lakh|k|million)$/i);
     const scale=abbreviated?(/^la/i.test(abbreviated[2])?100000:/^m/i.test(abbreviated[2])?1000000:1000):0;
     return {value,tolerance:abbreviated?scale/10**(abbreviated[1]?.length||0)/2:0};
    };
    const totalCell=readCell(cells.eq(1)),total=totalCell.value,formats=[];let formatTolerance=0;
    if(language==='all india'){allIndia=totalCell;continue;}
    totals.push(totalCell);
    for(let index=2;index<heads.length;index++){
     const cell=cells.eq(index);if(/^(?:—|–|-)$/.test(text($,cell)))continue;
     const format=label(text($,$(header).children().eq(index)));if(!format||format.length>60)throw new Error('Invalid advance matrix format');
     const measured=readCell(cell);formatTolerance+=measured.tolerance;
     formats.push({label:language+' '+format,language,format,...measured.value,occupancy:{value:null,withoutBlocked:null},soldOut:null,averageTicketPrice:null});
    }
    if(Math.abs(formats.reduce((n,row)=>n+row.tickets.value,0)-total.tickets.value)>totalCell.tolerance+formatTolerance||formats.reduce((n,row)=>n+row.shows,0)!==total.shows)throw new Error('Advance matrix counts disagree');
    // The subtotal price applies to a format only when it is the sole format.
    const price=text($,cells.eq(1).find('.sn-gatp')).match(/^ATP\s*(₹[\d,.]+)$/i);
    if(price && formats.length===1)formats[0].averageTicketPrice=money(price[1]).value;
    report.formats.push(...formats);report.languageTotals.push({label:language,language,...total,occupancy:{value:null,withoutBlocked:null},soldOut:null});
   }
   if(allIndia&&(Math.abs(totals.reduce((n,row)=>n+row.value.tickets.value,0)-allIndia.value.tickets.value)>allIndia.tolerance+totals.reduce((n,row)=>n+row.tolerance,0)||totals.reduce((n,row)=>n+row.value.shows,0)!==allIndia.value.shows))throw new Error('Advance matrix national counts disagree');
   return;
  }
  let kind=null;let language='all';
  if(heads.includes('day') && heads.includes('gross') && heads.includes('tickets'))kind='dates';
  else if(heads.includes('state') && /states/i.test(section))kind='states';
  else if(heads.includes('city') && /cities/i.test(section)){kind='cities';language=section.match(/cities\s*,\s*([^—·]+)/i)?.[1]?.trim().toLowerCase() || 'all';}
  else if(heads.includes('language') && heads.includes('atp'))kind='formats';
  else if(heads.includes('part of day'))kind='showTimes';
  else if(heads.includes('band') && heads.includes('share of shows'))kind='fillBands';
  if(!kind)return;
  if(new Set(heads).size!==heads.length)throw new Error('Ambiguous advance report columns');
  const key=`${kind}:${language}`;if(seen.has(key))throw new Error('Ambiguous advance report table');seen.add(key);
  const parsed=[];
  for(const row of rows){
   if(row===header)continue;const cells=$(row).children('td');if(!cells.length)continue;
   if(cells.length!==heads.length)throw new Error('Advance report columns changed');
   const val=name=>{const i=heads.indexOf(name);return i<0?'':text($,cells.eq(i));};
   const name=label(text($,cells.eq(0)));if(!name)throw new Error('Advance report row label missing');
   const item={label:name,gross:gross(val('gross')),tickets:integer(val('tickets')),shows:integer(val('shows')).value,occupancy:percent(val('occupancy')),soldOut:integer(val('sold-out')).value};
   if(heads.includes('housefull'))item.housefull=integer(val('housefull')).value;
   if(kind==='dates'){
    if(/^Total$/i.test(name)){report.summary={...item};continue;}
    const day=name.match(/^Day\s*(\d+)/i);const date=name.match(/\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+\d{4})?/i)?.[0];
    const premiere=/^Premiere\b/i.test(name);
    if((!day && !premiere) || !date)throw new Error('Invalid advance report show date');
    item.label=premiere?'Premiere':`Day ${day[1]}`;item.showDate=releaseDate(/\d{4}$/.test(date)?date:`${date} ${source.releaseYear}`);item.releaseDay=premiere?null:Number(day[1]);item.status=val('status') || null;
    const href=cells.eq(0).find('a[href]').attr('href');item.reportUrl=href ? reportUrl(href,source.advanceBookingUrl) : null;
   }
   if(kind==='cities')item.language=language;
   if(kind==='formats'){
    const match=name.match(/^(Hindi|Tamil|Telugu|Kannada|Malayalam|English|Bengali|Marathi|Punjabi|Gujarati|Odia|Bhojpuri)\b\s*(.*)$/i);
    item.language=match ? match[1].toLowerCase() : name.toLowerCase();item.format=match?.[2] || null;item.averageTicketPrice=money(val('atp')).value;
   }
   if(kind==='fillBands')item.sharePercent=percent(val('share of shows')).value;
   parsed.push(item);
  }
  if(new Set(parsed.map(item=>item.label)).size!==parsed.length)throw new Error('Duplicate advance report rows');
  report[kind].push(...parsed);
 });
 if(!report.summary || !report.dates.length || report.summary.gross.value==null)throw new Error('Advance report total missing');
 if(!overall){
  if(!report.showDate)throw new Error('Advance report day identity missing');
  // Day articles also contain the overall dates table. Their summary comes from
  // the labelled at-a-glance block, never that overall Total row.
  const g=glance.match(/₹[\d,.]+\s*(?:Cr|Lac|Lakh|K)(?:\s*\[₹[\d,.]+\s*(?:Cr|Lac|Lakh|K)\])?/i);
  const t=glance.match(/([\d,.]+\s*(?:Lac|Lakh|K)?\s*(?:\[[\d,.]+\s*(?:Lac|Lakh|K)?\])?)\s+Tickets/i);
  const occ=glance.match(/([\d.]+%\s*(?:\[[\d.]+%\])?)\s+Occupancy/i);
  const date=report.dates.find(day=>day.showDate===report.showDate);if(!g || !t || !date)throw new Error('Advance report day summary missing');
  report.summary={...date,gross:gross(g[0]),tickets:integer(t[1]),occupancy:percent(occ?.[1] || '')};
  const token=url.match(new RegExp(`_(${ordinals.join('|')})_Day_Advance_Booking_Report$`))?.[1];const day=token?ordinals.indexOf(token)+1:Number(url.match(/_Day_(\d+)_Advance_Booking_Report$/)?.[1]);if(day!==date.releaseDay)throw new Error('Advance report day mismatch');
 }
 const coverage=body.match(/based on\s+([\d,]+)\s+shows at\s+([\d,]+)\s+cinemas in\s+([\d,]+)\s+cities/i);
 report.summary.cinemas=coverage ? count(coverage[2]) : null;report.summary.cities=coverage ? count(coverage[3]) : null;
 report.summary.soldOut=integer(glance.match(/([\d,]+)\s+(?:Sold-out shows|fully sold)/i)?.[1] || '').value;
 const housefull=glance.match(/([\d,]+)\s+Housefull shows/i);if(housefull)report.summary.housefull=count(housefull[1]);
 if(overall){const occ=glance.match(/([\d.]+%\s*(?:\[[\d.]+%\])?)\s+Occupancy/i);if(occ)report.summary.occupancy=percent(occ[1]);}
 for(const kind of ['states','cities','formats','showTimes','fillBands'])if(!report[kind].length)report.missingSections.push(kind);
 if(Buffer.byteLength(JSON.stringify(report))>750000)throw new Error('Advance report exceeds safe detail budget');
 return report;
}

export function reportRecords(report,source) {
 return report.dates.map(day=>({id:['sacnilk',source.advanceRecordId || source.sourceMovieId || source.id,day.showDate,'India','all','advance_booking_gross','daily'].join('|'),movieId:source.id,collectionDate:day.showDate,reportingPeriod:day.showDate,releaseDay:day.releaseDay,periodLabel:day.label,territory:'India',language:'all',currency:'INR',metric:'advance_booking_gross',scope:'daily',amount:day.gross.value,unit:'crore',status:/^Final$/i.test(day.status || '')?'final':null,sourceStatus:day.status,occupancyPercent:day.occupancy.value,tickets:day.tickets.value,shows:day.shows,sourceUrl:report.sourceUrl,importedAt:report.importedAt}));
}
export function compactReport(report) {
 if(!report)return null;
 const {sourceUrl,importedAt,updatedAt,dataAsOf,period,periodLabel,showDate,summary,formats,languageTotals}=report;
 return {...(report.kingDays?{kingDays:report.kingDays}:{}),sourceUrl,importedAt,updatedAt,dataAsOf,period,periodLabel,showDate,summary,...(report.blockedSeatAdjustments===false?{blockedSeatAdjustments:false}:{}),...(formats ? {formats} : {}),...(languageTotals ? {languageTotals} : {}),dateCount:report.dates?.length || report.dateCount || 0};
}
export function newestReport(...reports) {
 const time=value=>Number.isFinite(Date.parse(value))?Date.parse(value):0;
 return reports.filter(Boolean).sort((a,b)=>time(b.dataAsOf || b.updatedAt)-time(a.dataAsOf || a.updatedAt) || time(b.importedAt)-time(a.importedAt))[0] || null;
}
