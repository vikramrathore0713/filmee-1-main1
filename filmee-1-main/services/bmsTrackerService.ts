import {validateTracker} from '../utils/bmsTracker.js';
import {readLocalStorage,writeLocalStorage} from '../utils/browserStorage';
export type TrackerSort='daily'|'weekly'|'total';
export interface TrackerMovie {movieId:string;eventId:string;title:string;posterPath:string|null;releaseDate:string|null;upcoming:true;totalInterested:number;dailyGain:number|null;weeklyGain:number|null;observedAt:string;}
export interface BmsTrackerData {schemaVersion:1;status:'available'|'stale'|'empty';movies:TrackerMovie[];preparedAt:string;sourceUpdatedAt:string;lastFailure:boolean;windowDays:number;}
const KEY='filmee:bms-tracker:v1';let cached:BmsTrackerData|null=null;
export function cachedBmsTracker():BmsTrackerData|null {
 try {const raw=cached || JSON.parse(readLocalStorage(KEY) || 'null');return validateTracker(raw) as BmsTrackerData|null;}catch{return null;}
}
export async function getBmsTracker(signal:AbortSignal):Promise<BmsTrackerData>{
 const response=await fetch('/api/bookmyshow-interests?tracker=1',{signal});
 if(!response.ok)throw new Error('Tracker unavailable');
 const payload=validateTracker(await response.json()) as BmsTrackerData|null;if(!payload)throw new Error('Tracker unavailable');
 const days=payload.windowDays;payload.windowDays=Number.isInteger(days)&&days>=1&&days<=365?days:120;
 cached=payload;writeLocalStorage(KEY,JSON.stringify(payload));return payload;
}
