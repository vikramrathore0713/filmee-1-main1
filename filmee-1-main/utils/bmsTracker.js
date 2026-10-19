import {indiaCalendarDate,publishedInterestCount} from './bookMyShow.js';
export const trackerTotalLabel=movie=>movie.publishedCount || new Intl.NumberFormat('en-IN').format(movie.totalInterested);
export const TRACKER_MAX_AGE=2*86400000;
export const TRACKER_DEFAULT_DAYS=120;
export const validDate=value=>typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value+'T00:00:00Z')) && new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
export function trackerWindow(days=TRACKER_DEFAULT_DAYS,now=new Date()){
 const start=indiaCalendarDate(now),end=new Date(start+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+days);
 return {start,end:end.toISOString().slice(0,10),days};
}
export function trackerEligible(movie,days=TRACKER_DEFAULT_DAYS,now=new Date()){
 if(movie.releaseDate===null)return movie.upcoming===true;
 if(!validDate(movie.releaseDate))return false;
 const {start,end}=trackerWindow(days,now);return movie.releaseDate>=start && movie.releaseDate<=end;
}
export function rankTracker(movies,sort='daily',query='',days=TRACKER_DEFAULT_DAYS,now=new Date()){
 const normalize=v=>v.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim();const search=normalize(query);
 const score=m=>sort==='daily'?m.dailyGain:sort==='weekly'?m.weeklyGain:m.totalInterested;
 return movies.filter(m=>trackerEligible(m,days,now) && (!search || normalize(m.title).includes(search))).sort((a,b)=>{
  const x=score(a),y=score(b);if(x===null && y!==null)return 1;if(y===null && x!==null)return -1;
  return (y ?? 0)-(x ?? 0) || b.totalInterested-a.totalInterested || String(a.releaseDate || '9999').localeCompare(String(b.releaseDate || '9999')) || a.movieId.localeCompare(b.movieId);
 }).slice(0,5);
}
// Fixed EST (UTC-5), including summer: 10am/10pm = 15:00/03:00 UTC.
export function trackerRefreshBoundary(now=new Date()){
 const d=new Date(now);d.setUTCMinutes(0,0,0);const h=d.getUTCHours();
 if(h>=15)d.setUTCHours(15);else if(h>=3)d.setUTCHours(3);else {d.setUTCDate(d.getUTCDate()-1);d.setUTCHours(15);}return d;
}
// Recovery checks never scrape when the eligible pool has already been read
// successfully in this period. They also republish a missed aggregate.
export function trackerNeedsRefresh(payload,now=new Date()){
 const data=validateTracker(payload,now);
 if(!data || !data.movies.length || Date.parse(data.preparedAt)<+trackerRefreshBoundary(now))return true;
 const rows=data.movies.filter(m=>trackerEligible(m,data.windowDays || TRACKER_DEFAULT_DAYS,now));
 return !rows.length || rows.some(m=>Date.parse(m.observedAt)<+trackerRefreshBoundary(now));
}
export function formatTrackerCheckTime(timestamp){
 return new Date(timestamp).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Etc/GMT+5'})+' EST';
}
export function validateTracker(payload,now=new Date()){
 if(!payload || payload.schemaVersion!==1 || !Array.isArray(payload.movies) || payload.movies.length>100)return null;
 const preparedAge=+now-Date.parse(payload.preparedAt);if(!Number.isFinite(preparedAge) || preparedAge< -300000 || preparedAge>=TRACKER_MAX_AGE)return null;
 const sourceAge=+now-Date.parse(payload.sourceUpdatedAt);if(!Number.isFinite(sourceAge) || sourceAge< -300000 || sourceAge>=TRACKER_MAX_AGE)return null;
 const seen=new Set();const movies=payload.movies.filter(m=>{
  if(!m || !/^[1-9]\d{0,8}$/.test(m.movieId || '') || seen.has(m.movieId) || typeof m.title!=='string' || !m.title.trim() || m.title.length>200)return false;
  const age=+now-Date.parse(m.observedAt);
  if(!Number.isSafeInteger(m.totalInterested) || m.totalInterested<0 || m.totalInterested>2e9 || !Number.isFinite(age) || age< -300000 || age>=TRACKER_MAX_AGE)return false;
  if(m.publishedCount!==undefined && publishedInterestCount(m.publishedCount)!==m.totalInterested)return false;
  if(!/^ET\d{8}$/.test(m.eventId) || m.upcoming!==true || m.releaseDate!==null && !validDate(m.releaseDate))return false;
  if(![m.dailyGain,m.weeklyGain].every(n=>n===null || Number.isSafeInteger(n) && Math.abs(n)<=2e9))return false;
  if(m.posterPath!==null && !/^\/[A-Za-z0-9]+\.(?:jpg|png)$/.test(m.posterPath))return false;
  seen.add(m.movieId);return true;
 });
 return {...payload,movies,status:payload.lastFailure || preparedAge>13*3600000 || movies.some(m=>+now-Date.parse(m.observedAt)>30*3600000)?'stale':movies.length?'available':'empty'};
}
