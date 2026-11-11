import {validateTracker} from '../utils/bmsTracker.js';
import {readLocalStorage,writeLocalStorage} from '../utils/browserStorage';
export type TrackerSort='daily'|'weekly'|'total';
export interface TrackerMovie {movieId:string;eventId:string;title:string;posterPath:string|null;releaseDate:string|null;upcoming:true;totalInterested:number;publishedCount?:string;gainApproximate?:boolean;dailyGain:number|null;weeklyGain:number|null;observedAt:string;}
export interface BmsTrackerData {schemaVersion:1;status:'available'|'stale'|'empty';movies:TrackerMovie[];preparedAt:string;sourceUpdatedAt:string;referenceUpdatedAt?:string|null;lastFailure:boolean;windowDays:number;}
const KEY='filmee:bms-tracker:v1';let cached:BmsTrackerData|null=null;
export function cachedBmsTracker():BmsTrackerData|null {
 try {const raw=cached || JSON.parse(readLocalStorage(KEY) || 'null');return validateTracker(raw) as BmsTrackerData|null;}catch{return null;}
}
export async function getBmsTracker(signal:AbortSignal):Promise<BmsTrackerData>{
 const response=await fetch('/api/bookmyshow-interests?tracker=1',{signal});
 if(!response.ok)throw new Error('Tracker unavailable');
 return saveBmsTracker(await response.json());
}
export function saveBmsTracker(value:unknown):BmsTrackerData{
 const payload=validateTracker(value) as BmsTrackerData|null;if(!payload)throw new Error('Tracker unavailable');
 const previous=cachedBmsTracker();
 if(previous){
  const stamp=(value?:string|null)=>Date.parse(value || '') || 0;
  const referenceDelta=stamp(payload.referenceUpdatedAt)-stamp(previous.referenceUpdatedAt);
  if(referenceDelta===0 && (stamp(previous.sourceUpdatedAt)>stamp(payload.sourceUpdatedAt)
   || previous.sourceUpdatedAt===payload.sourceUpdatedAt && stamp(previous.preparedAt)>stamp(payload.preparedAt)))return previous;
  // Counts and reference gains have independent clocks. A newer single-movie
  // BMS reading must not discard fresh gains or make old gains look fresh.
  const old=new Map(previous.movies.map(movie=>[movie.eventId,movie]));
  payload.movies=payload.movies.map(movie=>{
   const before=old.get(movie.eventId);if(!before || before.movieId!==movie.movieId)return referenceDelta<0?{...movie,dailyGain:null,weeklyGain:null}:movie;
   const count=stamp(before.observedAt)>stamp(movie.observedAt)?before:movie;
   const gains=referenceDelta<0?before:movie;
   return {...movie,totalInterested:count.totalInterested,publishedCount:count.publishedCount,observedAt:count.observedAt,dailyGain:gains.dailyGain,weeklyGain:gains.weeklyGain};
  });
  if(referenceDelta<0)payload.referenceUpdatedAt=previous.referenceUpdatedAt;
  payload.preparedAt=stamp(previous.preparedAt)>stamp(payload.preparedAt)?previous.preparedAt:payload.preparedAt;
  if(payload.movies.length)payload.sourceUpdatedAt=new Date(Math.max(...payload.movies.map(movie=>stamp(movie.observedAt)))).toISOString();
 }
 const days=payload.windowDays;payload.windowDays=Number.isInteger(days)&&days>=1&&days<=365?days:120;
 cached=payload;writeLocalStorage(KEY,JSON.stringify(payload));return payload;
}
export interface BmsManualRefresh {preview?:boolean;status:'refreshed'|'partial'|'failed'|'running'|'cooldown'|'idle';retryAfter:number;completedAt:string|null;data?:BmsTrackerData|null;}
export async function refreshBmsTracker(signal:AbortSignal,checkOnly=false):Promise<BmsManualRefresh>{
 const response=await fetch('/api/bookmyshow-interests?tracker=1&refresh=1',{method:checkOnly?'GET':'POST',cache:'no-store',signal});
 const body=await response.json();
 if(!response.ok && body.status!=='failed')throw new Error('Refresh unavailable');
 if(!['refreshed','partial','failed','running','cooldown','idle'].includes(body.status))throw new Error('Refresh unavailable');
 if(body.data)body.data=saveBmsTracker(body.data);
 return {...body,retryAfter:Number.isFinite(body.retryAfter)?Math.min(86400,Math.max(0,body.retryAfter)):0};
}
