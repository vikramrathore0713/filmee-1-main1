import React,{useEffect,useRef,useState} from 'react';
import {ChevronDown,LockKeyhole} from 'lucide-react';
import {useNavigate} from 'react-router-dom';
import {auth} from '../src/firebase';
import {boxOfficeTitle} from '../services/boxOfficeService';
import {changes,syncMs} from '../shared/personalVisit.js';
import {boxOfficeTimestamp} from '../utils/boxOfficeFreshness';
import {beginPersonal,personalIntent,clearPersonal,restoreFilters} from '../utils/personalIntent';
import {observe,track,type Snapshot,type Visit} from '../utils/personalTracker';
import {haptic} from '../utils/haptics';
import {useAuth} from './AuthProvider';
import {useRouteVisible} from './RouteVisibility';

import type {Props} from './PersonalTracker';
function elapsed(time:number){
  const mins=Math.max(0,Math.floor((Date.now()-time)/60000));
  const h=Math.floor(mins/60),m=mins%60;
  return [h&&h+' hour'+(h===1?'':'s'),m&&m+' minute'+(m===1?'':'s')].filter(Boolean).join(', ')+' ago';
}
function format(n:number,i:number,currency:string,collections:boolean){
  const sign=n>0?'+':n<0?'−':'';
  const value=Math.abs(n);
  if(i===3)return sign+(value>0&&value<0.1?'<0.1':Number(value.toFixed(1)))+'%';
  if(i>0&&!collections)return sign+value.toLocaleString('en-IN');
  if(currency==='INR'){
    const cr=value>=1;
    return sign+'₹'+(cr?value:value*1e7).toLocaleString('en-IN',{maximumFractionDigits:cr?4:2})+(cr?' cr':'');
  }
  return sign+value.toLocaleString('en-IN',{style:'currency',currency,currencyDisplay:'code',maximumFractionDigits:2});
}
export default function PersonalReport(props:Props){
  const {movie,kind,market='india',language='all',period='all',excluded=false,values,alternate}=props;
  const [sold,setSold]=useState(()=>restoreFilters(movie.source.id,kind)?.excluded===true);
  if(!movie.personalReports)return null;
  const selected=!!alternate&&sold;
  const slot=JSON.stringify([movie.source.id,kind,market,language,period,alternate?selected:excluded]);
  const current=movie.personalReports.find(s=>s?.slot===slot);
  const displayed=selected?alternate:values;
  // Cached fields can recover separately. Only use a proof for the displayed figures.
  if(!current||!Array.isArray(current.values)||!displayed.every((n,i)=>(n??null)===current.values[i])||
    !['INR','USD','GBP','AUD'].includes(current.currency)||!Number.isFinite(current.at))return null;
  return <Report key={slot} current={current} {...props}>
    {alternate&&<div className="visit-switch">{['With blocked seats','Without blocked seats'].map((label,i)=>
      <button type="button" key={label} aria-pressed={selected===!!i} onClick={()=>{haptic('selection');setSold(!!i);}}>{label}</button>)}</div>}
  </Report>;
}

function Report({movie,current,kind,countLabel,children}:React.PropsWithChildren<Props&{current:Snapshot}>){
  const {user,loading}=useAuth(),uid=user?.id,visible=useRouteVisible();
  const navigate=useNavigate(),root=useRef<HTMLElement>(null);
  const [expanded,toggle]=useState(true);
  const [state,setState]=useState<{uid?:string;data:Visit|null;failed?:boolean}>();
  const [intent]=useState(()=>personalIntent());
  const returning=intent?.slot===current.slot;
  const collections=kind==='collections';
  const [mounted]=useState(Date.now);
  const stale=!!movie.stale||(kind==='overseas'?movie.overseasAdvanceUnavailable:!collections&&movie.advanceReportUnavailable);
  const data=!stale&&state?.uid===uid&&state?.data?.latest.proof===current.proof?state.data:null;
  const delta=changes(data);
  const comparable=delta.some((n:number|null)=>n!=null);
  const variant=returning?intent.variant:uid?'active':comparable?'unlock':'start';
  const visitor=uid?'authenticated':comparable?'returning':'anonymous';
  const labels=collections?['India gross','India net','Worldwide gross']:['Advance gross',countLabel||'Tickets sold','Shows'];
  useEffect(()=>{
    if(loading||!visible)return;
    if(uid&&returning&&personalIntent()?.slot===current.slot){
      root.current?.scrollIntoView?.({block:'center'});
      const created=Date.parse(auth.currentUser?.metadata.creationTime||'');
      if(created>=intent.time-1000)track('signup_completed',current,'authenticated',intent.variant,intent.time);
    }
    if(stale)return;
    let disposed=false,busy=false,last=0;
    const update=async()=>{
      if(disposed||busy||document.hidden||Date.now()-last<syncMs)return;
      last=Date.now();
      busy=true;
      try{
        const transfer=!!uid&&personalIntent()?.slot===current.slot;
        const result=await observe(current,uid,transfer);
        if(disposed)return;
        last=Date.now();
        setState({uid,data:result});
        if(transfer&&result)clearPersonal();
      }catch{if(!disposed)setState({uid,data:null,failed:true});}
      finally{busy=false;}
    };
    void update();
    // Automatic refresh does not poll the database. Resume on actual user activity.
    const events=['visibilitychange','pointerdown','keydown','scroll'];
    events.forEach(e=>document.addEventListener(e,update,{passive:true}));
    return ()=>{disposed=true;events.forEach(e=>document.removeEventListener(e,update));};
  },[current.proof,uid,loading,visible,stale]);
  useEffect(()=>{
    if((!data&&!stale)||loading||!root.current||!visible)return;
    const impression=()=>{
      track('view',current,visitor,variant,mounted);
      if(data?.previous)track('return_visit',current,visitor,variant,data.started);
      if(data&&uid&&comparable)track('report_unlocked',current,visitor,variant,data.started);
    };
    if(typeof IntersectionObserver==='undefined'){impression();return;}
    const observer=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){impression();observer.disconnect();}});
    observer.observe(root.current);
    return ()=>observer.disconnect();
  },[data,visible,uid,variant,visitor,comparable,loading,stale]);
  function start(){
    haptic('selection');
    const time=data?.started??mounted;
    track('cta_click',current,visitor,variant,time);
    beginPersonal(current.slot,variant);
    track('auth_started',current,visitor,variant,time);
    navigate('/login',{state:{from:location.pathname+location.search+location.hash}});
  }
  const growth=(delta[0]??0)>0||(!collections&&delta[0]==null&&(delta[1]??0)>0);
  const changed=delta.some((n:number|null)=>n!=null&&n!==0);
  const message=stale?'Showing saved figures. Your comparison will update when fresh figures arrive.':
    state?.uid===uid&&state?.failed?'Personal tracking couldn’t sync. We’ll retry on your next visit.':
    !data?state?.uid===uid&&state?.data===null?'Waiting for a newer report.':'Checking your last visit…':
    data.restarted?'Tracking restarted because the report changed.':
    !comparable?uid?'Your first comparison will appear on your next visit.':
      'See how much '+(collections?'collections':'bookings')+' grow every time you return.':
    !changed?'No change since your last visit.':uid?'':
    growth?boxOfficeTitle(movie)+"’s "+(collections?'collections':'advance bookings')+' have grown since your last visit.':
      'Figures have changed since your last visit.';
  return <section ref={root} className="bo-card visit-card" aria-label="Since Your Last Visit">
    <button className="visit-heading" type="button" aria-expanded={expanded} onClick={()=>{toggle(!expanded);haptic('selection');}}>
      Since Your Last Visit <ChevronDown size={17} aria-hidden="true"/>
    </button>
    <div className="visit-body" aria-hidden={!expanded} inert={!expanded}><div>
      {children}
      {data?.lastVisit&&<p className="visit-time">{elapsed(data.lastVisit)}</p>}
      {message&&<p className="visit-note">{message}</p>}
      {(data||(stale&&!uid&&!loading))&&<>
        <dl className={uid?"visit-grid":"visit-grid visit-locked"}>{[...labels,'Booking growth'].map((label,i)=>{
          const n=delta[i];
          if(i===3&&collections)return null;
          if(uid?n==null:i===3||current.values[i]==null)return null;
          return <div key={label}><dt>{label}</dt><dd data-change={!uid||!n?'':n>0?'up':'down'}>
            {uid?format(n,i,current.currency,collections):<LockKeyhole size={14} aria-label="Locked"/>}
          </dd></div>;
        })}</dl>
        {uid?<p className="visit-time">Personal tracking active</p>:<>
          <button type="button" className="visit-cta" onClick={start}>{comparable?'Unlock My Growth Report':'Start Personal Tracking'}</button>
          <p className="text-center visit-note">{comparable?'Create a free FILMEE account.':'Free FILMEE account'}</p>
        </>}
      </>}
      <p className="bo-section-scope">Updated {boxOfficeTimestamp(new Date(current.at).toISOString())}</p>
    </div></div>
  </section>;
}
