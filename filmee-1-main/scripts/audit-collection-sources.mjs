import {mkdir,writeFile} from 'node:fs/promises';
import {parseBoxoffy} from '../server/box-office/boxoffy.js';
import {parseAdvanceReport} from '../server/box-office/advance-report.js';
import {parseUpcomingMovie} from '../server/box-office/upcoming-source.js';
import {diagnostic} from '../server/box-office/source-request.js';
import seed from '../server/box-office/boxoffy-snapshot.json' with {type:'json'};
await mkdir('collection-audit',{recursive:true});
const results=[];
async function capture(name,url,check){
 const started=Date.now();
 try{
  const response=await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'follow',headers:{'User-Agent':'FILMEE/1.0 (+https://filmeeweb.com)'}});
  if(!response.ok)throw Object.assign(new Error(`HTTP ${response.status}`),{httpStatus:response.status});
  const raw=await response.text();await writeFile(`collection-audit/${name}`,raw);
  let parsed;try{parsed=await check?.(raw);}catch(error){results.push({name,status:'validation_failed',...diagnostic(error,'parse'),message:error.message});return raw;}
  results.push({name,status:'retrieved',bytes:raw.length,elapsedMs:Date.now()-started,...(parsed?{validated:parsed}:{})});return raw;
 }catch(error){results.push({name,status:'failed',...diagnostic(error,'fetch')});return null;}
}
const json=await capture('boxoffy.json','https://www.boxoffy.com/ramayana-map.json');
await capture('boxoffy.html','https://www.boxoffy.com/ramayana',html=>{
 if(!json)throw new Error('JSON feed unavailable');
 const data=parseBoxoffy(JSON.parse(json),html,{id:'656908',title:seed.source.verifiedTitle,releaseDate:seed.source.releaseDate},new Date());
 return {sourceTimestamp:data.usScanAt,regions:data.regions.map(({id,currency,tickets,estimatedGross})=>({id,currency,tickets,estimatedGross}))};
});
for(const slug of ['Street_Fighter_2026','Jailer_2_2025']){
 const live=`https://www.sacnilk.com/livetracker/${slug}_Advance-Booking-Live`;
 let source;
 await capture(`${slug}-live.html`,live,html=>{const movie=parseUpcomingMovie(html,live,new Date().toISOString());source=movie.source;return {title:source.verifiedTitle,releaseDate:source.releaseDate,updatedAt:source.advanceUpdatedAt};});
 for(const period of ['Overall','Fourth_Day','Fifth_Day','Sixth_Day']){
  const url=`https://www.sacnilk.com/quicknews/${slug}_${period}_Advance_Booking_Report`;
  await capture(`${slug}-${period}.html`,url,html=>{if(!source)throw new Error('Tracker identity unavailable; article was retrieved but not validated');const r=parseAdvanceReport(html,url,new Date().toISOString(),source);return {sourceTimestamp:r.dataAsOf||r.updatedAt,missingSections:r.missingSections,dates:r.dates.map(d=>d.showDate)};});
 }
}
await capture('published-bms.json','https://www.filmeeweb.com/api/bookmyshow-interests?tracker=1',raw=>{const r=JSON.parse(raw);return {status:r.status,sourceUpdatedAt:r.sourceUpdatedAt,movies:r.movies?.map(({movieId,observedAt})=>({movieId,observedAt}))};});
await capture('published-overseas.json','https://www.filmeeweb.com/api/box-office?language=Hindi&movie=overseas-ramayana-656908',raw=>{const r=JSON.parse(raw),m=r.movies?.[0];return {refreshConfigured:r.refreshConfigured,sourceUpdatedAt:m?.overseasAdvance?.usScanAt,fetchedAt:m?.overseasAdvance?.fetchedAt,unavailable:m?.overseasAdvanceUnavailable};});
console.log(JSON.stringify({event:'read_only_source_audit',attemptedAt:new Date().toISOString(),results},null,2));
await writeFile('collection-audit/results.json',JSON.stringify(results,null,2));
