import {boxOfficeToday} from '../../utils/boxOfficeRelease.js';
import {KING_INDIA_ID,kingNextDay} from '../../utils/kingAdvance.js';
import {advanceGross} from '../../utils/advanceGross';
import {useEffect,useState} from 'react';
import type {NavigateFunction} from 'react-router-dom';
import {DollarSign,IndianRupee} from 'lucide-react';
import {useBoxOffice} from '../../hooks/useBoxOffice';
import {advanceBookingSummary,showsAdvanceSummary} from '../../services/boxOfficeService';
import {boxOfficePath} from '../../utils/boxOfficeIds.js';
import {KING_ID,overseasMoney} from '../../utils/overseasAdvance.js';

export function MovieBoxOfficeLink({navigate,movieId}:{navigate:NavigateFunction;movieId:string}){
 const [match,setMatch]=useState<{movieId:string;sourceId:string}|null>(null);
 const sourceId=match?.movieId===movieId?match.sourceId:undefined;
 useEffect(()=>{
  const controller=new AbortController();setMatch(null);
  fetch(`/api/box-office?tmdb=${encodeURIComponent(movieId)}`,{signal:controller.signal})
   .then(response=>response.ok?response.json():null).then(data=>{if(!controller.signal.aborted&&data?.sourceId)setMatch({movieId,sourceId:data.sourceId});}).catch(()=>{});
  return()=>controller.abort();
 },[movieId]);
 // Reuse prepared reads, polling and shared cache. This never starts a scrape.
 const overseas=movieId==='656908'||sourceId===KING_ID;
 const {movies}=useBoxOffice('Hindi',sourceId,overseas&&!!sourceId);
 const movie=sourceId?movies?.find(item=>item.source.id===sourceId||item.source.aliasIds?.includes(sourceId)):undefined;
 const world=overseas&&movie&&showsAdvanceSummary(movie)?movie.overseasAdvance?.regions.find(region=>region.id==='worldwide'):undefined;
 const {movies:india}=useBoxOffice('Advance',KING_INDIA_ID,sourceId===KING_ID);
 const domestic=india?.find(item=>item.source.id===KING_INDIA_ID);
 const next=domestic && kingNextDay(domestic,boxOfficeToday());
 if(!sourceId)return null;
 if(sourceId===KING_ID)return <section aria-label="King advance bookings" className="mx-auto my-3 grid w-[calc(100%-2rem)] max-w-xl gap-2">
  {[
   {id:KING_INDIA_ID,Icon:IndianRupee,label:'India advance · INR',amount:domestic && advanceGross(advanceBookingSummary(domestic).amount)+(next?' · Day '+next.day:' · Opening day')},
   {id:KING_ID,Icon:DollarSign,label:'Overseas advance · USD',amount:world && overseasMoney(world.estimatedGross,world.currency)+' estimated'},
  ].map(({id,Icon,label,amount})=><button key={id} onClick={()=>navigate(boxOfficePath(id)+'?language=Advance')} className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 text-left text-sm font-semibold text-foreground">
   <Icon size={20} className="shrink-0 text-primary"/><span>{label}{amount && <span className="mt-1 block text-xs font-normal text-muted-foreground">{amount}</span>}</span>
   <span className="ml-auto shrink-0 text-primary">View →</span>
  </button>)}
 </section>;
 return <button onClick={()=>navigate(boxOfficePath(sourceId))} className="mx-auto my-3 block w-[calc(100%-2rem)] max-w-xl rounded-xl border border-border bg-card p-4 text-left text-sm font-semibold text-foreground">
  <span className="flex items-center gap-3"><DollarSign size={20} className="shrink-0 text-primary"/>Box Office<span className="ml-auto shrink-0 text-primary">View collections →</span></span>
  {world&&<span className="mt-2 block text-xs font-normal leading-relaxed text-muted-foreground"><span className="font-semibold text-foreground">{overseasMoney(world.estimatedGross,world.currency)}</span> worldwide advance · Estimated</span>}
 </button>;
}
