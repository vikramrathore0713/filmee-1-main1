import {useEffect,useState} from 'react';
import type {NavigateFunction} from 'react-router-dom';
import {DollarSign} from 'lucide-react';
import {useBoxOffice} from '../../hooks/useBoxOffice';
import {showsAdvanceSummary} from '../../services/boxOfficeService';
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
 if(!sourceId)return null;
 return <button onClick={()=>navigate(boxOfficePath(sourceId))} className="mx-auto my-3 block w-[calc(100%-2rem)] max-w-xl rounded-xl border border-border bg-card p-4 text-left text-sm font-semibold text-foreground">
  <span className="flex items-center gap-3"><DollarSign size={20} className="shrink-0 text-primary"/>Box Office<span className="ml-auto shrink-0 text-primary">{sourceId===KING_ID?'View advance':'View collections'} →</span></span>
  {world&&<span className="mt-2 block text-xs font-normal leading-relaxed text-muted-foreground"><span className="font-semibold text-foreground">{overseasMoney(world.estimatedGross,world.currency)}</span> {sourceId===KING_ID?'overseas':'worldwide'} advance · Estimated</span>}
 </button>;
}
