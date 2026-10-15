import {useEffect,useRef,useState} from 'react';
import {Link,useNavigate,useSearchParams} from 'react-router-dom';
import {ArrowLeft,Search,Share2} from 'lucide-react';
import {FilmPoster} from '../components/FilmPoster';
import {useAuth} from '../components/AuthProvider';
import {useRouteVisible} from '../components/RouteVisibility';
import {navigateBackOrHome} from '../utils/navigation';
import {rankTracker,formatTrackerCheckTime} from '../utils/bmsTracker.js';
import {cachedBmsTracker,getBmsTracker,type BmsTrackerData,type TrackerSort} from '../services/bmsTrackerService';
import '../src/styles/bms-tracker.css';
import {BmsTrackerShareSheet} from '../components/BmsTrackerShareSheet';
import type {BmsShareSnapshot} from '../utils/bmsTrackerShareCard';
const number=new Intl.NumberFormat('en-IN');
const gain=(value:number|null)=>value===null?'—':`${value>=0?'+':'−'}${number.format(Math.abs(value))}`;
const tabs=[{key:'daily',label:'Today'},{key:'weekly',label:'7 days'},{key:'total',label:'Total'}] as const;
export default function BmsTracker(){
 const navigate=useNavigate(),{user}=useAuth(),visible=useRouteVisible();const [params,setParams]=useSearchParams();
 const sort=(['daily','weekly','total'].includes(params.get('sort') || '')?params.get('sort'):'daily') as TrackerSort;
 const [data,setData]=useState<BmsTrackerData|null>(cachedBmsTracker),[error,setError]=useState(false),[loading,setLoading]=useState(true),[retry,setRetry]=useState(0);
 const [query,setQuery]=useState(''),[searchOpen,setSearchOpen]=useState(false),[shareSnapshot,setShareSnapshot]=useState<BmsShareSnapshot|null>(null);const search=useRef<HTMLInputElement>(null);
 useEffect(()=>{
  if(!visible)return;let disposed=false,timer:ReturnType<typeof setTimeout>;const controller=new AbortController();
  const load=async(attempt=0)=>{try{const result=await getBmsTracker(AbortSignal.any([controller.signal,AbortSignal.timeout(8000)]));if(!disposed){setData(result);setError(false);setLoading(false);timer=setTimeout(()=>{void load();},300000);}}
   catch{if(disposed)return;if(attempt<2){timer=setTimeout(()=>{void load(attempt+1);},attempt?4000:1000);}else{setError(true);setLoading(false);timer=setTimeout(()=>{void load();},60000);}}};
  void load();return()=>{disposed=true;controller.abort();clearTimeout(timer);};
 },[visible,retry]);
 useEffect(()=>{if(searchOpen)search.current?.focus();},[searchOpen]);
 const movies=rankTracker(data?.movies || [],sort,query,data?.windowDays || 120);
 const rankedForShare=rankTracker(data?.movies || [],sort,'',data?.windowDays || 120);
 const share=()=>{if(!data || shareSnapshot || !rankedForShare.length)return;
  setShareSnapshot({movies:rankedForShare.map(movie=>({...movie})),sort,preparedAt:data.preparedAt,stale:error || data.status==='stale'});
 };
 return <div className="bms-tracker app-content-inset">
  <div className="bms-tracker-content">
   <header className="bms-tracker-header">
    <button className="bms-icon-button" aria-label="Go back" onClick={()=>navigateBackOrHome(navigate,user?'/home':'/')}><ArrowLeft aria-hidden="true"/></button>
    <h1>BMS Interest</h1>
    <button className="bms-icon-button" aria-label="Search movies" aria-expanded={searchOpen} onClick={()=>setSearchOpen(value=>!value)}><Search aria-hidden="true"/></button>
   </header>
   <div className="bms-tracker-intro"><h2>What’s gaining hype?</h2><p>BookMyShow interest · Updated twice daily</p></div>
   <div className="bms-tracker-tabs" role="tablist" aria-label="Rank movies by interest">
    {tabs.map((tab,index)=><button key={tab.key} id={`bms-tab-${tab.key}`} role="tab" aria-selected={sort===tab.key} aria-controls="bms-movies" tabIndex={sort===tab.key?0:-1} onClick={()=>setParams(tab.key==='daily'?{}:{sort:tab.key},{replace:true})} onKeyDown={e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?2:(index+(e.key==='ArrowRight'?1:2))%3;document.getElementById(`bms-tab-${tabs[next].key}`)?.click();document.getElementById(`bms-tab-${tabs[next].key}`)?.focus();}}}>{tab.label}</button>)}
   </div>
   {searchOpen && <div className="bms-tracker-search"><Search size={18} aria-hidden="true"/><input ref={search} type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search tracked movies" placeholder="Search movies"/></div>}
   <section id="bms-movies" role="tabpanel" aria-labelledby={`bms-tab-${sort}`} aria-busy={loading&&!data}>
    {!data && loading?<div className="bms-tracker-list" role="status"><span className="sr-only">Loading movie interests</span>{[0,1,2,3,4].map(i=><div className="bms-tracker-card bms-tracker-skeleton" key={i} aria-hidden="true"><span className="bms-skeleton-poster"/><span className="bms-skeleton-copy"><i/><i/><i/></span></div>)}</div>:
     !data?<div className="bms-tracker-state" role="status"><p>Movie interests are temporarily unavailable.</p><button onClick={()=>{setLoading(true);setError(false);setRetry(n=>n+1);}}>Try again</button></div>:
     !movies.length?<div className="bms-tracker-state" role="status"><p>{query?'No tracked movies match your search.':'No upcoming films with verified interest figures yet.'}</p></div>:
     <ol className="bms-tracker-list">{movies.map((movie,index)=><li key={movie.movieId}>
      <Link to={`/movie/${movie.movieId}`} className="bms-tracker-card" data-bms-movie={movie.movieId}>
       <FilmPoster src={movie.posterPath?`https://image.tmdb.org/t/p/w185${movie.posterPath}`:undefined} title={movie.title} className="bms-tracker-poster" sizes="60px" decorative eager={index<2}/>
       <span className="bms-tracker-copy"><span className="bms-tracker-title">{movie.title}</span>
        <span className="bms-tracker-total"><strong>{number.format(movie.totalInterested)}</strong><span>interested</span></span>
        <span className="bms-tracker-gains"><span className={movie.dailyGain===null?'bms-gain-missing':'bms-daily-gain'}>{gain(movie.dailyGain)} today</span><span aria-hidden="true" className="bms-gain-dot">·</span><span className={movie.weeklyGain===null?'bms-gain-missing':'bms-weekly-gain'}>{gain(movie.weeklyGain)} 7D</span></span>
        <span className="bms-tracker-release">{movie.releaseDate?new Date(movie.releaseDate+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'Release date TBA'}</span>
        <span className="bms-tracker-release">Checked <time dateTime={movie.observedAt}>{formatTrackerCheckTime(movie.observedAt)}</time></span>
       </span><span className="bms-tracker-rank" aria-label={`Rank ${index+1}`}>#{index+1}</span>
      </Link>
     </li>)}</ol>}
   </section>
   {data && <footer className="bms-tracker-footer">
    {error?<p>Showing last saved update</p>:data.status==='stale'?<p>Some figures are awaiting scheduled refresh.</p>:null}
    <p>Latest count check · <time dateTime={data.sourceUpdatedAt}>{formatTrackerCheckTime(data.sourceUpdatedAt)}</time></p>
    <p>Refreshes 10 AM &amp; 10 PM EST</p>
    {movies.some(m=>m.dailyGain===null || m.weeklyGain===null) && <p>— means there isn’t enough recorded history yet.</p>}
    <button className="bms-share-button" onClick={share} disabled={!rankedForShare.length} aria-haspopup="dialog"><Share2 size={16} aria-hidden="true"/>Share tracker</button>
   </footer>}
  </div>
  {shareSnapshot && <BmsTrackerShareSheet snapshot={shareSnapshot} onClose={()=>setShareSnapshot(null)}/>}
 </div>;
}
