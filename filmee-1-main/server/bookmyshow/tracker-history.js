// Direct BMS observations use fixed EST periods, separate from imported dated
// reference tables. Import times are never mistaken for observation times.
const DAY=86400000,TOLERANCE=3*3600000;
export const interestSnapshotPeriod=timestamp=>new Date(Date.parse(timestamp)-5*3600000).toISOString().slice(0,10);
export async function saveBmsObservation(db,movieId,listing,count,clock=()=>new Date()){
 const period=interestSnapshotPeriod(listing.checkedAt),ref=db.doc(`bookmyshow_daily_snapshots/${movieId}_${listing.eventId}_${period}_EST`);
 await db.runTransaction(async tx=>{
  const previous=(await tx.get(ref)).data(),observations=previous?.observations || [];
  if(observations.some(row=>row.observedAt===listing.checkedAt && row.count===count))return;
  tx.set(ref,{movieId,eventId:listing.eventId,period,timezone:'Etc/GMT+5',origin:'bookmyshow',observations:[...observations,{count,publishedCount:listing.publishedCount,observedAt:listing.checkedAt,recordedAt:clock().toISOString()}].slice(-1000)});
 });
}
export function comparableBmsGain(count,observedAt,observations,days){
 const target=Date.parse(observedAt)-days*DAY;
 const baseline=observations.filter(row=>Number.isSafeInteger(row.count) && Number.isFinite(Date.parse(row.observedAt)) && Math.abs(Date.parse(row.observedAt)-target)<=TOLERANCE)
  .sort((a,b)=>Math.abs(Date.parse(a.observedAt)-target)-Math.abs(Date.parse(b.observedAt)-target) || Date.parse(a.observedAt)-Date.parse(b.observedAt))[0];
 return baseline?count-baseline.count:null;
}
export async function readBmsGains(db,movieId,listing,count){
 const dates=[...new Set([1,7].flatMap(days=>[-1,0,1].map(offset=>interestSnapshotPeriod(new Date(Date.parse(listing.checkedAt)-(days+offset)*DAY).toISOString()))))];
 const documents=await Promise.all(dates.map(period=>db.doc(`bookmyshow_daily_snapshots/${movieId}_${listing.eventId}_${period}_EST`).get()));
 const observations=documents.flatMap(doc=>{const record=doc.data();return record?.origin==='bookmyshow'?record.observations || []:[];});
 const gains={dailyGain:comparableBmsGain(count,listing.checkedAt,observations,1),weeklyGain:comparableBmsGain(count,listing.checkedAt,observations,7)};
 return {...gains,...((gains.dailyGain!==null||gains.weeklyGain!==null)&&[listing,...observations].some(row=>/[KM+]/i.test(row.publishedCount||''))?{gainApproximate:true}:{})};
}
