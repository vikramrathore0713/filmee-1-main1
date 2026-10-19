import {publishedInterestCount} from '../../utils/bookMyShow.js';
import {interestSnapshotPeriod} from './tracker-history.js';
import {LookupError} from './errors.js';

export async function writeInterestRecord(db,key,value,clock){
 const ref=db.doc(`bookmyshow_interest_cache/${key}`);
 if(!db.runTransaction){await ref.set(value);return value;}
 return db.runTransaction(async tx=>{
  const old=(await tx.get(ref)).data();
  if(Date.parse(old?.checkedAt)>Date.parse(value.checkedAt))return old;
  const updates=[];
  if(key.startsWith('movie-')&&!value.failed)for(const listing of value.listings||[]){
   const count=publishedInterestCount(listing.publishedCount),before=publishedInterestCount(old?.listings?.find(row=>row.eventId===listing.eventId)?.publishedCount);
   if(count===null)throw new LookupError('source_count_invalid');
   if(before!==null && (count<before||count>Math.max(before*2,before+100000)))throw new LookupError(count<before?'source_count_decrease':'source_count_abnormal_increase');
   const movieId=key.slice(6),period=interestSnapshotPeriod(listing.checkedAt),history=db.doc(`bookmyshow_daily_snapshots/${movieId}_${listing.eventId}_${period}_EST`);
   const previous=(await tx.get(history)).data(),observations=previous?.observations||[];
   if(!observations.some(row=>row.observedAt===listing.checkedAt&&row.count===count))updates.push({ref:history,value:{movieId,eventId:listing.eventId,period,timezone:'Etc/GMT+5',origin:'bookmyshow',observations:[...observations,{count,publishedCount:listing.publishedCount,observedAt:listing.checkedAt,recordedAt:clock().toISOString()}].slice(-1000)}});
  }
  tx.set(ref,value);for(const update of updates)tx.set(update.ref,update.value);return value;
 });
}
