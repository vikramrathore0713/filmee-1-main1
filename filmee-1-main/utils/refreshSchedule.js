// One production clock for every collector: 10:00 / 22:00 Asia/Kolkata.
export const REFRESH_INTERVAL_MS=12*3600000;
export function refreshBoundary(now=new Date()){
 const value=+new Date(now),anchor=Date.UTC(1970,0,1,4,30);
 return new Date(anchor+Math.floor((value-anchor)/REFRESH_INTERVAL_MS)*REFRESH_INTERVAL_MS);
}
export const nextRefresh=now=>new Date(+refreshBoundary(now)+REFRESH_INTERVAL_MS);
// Hour-based rotations can repeat the same slice at both twelve-hour targets.
export function refreshRotationStart(size,chunk,now=Date.now()){
 return Math.floor(+refreshBoundary(now)/REFRESH_INTERVAL_MS)*chunk%Math.max(1,size);
}
