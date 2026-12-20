import {KING_ADVANCE_URL} from './king-tracker.js';
import {load} from 'cheerio';
import {RAMAYANA_INDIA_ADVANCE_URL} from '../../utils/ramayanaAdvance.js';
const clean=value=>String(value || '').replace(/\s+/g,' ').trim();
const requireValue=(ok,message)=>{if(!ok)throw Object.assign(new Error(`India advance ${message}`),{code:`parser_ramayana_${message.toLowerCase().replace(/[^a-z0-9]+/g,'_')}`,stage:'validate'});};
const observation=value=>({value,withoutBlocked:null});
const count=value=>{const text=clean(value);requireValue(/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text),'count changed');const n=Number(text.replaceAll(',',''));requireValue(Number.isSafeInteger(n)&&n>=0,'count invalid');return n;};
const percent=value=>{const m=clean(value).match(/^(\d+(?:\.\d+)?)%$/);requireValue(m&&Number(m[1])<=100,'percentage invalid');return Number(m[1]);};
export function trackAdvanceGross(value){
 const m=clean(value).match(/^₹\s*(\d[\d,]*(?:\.\d+)?)\s*(Cr|L)?$/i);requireValue(m,'INR unit changed');
 const n=Number(m[1].replaceAll(',',''))*(m[2]?.toLowerCase()==='cr'?1:m[2]?.toLowerCase()==='l'?.01:.0000001);
 requireValue(Number.isFinite(n)&&n>=0,'gross invalid');return Number(n.toFixed(8));
}
const timestamp=(value,at)=>{const m=clean(value).match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) IST$/);requireValue(m,'clock missing');const date=new Date(`${m[1]}T${m[2]}:00+05:30`);requireValue(Number.isFinite(+date)&&+date<=Date.parse(at)+60000,'clock invalid');return date.toISOString();};
/** A fixed film/host and explicitly scoped advance panels; collection/news totals
 * and overlapping city/state/language/format views are never added together. */
export function parseTrackRamayana(html,at,previous){
 return parseTrackAdvance(html,at,previous,{url:RAMAYANA_INDIA_ADVANCE_URL,title:'Ramayana: Part 1',director:'Nitesh Tiwari',slug:'ramayana-part-1'});
}
export function parseTrackKing(html,at,previous){
 try{return parseTrackAdvance(html,at,previous,{url:KING_ADVANCE_URL,title:'King',director:'Siddharth Anand',slug:'king'});}
 catch(error){
  if(error.code?.startsWith('parser_ramayana_'))error.code=error.code.replace('parser_ramayana_','parser_king_');
  throw error;
 }
}

const price=value=>{
 const match=clean(value).match(/^₹\s*([\d,]+)$/);
 requireValue(match,'ticket price invalid');
 return count(match[1]);
};

function cinemaChains(panel,summary){
 const box=panel.find('.tt-ac-pic');
 requireValue(box.length===1 && clean(box.find('.tt-ac-pic-name').text())==='PVR · INOX · Cinepolis','cinema group changed');
 const facts=new Map();
 box.find('.tt-ac-pic-facts li').each((_,node)=>{
  const item=box.find(node).clone(),value=clean(item.find('b').text());
  item.find('b,.tt-ac-pic-vs').remove();
  const key=clean(item.text());
  requireValue(!facts.has(key),'duplicate cinema metric');
  facts.set(key,value);
 });
 const row={label:'PVR · INOX · Cinepolis',gross:observation(trackAdvanceGross(box.find('.tt-ac-pic-gross').text())),
  tickets:observation(count(facts.get('tickets'))),shows:count(facts.get('shows')),cinemas:count(facts.get('theatres')),
  averageTicketPrice:price(facts.get('ATP')),occupancy:observation(percent(facts.get('Occupancy'))),
  sharePercent:percent(clean(box.find('.tt-ac-pic-share').text()).split(' ')[0]),soldOut:null};
 requireValue(row.tickets.value<=summary.tickets.value && row.shows<=summary.shows && row.cinemas<=summary.cinemas && row.gross.value<=summary.gross.value,'cinema totals invalid');
 // Gross is rounded to hundredths of a crore and share to tenths of a percent.
 requireValue(Math.abs(row.gross.value-summary.gross.value*row.sharePercent/100)<=.01+summary.gross.value*.0005,'cinema share disagrees');
 return row;
}

function parseTrackAdvance(html,at,previous,{url,title,director,slug}){
 const $=load(html),king=url===KING_ADVANCE_URL;
 requireValue($('link[rel="canonical"]').attr('href')===url&&clean($('h1').first().text())===title,'identity changed');
 const graph=$('script[type="application/ld+json"]').toArray().flatMap(n=>{try{const data=JSON.parse($(n).text());return data['@graph'] || [data];}catch{return [];}});
 const film=graph.find(n=>n['@type']==='Movie'&&n.url===url);
 requireValue(film?.name===title&&film.dateCreated===previous.source.releaseDate&&film.director?.name===director,'release identity changed');
 const card=JSON.parse($('#tt-mv-card-data').text() || '{}');
 requireValue(card.url===url&&card.title===film.name&&card.state==='advance'&&card.headlineLabel==='India Advance','scope changed');
 const updatedAt=timestamp(card.updated,at),panels=$('.tt-ac-section-group--advance .tt-ac-day-panel');
 requireValue(panels.length>0,'panels missing');const seen=new Set();
 const reports=panels.toArray().map(node=>{
  const panel=$(node),showDate=panel.attr('data-show-date');
  requireValue(/^\d{4}-\d{2}-\d{2}$/.test(showDate)&&new Date(showDate).toISOString().slice(0,10)===showDate&&showDate>=film.dateCreated&&!seen.has(showDate),'show date invalid');seen.add(showDate);
  if(king && showDate!==film.dateCreated)return null;
  const stats=new Map();panel.find('.tt-ac-advance-stat').each((_,n)=>{const key=clean($(n).find('.tt-ac-advance-stat-label').text());requireValue(!stats.has(key),'duplicate summary');stats.set(key,clean($(n).find('.tt-ac-advance-stat-value').text()));});
  const summary={label:'India advance',gross:observation(trackAdvanceGross(stats.get('Gross'))),tickets:observation(count(stats.get('Tickets'))),shows:count(stats.get('Shows')),cinemas:count(stats.get('Theatres')),cities:count(stats.get('Cities')),occupancy:observation(percent(stats.get('Occupancy'))),soldOut:count(stats.get('Housefull'))};
  if(king){
   summary.housefull=summary.soldOut;
   summary.soldOut=null;
   if(stats.has('ATP'))summary.averageTicketPrice=price(stats.get('ATP'));
   if(stats.has('Fast-filling'))summary.fastFilling=count(stats.get('Fast-filling'));
   requireValue(summary.housefull+(summary.fastFilling||0)<=summary.shows,'show counts invalid');
  }
  const dataAsOf=timestamp(clean(panel.find('.tt-ac-advance-stats-updated').text()).replace(/^Updated:\s*/,''),at);
  const table=(kind,heading,selector='tbody tr')=>{
   const tables=panel.find('table').filter((_,n)=>clean($(n).find('caption').text())===`${film.name} — Advance ${showDate} — ${kind}`);
   requireValue(tables.length===1,`${kind} table missing or ambiguous`);
   const cols=tables.find('thead th').map((_,n)=>clean($(n).text())).get();
   const required=[heading,'Gross (₹)','%','Tickets','Shows','Occupancy'];
   // Presentation columns such as ATP can be added or moved independently.
   // Financial cells are always selected by their unique semantic headings.
   requireValue(new Set(cols).size===cols.length&&required.every(key=>cols.includes(key)),`${kind} columns changed`);
   const labels=new Set();const rows=tables.find(selector).toArray().map(n=>{
    const cells=$(n).children('th,td').toArray().map(c=>clean($(c).text()));
    requireValue(cells.length===cols.length,`${kind} rows changed`);
    const cell=key=>cells[cols.indexOf(key)],label=cell(heading);
    requireValue(label&&!labels.has(label),`${kind} rows changed`);labels.add(label);
    const atp=cell('ATP');
    return {label,...(king && atp && atp!=='—'?{averageTicketPrice:price(atp)}:{}),gross:observation(trackAdvanceGross(cell('Gross (₹)'))),sharePercent:percent(cell('%')),tickets:observation(count(cell('Tickets'))),shows:count(cell('Shows')),occupancy:observation(percent(cell('Occupancy'))),soldOut:null,language:'all'};
   });
   requireValue(rows.length>0,`${kind} rows missing`);return rows;
  };
  const cities=table('Top Cities','City'),states=table('State-wise','State'),languageTotals=table('Language-wise','Language').map(row=>({...row,language:row.label.toLowerCase()})),formats=table('Format-wise','Format');
  for(const rows of [states,languageTotals,formats]){
   requireValue(rows.reduce((v,r)=>v+r.tickets.value,0)===summary.tickets.value&&rows.reduce((v,r)=>v+r.shows,0)===summary.shows,'breakdown counts disagree');
   requireValue(Math.abs(rows.reduce((v,r)=>v+r.gross.value,0)-summary.gross.value)<.005*(rows.length+1),'breakdown gross disagrees');
  }
  // The reconciled opening-day table includes unclassified shows outside the film metadata.
  requireValue(languageTotals.every(row=>film.inLanguage?.some(language=>language.toLowerCase()===row.language)
   || king && ['bengali','unknown'].includes(row.language)),'language changed');
  const extra={};
  if(king){
   requireValue(cities.length<=summary.cities && cities.reduce((sum,row)=>sum+row.tickets.value,0)<=summary.tickets.value,'city counts invalid');
   extra.chains=cinemaChains(panel,summary);
   if(panel.find('.tt-ac-area-table').length){
    const areas=table('AP/TG Area-wise','Territory');
    const total=table('AP/TG Area-wise','Territory','tfoot tr').find(row=>row.label==='Total AP + TG');
    requireValue(total && areas.reduce((n,row)=>n+row.tickets.value,0)===total.tickets.value &&
     areas.reduce((n,row)=>n+row.shows,0)===total.shows && total.tickets.value<=summary.tickets.value,'area counts invalid');
    Object.assign(extra,{areas,areaTotal:total});
   }
  }
  const day=1+Math.round((Date.parse(showDate)-Date.parse(film.dateCreated))/86400000);
  return {...extra,sourceUrl:url,importedAt:at,updatedAt:dataAsOf,dataAsOf,period:'day',periodLabel:`Day ${day}`,showDate,summary,cities,states,languageTotals,formats,showTimes:[],fillBands:[],dates:[{...summary,label:`Day ${day}`,showDate,releaseDay:day,language:'all'}],missingSections:['showTimes','fillBands'],blockedSeatAdjustments:false};
 }).filter(Boolean).sort((a,b)=>a.showDate.localeCompare(b.showDate));
 // Additional explicitly dated panels are separate observations. Publish only
 // the release-day panel and still reconcile the card headline with that scope.
 const report=reports.find(day=>day.showDate===film.dateCreated);
 requireValue(report,'opening day missing');
 requireValue(trackAdvanceGross(card.headline)===report.summary.gross.value,'headline scope disagrees');
 for(const [labels,value]of [[['Tickets Booked','Tickets'],report.summary.tickets.value],[['Shows'],report.summary.shows],[['Theatres'],report.summary.cinemas]]){
  const tiles=card.tiles?.filter(tile=>labels.includes(tile.label));
  requireValue(tiles?.length===1,'headline labels changed');requireValue(count(tiles[0].value)===value,'headline counts disagree');
 }
 requireValue(updatedAt===report.dataAsOf,'revision disagrees');
 if(previous.source.advanceBookingUrl===url)requireValue(Date.parse(report.dataAsOf)>=Date.parse(previous.source.advanceUpdatedAt || 0),'revision regressed');
 const records=[{id:`tracktollywood|${slug}|${report.showDate}|India|all|advance_booking_gross`,movieId:previous.source.id,collectionDate:report.showDate,reportingPeriod:report.showDate,releaseDay:1,territory:'India',language:'all',currency:'INR',metric:'advance_booking_gross',scope:'daily',amount:report.summary.gross.value,unit:'crore',status:null,sourceUrl:url,importedAt:at,tickets:report.summary.tickets.value,shows:report.summary.shows,occupancyPercent:report.summary.occupancy.value,periodLabel:report.periodLabel}];
 const {advanceHeadline:_oldHeadline,...base}=previous;
 return {...base,source:{...previous.source,sourceName:'TrackTollywood',advanceBookingUrl:url,advanceReportUrl:url,verifiedTitle:film.name,availableLanguages:film.inLanguage,advanceFetchedAt:at,advanceUpdatedAt:report.dataAsOf,sourceUpdatedAt:report.dataAsOf,lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at},records:[...previous.records.filter(r=>r.metric!=='advance_booking_gross'),...records],advanceReport:report,advanceDayReports:[],advanceUnavailable:false,advanceReportUnavailable:false,advanceDayReportsUnavailable:false,lastCheckedAt:at,stale:false};
}
