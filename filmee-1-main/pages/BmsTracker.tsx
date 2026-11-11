import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {Link,useNavigate,useSearchParams} from 'react-router-dom';
import {ArrowLeft,Search,Share2,RefreshCw} from 'lucide-react';
import {FilmPoster} from '../components/FilmPoster';
import {useAuth} from '../components/AuthProvider';
import {useRouteVisible} from '../components/RouteVisibility';
import {navigateBackOrHome} from '../utils/navigation';
import {rankTracker,formatTrackerCheckTime,trackerTotalLabel} from '../utils/bmsTracker.js';
import {cachedBmsTracker,getBmsTracker,refreshBmsTracker,type BmsTrackerData,type TrackerSort} from '../services/bmsTrackerService';
import {bmsMovieCountsRefreshed} from '../services/bookMyShowService';
import '../src/styles/bms-tracker.css';
import {BmsTrackerShareSheet} from '../components/BmsTrackerShareSheet';
import type {BmsShareSnapshot} from '../utils/bmsTrackerShareCard';
import '../src/styles/filmee-interest.css';
const FilmeeInterest=lazy(()=>import('../components/FilmeeInterest').then(module=>({default:module.FilmeeInterest})));
const number=new Intl.NumberFormat('en-IN');
const gain=(value:number|null,approximate=false)=>value===null?'—':`${approximate?'≈':''}${value>=0?'+':'−'}${number.format(Math.abs(value))}`;
const tabs=[{key:'daily',label:'Today'},{key:'weekly',label:'7 days'},{key:'total',label:'Total'}] as const;
export default function BmsTracker(){
 const navigate=useNavigate(),{user}=useAuth(),visible=useRouteVisible();const [params,setParams]=useSearchParams();
 const filmee=params.get('interest')==='filmee';
 const sort=(['daily','weekly','total'].includes(params.get('sort') || '')?params.get('sort'):'daily') as TrackerSort;
 const [data,setData]=useState<BmsTrackerData|null>(cachedBmsTracker),[error,setError]=useState(false),[loading,setLoading]=useState(true),[retry,setRetry]=useState(0);
 const [query,setQuery]=useState(''),[searchOpen,setSearchOpen]=useState(false),[shareSnapshot,setShareSnapshot]=useState<BmsShareSnapshot|null>(null);const search=useRef<HTMLInputElement>(null);
 const [refreshing,setRefreshing]=useState(false),[refreshMessage,setRefreshMessage]=useState(''),[cooldownUntil,setCooldownUntil]=useState(0);
 const refreshLock=useRef(false),refreshController=useRef<AbortController|null>(null);
 useEffect(()=>()=>refreshController.current?.abort(),[]);
 useEffect(()=>{if(!cooldownUntil)return;const timer=setTimeout(()=>setCooldownUntil(0),Math.max(0,cooldownUntil-Date.now()));return()=>clearTimeout(timer);},[cooldownUntil]);
 const refreshLive=async()=>{
  if(refreshLock.current || cooldownUntil>Date.now())return;
  refreshLock.current=true;setRefreshing(true);setRefreshMessage('Checking current BMS counts and interest gains…');
  const controller=new AbortController();refreshController.current=controller;
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(65000)]);
  try{
   let result=await refreshBmsTracker(signal);
   // A second visitor joins the same shared job. Polls only read saved state.
   for(let attempt=0;result.status==='running'&&attempt<12;attempt++){
    setRefreshMessage('A shared refresh is running. Your figures will update automatically.');
    await new Promise<void>((resolve,reject)=>{const abort=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));};const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},5000);if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});});
    result=await refreshBmsTracker(signal,true);
   }
   if(result.data){setData(result.data);setError(false);setLoading(false);}
   if(result.completedAt && result.status!=='running')bmsMovieCountsRefreshed(result.completedAt);
   setCooldownUntil(Date.now()+result.retryAfter*1000);
   setRefreshMessage(result.status==='refreshed'?result.preview?'Source check completed. Preview figures are not published.':'BMS counts and interest gains refreshed.':result.status==='cooldown'?'Latest shared figures loaded. Another refresh is available shortly.':result.status==='partial'?'Updated available figures. Some counts or gains are temporarily delayed.':'Refresh is delayed. Saved figures are still available; try again shortly.');
  }catch{if(!controller.signal.aborted)setRefreshMessage('Refresh could not finish. Saved figures are still available.');}
  finally{refreshLock.current=false;setRefreshing(false);}
 };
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
    <h1>{filmee?'FILMEE Interest':'BMS Interest'}</h1>
    <button className="bms-icon-button" aria-label="Search movies" aria-expanded={searchOpen} onClick={()=>setSearchOpen(value=>!value)}><Search aria-hidden="true"/></button>
    {!filmee&&<button className="bms-icon-button" aria-label="Refresh BMS tracker" title={cooldownUntil>Date.now()?'A shared refresh is available again shortly':'Refresh current BMS counts and interest gains'} disabled={refreshing||cooldownUntil>Date.now()} aria-busy={refreshing} onClick={()=>void refreshLive()}><RefreshCw className={refreshing?'animate-spin motion-reduce:animate-none':''} aria-hidden="true"/></button>}
   </header>
   <div className="bms-tracker-intro"><h2>What’s gaining hype?</h2></div>
   <div className="interest-source-tabs" role="tablist" aria-label="Interest source">
    {(['bms','filmee'] as const).map((source,index)=><button key={source} type="button" id={`interest-tab-${source}`} role="tab" aria-selected={filmee===(source==='filmee')} aria-controls={source==='filmee'?'filmee-interest-panel':'bms-interest-panel'} tabIndex={filmee===(source==='filmee')?0:-1}
     onClick={()=>setParams(current=>{const next=new URLSearchParams(current);if(source==='filmee')next.set('interest','filmee');else next.delete('interest');return next;},{replace:true})}
     onKeyDown={event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?'bms':event.key==='End'?'filmee':index===0?'filmee':'bms';document.getElementById(`interest-tab-${next}`)?.click();document.getElementById(`interest-tab-${next}`)?.focus();}}}>{source==='bms'?'BMS Interest':'FILMEE Interest'}</button>)}
   </div>
   {searchOpen && filmee && <div className="bms-tracker-search"><Search size={18} aria-hidden="true"/><input ref={search} type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search tracked movies" placeholder="Search movies"/></div>}
   {filmee?<Suspense fallback={<p role="status">Loading FILMEE interest…</p>}><FilmeeInterest tracker={data} trackerLoading={loading} trackerError={error} query={query} retryTracker={()=>setRetry(n=>n+1)}/></Suspense>:<section id="bms-interest-panel" role="tabpanel" aria-labelledby="interest-tab-bms">
   <div className="bms-tracker-intro"><p>BookMyShow interest · Updated twice daily</p></div>
   {refreshMessage&&<p role="status" aria-live="polite" className="bms-refresh-status">{refreshMessage}</p>}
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
        <span className="bms-tracker-total"><strong>{trackerTotalLabel(movie)}</strong><span>interested</span></span>
        <span className="bms-tracker-gains"><span className={movie.dailyGain===null?'bms-gain-missing':'bms-daily-gain'}>{gain(movie.dailyGain,movie.gainApproximate)} since previous day</span><span aria-hidden="true" className="bms-gain-dot">·</span><span className={movie.weeklyGain===null?'bms-gain-missing':'bms-weekly-gain'}>{gain(movie.weeklyGain,movie.gainApproximate)} 7D</span></span>
        <span className="bms-tracker-release">{movie.releaseDate?new Date(movie.releaseDate+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'Release date TBA'}</span>
        <span className="bms-tracker-release">Checked <time dateTime={movie.observedAt}>{formatTrackerCheckTime(movie.observedAt)}</time></span>
       </span><span className="bms-tracker-rank" aria-label={`Rank ${index+1}`}>#{index+1}</span>
      </Link>
     </li>)}</ol>}
   </section>
   {data && <footer className="bms-tracker-footer">
    {error?<p>Showing last saved update</p>:data.status==='stale'?<p>Some figures are awaiting scheduled refresh.</p>:null}
    <p>Latest count check · <time dateTime={data.sourceUpdatedAt}>{formatTrackerCheckTime(data.sourceUpdatedAt)}</time></p>
    {data.referenceUpdatedAt&&<p>Gains updated · <time dateTime={data.referenceUpdatedAt}>{formatTrackerCheckTime(data.referenceUpdatedAt)}</time></p>}
    <p>Refreshes 10 AM &amp; 10 PM IST</p>
    {movies.some(m=>m.dailyGain===null || m.weeklyGain===null) && <p>— means a verified gain isn’t available for that period.</p>}
    <button className="bms-share-button" onClick={share} disabled={!rankedForShare.length} aria-haspopup="dialog"><Share2 size={16} aria-hidden="true"/>Share tracker</button>
   </footer>}
   </section>}
  </div>
  {shareSnapshot && <BmsTrackerShareSheet snapshot={shareSnapshot} onClose={()=>setShareSnapshot(null)}/>}
 </div>;
}
