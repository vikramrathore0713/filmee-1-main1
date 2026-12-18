import {auth,loadAnalytics} from '../src/firebase';
import {readLocalStorage,writeLocalStorage,removeLocalStorage} from './browserStorage';
import {visit,validVisit,syncMs} from '../shared/personalVisit.js';

export type Snapshot={
  slot:string;scope:string;currency:string;at:number;proof:string;values:(number|null)[];
};
export type Visit={
  latest:Snapshot;previous:Snapshot|null;started:number;seen:number;lastVisit:number|null;restarted:boolean;
};
const visits=new Map<string,Visit>();
const inFlight=new Map<string,Promise<Visit|null>>();
const storageKey=(slot:string)=>'filmee:visit:v1:'+slot;
export function consent(){
  return !(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl &&
    navigator.doNotTrack!=='1';
}
function anonymous(slot:string,now:number):Visit|null{
  const key=storageKey(slot);
  let saved=visits.get(key);
  if(consent())try{
    const value=JSON.parse(readLocalStorage(key)||'null');
    if(validVisit(value,now)&&(!saved||value.seen>saved.seen))saved=value;
  }catch{/* Interrupted writes may leave invalid JSON. */}
  return validVisit(saved,now)&&saved?.latest.slot===slot?saved:null;
}

export async function observe(current:Snapshot,uid?:string,transfer=false):Promise<Visit|null>{
  const now=Date.now(),key=storageKey(current.slot);
  if(!validVisit({started:now,seen:now,latest:current},now))return null;
  if(!uid){
    const next=visit(anonymous(current.slot,now),current,now);
    if(next){
      visits.set(key,next);
      if(consent())writeLocalStorage(key,JSON.stringify(next));
    }
    return next;
  }
  const accountKey=uid+':'+key;
  const saved=visits.get(accountKey);
  if(!transfer&&saved&&now>=saved.seen&&now-saved.seen<syncMs&&saved.latest.scope===current.scope){
    const next=visit(saved,current,now);
    if(next)visits.set(accountKey,{...next,seen:saved.seen});
    return next;
  }
  const requestKey=accountKey+current.proof;
  const pending=inFlight.get(requestKey);
  if(pending)return pending;
  const request=(async()=>{
    const user=auth.currentUser;
    if(!user||user.uid!==uid)throw Error('Session changed');
    const token=await user.getIdToken();
    const response=await fetch('/api/box-office?personal=1',{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({current,anonymous:transfer?anonymous(current.slot,now):null}),
      signal:AbortSignal.timeout?.(12000),
    });
    if(!response.ok||auth.currentUser?.uid!==uid)throw Error('Sync deferred');
    const result:Visit|null=(await response.json()).visit;
    if(result&&result.latest.proof===current.proof){
      visits.set(accountKey,result);
      if(transfer){visits.delete(key);removeLocalStorage(key);}
      return result;
    }
    return null;
  })();
  inFlight.set(requestKey,request);
  try{return await request;}finally{inFlight.delete(requestKey);}
}

const sent=new Set<string>();
export function track(event:'view'|'cta_click'|'auth_started'|'signup_completed'|'report_unlocked'|'return_visit',
  current:Snapshot,state:string,variant:string,session:number){
  const key=JSON.stringify([event,current.slot,session,state==='authenticated']);
  if(!import.meta.env.PROD||sent.has(key)||!consent())return;
  sent.add(key);
  const [movie,kind]=JSON.parse(current.slot);
  void loadAnalytics().then(async analytics=>{
    if(!analytics)return;
    const {logEvent}=await import('firebase/analytics');
    logEvent(analytics,'personal_tracker_'+event,{
      movie_id:movie,tracker_type:kind==='overseas'?'overseas':'india',
      visitor_state:state,cta_variant:variant,registration_source:'box_office_tracker',
    });
  }).catch(()=>{});
}
