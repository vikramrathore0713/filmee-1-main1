import {collectJob} from '../collection/runtime.js';
import {requestSource} from './source-request.js';
import {KING_ID,KING_URL,validOverseasAdvance,latestOverseasAdvance} from '../../utils/overseasAdvance.js';
import seed from './king-snapshot.json' with {type:'json'};

const job=(preview=process.env.VERCEL_ENV==='preview')=>preview?'preview-king-overseas':'king-overseas';
const count=n=>Number.isSafeInteger(n)&&n>=0;
function check(ok){if(!ok)throw Object.assign(new Error('Invalid King presales'),{code:'king_source_invalid'});}

export function parseKing(feed,now=new Date()){
 const {asOf,release,countries}=feed;
 check(feed.film==='King'&&release==='2026-12-24'&&feed.demo===false&&Array.isArray(countries)
  &&Date.parse(asOf)<=+now+300000&&new Set(countries.map(c=>c.iso)).size===countries.length);
 const markets=[];
 for(const c of countries){
  if(c.iso==='IN')continue;
  const blocked=c.blocked??0;
  check(/^[A-Z]{2}$/.test(c.iso)&&count(c.tickets)&&count(blocked)&&blocked<=c.tickets&&count(c.usd));
  if(!c.tickets)continue;
  check(['counted','listed'].includes(c.src)&&typeof c.name==='string'&&c.name.length<=80&&count(c.shows)&&count(c.cinemas));
  const tickets=c.tickets-blocked;
  const currency=({GB:'GBP',AU:'AUD'})[c.iso]||'USD';
  const usd=c.usd*tickets/c.tickets;
  const cities=(c.cities||[]).filter(x=>count(x.t)&&typeof x.n==='string'&&x.n.length<=100)
   .sort((a,b)=>b.t-a.t).slice(0,10).map(x=>({label:x.n,tickets:x.t,shows:count(x.sh)?x.sh:null,seats:null}));
  markets.push({id:({GB:'uk',US:'us',CA:'ca',AU:'au'})[c.iso]||'market-'+c.iso.toLowerCase(),
   label:c.name,currency,tickets,usd,shows:c.shows,cinemas:c.cinemas,cities,
   estimatedGross:currency==='USD'?Math.floor(usd):Math.round(c.gross*tickets/c.tickets),
   partial:c.src==='listed',scope:c.src==='listed'?'Source estimate':'Tracked presales',
   note:blocked?blocked+' blocked seats excluded from tickets sold.':'Boxoffy presales across tracked cinemas.'});
 }
 // Boxoffy rounds after summing sold-only USD. Allocate remaining dollars
 // by fractional remainder so displayed countries reconcile to the headline.
 const sum=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
 const total=Math.round(sum(markets,'usd'));
 let remaining=total-markets.reduce((n,m)=>n+Math.floor(m.usd),0);
 for(const m of [...markets].sort((a,b)=>b.usd%1-a.usd%1)){
  const amount=Math.floor(m.usd)+(remaining-- > 0?1:0);
  if(m.currency==='USD')m.estimatedGross=amount;else m.usdEquivalent=amount;
  delete m.usd;
 }
 const north=markets.filter(m=>['us','ca'].includes(m.id));
 const aggregate=(id,label,rows,estimatedGross)=>({id,label,currency:'USD',tickets:sum(rows,'tickets'),estimatedGross,
  countryCount:rows.length,partial:false,scope:'Tracked presales',note:'Tickets sold excluding blocked seats. Estimated values exclude India.'});
 const regions=[aggregate('worldwide','Overseas',markets,total),aggregate('north-america','North America',north,sum(north,'estimatedGross')),...markets];
 const fetchedAt=now.toISOString();
 const data={schemaVersion:1,sourceUrl:KING_URL,fetchedAt,usScanAt:asOf,regions,dates:[],formats:[],languages:[],cities:[],detailScope:''};
 check(validOverseasAdvance(data));
 return {source:{id:KING_ID,sourceName:'Boxoffy',sourceMovieId:null,canonicalUrl:KING_URL,overseasBookingUrl:KING_URL,
  advanceOnly:true,verifiedTitle:'King',filmeeTitle:'King',releaseYear:2026,releaseDate:release,tmdbId:1145110,
  filmeeMovieId:'1145110',posterPath:null,availableLanguages:['Hindi'],lastSuccessfulFetch:fetchedAt,lastDetailSuccessfulFetch:fetchedAt,sourceUpdatedAt:asOf},
  records:[],overseasAdvance:data,overseasAdvanceUnavailable:false,lastCheckedAt:fetchedAt,stale:false};
}

export function collectKing(db,{fetcher=fetch,clock=Date.now,preview}={}){
 return collectJob(db,job(preview),async()=>{
  const body=await requestSource(KING_URL+'-live.json',{fetcher});
  return parseKing(JSON.parse(body),new Date(clock()));
 },{clock,sourceName:'Boxoffy King',sourceTimestamp:m=>m.source.sourceUpdatedAt,records:m=>m.overseasAdvance.regions.length-2,
  publish:(_tx,m,old)=>{
   const prior=old||seed;
   check(Date.parse(m.source.sourceUpdatedAt)>=Date.parse(prior.source.sourceUpdatedAt));
   check(prior.overseasAdvance.regions.every(r=>m.overseasAdvance.regions.some(next=>next.id===r.id)));
  }});
}

export async function withKing(db,catalog){
 let record;
 try{if(db)record=(await db.doc('collection_pipeline/'+job()).get()).data();}catch{/* verified seed */}
 const saved=record?.snapshot;
 const movie=saved?.source?.id===KING_ID&&saved.overseasAdvance?.sourceUrl===KING_URL&&latestOverseasAdvance(seed.overseasAdvance,saved.overseasAdvance)===saved.overseasAdvance?saved:seed;
 return {...catalog,movies:[...catalog.movies.filter(m=>m.source.id!==KING_ID),{...movie,overseasAdvanceUnavailable:!!record?.failure}]};
}
