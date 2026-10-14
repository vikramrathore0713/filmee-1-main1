import {useEffect,useRef,useState} from 'react';
import {BOX_OFFICE_LANGUAGES,type BoxOfficeMovie} from '../services/boxOfficeService';
type Artwork={posterPath:string|null;tmdbId?:number|null;filmeeMovieId?:string|null};
const cache=new Map<string,{expires:number;promise:Promise<Artwork>}>();
function artwork(movie:BoxOfficeMovie,language:string){
 const key=JSON.stringify([movie.source.id,movie.source.verifiedTitle,movie.source.releaseDate,language]);
 const saved=cache.get(key);if(saved && saved.expires>Date.now())return saved.promise;
 if(cache.size>=200)cache.delete(cache.keys().next().value!);
 const entry={expires:Date.now()+5*60_000,promise:Promise.resolve<Artwork>({posterPath:null})};
 entry.promise=fetch(`/api/box-office?language=${encodeURIComponent(language)}&movie=${encodeURIComponent(movie.source.id)}&artwork=1`,{signal:AbortSignal.timeout(15000)}).then(async response=>{if(!response.ok)throw new Error('Artwork unavailable');const result=await response.json();if(typeof result.posterPath!=='string' || !/^\/[A-Za-z0-9_.-]+$/.test(result.posterPath))return {posterPath:null};entry.expires=Date.now()+24*60*60_000;return result as Artwork;}).catch(()=>({posterPath:null}));
 cache.set(key,entry);return entry.promise;
}
// Artwork never changes titles, amounts, release dates or source observation clocks.
export function useBoxOfficeArtwork(movie:BoxOfficeMovie,selectedLanguage?:string){
 const supported=(value?:string)=>BOX_OFFICE_LANGUAGES.find(language=>language.toLowerCase()===value?.toLowerCase());
 const language=supported(selectedLanguage) || movie.source.availableLanguages?.map(supported).find(Boolean) || 'Hindi';
 const key=JSON.stringify([movie.source.id,movie.source.verifiedTitle,movie.source.releaseDate,language]);
 const posterRef=useRef<HTMLDivElement>(null);
 const [visible,setVisible]=useState(false);
 useEffect(()=>{if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'300px'});if(posterRef.current)observer.observe(posterRef.current);return()=>observer.disconnect();},[key]);
 const [retry,setRetry]=useState(0);
 const [result,setResult]=useState<{key:string;value:Artwork}|null>(null);
 useEffect(()=>{if(movie.source.posterPath || !visible)return;let active=true;let timer:ReturnType<typeof setTimeout>|undefined;artwork(movie,language).then(value=>{if(!active)return;setResult({key,value});if(!value.posterPath)timer=setTimeout(()=>setRetry(value=>value+1),5*60_000);});return()=>{active=false;clearTimeout(timer);};},[key,movie.source.posterPath,visible,retry]);
 const image=movie.source.posterPath ? {posterPath:movie.source.posterPath,filmeeMovieId:movie.source.filmeeMovieId} : result?.key===key ? result.value : {posterPath:null};
 return {...image,posterRef};
}
