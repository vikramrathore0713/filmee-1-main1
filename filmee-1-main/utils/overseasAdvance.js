export function validOverseasAdvance(data){
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const row=r=>r&&typeof r.label==='string'&&r.label.length<=150&&count(r.tickets)&&(r.shows===null||count(r.shows))&&(r.seats===null||count(r.seats));
 return !!data&&data.schemaVersion===1&&data.sourceUrl==='https://www.boxoffy.com/ramayana'&&Number.isFinite(Date.parse(data.fetchedAt))&&Number.isFinite(Date.parse(data.usScanAt))
  &&Array.isArray(data.regions)&&[4,5].includes(data.regions.length)&&data.regions[0]?.id==='north-america'&&new Set(data.regions.map(r=>r.id)).size===data.regions.length&&data.regions.every(r=>['north-america','us','ca','au','uk'].includes(r.id)&&typeof r.label==='string'&&r.currency===(r.id==='au'?'AUD':r.id==='uk'?'GBP':'USD')&&count(r.tickets)&&count(r.estimatedGross)&&typeof r.partial==='boolean'&&typeof r.note==='string'&&typeof r.scope==='string'&&(r.dates===undefined||Array.isArray(r.dates)&&r.dates.length<=20&&r.dates.every(row))&&(r.listedCinemas===undefined||count(r.listedCinemas)&&count(r.listedShows))&&(!['ca','au','uk'].includes(r.id)||count(r.shows)&&count(r.cinemas)))
  &&['north-america','us','ca','au'].every(id=>data.regions.some(r=>r.id===id))
  &&['dates','formats','languages','cities'].every(k=>Array.isArray(data[k])&&data[k].length>0&&data[k].length<=100&&data[k].every(row))
  &&data.dates.every(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.label))&&typeof data.detailScope==='string'&&data.detailScope.length<=150&&data.detailScope.split(', ').every(date=>data.dates.some(row=>row.label===date));
}
export function latestOverseasAdvance(previous,incoming){
 if(!validOverseasAdvance(incoming))return previous;
 if(!validOverseasAdvance(previous))return incoming;
 const revision=Date.parse(incoming.usScanAt)-Date.parse(previous.usScanAt);
 return revision>0 || revision===0&&Date.parse(incoming.fetchedAt)>=Date.parse(previous.fetchedAt)?incoming:previous;
}
export const overseasMoney=(value,currency='USD')=>`${currency==='AUD'?'A$':currency==='GBP'?'£':'$'}${new Intl.NumberFormat('en-US',{notation:'compact',maximumSignificantDigits:3}).format(value).replace(/K$/,'k')}`;
