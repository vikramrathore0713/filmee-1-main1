import {load} from 'cheerio';
import {supplementCollections,fetchMappedCollections} from './collection-providers.js';
import snapshot from './catalog-snapshot.json' with {type:'json'};
import {fetchPage,parseSourceMovie} from './sacnilk.js';
import {parseAdvance} from './advance.js';
import {advanceMetadata} from './advance.js';
import {advanceUrl} from './upcoming-source.js';
import {matchMovie} from './match.js';
import {applyImport,failureState} from './store.js';
import {diagnostic} from './source-request.js';
export async function refreshDetail(db,movie,{fetcher=fetch}={}){
 const ref=db.doc(`box_office_movies/${movie.source.id}`);const old=(await ref.get()).data()||snapshot.details[movie.source.id]||movie;
 const attemptedAt=new Date().toISOString();let stage='fetch';
 if(old.nextAttemptAt>attemptedAt)return {source:{...movie.source},records:[],detailRefresh:{attemptedAt,status:'failed',stage:'fetch',code:'import_cooldown',retryAfterMs:Date.parse(old.nextAttemptAt)-Date.parse(attemptedAt)}};
 try {
 const deadline=AbortSignal.timeout(15000);const html=await fetchPage(movie.source.canonicalUrl,fetcher,deadline);
 stage='parse';
 let incoming=parseSourceMovie(html,movie.source.canonicalUrl,new Date().toISOString(),movie.source);
 if(movie.source.tmdbId)Object.assign(incoming.source,{tmdbId:movie.source.tmdbId,filmeeMovieId:movie.source.filmeeMovieId,posterPath:movie.source.posterPath});
 else try{Object.assign(incoming.source,await matchMovie(incoming.source,deadline));}catch{/* Artwork discovery cannot invalidate verified collection figures. */}
 const $=load(html);const link=$('a[href]').toArray().map(el=>$(el).attr('href')).find(h=>/^\/livetracker\/[^/]+_Advance-Booking-Live$/.test(h));
 if(link&&!deadline.aborted){try{const url=advanceUrl(link);if(!url)throw new Error('Untrusted tracker');const tracker=await fetchPage(url,fetcher,deadline);const at=new Date().toISOString();incoming.records.push(...parseAdvance(tracker,url,at,incoming.source));Object.assign(incoming.source,{advanceBookingUrl:url,advanceOnly:false,advanceFetchedAt:at,advanceUpdatedAt:advanceMetadata(tracker).sourceUpdatedAt});}catch{/* Preserve previously imported bookings on an independent source failure. */}}
 incoming=await supplementCollections(incoming,{fetcher,at:attemptedAt});
 stage='database';
 await db.runTransaction(async tx=>{const current=(await tx.get(ref)).data()||old;if(incoming.source.tmdbId && incoming.source.tmdbId!==movie.source.tmdbId)tx.set(db.doc(`box_office_movie_matches/${incoming.source.tmdbId}`),{sourceId:incoming.source.id});const next={...applyImport({...current,records:(current.records||[]).filter(r=>r.metric==='advance_booking_gross')},incoming,new Date().toISOString()),detailUnavailable:false,detailRefresh:{attemptedAt,status:'validated'},source:{...incoming.source,lastDetailAttemptAt:new Date().toISOString()}};if(Buffer.byteLength(JSON.stringify(next))>900000)throw new Error('Detail exceeds safe document budget');tx.set(ref,next);});
 return {...incoming,source:{...incoming.source,lastDetailAttemptAt:new Date().toISOString()},detailRefresh:{attemptedAt,status:'validated'}};
 }catch(e){
  if(old.source.trackCollectionUrl){try{
   const fallback=await fetchMappedCollections(old,{fetcher,at:attemptedAt});
   if(fallback){const checked={...fallback,detailUnavailable:false,detailRefresh:{attemptedAt,status:'validated',providerFallback:true}};
    await db.runTransaction(async tx=>{const current=(await tx.get(ref)).data()||old;const saved=applyImport({...current,records:(current.records||[]).filter(r=>r.metric==='advance_booking_gross')},checked,attemptedAt);if(Buffer.byteLength(JSON.stringify(saved))>900000)throw new Error('Detail exceeds safe document budget');tx.set(ref,saved);});
    return checked;
   }
  }catch{/* Both providers failed: preserve saved observations below. */}}
  const failure=diagnostic(e,stage);await db.runTransaction(async tx=>{const current=(await tx.get(ref)).data()||old;tx.set(ref,{...failureState(current,new Date().toISOString(),String(e.message).slice(0,200)),detailRefresh:{attemptedAt,status:'failed',...failure}});});return {source:{...movie.source,lastDetailAttemptAt:new Date().toISOString()},records:[],detailRefresh:{attemptedAt,status:'failed',...failure}};}
}
