import {useEffect,useRef,useState} from 'react';
import {refreshBoxOffice} from '../services/boxOfficeService';
import {cacheBoxOffice,getCachedBoxOffice} from '../utils/boxOfficeCache';

function pause(signal:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  const abort=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},5000);
  if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
 });
}
export function useCollectionsRefresh(language:string,movie?:string){
 const [refreshing,setRefreshing]=useState(false),[message,setMessage]=useState(''),[cooldown,setCooldown]=useState(0);
 const controller=useRef<AbortController|null>(null),locked=useRef(false);
 useEffect(()=>{
  setRefreshing(false);setMessage('');setCooldown(0);locked.current=false;
  return()=>{controller.current?.abort();controller.current=null;};
 },[language,movie]);
 useEffect(()=>{if(!cooldown)return;const timer=setTimeout(()=>setCooldown(0),Math.max(0,cooldown-Date.now()));return()=>clearTimeout(timer);},[cooldown]);
 const refresh=async()=>{
  if(locked.current || cooldown>Date.now())return;
  locked.current=true;setRefreshing(true);setMessage('Checking for updated figures…');
  const request=new AbortController();controller.current=request;
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(65000)]);
  try{
   const fingerprint=(movies:ReturnType<typeof getCachedBoxOffice>)=>JSON.stringify(movies?.flatMap(m=>[
    ...(m.advanceReport?.pic ? [[m.source.id,'pic',m.advanceReport.pic.dataAsOf,m.advanceReport.pic.sold.tickets,m.advanceReport.pic.inclusive.tickets,m.advanceReport.pic.sold.gross,m.advanceReport.pic.inclusive.gross]] : []),
    ...(m.advanceReport?.indiaWithoutBlocked ? [[m.source.id,'opening-gross',m.advanceReport.indiaWithoutBlocked.gross]] : []),
    ...(m.advanceReport?.seatPeriods||[]).map(s=>[m.source.id,s.day,s.tickets,s.gross,s.chains.tickets,s.chains.gross,s.chains.net]),
    ...(m.advanceReport?.excludingBlocked ? [[m.source.id,m.advanceReport.excludingBlocked.tickets,m.advanceReport.excludingBlocked.gross,m.advanceReport.excludingBlocked.chains.tickets]] : []),
    ...m.records.map(r=>[r.metric,r.scope,r.language,r.collectionDate,r.amount,r.tickets,r.shows]),
    ...(m.overseasAdvance?.regions.map(r=>[m.source.id,r.id,r.tickets,r.estimatedGross,r.shows,r.cinemas]) || [])
   ]).sort());
   const before=fingerprint(getCachedBoxOffice(language,movie));
   let result=await refreshBoxOffice(signal,language,movie);
   for(let attempt=0;result.status==='running' && attempt<12;attempt++){
    setMessage('A shared refresh is running. Figures will update when it finishes.');
    await pause(signal);result=await refreshBoxOffice(signal,language,movie,true);
   }
   if(request.signal.aborted)return;
   if(result.data)cacheBoxOffice(result.data.movies,language,movie);
   setCooldown(Date.now()+result.retryAfter*1000);
   setMessage(result.status==='refreshed' && result.scopeMatched
    ? result.preview?'Figures checked. Preview changes are not published.':before===fingerprint(result.data?.movies||null)?'Checked just now · Figures are unchanged.':'Collections updated.'
    :result.status==='partial'?'Available collections updated. Some figures are delayed.'
    :result.status==='cooldown' || result.status==='refreshed' && !result.scopeMatched?'Saved shared figures loaded. Another refresh is available shortly.'
    :'Refresh is delayed. Saved figures remain available; try again shortly.');
  }catch{if(!request.signal.aborted){setCooldown(Date.now()+30000);setMessage('Refresh could not finish. Saved figures remain available.');}}
  finally{if(controller.current===request){locked.current=false;setRefreshing(false);}}
 };
 return {refresh,refreshing,message,disabled:refreshing || cooldown>Date.now()};
}
