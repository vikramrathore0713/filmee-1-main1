import {collectJob} from '../collection/runtime.js';
import {sourceTransport} from '../collection/provider.js';
import {boxOfficeToday} from '../../utils/boxOfficeRelease.js';
import {isKingIndia} from '../../utils/kingAdvance.js';
import {newestReport} from './advance-report.js';
import {fetchBookingRecoveryCatalog} from './upcoming-source.js';
import seed from './king-india-snapshot.json' with {type:'json'};

import {parseTrackAdvance} from './tracktollywood-ramayana.js';
import {requestSource} from './source-request.js';

const trackKingUrl='https://tracktollywood.com/box-office-collection/king/';
const trackOnly=()=>process.env.KING_INDIA_ADVANCE_SOURCE==='tracktollywood';
const trackSeed=()=>({
 ...seed,
 source:{...seed.source,sourceName:'TrackTollywood',advanceBookingUrl:trackKingUrl,advanceReportUrl:trackKingUrl,
  canonicalUrl:trackKingUrl,sourceUpdatedAt:null,advanceUpdatedAt:null,advanceFetchedAt:null,lastSuccessfulFetch:null,
  lastDetailSuccessfulFetch:null,advanceTrackingVerifiedAt:null},
 records:[],advanceHeadline:undefined,advanceReport:undefined,advanceDayReports:[],
 advanceUnavailable:true,advanceReportUnavailable:true,advanceDayReportsUnavailable:true,
});
export function parseTrackKingIndia(html,at,previous=trackSeed()){
 const movie=parseTrackAdvance(html,at,previous,{url:trackKingUrl,title:'King',director:'Siddharth Anand',slug:'king'});
 return {...movie,source:{...movie.source,canonicalUrl:trackKingUrl,advanceTrackingVerifiedAt:at,
  advanceAvailableLanguages:movie.advanceReport.languageTotals.map(row=>row.label)}};
}

const job=(preview=process.env.VERCEL_ENV==='preview')=>
 `${preview?'preview-':''}king-india${trackOnly()?'-opening':''}`;
export const trackingKingIndia=()=>boxOfficeToday()<seed.source.releaseDate;

export async function readKingIndia(db,preview){
 let record;
 try{if(db)record=(await db.doc('collection_pipeline/'+job(preview)).get()).data();}catch{/* Verified fallback below. */}
 const saved=record?.snapshot;
 if(trackOnly()){
  const movie=isKingIndia(saved)&&saved.source.advanceBookingUrl===trackKingUrl
   &&saved.source.releaseDate===seed.source.releaseDate&&saved.advanceReport?.showDate===seed.source.releaseDate
   &&saved.advanceReport.blockedSeatAdjustments===false?saved:trackSeed();
  return {...movie,storage:db?'firestore':'verified-snapshot',stale:!!record?.failure || !!movie.advanceUnavailable,
   lastCheckedAt:record?.lastAttemptAt || movie.source.advanceFetchedAt};
 }
 const movie=isKingIndia(saved)&&saved.source.advanceBookingUrl===seed.source.advanceBookingUrl
  &&saved.source.releaseDate===seed.source.releaseDate&&saved.advanceReport?.dates
  &&Date.parse(saved.source.sourceUpdatedAt)>=Date.parse(seed.source.sourceUpdatedAt)?saved:seed;
 return {...movie,storage:db?'firestore':'verified-snapshot',stale:!!record?.failure,
  lastCheckedAt:record?.lastAttemptAt || movie.source.advanceFetchedAt};
}

// The catalogue lease and document size must not gate a single-film refresh.
// The same leased collector serves the schedule, recovery and the refresh button.
export function collectKingIndia(db,{fetcher=sourceTransport(db,fetch),preview}={}){
 return collectJob(db,job(preview),async()=>{
  const previous=await readKingIndia(db,preview);
  if(trackOnly()){
   const html=await requestSource(trackKingUrl,{fetcher,options:{redirect:'error'}});
   const movie=parseTrackKingIndia(html,new Date().toISOString(),previous);
   if(Buffer.byteLength(JSON.stringify(movie))>900000)throw {code:'database_report_size'};
   return movie;
  }
  const {movies:[movie]}=await fetchBookingRecoveryCatalog('Hindi',[previous],previous.source.id,fetcher,{force:true});
  if(!movie || movie.advanceUnavailable || !movie.advanceReport?.dates){
   const {tracker,report}=movie?.refreshDiagnostics || {};
   throw [tracker,report].find(item=>item?.status==='failed') || {code:'missing_expected_data'};
  }
  if(!movie.source.sourceUpdatedAt || Date.parse(movie.source.sourceUpdatedAt)<Date.parse(previous.source.sourceUpdatedAt))throw {code:'source_timestamp_regression'};
  // Headline, all-dates report and day reports can be published at different
  // times. Preserve verified tables on a partial update or a rotated day.
  movie.advanceHeadline=newestReport(movie.advanceHeadline,previous.advanceHeadline);
  if(movie.advanceReportUnavailable)movie.advanceReport=previous.advanceReport;
  const days=new Map(previous.advanceDayReports.map(day=>[day.sourceUrl,day]));
  for(const day of movie.advanceDayReports || [])days.set(day.sourceUrl,newestReport(day,days.get(day.sourceUrl)));
  movie.advanceDayReports=[...days.values()].sort((a,b)=>a.showDate.localeCompare(b.showDate));
  delete movie.refreshDiagnostics;
  if(Buffer.byteLength(JSON.stringify(movie))>900000)throw {code:'database_report_size'};
  return movie;
 },{sourceTimestamp:m=>m.source.sourceUpdatedAt});
}
