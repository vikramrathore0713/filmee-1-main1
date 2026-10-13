// Independent read-only audit: compare public app rows with Sacnilk's raw DATES.
// No application parser, database access or stored fixture is used here.
import assert from 'node:assert/strict';

const apiUrl=process.argv[2];
if(!apiUrl)throw new Error('Usage: node scripts/check-released-advance-parity.mjs <public box-office API URL>');
const sourceId='sacnilk-drishyam-conclusion-2026';
const trackerUrl='https://www.sacnilk.com/livetracker/drishyam_3_hindi_2026_Advance-Booking-Live';
const read=async url=>{
 const response=await fetch(url,{signal:AbortSignal.timeout(40_000)});
 assert(response.ok,`Read failed: ${response.status} ${url}`);return response.text();
};
let error;
for(let attempt=0;attempt<3;attempt++){
 try{
  const html=await read(trackerUrl);
  const film=JSON.parse(html.match(/const\s+FILM\s*=\s*([^\n]+);/)?.[1] || 'null');
  assert.equal(film?.name,'Drishyam 3: The Conclusion');
  const dates=JSON.parse(html.match(/const\s+DATES\s*=\s*([^\n]+);/)?.[1] || 'null');
  assert(Array.isArray(dates) && dates.length>0,'Source show-date rows missing');
  const url=new URL(apiUrl);url.searchParams.set('language','Hindi');url.searchParams.set('movie',sourceId);
  url.searchParams.set('parity',`${Date.now()}-${attempt}`);
  const payload=JSON.parse(await read(url));const movie=payload.movies?.find(movie=>movie.source.id===sourceId);
  assert(movie,'Drishyam 3 missing from app');
  assert.equal(movie.source.advanceBookingUrl,trackerUrl,'Tracker is not registered');
  const rows=movie.records.filter(row=>row.metric==='advance_booking_gross');
  const newest=Math.max(...rows.map(row=>Date.parse(row.importedAt)));
  assert(Number.isFinite(newest) && Date.now()-newest<60*60_000,'App booking rows are more than one hour old');
  for(const date of dates){
   assert(/^(Premiere|Day \d+)$/.test(date.label) && /^2026-\d{2}-\d{2}$/.test(date.sd),'Unverified source show date');
   const matches=rows.filter(row=>row.collectionDate===date.sd && row.language==='hindi');
   assert.equal(matches.length,1,`Expected one Hindi booking row for ${date.sd}`);
   const row=matches[0];assert(Number.isFinite(date.gross) && date.gross>=0,'Invalid source gross');
   assert(Math.abs(row.amount-date.gross)<1e-8,`${date.sd} gross differs: app ${row.amount}, source ${date.gross}`);
   for(const field of ['tickets','shows'])assert.equal(row[field],date[field],`${date.sd} ${field} differs`);
  }
  console.log(JSON.stringify({movie:sourceId,matchedDates:dates.length,bookingFetchedAt:new Date(newest).toISOString(),verifiedAt:new Date().toISOString()}));
  error=null;break;
 }catch(cause){error=cause;}
}
if(error)throw error;
