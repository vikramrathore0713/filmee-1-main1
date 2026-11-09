import {load} from 'cheerio';
import {fetchPage} from './sacnilk.js';
import {trackAdvanceGross} from './tracktollywood-ramayana.js';
import {annotateCollections,selectObservations,collectionView} from '../../utils/collectionModel.js';
import {normalize} from './match.js';
const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
const origin='https://tracktollywood.com';
let directory;
/** Discovery is only a hint. Every page must verify title, date and director. */
export async function discoverCollectionMapping(source,fetcher,deadline){
 if(!source.releaseDate||!source.identityEvidence?.director)return null;
 if(!directory||directory.expires<Date.now()){
  const $=load(await fetchPage(origin+'/box-office-collection/',fetcher,deadline));
  const links=$('a[href]').toArray().map(a=>({url:$(a).attr('href'),title:clean($(a).find('h2,h3').first().text()||$(a).text())})).filter(a=>{try{const u=new URL(a.url);return u.origin===origin&&/^\/box-office-collection\/[a-z0-9-]+\/$/.test(u.pathname)&&!u.search;}catch{return false;}});
  directory={expires:Date.now()+300000,links};
 }
 const matches=[...new Set(directory.links.filter(a=>normalize(a.title)===normalize(source.verifiedTitle)).map(a=>a.url))];
 return matches.length===1?matches[0]:null;
}
export function parseTrackCollections(html,url,previous,at){
 const $=load(html),graph=$('script[type="application/ld+json"]').toArray().flatMap(el=>{try{const j=JSON.parse($(el).text());return j['@graph']||[j];}catch{return [];}});
 const film=graph.find(j=>j['@type']==='Movie'),card=JSON.parse($('#tt-mv-card-data').text()||'{}');
 const expected=previous.source;
 if(new URL(url).origin!==origin||$('link[rel="canonical"]').attr('href')!==url||film?.url!==url||normalize(film.name)!==normalize(expected.verifiedTitle)||film.dateCreated!==expected.releaseDate||!expected.identityEvidence?.director||normalize(film.director?.name)!==normalize(expected.identityEvidence.director)||card.headlineLabel!=='India Gross'||card.url!==url)throw new Error('Collection mapping identity or metric changed');
 const timestamp=value=>{const match=clean(value).match(/(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) IST/);if(!match)throw new Error('Collection update time missing');const stamp=new Date(`${match[1]}T${match[2]}:00+05:30`).toISOString();if(Date.parse(stamp)>Date.parse(at)+60000)throw new Error('Collection clock ahead');return stamp;};
 const updated=timestamp(card.updated),records=[],insights=[];
 $('.tt-ac-section-group--today .tt-ac-day-panel').each((_,node)=>{
  const panel=$(node),day=Number(panel.attr('data-day')),date=panel.attr('data-date');
  const expectedDate=new Date(Date.parse(expected.releaseDate+'T12:00:00Z')+(day-1)*86400000).toISOString().slice(0,10);
  if(!Number.isInteger(day)||day<0||day>1500||date!==expectedDate)throw new Error('Collection reporting date changed');
  const financialUpdatedAt=timestamp(panel.find('.tt-ac-daily-stats-updated').text());
  const values=new Map();panel.find('.tt-ac-daily-stat').each((_,el)=>values.set(clean($(el).find('.tt-ac-daily-stat-label').text()),clean($(el).find('.tt-ac-daily-stat-value').text())));
  if(!values.has('Gross'))throw new Error('Collection gross missing');
  const partial=date>=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(updated));const amount=trackAdvanceGross(values.get('Gross'));
  records.push({id:`track|${expected.id}|${date}|india_gross`,movieId:expected.id,metric:'india_gross',scope:'daily',language:'all',territory:'India',currency:'INR',unit:'crore',amount,collectionDate:date,reportingPeriod:date,releaseDay:day,status:partial?'live_estimate':null,coverage:partial?'partial':'reported',financialUpdatedAt,sourceUrl:url,importedAt:at});
  const number=(value,percent=false)=>{if(value==null)return null;const raw=value.replace(/[₹,%\s]/g,'');if(!/^\d+(?:\.\d+)?$/.test(raw))throw new Error('Invalid audience figure');const n=Number(raw);if(percent&&n>100)throw new Error('Invalid occupancy');return n;};
  const summary={tickets:number(values.get('Tickets')),shows:number(values.get('Shows')),occupancyPercent:number(values.get('Occupancy'),true),averageTicketPrice:number(values.get('ATP'))};
  const breakdowns=[];
  panel.find('.tt-ac-table-wrap').each((_,wrap)=>{
   const label=$(wrap).attr('data-snapshot')||'';const kind=/Top Cities/.test(label)?'cities':/State-wise/.test(label)?'states':/Format/.test(label)?'formats':/Language/.test(label)?'languages':/Time Slots/.test(label)?'slots':null;
   if(!kind)return;
   const heads=$(wrap).find('thead th').toArray().map(h=>clean($(h).text()).toLowerCase());
   $(wrap).find('tbody tr').slice(0,30).each((_,tr)=>{
    const cells=$(tr).children('th,td'),name=clean($(tr).find('th[scope="row"]').text());if(!name)return;
    const field=heading=>{const i=heads.findIndex(h=>h===heading);return i>=0?number(clean(cells.eq(i).text()),heading==='occupancy'):null;};
    const raw=$(tr).find('[data-gross]').attr('data-gross');if(raw&&!/^\d+(?:\.\d+)?$/.test(raw))throw new Error('Invalid breakdown gross');
    breakdowns.push({kind,label:name,amount:raw?Number(raw)/1e7:null,tickets:field('tickets'),shows:field('shows'),occupancyPercent:field('occupancy')});
   });
  });
  insights.push({date,language:'all',...summary,breakdowns,financialUpdatedAt,coverage:partial?'partial':'reported',sourceUrl:url});
 });
 if(!records.length)throw new Error('Collection day rows missing');
 return annotateCollections({...previous,source:{...expected,sourceName:'TrackTollywood',trackCollectionUrl:url,collectionSourceUrl:url,collectionsUpdatedAt:updated},records,collectionInsights:insights},at);
}
export function reconcileCollections(previous,candidates,at){
 const valid=candidates.filter(Boolean).map(m=>annotateCollections(m,at)).filter(m=>!m.records.some(n=>n.metric==='india_net'&&m.records.some(g=>g.metric==='india_gross'&&g.language===n.language&&g.scope===n.scope&&g.collectionDate===n.collectionDate&&g.reportingCutoff===n.reportingCutoff&&g.amount<n.amount)));if(!valid.length)return previous;
 const records=selectObservations(valid.flatMap(m=>m.records));
 for(const metric of ['india_net','india_gross','overseas_gross','worldwide_gross']){
  for(const language of new Set(records.filter(r=>r.metric===metric).map(r=>r.language))){
   const view=collectionView({records},language,metric);
   if(!view.complete||view.amount==null)continue;
   const old=records.find(r=>r.metric===metric&&r.language===language&&r.scope==='cumulative'&&r.reportingCutoff===view.cutoff);
   if(old&&old.amount===view.amount)continue;
   if(old)records.splice(records.indexOf(old),1);
   const last=view.rows.at(-1);records.push({...last,id:`filmee|${previous.source.id}|${language}|${metric}|${view.cutoff}|cumulative`,scope:'cumulative',collectionDate:null,reportingPeriod:'to-date',reportingCutoff:view.cutoff,releaseDay:null,amount:view.amount,coverage:view.coverage});
  }
 }
 const mapping=valid.find(m=>m.source.trackCollectionUrl)?.source.trackCollectionUrl;
 // A financial-only refresh must not erase previously verified tracking.
 const selectedInsights=new Map();
 for(const insight of [...(previous.collectionInsights||[]),...valid.flatMap(m=>m.collectionInsights||[])]){
  const key=JSON.stringify([insight.date,insight.language]),old=selectedInsights.get(key);
  if(!old || Date.parse(insight.financialUpdatedAt)>=Date.parse(old.financialUpdatedAt))selectedInsights.set(key,insight);
 }
 const insights=[...selectedInsights.values()];
 return {...valid[0],source:{...previous.source,...valid[0].source,lastSuccessfulFetch:at,lastDetailSuccessfulFetch:at,...(mapping?{trackCollectionUrl:mapping}:{}),selectionRule:'matching period and scope, latest financial revision, then higher comparable figure',collectionSources:valid.map(m=>({name:m.source.sourceName,url:m.source.collectionSourceUrl||m.source.canonicalUrl,role:'Validated observations'}))},records:[...(previous.records||[]).filter(r=>r.metric==='advance_booking_gross'),...records],...(insights.length?{collectionInsights:insights}:{})};
}
export async function supplementCollections(movie,{fetcher=fetch,deadline=AbortSignal.timeout(12000),at=new Date().toISOString()}={}){
 if(movie.source.releaseDate&&Date.parse(at)-Date.parse(movie.source.releaseDate)>60*86400000)return annotateCollections(movie,at);
 try{const url=movie.source.trackCollectionUrl||await discoverCollectionMapping(movie.source,fetcher,deadline);if(!url)return annotateCollections(movie,at);const track=parseTrackCollections(await fetchPage(url,fetcher,deadline),url,movie,at);return reconcileCollections(movie,[movie,track],at);}catch{return annotateCollections(movie,at);}
}

/** A verified second-provider mapping remains usable when the primary fails. */
export async function fetchMappedCollections(previous,{fetcher=fetch,at=new Date().toISOString(),deadline=AbortSignal.timeout(12000)}={}){
 const url=previous.source.trackCollectionUrl;
 if(!url)return null;
 const checked=parseTrackCollections(await fetchPage(url,fetcher,deadline),url,previous,at);
 return reconcileCollections(previous,[previous,checked],at);
}
