export const KING_ID='overseas-king-1145110';
export const KING_PUBLIC_URL='/box-office/'+KING_ID;
export const KING_URL='https://www.boxoffy.com/king';
// Overseas source checks can recover while visited even if scheduled CI is down.
export const OVERSEAS_REFRESH_INTERVAL_MS=30*60000;
// Source-published numeric table rows need stable IDs even when the provider
// does not declare a separate two-letter JavaScript country object.
export function publishedOverseasMarketId(label){
 if(typeof label!=='string'||!label.trim()||label.length>80)return null;
 const slug=label.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 return slug&&slug.length<=100?`market-source-${slug}`:null;
}
export function validOverseasAdvance(data){
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const row=r=>r&&typeof r.label==='string'&&r.label.length<=150&&count(r.tickets)&&(r.shows===null||count(r.shows))&&(r.seats===null||count(r.seats)&&r.tickets<=r.seats);
 return !!data&&data.schemaVersion===1&&[KING_PUBLIC_URL,KING_URL,'https://www.boxoffy.com/ramayana'].includes(data.sourceUrl)&&Number.isFinite(Date.parse(data.fetchedAt))&&Number.isFinite(Date.parse(data.usScanAt))
  &&Array.isArray(data.regions)&&data.regions.length>=4&&data.regions.length<=260&&['worldwide','north-america'].includes(data.regions[0]?.id)&&new Set(data.regions.map(r=>r.id)).size===data.regions.length&&data.regions.every(r=>(['worldwide','north-america','us','ca','au','uk'].includes(r.id)||/^market-(?!(?:us|ca|na|uk|au)$)[a-z]{2,3}$/.test(r.id)||data.regions[0].id==='worldwide'&&typeof r.id==='string'&&r.id===publishedOverseasMarketId(r.label))&&typeof r.label==='string'&&r.currency===(r.id==='au'?'AUD':r.id==='uk'?'GBP':'USD')&&count(r.tickets)&&count(r.estimatedGross)&&typeof r.partial==='boolean'&&typeof r.note==='string'&&typeof r.scope==='string'&&['countLabel','datesScope'].every(key=>r[key]===undefined||typeof r[key]==='string'&&r[key].length>0&&r[key].length<=150)&&(r.usdEquivalent===undefined||count(r.usdEquivalent))&&(r.dates===undefined||Array.isArray(r.dates)&&r.dates.length<=20&&r.dates.every(row))&&(r.listedCinemas===undefined||count(r.listedCinemas)&&count(r.listedShows))&&(!['ca','uk'].includes(r.id)||count(r.shows)&&count(r.cinemas))&&(r.id!=='au'||count(r.shows)&&count(r.cinemas)||data.regions[0].id==='worldwide'&&r.shows===undefined&&r.cinemas===undefined))
  &&['north-america','us','ca','au'].every(id=>data.regions.some(r=>r.id===id))
  &&['formatScope','languageScope'].every(key=>data[key]===undefined||typeof data[key]==='string'&&data[key].length>0&&data[key].length<=150)
   &&validWorldwide(data.regions)
  &&([KING_PUBLIC_URL,KING_URL].includes(data.sourceUrl) ? data.regions[0].id==='worldwide'&&data.regions.every(r=>!r.cities||Array.isArray(r.cities)&&r.cities.length<=10&&r.cities.every(row))&&['dates','formats','languages','cities'].every(k=>Array.isArray(data[k])&&!data[k].length)&&data.detailScope===''
  : ['dates','formats','languages','cities'].every(k=>Array.isArray(data[k])&&data[k].length>0&&data[k].length<=100&&data[k].every(row))
  &&data.dates.every(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.label))&&typeof data.detailScope==='string'&&data.detailScope.length<=150&&data.detailScope.split(', ').every(date=>data.dates.some(row=>row.label===date)));
}
function validWorldwide(regions){
 const world=regions.find(r=>r.id==='worldwide');if(!world)return true;
 const parts=regions.filter(r=>!['worldwide','us','ca'].includes(r.id));
 return world.countryCount===parts.length+1&&['north-america','uk','au'].every(id=>parts.some(r=>r.id===id))&&parts.every(r=>Number.isSafeInteger(r.currency==='USD'?r.estimatedGross:r.usdEquivalent))&&world.tickets===parts.reduce((n,r)=>n+r.tickets,0)&&world.estimatedGross===parts.reduce((n,r)=>n+(r.currency==='USD'?r.estimatedGross:r.usdEquivalent),0);
}
export const defaultOverseasRegion=data=>data?.regions.find(region=>region.id==='worldwide') || data?.regions[0];
/** Overseas observations have their own clock, independent of India imports. */
export function freshOverseasAdvance(movie,now=Date.now()){
 const data=movie?.overseasAdvance,checked=Date.parse(data?.fetchedAt || '');
 return !movie?.overseasAdvanceUnavailable&&validOverseasAdvance(data)&&checked<=now+60000&&now-checked<OVERSEAS_REFRESH_INTERVAL_MS;
}
export const standaloneOverseas=movie=>!!movie?.overseasAdvance&&movie.source?.advanceOnly&&!movie.source.advanceBookingUrl;
function sameCountryObservations(previous,incoming){
 const countries=data=>data.regions.filter(r=>r.id!=='worldwide').map(r=>[r.id,r.currency,r.tickets,r.estimatedGross,r.shows,r.seats,r.cinemas,r.listedShows,r.listedCinemas,r.dates]).sort((a,b)=>a[0].localeCompare(b[0]));
 return JSON.stringify(countries(previous))===JSON.stringify(countries(incoming))&&['dates','formats','languages','cities','detailScope'].every(key=>JSON.stringify(previous[key])===JSON.stringify(incoming[key]));
}
export function latestOverseasAdvance(previous,incoming){
 if(!validOverseasAdvance(incoming))return previous;
 if(!validOverseasAdvance(previous))return incoming;
 if(previous.regions.some(r=>r.id==='worldwide')&&!incoming.regions.some(r=>r.id==='worldwide'))return previous;
 const revision=Date.parse(incoming.usScanAt)-Date.parse(previous.usScanAt);
 // Older deployments can re-save the same country data without its worldwide roll-up.
 // Upgrade only identical observations; retain the complete capture's actual check time.
 if(revision===0&&!previous.regions.some(r=>r.id==='worldwide')&&incoming.regions.some(r=>r.id==='worldwide')&&sameCountryObservations(previous,incoming))return incoming;
 return revision>0 || revision===0&&Date.parse(incoming.fetchedAt)>=Date.parse(previous.fetchedAt)?incoming:previous;
}
export const overseasMoney=(value,currency='USD')=>`${currency==='AUD'?'A$':currency==='GBP'?'£':'$'}${new Intl.NumberFormat('en-US',{notation:'compact',maximumSignificantDigits:3}).format(value).replace(/K$/,'k')}`;
