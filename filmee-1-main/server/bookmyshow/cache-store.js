import {publishedInterestCount} from '../../utils/bookMyShow.js';
const interestSnapshotPeriod=timestamp=>new Date(Date.parse(timestamp)-5*3600000).toISOString().slice(0,10);
import {interestCountFailure} from './count-verification.js';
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
   const failure=interestCountFailure(before,listing);if(failure)throw new LookupError(failure);
   const movieId=key.slice(6),period=interestSnapshotPeriod(listing.checkedAt),history=db.doc(`bookmyshow_daily_snapshots/${movieId}_${listing.eventId}_${period}_EST`);
   const previous=(await tx.get(history)).data(),observations=previous?.observations||[];
   if(!observations.some(row=>row.observedAt===listing.checkedAt&&row.count===count))updates.push({ref:history,value:{movieId,eventId:listing.eventId,period,timezone:'Etc/GMT+5',origin:'bookmyshow',observations:[...observations,{count,publishedCount:listing.publishedCount,observedAt:listing.checkedAt,recordedAt:clock().toISOString()}].slice(-1000)}});
  }
  tx.set(ref,value);for(const update of updates)tx.set(update.ref,update.value);return value;
 });
}
